import { type SourceMap } from '@lyonbot/prosemirror-lossless-markdown'
import type { Range } from './range.ts'

/**
 * Map a source selection to document positions. A caret maps with the default
 * bias; a range maps tightly (start after, end before any syntax at its edges),
 * collapsing to a caret when nothing between them is document content.
 */
export function sourceToDoc(map: SourceMap, sel: Range): Range {
  if (sel.from === sel.to) {
    const p = map.fromOffset(sel.from)
    return { from: p, to: p }
  }
  const from = map.fromOffset(sel.from, 1)
  const to = map.fromOffset(sel.to, -1)
  return from <= to ? { from, to } : { from: to, to }
}

/** Map a document selection to source offsets; same conventions as {@link sourceToDoc}. */
export function docToSource(map: SourceMap, sel: Range): Range {
  if (sel.from === sel.to) {
    const o = map.toOffset(sel.from)
    return { from: o, to: o }
  }
  const from = map.toOffset(sel.from, 1)
  const to = map.toOffset(sel.to, -1)
  return from <= to ? { from, to } : { from: to, to: from }
}
