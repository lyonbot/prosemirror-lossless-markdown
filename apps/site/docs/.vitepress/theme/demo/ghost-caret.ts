import type { DocRange } from '@lyonbot/prosemirror-lossless-markdown/source-map'
import type { Node } from 'prosemirror-model'
import { type EditorState, Plugin, PluginKey } from 'prosemirror-state'
import { Decoration, DecorationSet, type EditorView } from 'prosemirror-view'

const ghostKey = new PluginKey<DocRange | null>('ghostCaret')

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
 * Draws a "ghost" caret / range mirroring the other pane's selection. Driven only
 * by {@link setGhost}; it never touches the real selection or focus. Dropped when
 * the document changes, since the range was mapped against the previous one.
 */
export function ghostCaretPlugin(): Plugin<DocRange | null> {
  return new Plugin<DocRange | null>({
    key: ghostKey,
    state: {
      init: () => null,
      apply(tr, value) {
        const meta = tr.getMeta(ghostKey) as DocRange | null | undefined
        if (meta !== undefined) return meta
        return tr.docChanged ? null : value
      },
    },
    props: {
      decorations(state) {
        const range = ghostKey.getState(state)
        if (!range) return null
        const size = state.doc.content.size
        const from = Math.min(range.from, size)
        const to = snapIntoCell(state.doc, Math.min(range.to, size))
        // Between blocks a widget becomes its own block: draw it as a zero-height bar so it
        // never adds a line or shifts the layout it points into.
        const between = !state.doc.resolve(to).parent.inlineContent
        const caret = Decoration.widget(
          to,
          () => {
            const el = document.createElement(between ? 'div' : 'span')
            el.className = between ? 'md-ghost-gap' : 'md-ghost-caret'
            el.setAttribute('aria-hidden', 'true')
            return el
          },
          { key: between ? 'ghost-gap' : 'ghost-caret', side: 1, ignoreSelection: true },
        )
        return DecorationSet.create(state.doc, from < to ? [Decoration.inline(from, to, { class: 'md-ghost-range' }), caret] : [caret])
      },
    },
  })
}

export const ghostOf = (state: EditorState): DocRange | null => ghostKey.getState(state) ?? null

/** Show (or hide with `null`) the ghost caret. No-op when unchanged, so it is safe to call from an update callback. */
export function setGhost(view: EditorView, range: DocRange | null): boolean {
  const cur = ghostOf(view.state)
  if (cur === range || (cur && range && cur.from === range.from && cur.to === range.to)) return false
  view.dispatch(view.state.tr.setMeta(ghostKey, range).setMeta('addToHistory', false))
  return true
}

/** Scroll `scroller` the least amount that brings the ghost caret into view; the page itself never scrolls. */
export function revealGhost(view: EditorView, scroller: HTMLElement): void {
  const el = view.dom.querySelector<HTMLElement>('.md-ghost-caret, .md-ghost-gap')
  if (!el) return
  const box = el.getBoundingClientRect()
  const port = scroller.getBoundingClientRect()
  const margin = 24
  if (box.top < port.top + margin) scroller.scrollTop -= port.top + margin - box.top
  else if (box.bottom > port.bottom - margin) scroller.scrollTop += box.bottom - (port.bottom - margin)
}
