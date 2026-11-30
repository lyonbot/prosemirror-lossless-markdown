import type { Sample } from '@lyonbot/markdown-corpus'
import { describe, expect, it } from 'vitest'
import type { Markdown } from '../../src/index.ts'

/**
 * Serialisation over every sample with configuration `md`: no-edit identity,
 * and a canonical print that parses back. `canonicalUnfaithful`: samples whose
 * canonical print is not faithful, by name, with the reason (document shapes
 * Markdown cannot print canonically yet).
 */
export function printSuite(md: Markdown, samples: readonly Sample[], canonicalUnfaithful: Record<string, string>): void {
  describe.each(samples)('$name', ({ name, markdown }) => {
    it('no-edit identity: serialising the bound document against itself returns the source', () => {
      const b = md.fromMarkdown(markdown)
      const res = md.toMarkdown(b.doc, b)
      expect(res.markdown).toBe(markdown)
      expect(res.escalation).toBe('none')
      expect(res.bound).toBe(b)
    })

    it.skipIf(name in canonicalUnfaithful)('canonical print round-trips', () => {
      const b = md.fromMarkdown(markdown)
      const res = md.toMarkdown(b.doc)
      expect(res.faithful, res.markdown).toBe(true)
      expect(md.semanticEq(md.fromMarkdown(res.markdown).doc, b.doc)).toBe(true)
    })
  })

  describe('canonical skip-list', () => {
    it('lists only samples that still fail', () => {
      const stillFailing = Object.keys(canonicalUnfaithful).filter((name) => {
        const sample = samples.find((s) => s.name === name)!
        return !md.toMarkdown(md.fromMarkdown(sample.markdown).doc).faithful
      })
      expect(stillFailing).toEqual(Object.keys(canonicalUnfaithful))
    })
  })
}
