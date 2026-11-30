import { type Bound, type Escalation, type FromMarkdownOptions, fromMarkdown, toMarkdown } from '@lyonbot/prosemirror-lossless-markdown'
import type { Node } from 'prosemirror-model'

/** Result of {@link serialise}. */
export type SyncResult =
  | {
      status: 'ok'
      markdown: string
      /** The document bound to `markdown`; the base for the next call. When not `faithful`, its doc is the re-parse of `markdown`. */
      bound: Bound
      faithful: boolean
      /** Serialiser fields shown generically in the status bar. */
      info: { escalation: Escalation }
      /** Wall-clock time of the `toMarkdown` call. */
      ms: number
    }
  | { status: 'error'; markdown: null; bound: null; faithful: null; info: Record<string, never>; error: unknown; ms: number }

/** Serialise `doc` to Markdown by patching `base.source`. Never throws: a throwing serialiser yields `status: 'error'`. */
export function serialise(doc: Node, base: Bound): SyncResult {
  const t0 = performance.now()
  try {
    const { markdown, bound, faithful, escalation } = toMarkdown(doc, base)
    return { status: 'ok', markdown, bound, faithful, info: { escalation }, ms: performance.now() - t0 }
  } catch (error) {
    return { status: 'error', markdown: null, bound: null, faithful: null, info: {}, error, ms: performance.now() - t0 }
  }
}

/**
 * Whether an unedited load round-trips byte for byte: a fresh parse of
 * `bound.source` (a distinct but equal document, so the serialiser cannot
 * short-circuit on identity) is serialised against `bound`.
 */
export function roundTripCheck(bound: Bound, options: FromMarkdownOptions): 'identical' | 'differs' | 'error' {
  const res = serialise(fromMarkdown(bound.source, options).doc, bound)
  if (res.status === 'error') return 'error'
  return res.markdown === bound.source ? 'identical' : 'differs'
}
