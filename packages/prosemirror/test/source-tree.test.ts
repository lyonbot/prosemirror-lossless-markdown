import { describe, expect, it } from 'vitest'
import { fromMarkdown } from '../src/index.ts'
import type { BlockSource } from '../src/entries/source-map.ts'

const tree = (src: string): BlockSource => fromMarkdown(src).tree
const only = (src: string): BlockSource => tree(src).children[0]!
const segs = (b: BlockSource) => b.inline!.segments

describe('SourceTree: block ranges', () => {
  it('root spans the whole source', () => {
    expect(tree('a\n\n')).toMatchObject({ from: 0, to: 3, contentFrom: 0, contentTo: 3 })
  })

  it('siblings exclude blank lines between them', () => {
    const t = tree('a\n\n\nb\n')
    expect(t.children.map((c) => [c.from, c.to])).toEqual([
      [0, 1],
      [4, 5],
    ])
  })

  it('containers record their content start and children', () => {
    const q = only('> a\n> b\n')
    expect(q).toMatchObject({ from: 0, to: 7, contentFrom: 2, contentTo: 7, inline: null })
    expect(q.children[0]).toMatchObject({ from: 2, to: 7, contentFrom: 2, contentTo: 7 })
  })

  it('list items: range starts at the marker, content after it', () => {
    const l = only('- a\n-   b\n')
    expect(l).toMatchObject({ from: 0, to: 9 })
    expect(l.children.map((c) => [c.from, c.to, c.contentFrom, c.contentTo])).toEqual([
      [0, 3, 2, 3],
      [4, 9, 8, 9],
    ])
  })

  it('placeholder paragraphs have an empty range at the content start', () => {
    const item = only('-\n').children[0]!
    expect(item.children[0]).toMatchObject({ from: 1, to: 1, contentFrom: 1, contentTo: 1 })
    expect(tree('').children[0]).toMatchObject({ from: 0, to: 0 })
  })

  it('heading content excludes markers', () => {
    expect(only('#  a  ##\n')).toMatchObject({ from: 0, to: 8, contentFrom: 3, contentTo: 4 })
    expect(only('a\n==\n')).toMatchObject({ from: 0, to: 4, contentFrom: 0, contentTo: 1 })
    expect(only('#\n')).toMatchObject({ from: 0, to: 1, contentFrom: 1, contentTo: 1 })
  })

  it('a setext heading after a definition does not overlap it', () => {
    expect(tree('[a]: /u\nHead\n===\n').children.map((c) => [c.from, c.to])).toEqual([
      [0, 7],
      [8, 16],
    ])
  })

  it('fenced code content is the lines between the fences', () => {
    const c = only('> ```\n> x\n>  y\n> ```\n')
    const code = c.children[0]!
    expect(code).toMatchObject({ from: 2, to: 20, contentFrom: 8, contentTo: 14 })
    expect(segs(code)).toEqual([
      { kind: 'literal', from: 8, to: 9, pos: 0, size: 1 },
      { kind: 'unit', unit: 'lineEnding', text: '\n', from: 9, to: 12, pos: 1, size: 1 },
      { kind: 'literal', from: 12, to: 14, pos: 2, size: 2 },
    ])
    expect(only('```\n```\n')).toMatchObject({ contentFrom: 3, contentTo: 3 })
    expect(only('```\n\n```\n')).toMatchObject({ contentFrom: 3, contentTo: 3 })
  })

  it('an unclosed fence at the end excludes the trailing line ending, as do its containers', () => {
    const t = tree('- ~~~\r\n* ')
    expect(t.children[0]).toMatchObject({ from: 0, to: 5 })
    expect(t.children[0]!.children[0]).toMatchObject({ from: 0, to: 5 })
    expect(t.children[0]!.children[0]!.children[0]).toMatchObject({ from: 2, to: 5, contentFrom: 5, contentTo: 5 })
    expect(only('```\nfoo\n\n\n')).toMatchObject({ from: 0, to: 9, contentFrom: 4, contentTo: 9 })
  })

  it('a list item ending in an unclosed fence stops before the next item', () => {
    // mdast reports the first item as [0, 9), overlapping the second item's marker
    expect(only('1. ~~~\n1. ').children.map((c) => [c.from, c.to])).toEqual([
      [0, 6],
      [7, 9],
    ])
  })

  it('a blank first code line keeps its container prefix out of the line ending after it', () => {
    // `> ```\n>\n> a`: the first content line is the blank `>` line at offset 6
    const code = only('> ```\n>\n> a\n> ```\n').children[0]!
    expect(code).toMatchObject({ contentFrom: 7, contentTo: 11 })
    expect(segs(code)).toEqual([
      { kind: 'unit', unit: 'lineEnding', text: '\n', from: 7, to: 10, pos: 0, size: 1 },
      { kind: 'literal', from: 10, to: 11, pos: 1, size: 1 },
    ])
  })

  it('indented code maps partially consumed tabs as units', () => {
    const code = only('>\t\tfoo\n').children[0]!
    expect(segs(code)).toEqual([
      { kind: 'unit', unit: 'tab', text: '  ', from: 2, to: 3, pos: 0, size: 2 },
      { kind: 'literal', from: 3, to: 6, pos: 2, size: 3 },
    ])
  })
})

