import { allSamples, commonmarkExamples } from '@lyonbot/markdown-corpus'
import { describe, expect, it } from 'vitest'
import { commonmarkMarkdown, fromMarkdown, semanticEq } from '../src/index.ts'
import { gfmMarkdown } from './gfm-instance.ts'
import { corpusSuite } from './suites/corpus-suite.ts'

describe('commonmark', () => {
  corpusSuite(commonmarkMarkdown, allSamples, {})

  it('opaque fallbacks never occur in CommonMark spec examples', () => {
    for (const { markdown } of commonmarkExamples) expect(fromMarkdown(markdown).diagnostics).toEqual([])
  })
})

describe('gfm', () => corpusSuite(gfmMarkdown, allSamples, {}))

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
