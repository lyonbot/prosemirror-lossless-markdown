import { allSamples } from '@lyonbot/markdown-corpus'
import { describe } from 'vitest'
import { commonmarkMarkdown } from '../src/index.ts'
import { gfmMarkdown } from './gfm-instance.ts'
import { printSuite } from './suites/print-suite.ts'

describe('commonmark', () => printSuite(commonmarkMarkdown, allSamples, {}))
describe('gfm', () => printSuite(gfmMarkdown, allSamples, {}))