describe('SourceTree: inline segments', () => {
  it('escapes and character references are atomic units', () => {
    expect(segs(only('a\\*&copy;'))).toEqual([
      { kind: 'literal', from: 0, to: 1, pos: 0, size: 1 },
      { kind: 'unit', unit: 'escape', text: '*', from: 1, to: 3, pos: 1, size: 1 },
      { kind: 'unit', unit: 'charref', text: '©', from: 3, to: 9, pos: 2, size: 1 },
    ])
  })

  it('soft breaks span trailing whitespace, line ending and the next line prefix', () => {
    expect(segs(only('> a \n>  b').children[0]!)).toEqual([
      { kind: 'literal', from: 2, to: 3, pos: 0, size: 1 },
      { kind: 'break', from: 3, to: 8, pos: 1, size: 1 },
      { kind: 'literal', from: 8, to: 9, pos: 2, size: 1 },
    ])
  })

  it('hard breaks include their marker', () => {
    expect(segs(only('a  \n  b'))).toEqual([
      { kind: 'literal', from: 0, to: 1, pos: 0, size: 1 },
      { kind: 'break', from: 1, to: 6, pos: 1, size: 1 },
      { kind: 'literal', from: 6, to: 7, pos: 2, size: 1 },
    ])
  })

  it('mark delimiters are zero-size segments recorded on mark spans', () => {
    const b = only('x *a*')
    expect(segs(b)).toEqual([
      { kind: 'literal', from: 0, to: 2, pos: 0, size: 2 },
      { kind: 'delimiter', from: 2, to: 3, pos: 2, size: 0 },
      { kind: 'literal', from: 3, to: 4, pos: 2, size: 1 },
      { kind: 'delimiter', from: 4, to: 5, pos: 3, size: 0 },
    ])
    expect(b.inline!.marks).toEqual([{ mark: 'em', posFrom: 2, posTo: 3, open: { from: 2, to: 3 }, close: { from: 4, to: 5 } }])
  })

  it('links record brackets and destination as delimiters', () => {
    expect(only('[a](/u "t")').inline!.marks).toEqual([{ mark: 'link', posFrom: 0, posTo: 1, open: { from: 0, to: 1 }, close: { from: 2, to: 11 } }])
    expect(only('<http://a>').inline!.marks).toEqual([{ mark: 'link', posFrom: 0, posTo: 8, open: { from: 0, to: 1 }, close: { from: 9, to: 10 } }])
  })

  it('code spans: fences are delimiters, padding is trivia', () => {
    const b = only('`` a ``')
    expect(segs(b)).toEqual([
      { kind: 'delimiter', from: 0, to: 2, pos: 0, size: 0 },
      { kind: 'trivia', from: 2, to: 3, pos: 0, size: 0 },
      { kind: 'literal', from: 3, to: 4, pos: 0, size: 1 },
      { kind: 'trivia', from: 4, to: 5, pos: 1, size: 0 },
      { kind: 'delimiter', from: 5, to: 7, pos: 1, size: 0 },
    ])
    expect(b.inline!.marks).toEqual([{ mark: 'code', posFrom: 0, posTo: 1, open: { from: 0, to: 2 }, close: { from: 5, to: 7 } }])
  })

  it('a container prefix that consumes part of a tab leaves the rest as a tab unit inside code spans', () => {
    // `>\t`: the blockquote takes one column of the tab; the remaining two are code span content
    expect(segs(only('> `a\n>\t b`').children[0]!)).toEqual([
      { kind: 'delimiter', from: 2, to: 3, pos: 0, size: 0 },
      { kind: 'literal', from: 3, to: 4, pos: 0, size: 1 },
      { kind: 'unit', unit: 'lineEnding', text: ' ', from: 4, to: 6, pos: 1, size: 1 },
      { kind: 'unit', unit: 'tab', text: '  ', from: 6, to: 7, pos: 2, size: 2 },
      { kind: 'literal', from: 7, to: 9, pos: 4, size: 2 },
      { kind: 'delimiter', from: 9, to: 10, pos: 6, size: 0 },
    ])
  })

  it('images and inline html are size-1 atoms', () => {
    expect(segs(only('![a](b)<br>'))).toEqual([
      { kind: 'atom', from: 0, to: 7, pos: 0, size: 1 },
      { kind: 'atom', from: 7, to: 11, pos: 1, size: 1 },
    ])
  })

  it('reports no fallbacks for ordinary input', () => {
    expect(fromMarkdown('a *b* `c` [d](e)\n').diagnostics).toEqual([])
  })
})
