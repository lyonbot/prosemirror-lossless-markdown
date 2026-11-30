import { allSamples, commonmarkExamples } from '@lyonbot/markdown-corpus'
import { describe, expect, it } from 'vitest'
import { type Bound, fromMarkdown, semanticEq } from '../src/index.ts'
import { checkMapping, checkSegments, checkText, checkTree } from './invariants.ts'

/**
 * Samples whose conversion needs an `opaque` fallback unit, by name. Every
 * entry is a known approximation; the target is none.
 */
const OPAQUE_FALLBACKS: Record<string, string> = {}

const bounds = new Map<string, Bound>()
const bind = (name: string, markdown: string): Bound => {
  let b = bounds.get(name)
  if (!b) bounds.set(name, (b = fromMarkdown(markdown)))
  return b
}

describe.each(allSamples)('$name', ({ name, markdown }) => {
  it('converts to a valid document', () => bind(name, markdown).doc.check())
  it('source tree mirrors the document with nested, ordered ranges', () => checkTree(bind(name, markdown)))
  it('inline segments tile the content and decode to the document text', () => checkSegments(bind(name, markdown)))
  it('document text equals the text mdast decodes', () => checkText(bind(name, markdown)))
  it('positions round-trip through offsets; toOffset is monotonic', () => checkMapping(bind(name, markdown)))
  it('is semantically equal to a reparse of itself', () => {
    expect(semanticEq(bind(name, markdown).doc, fromMarkdown(markdown).doc)).toBe(true)
  })
})

describe('opaque fallbacks', () => {
  it('are limited to the explicit list', () => {
    const hits: Record<string, string> = {}
    for (const { name, markdown } of allSamples) {
      if (bind(name, markdown).diagnostics.length > 0) hits[name] = OPAQUE_FALLBACKS[name] ?? JSON.stringify(bind(name, markdown).diagnostics)
    }
    expect(hits).toEqual(OPAQUE_FALLBACKS)
  })

  it('never occur in CommonMark spec examples', () => {
    expect(commonmarkExamples.filter((s) => s.name in OPAQUE_FALLBACKS)).toEqual([])
  })
})

describe('style-only differences', () => {
  it.each([
    ['*a*\n', '_a_\n'],
    ['**a**\n', '__a__\n'],
    ['# a\n', 'a\n===\n'],
    ['## a ##\n', 'a\n---\n'],
    ['- a\n- b\n', '+ a\n+ b\n'],
    ['1. a\n', '1) a\n'],
    ['```js\nx\n```\n', '~~~~ js\nx\n~~~~\n'],
    ['```\nx\n```\n', '    x\n'],
    ['***\n', '- - -\n'],
    ['a\\\nb\n', 'a  \nb\n'],
    ['[a][r]\n\n[r]: /u\n', '[a](/u)\n\n[r]: /u\n'],
  ])('%j and %j differ only in style hints', (a, b) => {
    const da = fromMarkdown(a).doc
    const db = fromMarkdown(b).doc
    expect(da.eq(db)).toBe(false)
    expect(semanticEq(da, db)).toBe(true)
  })

  it.each([
    ['a\n\n\n\nb\n', 'a\n\nb\n'],
    ['&copy;\n', '©\n'],
    ['\\*\n', '&#42;\n'],
    ['1. a\n2. b\n', '1. a\n1. b\n'],
  ])('%j and %j differ only in source, not in the document', (a, b) => {
    expect(fromMarkdown(a).doc.eq(fromMarkdown(b).doc)).toBe(true)
  })

  it('distinguishes real differences', () => {
    const ne = (a: string, b: string) => expect(semanticEq(fromMarkdown(a).doc, fromMarkdown(b).doc)).toBe(false)
    ne('*a*\n', '**a**\n')
    ne('- a\n- b\n', '- a\n\n- b\n')
    ne('1. a\n', '2. a\n')
    ne('a\nb\n', 'a  \nb\n')
    ne('```js\nx\n```\n', '```\nx\n```\n')
  })
})
