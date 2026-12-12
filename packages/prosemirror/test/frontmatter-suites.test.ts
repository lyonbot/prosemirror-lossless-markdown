import { allSamples } from '@lyonbot/markdown-corpus'
import { describe } from 'vitest'
import { createMarkdown } from '../src/index.ts'
import { frontmatter, jsonFrontmatter } from '../src/entries/frontmatter.ts'
import { gfm } from '../src/entries/gfm.ts'
import { COMMONMARK_FRAGMENTS, fuzzSuite } from './suites/fuzz-suite.ts'
import { corpusSuite } from './suites/corpus-suite.ts'
import { randomEditSuite } from './suites/random-edit-suite.ts'

const md = createMarkdown({ extensions: [gfm(), frontmatter({ formats: ['yaml', 'toml', jsonFrontmatter] })] })

const heads = ['---\ntitle: A\n---\n', '+++\na = 1\n+++\n\n', ';;;\n{"a":1}\n;;;\n', '---\r\na: 1\r\n---\r\n', '---\n---\n']
const samples = allSamples.slice(0, 40).map((s, i) => ({ name: `fm ${s.name}`, markdown: heads[i % heads.length]! + s.markdown }))

describe('frontmatter instance', () => {
  describe('corpus', () => corpusSuite(md, samples, {}))
  describe('fuzz', () => fuzzSuite(md, [...COMMONMARK_FRAGMENTS, '---\n', '+++\n', ';;;\n', '---', 'a: b\n', '...\n']))
  describe('random edits', () => randomEditSuite(md, samples, {}, 'frontmatter'))
})
