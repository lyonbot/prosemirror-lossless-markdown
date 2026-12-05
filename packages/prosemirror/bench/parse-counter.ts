/**
 * Module hook for the edit benchmark: wraps `parseMarkdown` in
 * `src/from-markdown.ts` at load time (the file on disk is untouched) so the
 * benchmark can count and time every parse `toMarkdown` runs for verification.
 * Calls go to `globalThis.__benchParse(sourceLength, ms)` when it is set.
 */
import { registerHooks } from 'node:module'

const TARGET = '/packages/prosemirror/src/from-markdown.ts'

registerHooks({
  load(url, context, nextLoad) {
    const result = nextLoad(url, context)
    if (!url.endsWith(TARGET) || result.source == null) return result
    const text = typeof result.source === 'string' ? result.source : new TextDecoder().decode(result.source as Uint8Array)
    const renamed = text.replace('export function parseMarkdown(', 'function parseMarkdownImpl(')
    if (renamed === text) throw new Error('parse-counter: parseMarkdown not found in from-markdown.ts')
    const wrapper = `
export function parseMarkdown(source: string, config: Config): Bound {
  const hook = (globalThis as { __benchParse?: (len: number, ms: number) => void }).__benchParse
  if (!hook) return parseMarkdownImpl(source, config)
  const t = performance.now()
  try {
    return parseMarkdownImpl(source, config)
  } finally {
    hook(source.length, performance.now() - t)
  }
}
`
    return { ...result, source: renamed + wrapper }
  },
})
