import * as pkg from '@lyonbot/prosemirror-lossless-markdown'
import type { Bound } from '@lyonbot/prosemirror-lossless-markdown'
import type { Node } from 'prosemirror-model'

/** Result of {@link serialise}. `status: 'unavailable'` means the package has no `toMarkdown` yet. */
export type SyncResult =
  | {
      status: 'ok'
      markdown: string
      /** The document bound to `markdown`; the base for the next call. */
      bound: Bound
      faithful: boolean
      /** Every other field the serialiser returned, verbatim (e.g. escalation level). */
      info: Record<string, unknown>
    }
  | { status: 'unavailable'; markdown: null; bound: null; faithful: null; info: Record<string, unknown> }
  | { status: 'error'; markdown: null; bound: null; faithful: null; info: Record<string, unknown>; error: unknown }

/** Shape the playground expects of `toMarkdown`; extra fields are surfaced as `info`. */
type ToMarkdown = (doc: Node, base?: Bound) => { markdown: string; bound: Bound; faithful: boolean; [extra: string]: unknown }

const toMarkdown = (pkg as { toMarkdown?: ToMarkdown }).toMarkdown

/** Whether the package currently exports `toMarkdown`. */
export const serialiserAvailable: boolean = typeof toMarkdown === 'function'

/**
 * Serialise `doc` to Markdown by patching `base.source`. Feature-detects
 * `toMarkdown` on the package namespace, so no code change is needed when it
 * lands. Never throws: a throwing serialiser yields `status: 'error'`.
 */
export function serialise(doc: Node, base: Bound): SyncResult {
  if (!toMarkdown) return { status: 'unavailable', markdown: null, bound: null, faithful: null, info: {} }
  try {
    const { markdown, bound, faithful, ...info } = toMarkdown(doc, base)
    return { status: 'ok', markdown, bound, faithful, info }
  } catch (error) {
    return { status: 'error', markdown: null, bound: null, faithful: null, info: {}, error }
  }
}

/** `serialise(bound.doc, bound)` compared to `bound.source`: whether an unedited load round-trips byte for byte. */
export function roundTripCheck(bound: Bound): 'identical' | 'differs' | 'unavailable' | 'error' {
  const res = serialise(bound.doc, bound)
  if (res.status === 'unavailable') return 'unavailable'
  if (res.status === 'error') return 'error'
  return res.markdown === bound.source ? 'identical' : 'differs'
}
