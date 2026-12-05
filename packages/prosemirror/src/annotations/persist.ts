/** Anchors saved outside the document as source offsets, and restored against a later version of the file. */
import type { Bound } from '../from-markdown.ts'
import { createSourceMap } from '../source-map.ts'
import { docRangeToSource, sourceRangeToDoc } from '../source-range.ts'
import type { Anchor } from './anchors.ts'

/** An anchor stored outside the document: offsets into the Markdown source plus the text they covered. */
export interface StoredAnchor<T = unknown> {
  id: string
  from: number
  to: number
  /** `source.slice(from, to)` when stored; checks the offsets on restore and finds the text if it moved. */
  quote: string
  data: T
}

/** Anchors as source offsets, e.g. for a JSON sidecar next to the `.md` file. `bound` must describe the current document. */
export function serializeAnchors<T>(anchors: readonly Anchor<T>[], bound: Bound): StoredAnchor<T>[] {
  const map = createSourceMap(bound)
  return anchors.map((a) => {
    const r = a.orphaned ? docRangeToSource(map, { from: a.from, to: a.from }) : docRangeToSource(map, a)
    return { id: a.id, from: r.from, to: r.to, quote: bound.source.slice(r.from, r.to), data: a.data }
  })
}

/** How a stored anchor came back: at its offsets, re-found elsewhere, or orphaned. */
export type RestoreStatus = 'exact' | 'moved' | 'orphaned'

/** An anchor from {@link restoreAnchors}, with how it was found. */
export type RestoredAnchor<T = unknown> = Anchor<T> & { status: RestoreStatus }

/**
 * Anchor stored ranges in `bound` (a parse of the current file). An anchor whose
 * offsets no longer hold its `quote` (the file was edited elsewhere) moves to the
 * nearest occurrence of the quote; without one, or with an empty quote, it comes
 * back orphaned at its old offset. To keep anchors exact across a known outside
 * edit, map the stored offsets with `mapSourceRange` (`./source-map`) first.
 */
export function restoreAnchors<T>(stored: readonly StoredAnchor<T>[], bound: Bound): RestoredAnchor<T>[] {
  const map = createSourceMap(bound)
  const { source } = bound
  return stored.map((s) => {
    const exact = s.quote !== '' && source.slice(s.from, s.to) === s.quote
    const from = exact ? s.from : s.quote === '' ? -1 : nearest(source, s.quote, s.from)
    if (from < 0) {
      const at = map.fromOffset(Math.min(s.from, source.length))
      return { id: s.id, from: at, to: at, orphaned: true, data: s.data, status: 'orphaned' }
    }
    const range = sourceRangeToDoc(map, { from, to: from + s.quote.length })
    return { id: s.id, ...range, orphaned: false, data: s.data, status: exact ? 'exact' : 'moved' }
  })
}

function nearest(source: string, quote: string, near: number): number {
  let best = -1
  for (let i = source.indexOf(quote); i >= 0; i = source.indexOf(quote, i + 1)) {
    if (best < 0 || Math.abs(i - near) < Math.abs(best - near)) best = i
  }
  return best
}
