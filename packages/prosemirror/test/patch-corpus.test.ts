import { allSamples } from '@lyonbot/markdown-corpus'
import { describe } from 'vitest'
import { commonmarkMarkdown } from '../src/index.ts'
import { gfmMarkdown } from './gfm-instance.ts'
import { type InteriorEscalation, localitySuite } from './suites/locality-suite.ts'

const ACTIVATES = 'the letter makes literal `*`/`_` characters around it emphasis delimiters'
const SPLITS_RUN = 'the letter splits a backtick run inside a code span, so the span needs a different fence'

/** The code span alone is reprinted. */
const inline = (reason: string): InteriorEscalation => ({ reason, escalation: 'inline' })
/** The change in how surrounding literal text parses makes the whole text block be reprinted. */
const textblock = (reason: string): InteriorEscalation => ({ reason, escalation: 'textblock' })

/** CommonMark interior sites where typing `x` cannot be a one-character insertion, by `sample name @ pos`. */
export const COMMONMARK_INTERIOR_ESCALATIONS: Record<string, InteriorEscalation> = {
  'commonmark #330 (Code spans) @ 2': inline(SPLITS_RUN),
  'commonmark #331 (Code spans) @ 3': inline(SPLITS_RUN),
  'commonmark #334 (Code spans) @ 4': inline('the letter makes an all-space code span lose its padding'),
  'commonmark #340 (Code spans) @ 6': inline(SPLITS_RUN),
  'commonmark #46 (Thematic breaks) @ 5': textblock(ACTIVATES),
  'commonmark #46 (Thematic breaks) @ 8': textblock(ACTIVATES),
  'commonmark #49 (Thematic breaks) @ 6': textblock(ACTIVATES),
  'commonmark #384 (Emphasis and strong emphasis) @ 2': textblock(ACTIVATES),
  'commonmark #392 (Emphasis and strong emphasis) @ 5': textblock(ACTIVATES),
  'commonmark #412 (Emphasis and strong emphasis) @ 5': textblock(ACTIVATES),
  'commonmark #445 (Emphasis and strong emphasis) @ 2': textblock(ACTIVATES),
  'commonmark #447 (Emphasis and strong emphasis) @ 5': textblock(ACTIVATES),
  'commonmark #457 (Emphasis and strong emphasis) @ 2': textblock(ACTIVATES),
  'commonmark #459 (Emphasis and strong emphasis) @ 5': textblock(ACTIVATES),
  'commonmark #476 (Emphasis and strong emphasis) @ 2': textblock(ACTIVATES),
  'commonmark #477 (Emphasis and strong emphasis) @ 2': textblock(ACTIVATES),
  'commonmark #480 (Emphasis and strong emphasis) @ 2': textblock(ACTIVATES),
  'commonmark #494 (Links) @ 5': textblock('the letter completes the destination `(x<b)`, turning literal text into a link'),
  'commonmark #494 (Links) @ 14': textblock('the letter completes the destination `(x<b)`, turning literal text into a link'),
  'commonmark #607 (Autolinks) @ 2': textblock('the letter turns literal `<>` into the inline HTML tag `<x>`'),
}

describe('commonmark', () => localitySuite(commonmarkMarkdown, allSamples, COMMONMARK_INTERIOR_ESCALATIONS, 'commonmark'))

/** GFM interior sites where typing `x` cannot be a one-character insertion, by `sample name @ pos`. */
const GFM_INTERIOR_ESCALATIONS: Record<string, InteriorEscalation> = {
  ...COMMONMARK_INTERIOR_ESCALATIONS,
}

describe('gfm', () => localitySuite(gfmMarkdown, allSamples, GFM_INTERIOR_ESCALATIONS, 'gfm'))
