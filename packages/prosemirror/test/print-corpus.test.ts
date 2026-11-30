import { allSamples } from '@lyonbot/markdown-corpus'
import { describe, expect, it } from 'vitest'
import { fromMarkdown, semanticEq, toMarkdown } from '../src/index.ts'

/**
 * Samples whose canonical print is not faithful, by name, with the reason.
 * Every entry is a document shape Markdown cannot print canonically yet.
 */
const CANONICAL_UNFAITHFUL: Record<string, string> = {}

describe.each(allSamples)('$name', ({ name, markdown }) => {
  it('no-edit identity: serialising the bound document against itself returns the source', () => {
    const b = fromMarkdown(markdown)
    const res = toMarkdown(b.doc, b)
    expect(res.markdown).toBe(markdown)
    expect(res.escalation).toBe('none')
    expect(res.bound).toBe(b)
  })

  it.skipIf(name in CANONICAL_UNFAITHFUL)('canonical print round-trips', () => {
    const b = fromMarkdown(markdown)
    const res = toMarkdown(b.doc)
    expect(res.faithful, res.markdown).toBe(true)
    expect(semanticEq(fromMarkdown(res.markdown).doc, b.doc)).toBe(true)
  })
})

describe('canonical skip-list', () => {
  it('lists only samples that still fail', () => {
    const stillFailing = Object.keys(CANONICAL_UNFAITHFUL).filter((name) => {
      const sample = allSamples.find((s) => s.name === name)!
      return !toMarkdown(fromMarkdown(sample.markdown).doc).faithful
    })
    expect(stillFailing).toEqual(Object.keys(CANONICAL_UNFAITHFUL))
  })
})
