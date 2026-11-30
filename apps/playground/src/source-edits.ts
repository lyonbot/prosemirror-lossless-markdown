import type { Edit } from '@lyonbot/prosemirror-lossless-markdown'
import type { SourceChange } from './source-pane.ts'

/** What a write-back did to the source pane, as shown in the status bar. */
export interface EditSummary {
  count: number
  /** Characters removed from the old source. */
  removed: number
  /** Characters inserted. */
  inserted: number
  /** True when the library's `edits` could not be applied to the pane's source and a plain text diff was written instead. */
  viaDiff: boolean
}

/** Apply non-overlapping `edits` (offsets into `source`) to `source`. */
export function applyEdits(source: string, edits: readonly Edit[]): string {
  let out = ''
  let at = 0
  for (const e of [...edits].sort((a, b) => a.from - b.from)) {
    out += source.slice(at, e.from) + e.text
    at = e.to
  }
  return out + source.slice(at)
}

/** Smallest single replacement turning `a` into `b`, never splitting a CRLF pair. */
export function minimalChange(a: string, b: string): SourceChange | null {
  if (a === b) return null
  let start = 0
  const max = Math.min(a.length, b.length)
  while (start < max && a[start] === b[start]) start++
  if (start > 0 && a[start - 1] === '\r' && (a[start] === '\n' || b[start] === '\n')) start--
  let endA = a.length
  let endB = b.length
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--
    endB--
  }
  if (endA < a.length && a[endA] === '\n' && a[endA - 1] === '\r') {
    endA++
    endB++
  }
  return { from: start, to: endA, insert: b.slice(start, endB) }
}

/**
 * The pane changes turning `current` into `next`. The serialiser's `edits` are used when they
 * apply to `current` and reproduce `next` (they were computed against the base it chose, which is
 * not `current` when the bound cache restores an older source); otherwise one text diff is used.
 */
export function changesFor(current: string, next: string, edits: readonly Edit[]): { changes: SourceChange[]; summary: EditSummary } {
  const usable = edits.length > 0 && edits.every((e) => e.to <= current.length) && applyEdits(current, edits) === next
  const changes: SourceChange[] = usable ? edits.map((e) => ({ from: e.from, to: e.to, insert: e.text })) : [minimalChange(current, next)].filter((c) => c !== null)
  const viaDiff = !usable && changes.length > 0
  return {
    changes,
    summary: {
      count: changes.length,
      removed: changes.reduce((n, c) => n + c.to - c.from, 0),
      inserted: changes.reduce((n, c) => n + c.insert.length, 0),
      viaDiff,
    },
  }
}
