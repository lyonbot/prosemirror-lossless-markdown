import type { Bound, Markdown } from '@lyonbot/prosemirror-lossless-markdown'
import { markdownConstraints } from '@lyonbot/prosemirror-lossless-markdown/editor'
import { baseKeymap, toggleMark } from 'prosemirror-commands'
import { history, redo, undo } from 'prosemirror-history'
import { keymap } from 'prosemirror-keymap'
import { liftListItem, sinkListItem, splitListItem } from 'prosemirror-schema-list'
import { EditorState, type Plugin } from 'prosemirror-state'
import { EditorView, type NodeViewConstructor } from 'prosemirror-view'
import { loadSource, markdownSource } from '../../../../examples/use-cases/markdown-state.ts'

/** `list_item` with a checkbox when GFM's `checked` attr is set; clicking it toggles one byte of the source. */
export const taskItemView: NodeViewConstructor = (initial, view, getPos) => {
  let node = initial
  const dom = document.createElement('li')
  const contentDOM = document.createElement('div')
  const box = document.createElement('input')
  box.type = 'checkbox'
  box.contentEditable = 'false'
  box.addEventListener('change', () => {
    const pos = getPos()
    if (pos !== undefined) view.dispatch(view.state.tr.setNodeAttribute(pos, 'checked', box.checked))
  })
  dom.append(box, contentDOM)
  const sync = () => {
    const checked = node.attrs.checked as boolean | null
    dom.classList.toggle('task', checked !== null)
    box.hidden = checked === null
    box.checked = checked === true
  }
  sync()
  return {
    dom,
    contentDOM,
    update(next) {
      if (next.type !== node.type) return false
      node = next
      sync()
      return true
    },
    stopEvent: (e) => e.target === box,
  }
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

export interface DemoEditorOptions {
  md: Markdown
  source: string
  /** Plugins placed after `markdownSource`, so they can read the bound in `apply`. */
  plugins?: (bound: Bound) => Plugin[]
  /** Called after every dispatched transaction, with the time it took to apply (serialisation included). */
  onUpdate: (state: EditorState, ms: number) => void
}

export interface DemoEditor {
  view: EditorView
  /** The source pane changed: re-parse and swap the document in. */
  setSource(text: string): void
  destroy(): void
}

/**
 * The editor half of a two-pane demo: a ProseMirror view whose state carries its
 * Markdown (`markdownSource`), so every transaction updates the source and the
 * source pane can push new text back with `setSource`.
 */
export function mountEditor(parent: HTMLElement, options: DemoEditorOptions): DemoEditor {
  const { md } = options
  const { schema } = md
  const bound = md.fromMarkdown(options.source)
  const plugins: Plugin[] = [
    markdownSource(md, bound),
    ...(options.plugins?.(bound) ?? []),
    history(),
    markdownConstraints(md),
    keymap({
      'Mod-z': undo,
      'Shift-Mod-z': redo,
      'Mod-y': redo,
      'Mod-b': toggleMark(schema.marks.strong!),
      'Mod-i': toggleMark(schema.marks.em!),
      'Mod-`': toggleMark(schema.marks.code!),
      Enter: splitListItem(schema.nodes.list_item!),
      Tab: sinkListItem(schema.nodes.list_item!),
      'Shift-Tab': liftListItem(schema.nodes.list_item!),
    }),
    keymap(baseKeymap),
  ]
  const view: EditorView = new EditorView(parent, {
    state: EditorState.create({ doc: bound.doc, plugins }),
    nodeViews: { list_item: taskItemView },
    handleDOMEvents: { click: (_view, event) => openLinkOnAltClick(event) },
    dispatchTransaction(tr) {
      const t0 = performance.now()
      // Plugins (markdownConstraints) may append document changes to any transaction.
      const { state } = view.state.applyTransaction(tr)
      const ms = performance.now() - t0
      view.updateState(state)
      options.onUpdate(state, ms)
    },
  })
  options.onUpdate(view.state, 0)
  return {
    view,
    setSource(text) {
      view.dispatch(loadSource(view.state, md, text))
    },
    destroy: () => view.destroy(),
  }
}

