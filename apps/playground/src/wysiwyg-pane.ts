import { skipConstraintsMeta } from '@lyonbot/prosemirror-lossless-markdown/editor'
import { baseKeymap, toggleMark } from 'prosemirror-commands'
import { history, redo, undo } from 'prosemirror-history'
import { inputRules, textblockTypeInputRule, wrappingInputRule } from 'prosemirror-inputrules'
import { keymap } from 'prosemirror-keymap'
import type { Node, Schema } from 'prosemirror-model'
import { liftListItem, sinkListItem, splitListItem } from 'prosemirror-schema-list'
import { type Command, EditorState, Plugin, PluginKey, TextSelection } from 'prosemirror-state'
import { Decoration, DecorationSet, EditorView, type NodeViewConstructor } from 'prosemirror-view'
import { replaceDoc } from './doc-replace.ts'
import { defaultNodeViews } from './node-views.ts'
import { externalMeta } from './meta.ts'
import type { Range } from './range.ts'

const secondaryKey = new PluginKey<Range | null>('secondaryCaret')

/**
 * A source offset in a cell's padding maps to the row, between cells (a block boundary).
 * Cells sit side by side, so a block-gap bar there is meaningless: draw the caret at the start
 * of the following cell, or at the end of the previous one past the last cell.
 */
function snapIntoCell(doc: Node, pos: number): number {
  const $pos = doc.resolve(pos)
  if ($pos.parent.type.spec.tableRole !== 'row') return pos
  if ($pos.nodeAfter) return pos + 1
  if ($pos.nodeBefore) return pos - 1
  return pos
}

/**
 * Draws the secondary caret / range. Driven only by `tr.setMeta(secondaryKey, Range | null)`;
 * never touches the real selection. Dropped when the document changes under it.
 */
const secondaryPlugin = new Plugin<Range | null>({
  key: secondaryKey,
  state: {
    init: () => null,
    apply(tr, value) {
      const meta = tr.getMeta(secondaryKey) as Range | null | undefined
      if (meta !== undefined) return meta
      return tr.docChanged ? null : value
    },
  },
  props: {
    decorations(state) {
      const range = secondaryKey.getState(state)
      if (!range) return null
      const size = state.doc.content.size
      const from = Math.min(range.from, size)
      const to = snapIntoCell(state.doc, Math.min(range.to, size))
      // Between blocks a widget becomes its own block; draw it as a zero-height horizontal bar so
      // it never adds a line or shifts the layout the caret is pointing into.
      const between = !state.doc.resolve(to).parent.inlineContent
      const caret = Decoration.widget(
        to,
        () => {
          const el = document.createElement(between ? 'div' : 'span')
          el.className = between ? 'sec-caret-gap' : 'sec-caret'
          el.setAttribute('aria-hidden', 'true')
          return el
        },
        { key: between ? 'secondary-caret-gap' : 'secondary-caret', side: 1, ignoreSelection: true },
      )
      return DecorationSet.create(state.doc, from < to ? [Decoration.inline(from, to, { class: 'sec-range' }), caret] : [caret])
    },
  },
})

/** Insert a hard break (backslash style) at the selection; not allowed in code blocks. */
const insertHardBreak: Command = (state, dispatch) => {
  if (state.selection.$from.parent.type.spec.code) return false
  dispatch?.(state.tr.replaceSelectionWith(state.schema.nodes.hard_break!.create()).scrollIntoView())
  return true
}

