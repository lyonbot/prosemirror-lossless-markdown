import { describe } from 'vitest'
import { commonmarkMarkdown } from '../src/index.ts'
import { gfmMarkdown } from './gfm-instance.ts'
import { COMMONMARK_FRAGMENTS, fuzzSuite } from './suites/fuzz-suite.ts'

/** GFM syntax pieces: table rows and delimiters, escaped pipes, strikethrough, task checks, literals, footnotes, `<br>`. */
const GFM_FRAGMENTS = [
  ...COMMONMARK_FRAGMENTS,
  '|', ' | ', '| a |', '|-|', '-|-', '| --- |', ':-:', '--:', '\\|', '`a|b`', '`a\\|b`', '~', '~~', '[ ] ', '[x] ', '- [ ] ',
  'www.a.b', 'http://a.b/c', 'x@y.z', '[^a]', '[^a]: ', '<br>', '<br/>', '<BR />',
]

describe('fuzz: invariants hold for random Markdown', () => {
  describe('commonmark', () => fuzzSuite(commonmarkMarkdown, COMMONMARK_FRAGMENTS))
  describe('gfm', () => fuzzSuite(gfmMarkdown, GFM_FRAGMENTS))
})
