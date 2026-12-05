/**
 * Source offsets through text edits. Every function takes {@link Edit}s as
 * `toMarkdown` returns them: offsets into the old text, non-overlapping. Pair
 * with {@link diffText} for changes made outside the library (a source pane, a
 * file reloaded from disk).
 */
import type { Edit } from './patch-inline.ts'
import type { Bias } from './source-map.ts'
import type { SourceRange } from './source-tree.ts'

/**
 * The smallest single {@link Edit} turning `before` into `after`, or `null` when
 * they are equal. Never splits a CRLF pair.
 */
export function diffText(before: string, after: string): Edit | null {
  if (before === after) return null
  let start = 0
  const max = Math.min(before.length, after.length)
  while (start < max && before[start] === after[start]) start++
  if (start > 0 && before[start - 1] === '\r' && (before[start] === '\n' || after[start] === '\n')) start--
  let endA = before.length
  let endB = after.length
  while (endA > start && endB > start && before[endA - 1] === after[endB - 1]) {
    endA--
    endB--
  }
  if (endA < before.length && before[endA] === '\n' && before[endA - 1] === '\r') {
    endA++
    endB++
  }
  return { from: start, to: endA, text: after.slice(start, endB) }
}

/** Apply non-overlapping `edits` (offsets into `text`, any order) to `text`. */
export function applyEdits(text: string, edits: readonly Edit[]): string {
  let out = ''
  let at = 0
  for (const e of [...edits].sort((x, y) => x.from - y.from)) {
    out += text.slice(at, e.from) + e.text
    at = e.to
  }
  return out + text.slice(at)
}

const editList = (edits: readonly Edit[] | Edit | null): readonly Edit[] =>
  edits === null ? [] : isEdit(edits) ? [edits] : [...edits].sort((x, y) => x.from - y.from)

const isEdit = (e: readonly Edit[] | Edit): e is Edit => !Array.isArray(e)

/**
 * Map an offset of the old text through `edits` (a list, one edit, or `null`
 * for none), with ProseMirror `StepMap` rules:
 * - at a pure insertion, `assoc < 0` stays before the inserted text, `assoc > 0` moves after it;
 * - the start of a replaced range stays at its start, its end moves to the end of the new text;
 * - an offset strictly inside a replaced range goes to the start (`assoc < 0`) or end (`assoc > 0`) of the new text.
 */
export function mapOffset(offset: number, edits: readonly Edit[] | Edit | null, assoc: Bias = 1): number {
  let delta = 0
  for (const e of editList(edits)) {
    if (offset < e.from) break
    const size = e.text.length
    if (offset > e.to) {
      delta += size - (e.to - e.from)
      continue
    }
    const side = e.from === e.to ? assoc : offset === e.from ? -1 : offset === e.to ? 1 : assoc
    return e.from + delta + (side < 0 ? 0 : size)
  }
  return offset + delta
}

/** Which edges of an anchored range absorb text inserted exactly there. Both default to `false`. */
export interface Inclusive {
  start?: boolean
  end?: boolean
}

/** A source range after {@link mapSourceRange}; `deleted` when a non-empty range lost all its content. */
export interface MappedRange extends SourceRange {
  deleted: boolean
}

/** Map a source range through `edits`. With exclusive edges (the default), text inserted at either edge stays outside. */
export function mapSourceRange(range: SourceRange, edits: readonly Edit[] | Edit | null, inclusive: Inclusive = {}): MappedRange {
  const from = mapOffset(range.from, edits, inclusive.start ? -1 : 1)
  const to = Math.max(from, mapOffset(range.to, edits, inclusive.end ? 1 : -1))
  return { from, to, deleted: range.to > range.from && to === from }
}