function inputRulesPlugin({ nodes }: Schema): Plugin {
  return inputRules({
    rules: [
      textblockTypeInputRule(/^(#{1,6})\s$/, nodes.heading!, (m) => ({ level: m[1]!.length })),
      textblockTypeInputRule(/^```$/, nodes.code_block!),
      wrappingInputRule(/^\s*>\s$/, nodes.blockquote!),
      wrappingInputRule(/^\s*([-+*])\s$/, nodes.bullet_list!, (m) => ({ marker: m[1]! })),
      wrappingInputRule(
        /^(\d+)\.\s$/,
        nodes.ordered_list!,
        (m) => ({ start: Number(m[1]) }),
        (m, node) => node.childCount + (node.attrs.start as number) === Number(m[1]),
      ),
    ],
  })
}

/** Alt+click on a link opens it in a new tab; a plain click only places the caret, so links stay editable. */
export function openLinkOnAltClick(event: Event): boolean {
  const e = event as MouseEvent
  if (!e.altKey || e.button !== 0) return false
  const link = (e.target as Element | null)?.closest?.('a[href]')
  if (!link) return false
  window.open(link.getAttribute('href')!, '_blank', 'noopener,noreferrer')
  e.preventDefault()
  return true
}

/** Options of {@link createWysiwygPane}: the seam for table editing and user-registered node views. */
export interface WysiwygPaneOptions {
  parent: HTMLElement
  /** The schema `doc` was built with. */
  schema: Schema
  doc: Node
  /** Node views by node type name, layered over the built-in chips in `node-views.ts`. */
  nodeViews?: Record<string, NodeViewConstructor>
  /** Extra plugins, placed before the built-in key bindings so they take precedence. */
  plugins?: Plugin[]
  /** Plugin keeping the document expressible in Markdown (`markdownConstraints`); placed before every key binding. Can be swapped later with {@link WysiwygPane.setConstraints}. */
  constraints?: Plugin | null
  /** Called after document, selection or focus changes; `fromUser` is false for {@link WysiwygPane.setDoc}. */
  onUpdate(info: { docChanged: boolean; fromUser: boolean }): void
}

/** The ProseMirror WYSIWYG pane. Positions crossing this interface are ProseMirror document positions. */
export interface WysiwygPane {
  view: EditorView
  getDoc(): Node
  /**
   * Replace the document with `doc`, changing only the differing span so selection and scroll survive; not a user edit.
   * By default not undoable; with `undoable` the change joins the previous undo group, so one undo reverts it together with the edit it corrects.
   * `meta` is set on the transaction (e.g. `sourceReloadMeta`, so anchors re-anchor through the source change).
   */
  setDoc(doc: Node, options?: { undoable?: boolean; meta?: Record<string, unknown> }): void
  selection(): Range
  /** Install, replace or (with `null`) remove the constraints plugin, keeping the document, selection, history and other plugin state. */
  setConstraints(plugin: Plugin | null): void
  /** Show a secondary caret/range, or hide it with `null`. `reveal` scrolls it into view when off-screen. */
  setSecondary(range: Range | null, reveal?: boolean): void
  /** Select a document range and scroll it into view, without taking focus. */
  select(range: Range): void
  hasFocus(): boolean
}

/** Create the ProseMirror pane inside `options.parent`. */
export function createWysiwygPane({ parent, schema, doc, nodeViews = {}, plugins = [], constraints = null, onUpdate }: WysiwygPaneOptions): WysiwygPane {
  const { nodes, marks } = schema
  const listItem = nodes.list_item!
  const baseInputRules = inputRulesPlugin(schema)
  const baseHistory = history()
  const bindings = [
    keymap({
      'Mod-z': undo,
      'Mod-y': redo,
      'Shift-Mod-z': redo,
      'Mod-b': toggleMark(marks.strong!),
      'Mod-i': toggleMark(marks.em!),
      'Mod-`': toggleMark(marks.code!),
      ...(marks.strikethrough ? { 'Mod-Shift-x': toggleMark(marks.strikethrough) } : {}),
      'Shift-Enter': insertHardBreak,
      Enter: splitListItem(listItem),
      Tab: sinkListItem(listItem),
      'Shift-Tab': liftListItem(listItem),
      'Mod-]': sinkListItem(listItem),
      'Mod-[': liftListItem(listItem),
    }),
    keymap(baseKeymap),
    secondaryPlugin,
  ]
  const pluginList = (constraint: Plugin | null): Plugin[] => [baseInputRules, baseHistory, ...(constraint ? [constraint] : []), ...plugins, ...bindings]
  const state = EditorState.create({ doc, plugins: pluginList(constraints) })

  const view: EditorView = new EditorView(parent, {
    state,
    nodeViews: { ...defaultNodeViews, ...nodeViews },
    dispatchTransaction(tr) {
      // Plugins may append transactions (constraints, table fix-ups) that change the document even when `tr` itself only moved the selection.
      const { state: next, transactions } = view.state.applyTransaction(tr)
      view.updateState(next)
      const docChanged = transactions.some((t) => t.docChanged)
      if (docChanged || tr.selectionSet) onUpdate({ docChanged, fromUser: transactions.some((t) => t.docChanged && !t.getMeta(externalMeta)) })
    },
    handleDOMEvents: {
      click: (_view, event) => openLinkOnAltClick(event),
      focus: () => void onUpdate({ docChanged: false, fromUser: false }),
      blur: () => void onUpdate({ docChanged: false, fromUser: false }),
    },
  })

  return {
    view,
    getDoc: () => view.state.doc,
    setDoc(next, { undoable = false, meta = {} } = {}) {
      const old = view.state.doc
      if (old.eq(next)) return
      const tr = view.state.tr.setMeta(externalMeta, true).setMeta(skipConstraintsMeta, true)
      if (undoable) tr.setMeta('appendedTransaction', tr)
      else tr.setMeta('addToHistory', false)
      for (const [key, value] of Object.entries(meta)) tr.setMeta(key, value)
      view.dispatch(replaceDoc(tr, next))
    },
    setConstraints: (plugin) => view.updateState(view.state.reconfigure({ plugins: pluginList(plugin) })),
    selection: () => ({ from: view.state.selection.from, to: view.state.selection.to }),
    setSecondary(range, reveal = false) {
      view.dispatch(view.state.tr.setMeta(secondaryKey, range))
      if (range && reveal) view.dom.querySelector('.sec-caret, .sec-caret-gap')?.scrollIntoView({ block: 'nearest' })
    },
    select(range) {
      const { doc } = view.state
      view.dispatch(view.state.tr.setSelection(TextSelection.between(doc.resolve(range.from), doc.resolve(range.to))))
      // Selection without focus is not drawn by the browser, so reveal through the DOM instead of `scrollIntoView()`.
      view.domAtPos(range.from).node.parentElement?.scrollIntoView({ block: 'center' })
    },
    hasFocus: () => view.hasFocus(),
  }
}
