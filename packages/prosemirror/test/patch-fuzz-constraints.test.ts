import { allSamples } from '@lyonbot/markdown-corpus'
import { describe } from 'vitest'
import { commonmarkMarkdown } from '../src/index.ts'
import { GFM_OPS } from './gfm-ops.ts'
import { gfmMarkdown } from './gfm-instance.ts'
import { randomEditSuite } from './suites/random-edit-suite.ts'

// The random edits of `patch-fuzz.test.ts`, dispatched to an editor running `markdownConstraints`.
describe('random edits with markdownConstraints', () => {
  describe('commonmark', () => randomEditSuite(commonmarkMarkdown, allSamples, {}, 'commonmark + constraints', { constraints: true }))
  describe('gfm', () => randomEditSuite(gfmMarkdown, allSamples, GFM_OPS, 'gfm + constraints', { constraints: true }))
  describe('gfm fixtures', () => randomEditSuite(gfmMarkdown, allSamples.filter((s) => s.name.includes('gfm')), GFM_OPS, 'gfm fixtures + constraints', { constraints: true }))
})
