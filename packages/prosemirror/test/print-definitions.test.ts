import fc from 'fast-check'
import type { Node } from 'prosemirror-model'
import { describe, expect, it } from 'vitest'
import { commonmark } from '../src/commonmark.ts'
import { type Config, resolveConfig } from '../src/config.ts'
import { gfm } from '../src/entries/gfm.ts'
import { parseMarkdown } from '../src/from-markdown.ts'
import { definitionLines, parseWithDefinitions } from '../src/print-block.ts'
import { type PrintContext, createPrintContext } from '../src/print-context.ts'

// `parseWithDefinitions` appends only the definitions a snippet could
// reference. Whatever a check reads from the result (the non-definition
// blocks, the first block) must equal the parse with every definition.

const configs = [
  { name: 'commonmark', config: resolveConfig([commonmark]) },
  { name: 'gfm', config: resolveConfig([commonmark, gfm()]) },
]

function printContext(config: Config, definitions: string): PrintContext {
  const parse = (source: string) => parseMarkdown(source, config)
  return createPrintContext(parse(definitions).doc, config.printers, parse, config.textEscapes, { escape: 'minimal', markers: 'hint' })
}

function view(doc: Node) {
  const blocks: unknown[] = []
  doc.forEach((c) => {
    if (c.type.name !== 'definition') blocks.push(c.toJSON())
  })
  return { first: doc.firstChild?.toJSON() ?? null, blocks }
}

function expectSameAsFull(ctx: PrintContext, head: string, tail = '\n'): void {
  const full = ctx.parse(`${head}\n\n${definitionLines(ctx).all}${tail}`)
  expect(view(parseWithDefinitions(ctx, head, tail).doc)).toEqual(view(full.doc))
}

const DEFINITIONS = [
  '[Foo]: /foo',
  '[foo bar]: /foo-bar "Title"',
  '[Straße]: /strasse',
  '[ΑΣ]: /sigma',
  '[Ⅷ]: /eight',
  '[İstanbul]: /istanbul',
  '[x\\]y]: /escaped',
  '[a\u0000b]: /nul',
  '[c`d]: /tick',
  '[ab]: /ab',
  '[b]: /b',
].join('\n')

const SNIPPETS = [
  'no brackets here',
  '[foo]',
  '[FOO] and [Foo Bar]',
  '[foo\nbar]',
  '> [foo\n> bar]',
  '>[foo\n>bar]',
  '- [foo\n  bar]',
  '1. [foo\n   bar]',
  '[x\\]y]',
  '[STRASSE] [straße]',
  '[ας] [σς] [ΑΣ]',
  '[ⅷ]',
  '[i̇stanbul]',
  '[a\u0000b] [a�b]',
  '[c`d]',
  '[foo`]`bar]',
  '[\tfoo\t]',
  '[ foo ]',
  '<!-- unclosed comment',
  '```\nunclosed fence',
  '<script>\nunclosed [foo]',
  '| [b] |\n| --- |',
  '[^b]',
  '![ab]',
  '[a][b]',
]

describe.each(configs)('parseWithDefinitions ($name)', ({ config }) => {
  const ctx = printContext(config, DEFINITIONS)

  it.each(SNIPPETS)('matches the parse with all definitions: %j', (head) => {
    expectSameAsFull(ctx, head)
    expectSameAsFull(ctx, head, '')
  })

  it('falls back to every definition when they do not all print as definitions', () => {
    // 600 × "ß" is a valid label, but its normalised form ("ss" × 600) is over the 999 character limit.
    const broken = printContext(config, `[a]: /a\n[${'ß'.repeat(600)}]: /long\n[b]: /b\n[c]: /c`)
    for (const head of ['[c]', 'text', '[a] [b]']) expectSameAsFull(broken, head)
  })

  it('matches on random snippets and labels', () => {
    const word = fc.constantFrom('foo', 'Foo', 'FOO', 'bar', 'ß', 'SS', 'ς', 'Σ', 'x', '\\]', '`', '*', '<b>')
    const label = fc.array(word, { minLength: 1, maxLength: 3 }).map((ws) => ws.join(' '))
    const piece = fc.oneof(word, fc.constantFrom('[', ']', ' ', '\n', '\n> ', '\n- ', '\n\n', '![', '][', '\\', '`', '<!--', '```'))
    fc.assert(
      fc.property(fc.uniqueArray(label, { minLength: 2, maxLength: 5 }), fc.array(piece, { maxLength: 16 }), (labels, pieces) => {
        const defs = labels.map((l, i) => `[${l}]: /d${i}`).join('\n')
        const c = printContext(config, defs)
        expectSameAsFull(c, pieces.join(''))
      }),
      { numRuns: 300 },
    )
  })
})
