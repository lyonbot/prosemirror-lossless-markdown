import { skipConstraintsMeta } from '@lyonbot/prosemirror-lossless-markdown'
import { baseKeymap, toggleMark } from 'prosemirror-commands'
import { history, redo, undo } from 'prosemirror-history'
import { inputRules, textblockTypeInputRule, wrappingInputRule } from 'prosemirror-inputrules'
import { keymap } from 'prosemirror-keymap'
import type { Node, Schema } from 'prosemirror-model'
import { liftListItem, sinkListItem, splitListItem } from 'prosemirror-schema-list'
import { type Command, EditorState, Plugin, PluginKey } from 'prosemirror-state'
import { Decoration, DecorationSet, EditorView, type NodeViewConstructor } from 'prosemirror-view'
import { defaultNodeViews } from './node-views.ts'
import { externalMeta } from './meta.ts'
import type { Range } from './range.ts'

const secondaryKey = new PluginKey<Range | null>('secondaryCaret')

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
      const to = Math.min(range.to, size)
      const caret = Decoration.widget(
        to,
        () => {
          const el = document.createElement('span')
          el.className = 'sec-caret'
          return el
        },
        { key: 'secondary-caret', side: 1, ignoreSelection: true },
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
   */
  setDoc(doc: Node, options?: { undoable?: boolean }): void
  selection(): Range
  /** Install, replace or (with `null`) remove the constraints plugin, keeping the document, selection, history and other plugin state. */
  setConstraints(plugin: Plugin | null): void
  /** Show a secondary caret/range, or hide it with `null`. `reveal` scrolls it into view when off-screen. */
  setSecondary(range: Range | null, reveal?: boolean): void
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
      focus: () => void onUpdate({ docChanged: false, fromUser: false }),
      blur: () => void onUpdate({ docChanged: false, fromUser: false }),
    },
  })

  return {
    view,
    getDoc: () => view.state.doc,
    setDoc(next, { undoable = false } = {}) {
      const old = view.state.doc
      if (old.eq(next)) return
      const tr = view.state.tr.setMeta(externalMeta, true).setMeta(skipConstraintsMeta, true)
      if (undoable) tr.setMeta('appendedTransaction', tr)
      else tr.setMeta('addToHistory', false)
      const start = old.content.findDiffStart(next.content)
      const end = old.content.findDiffEnd(next.content)
      if (start != null && end) {
        let { a: endA, b: endB } = end
        const overlap = start - Math.min(endA, endB)
        if (overlap > 0) {
          endA += overlap
          endB += overlap
        }
        tr.replace(start, endA, next.slice(start, endB))
      }
      if (!tr.doc.eq(next)) tr.replaceWith(0, tr.doc.content.size, next.content)
      view.dispatch(tr)
    },
    setConstraints: (plugin) => view.updateState(view.state.reconfigure({ plugins: pluginList(plugin) })),
    selection: () => ({ from: view.state.selection.from, to: view.state.selection.to }),
    setSecondary(range, reveal = false) {
      view.dispatch(view.state.tr.setMeta(secondaryKey, range))
      if (range && reveal) view.dom.querySelector('.sec-caret')?.scrollIntoView({ block: 'nearest' })
    },
    hasFocus: () => view.hasFocus(),
  }
}
