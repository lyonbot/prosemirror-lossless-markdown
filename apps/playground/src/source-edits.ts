import type { Edit } from '@lyonbot/prosemirror-lossless-markdown'
import { applyEdits, diffText } from '@lyonbot/prosemirror-lossless-markdown/source-map'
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

/**
 * The pane changes turning `current` into `next`. The serialiser's `edits` are used when they
 * apply to `current` and reproduce `next` (they were computed against the base it chose, which is
 * not `current` when the bound cache restores an older source); otherwise one text diff is used.
 */
export function changesFor(current: string, next: string, edits: readonly Edit[]): { changes: SourceChange[]; summary: EditSummary } {
  const usable = edits.length > 0 && edits.every((e) => e.to <= current.length) && applyEdits(current, edits) === next
  const changes: SourceChange[] = usable ? edits.map((e) => ({ from: e.from, to: e.to, insert: e.text })) : [diffText(current, next)].filter((e) => e !== null).map((e) => ({ from: e.from, to: e.to, insert: e.text }))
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
