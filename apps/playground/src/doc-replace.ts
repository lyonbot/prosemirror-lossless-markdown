import type { Node } from 'prosemirror-model'
import type { Transaction } from 'prosemirror-state'

/**
 * Make `tr.doc` equal to `next` by replacing only the span where they differ, so
 * the selection, scroll position and position-based plugin state outside that
 * span survive. Falls back to replacing everything if the span replace does not
 * reproduce `next` (it can fail to when node boundaries shift).
 */
export function replaceDoc(tr: Transaction, next: Node): Transaction {
  const old = tr.doc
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
  return tr
}
