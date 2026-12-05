import { LineIndex, type LinePosition } from '@lyonbot/markdown-cst'
import type { Bound } from './from-markdown.ts'
import { type SourceMap, createSourceMap } from './source-map.ts'
import type { SourceRange } from './source-tree.ts'

/** A half-open range of document positions; `from === to` is a caret. */
export interface DocRange {
  from: number
  to: number
}

/**
 * Document range → source range. A non-empty range maps tightly: syntax at its
 * edges (`**`, `[`, `> `) is left out. An empty range maps with the default bias.
 */
export function docRangeToSource(map: SourceMap, range: DocRange): SourceRange {
  if (range.from === range.to) {
    const o = map.toOffset(range.from)
    return { from: o, to: o }
  }
  const from = map.toOffset(range.from, 1)
  const to = map.toOffset(range.to, -1)
  return from <= to ? { from, to } : { from: to, to }
}

/**
 * Source range → document range, same conventions as {@link docRangeToSource}:
 * selecting `**bold**` in the source gives the word. Inside text the two are inverses.
 */
export function sourceRangeToDoc(map: SourceMap, range: SourceRange): DocRange {
  if (range.from === range.to) {
    const p = map.fromOffset(range.from)
    return { from: p, to: p }
  }
  const from = map.fromOffset(range.from, 1)
  const to = map.fromOffset(range.to, -1)
  return from <= to ? { from, to } : { from: to, to }
}

/** Where a document range sits in the source. Lines and columns are 1-based; columns count UTF-16 units. */
export interface SourceLocation extends SourceRange {
  start: LinePosition
  end: LinePosition
  /** The source text of the range, Markdown syntax inside it included. */
  text: string
}

/** A function locating document ranges of `bound` in its source. Build once per bound; each call is O(log lines) plus the map walk. */
export function sourceLocator(bound: Bound): (range: DocRange) => SourceLocation {
  const map = createSourceMap(bound)
  const lines = new LineIndex(bound.source)
  return (range) => {
    const r = docRangeToSource(map, range)
    return { ...r, start: lines.positionAt(r.from), end: lines.positionAt(r.to), text: bound.source.slice(r.from, r.to) }
  }
}
