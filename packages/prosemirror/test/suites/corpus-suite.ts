import type { Sample } from '@lyonbot/markdown-corpus'
import { describe, expect, it } from 'vitest'
import type { Bound, Markdown } from '../../src/index.ts'
import { checkMapping, checkSegments, checkText, checkTree } from '../invariants.ts'

/**
 * Parse invariants over every sample with configuration `md`.
 * `opaqueFallbacks`: samples whose conversion needs an `opaque` fallback unit
 * (or reports any diagnostic), by name, with the reason; the target is none.
 */
export function corpusSuite(md: Markdown, samples: readonly Sample[], opaqueFallbacks: Record<string, string>): void {
  const bounds = new Map<string, Bound>()
  const bind = (name: string, markdown: string): Bound => {
    let b = bounds.get(name)
    if (!b) bounds.set(name, (b = md.fromMarkdown(markdown)))
    return b
  }

  describe.each(samples)('$name', ({ name, markdown }) => {
    it('converts to a valid document', () => bind(name, markdown).doc.check())
    it('source tree mirrors the document with nested, ordered ranges', () => checkTree(bind(name, markdown)))
    it('inline segments tile the content and decode to the document text', () => checkSegments(bind(name, markdown)))
    it('document text equals the text mdast decodes', () => checkText(bind(name, markdown), md))
    it('positions round-trip through offsets; toOffset is monotonic', () => checkMapping(bind(name, markdown)))
    it('is semantically equal to a reparse of itself', () => {
      expect(md.semanticEq(bind(name, markdown).doc, md.fromMarkdown(markdown).doc)).toBe(true)
    })
  })

  describe('opaque fallbacks', () => {
    it('are limited to the explicit list', () => {
      const hits: Record<string, string> = {}
      for (const { name, markdown } of samples) {
        if (bind(name, markdown).diagnostics.length > 0) hits[name] = opaqueFallbacks[name] ?? JSON.stringify(bind(name, markdown).diagnostics)
      }
      expect(hits).toEqual(opaqueFallbacks)
    })
  })
}
