import { allSamples } from '@lyonbot/markdown-corpus'
import { describe } from 'vitest'
import { commonmarkMarkdown } from '../src/index.ts'
import { GFM_OPS } from './gfm-ops.ts'
import { gfmMarkdown } from './gfm-instance.ts'
import { randomEditSuite } from './suites/random-edit-suite.ts'

describe('random edits', () => {
  describe('commonmark', () => randomEditSuite(commonmarkMarkdown, allSamples, {}, 'commonmark'))
  describe('gfm', () => randomEditSuite(gfmMarkdown, allSamples, GFM_OPS, 'gfm'))
  // Few samples hold GFM constructs; this run edits only those.
  describe('gfm fixtures', () => randomEditSuite(gfmMarkdown, allSamples.filter((s) => s.name.includes('gfm')), GFM_OPS, 'gfm fixtures'))
})
