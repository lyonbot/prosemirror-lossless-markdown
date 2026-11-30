import fc from 'fast-check'
import { expect, it } from 'vitest'
import type { Markdown } from '../../src/index.ts'
import { checkMapping, checkSegments, checkText, checkTree } from '../invariants.ts'

/** Fragments chosen to collide: container markers, delimiters, escapes, references, line endings, tabs. */
export const COMMONMARK_FRAGMENTS = [
  'a', 'b', ' ', '  ', '\t', '\n', '\r\n', '\n\n', '> ', '>', '- ', '* ', '+ ', '1. ', '2) ', '    ', '#', '# ', '===', '---',
  '```', '~~~', '`', '*', '_', '**', '[', ']', '(', ')', '](/u)', '[r]', '[r]: /u', '!', '<', '>', '<b>', '<!--', '-->',
  '\\', '\\*', '&amp;', '&#35;', '&#x1F600;', '&ngE;', '&#10;', '&#13;', '&#0;', '<http://x>', '"t"', 'é', '😀',
  '\r', '\t\t', '>\t', '<div>', '</div>', '   ', '\n    ', 'a@b.c', '![i](s)', '``', '  \n', '\\\n',
]

/** `FUZZ_RUNS=50000 pnpm vitest run packages/prosemirror/test/fuzz.test.ts` for a deeper search. */
const RUNS = Number(process.env.FUZZ_RUNS ?? 3000)

/** Random Markdown assembled from `fragments` converts, tiles, decodes and maps under `md`, without diagnostics. */
export function fuzzSuite(md: Markdown, fragments: readonly string[]): void {
  const markdown = fc.array(fc.constantFrom(...fragments), { maxLength: 60 }).map((parts) => parts.join(''))
  it('converts, tiles, decodes, maps', () => {
    fc.assert(
      fc.property(markdown, (src) => {
        const bound = md.fromMarkdown(src)
        bound.doc.check()
        checkTree(bound)
        checkSegments(bound)
        checkText(bound, md)
        checkMapping(bound)
        expect(md.semanticEq(bound.doc, md.fromMarkdown(src).doc)).toBe(true)
        expect(bound.diagnostics).toEqual([])
      }),
      { numRuns: RUNS },
    )
  }, Math.max(120_000, RUNS * 20))
}
