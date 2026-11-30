import type { Node } from 'prosemirror-model'
import { EditorState, type Transaction } from 'prosemirror-state'
import { describe, expect, it } from 'vitest'
import { type Bound, type Escalation, commonmarkMarkdown as md } from '../src/index.ts'
import { checkBound, edit, posOf } from './edit-helpers.ts'

function expectEdit(src: string | Bound, f: (tr: Transaction) => void, out: string, escalation: Escalation = 'inline') {
  const { doc, res } = edit(src, f)
  expect(res.markdown).toBe(out)
  expect(res.faithful).toBe(true)
  expect(res.escalation).toBe(escalation)
  checkBound(res, doc)
  return res
}

/** Split the text block at `pos` (`depth` levels), serialise, join it back, serialise against the rebound result. */
function splitJoin(src: string, pos: (doc: Node) => number, depth = 1): { split: string; joined: string } {
  const base = md.fromMarkdown(src)
  const at = pos(base.doc)
  const tr = EditorState.create({ doc: base.doc }).tr.split(at, depth)
  const first = md.toMarkdown(tr.doc, base)
  expect(first.faithful).toBe(true)
  checkBound(first, tr.doc)
  const back = EditorState.create({ doc: first.bound.doc }).tr.join(at + depth, depth)
  const second = md.toMarkdown(back.doc, first.bound)
  expect(second.faithful).toBe(true)
  checkBound(second, back.doc)
  return { split: first.markdown, joined: second.markdown }
}

/** Split at `pos`, dropping the space before it (as `markdownConstraints` does). */
function splitDroppingSpace(tr: Transaction, pos: number, depth: number): void {
  tr.split(pos, depth).delete(pos - 1, pos)
}

describe('splitting a text block reuses the source of its tail', () => {
  it('a split paragraph keeps irregular prefixes and lazy lines of its tail', () => {
    expectEdit('> Three blank\nlines\n', (tr) => tr.split(posOf(tr.doc, 'ee')), '> Thr\n>\n> ee blank\nlines\n')
  })

  it('a split list item keeps the continuation indentation of its tail', () => {
    expectEdit('+ plus item\n    indented continuation\n', (tr) => splitDroppingSpace(tr, posOf(tr.doc, ' item') + 1, 2), '+ plus\n+ item\n    indented continuation\n')
  })

  it('whitespace at the split becomes an entity only where it now meets a line edge', () => {
    expectEdit('+ plus item\n    indented continuation\n', (tr) => tr.split(posOf(tr.doc, ' item'), 2), '+ plus\n+ &#32;item\n    indented continuation\n')
    expectEdit('Three blank lines\n', (tr) => tr.split(posOf(tr.doc, 'blank')), 'Three&#32;\n\nblank lines\n')
  })

  it('a split item keeps the later blocks of the item with their bytes', () => {
    expectEdit('* a b\n  &copy;\n\n  * c\n', (tr) => splitDroppingSpace(tr, posOf(tr.doc, 'b'), 2), '* a\n\n* b\n  &copy;\n\n  * c\n')
    expectEdit('* a b\n  &copy;\n* d\n', (tr) => splitDroppingSpace(tr, posOf(tr.doc, 'b'), 2), '* a\n* b\n  &copy;\n* d\n')
  })

  it('splitting next to emphasis keeps the delimiters', () => {
    expectEdit('a *b*c\n', (tr) => tr.split(posOf(tr.doc, 'c')), 'a *b*\n\nc\n')
  })
})

describe('joining text blocks reuses the source of both', () => {
  it('joining paragraphs removes only the gap between their contents', () => {
    expectEdit('> a &copy;\n>\n> b\nlazy\n', (tr) => tr.join(posOf(tr.doc, 'b') - 1), '> a &copy;b\nlazy\n')
  })

  it('joining into a heading keeps its marker and drops the paragraph gap', () => {
    expectEdit('# a\n\nb _c_\n', (tr) => tr.join(posOf(tr.doc, 'b') - 1), '# ab _c_\n')
  })

  it('a whitespace entity that is no longer at a line edge is written as plain whitespace', () => {
    expectEdit('hello&#32;\n', (tr) => tr.insertText('w', tr.doc.content.size - 1), 'hello w\n')
    expectEdit('&#32;hello\n', (tr) => tr.insertText('x', 1), 'x hello\n')
    expectEdit('a&#32;\n\nb\n', (tr) => tr.join(posOf(tr.doc, 'b') - 1), 'a b\n')
  })
})

describe('split then join restores the source', () => {
  it.each([
    ['Three blank lines\n', 'ee', 1],
    ['> Three blank\nlines\n', 'ee', 1],
    ['> - nested item\n>   second line\n', 'em', 2],
    ['x *b* &copy; `c` word\\*s\nnext\n', 'ord', 1],
  ])('%j at %j, depth %i', (src, needle, depth) => {
    const { joined } = splitJoin(src, (doc) => posOf(doc, needle) + 1, depth)
    expect(joined).toBe(src)
  })

  it('splitting and joining a list item restores it', () => {
    const src = '+ plus item\n    indented continuation\n'
    const { split, joined } = splitJoin(src, (doc) => posOf(doc, 'us'), 2)
    expect(split).toBe('+ pl\n+ us item\n    indented continuation\n')
    expect(joined).toBe(src)
  })
})

describe('changing list tightness patches the separators between items', () => {
  const setTight = (tight: boolean) => (tr: Transaction) => tr.setNodeMarkup(0, undefined, { ...tr.doc.child(0).attrs, tight })

  it('loosening inserts a blank line between adjacent items', () => {
    expectEdit('- a &copy;\n- b\n  - c\n- d\n', setTight(false), '- a &copy;\n\n- b\n  - c\n\n- d\n')
    expectEdit('> 1. a\n> 2. b\n', (tr) => tr.setNodeMarkup(1, undefined, { ...tr.doc.child(0).child(0).attrs, tight: false }), '> 1. a\n>\n> 2. b\n')
  })

  it('tightening removes the blank lines between items', () => {
    expectEdit('- a &copy;\n\n\n- b\n', setTight(true), '- a &copy;\n- b\n')
  })

  it('a joined item in a list loosened at the same time', () => {
    expectEdit('* seco\n* nd\n* x\n', (tr) => tr.join(posOf(tr.doc, 'nd') - 2).setNodeMarkup(0, undefined, { ...tr.doc.child(0).attrs, tight: false }), '* seco\n\n  nd\n\n* x\n')
  })
})
