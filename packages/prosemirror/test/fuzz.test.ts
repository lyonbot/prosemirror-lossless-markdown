import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { fromMarkdown, semanticEq } from '../src/index.ts'
import { checkMapping, checkSegments, checkText, checkTree } from './invariants.ts'

/** Fragments chosen to collide: container markers, delimiters, escapes, references, line endings, tabs. */
const FRAGMENTS = [
  'a', 'b', ' ', '  ', '\t', '\n', '\r\n', '\n\n', '> ', '>', '- ', '* ', '+ ', '1. ', '2) ', '    ', '#', '# ', '===', '---',
  '```', '~~~', '`', '*', '_', '**', '[', ']', '(', ')', '](/u)', '[r]', '[r]: /u', '!', '<', '>', '<b>', '<!--', '-->',
  '\\', '\\*', '&amp;', '&#35;', '&#x1F600;', '&ngE;', '&#10;', '&#13;', '&#0;', '<http://x>', '"t"', 'é', '😀',
  '\r', '\t\t', '>\t', '<div>', '</div>', '   ', '\n    ', 'a@b.c', '![i](s)', '``', '  \n', '\\\n',
]

/** `FUZZ_RUNS=50000 pnpm vitest run packages/prosemirror/test/fuzz.test.ts` for a deeper search. */
const RUNS = Number(process.env.FUZZ_RUNS ?? 3000)

const markdown = fc.array(fc.constantFrom(...FRAGMENTS), { maxLength: 60 }).map((parts) => parts.join(''))

describe('fuzz: invariants hold for random Markdown', () => {
  it('converts, tiles, decodes, maps', () => {
    fc.assert(
      fc.property(markdown, (src) => {
        const bound = fromMarkdown(src)
        bound.doc.check()
        checkTree(bound)
        checkSegments(bound)
        checkText(bound)
        checkMapping(bound)
        expect(semanticEq(bound.doc, fromMarkdown(src).doc)).toBe(true)
        expect(bound.diagnostics).toEqual([])
      }),
      { numRuns: RUNS },
    )
  }, RUNS * 5)
})
