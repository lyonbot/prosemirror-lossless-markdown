import type { Bound, Edit, Escalation, Markdown, ToMarkdownResult } from '@lyonbot/prosemirror-lossless-markdown'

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
      /** Source ranges `toMarkdown` replaced, offsets into the base source. */
      edits: readonly Edit[]
      /** Wall-clock time of the `toMarkdown` call. */
      ms: number
    }
  | { status: 'error'; markdown: null; bound: null; faithful: null; info: Record<string, never>; error: unknown; ms: number }

/** Run a serialisation, recording its wall-clock time. Never throws: a throwing serialiser yields `status: 'error'`. */
export function serialise(run: () => ToMarkdownResult): SyncResult {
  const t0 = performance.now()
  try {
    const { markdown: text, bound, faithful, escalation, edits } = run()
    return { status: 'ok', markdown: text, bound, faithful, info: { escalation }, edits, ms: performance.now() - t0 }
  } catch (error) {
    return { status: 'error', markdown: null, bound: null, faithful: null, info: {}, error, ms: performance.now() - t0 }
  }
}

/**
 * Whether an unedited load round-trips byte for byte: a fresh parse of
 * `bound.source` (a distinct but equal document, so the serialiser cannot
 * short-circuit on identity) is serialised against `bound`.
 */
export function roundTripCheck(markdown: Markdown, bound: Bound): 'identical' | 'differs' | 'error' {
  const res = serialise(() => markdown.toMarkdown(markdown.fromMarkdown(bound.source).doc, bound))
  if (res.status === 'error') return 'error'
  return res.markdown === bound.source ? 'identical' : 'differs'
}
