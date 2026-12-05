import type { Node } from 'prosemirror-model'
import type { Transaction } from 'prosemirror-state'
import { describe, expect, it } from 'vitest'
import { type Escalation, createMarkdown } from '../src/index.ts'
import { gfm } from '../src/entries/gfm.ts'
import { htmlInlineMark, htmlInlineNode, htmlTagAttributes } from '../src/entries/helpers.ts'
import { checkBound, edit, posOf } from './edit-helpers.ts'
import { checkMapping, checkSegments, checkTree } from './invariants.ts'

const badge = htmlInlineMark({ name: 'badge', match: ['x-badge', 'y-badge'] })
const mention = htmlInlineNode({ name: 'mention', match: 'x-mention' })
const md = createMarkdown({ extensions: [gfm(), mention, badge] })

/** Inline content of the first text block as `[type, text | html | value, ...mark descriptions]`; badge marks show their `open`. */
function inline(src: string): string[][] {
  const b = md.fromMarkdown(src)
  checkTree(b)
  checkSegments(b)
  checkMapping(b)
  let block: Node | undefined
  b.doc.descendants((n) => {
    if (!block && n.isTextblock) block = n
    return !block
  })
  const out: string[][] = []
  block!.forEach((n) =>
    out.push([n.type.name, n.isText ? n.text! : String(n.attrs.html ?? n.attrs.value ?? ''), ...n.marks.map((m) => (m.type.name === 'badge' ? `badge${m.attrs.open}` : m.type.name))]),
  )
  return out
}

function expectEdit(src: string, f: (tr: Transaction) => void, out: string, escalation: Escalation = 'inline') {
  const { doc, res } = edit(src, f, md)
  expect(res.markdown).toBe(out)
  expect(res.faithful).toBe(true)
  expect(res.escalation).toBe(escalation)
  checkBound(res, doc, { md })
  return res
}

const roundTrip = (src: string) => {
  const b = md.fromMarkdown(src)
  expect(md.toMarkdown(md.schema.nodeFromJSON(b.doc.toJSON()), b).markdown).toBe(src)
  expect(md.toMarkdown(md.schema.nodeFromJSON(b.doc.toJSON())).faithful).toBe(true)
}

/** Range `[from, to)` of the first run carrying a badge mark. */
function badgeRange(doc: Node): { from: number; to: number; mark: ReturnType<Node['marks']['find']> } {
  let from = -1
  let to = -1
  let mark: Node['marks'][number] | undefined
  doc.descendants((n, pos) => {
    const m = n.marks.find((x) => x.type.name === 'badge')
    if (m && (from < 0 || (pos === to && m.eq(mark!)))) {
      if (from < 0) from = pos
      mark = m
      to = pos + n.nodeSize
    }
    return true
  })
  if (from < 0) throw new Error('no badge')
  return { from, to, mark }
}

/** An edit replacing the badge mark's attrs over its run. */
const setOpen = (open: string) => (tr: Transaction) => {
  const { from, to, mark } = badgeRange(tr.doc)
  tr.addMark(from, to, md.schema.marks.badge!.create({ ...mark!.attrs, open }))
}

describe('htmlInlineMark', () => {
  it('a paired element becomes a mark over its content, open tag kept as written', () => {
    expect(inline('a <x-badge tone="green">stable</x-badge> b')).toEqual([
      ['text', 'a '],
      ['text', 'stable', 'badge<x-badge tone="green">'],
      ['text', ' b'],
    ])
    const b = md.fromMarkdown('<X-Badge>a</x-BADGE >')
    const mark = b.doc.firstChild!.firstChild!.marks[0]!
    expect(mark.attrs).toEqual({ open: '<X-Badge>', close: '</x-BADGE >' })
    expect(htmlTagAttributes('<x-badge tone="green">')).toEqual({ tone: 'green' })
  })

  it('nested marks inside and marks around the element', () => {
    expect(inline('<x-badge>a **b** <x-mention/></x-badge>')).toEqual([
      ['text', 'a ', 'badge<x-badge>'],
      ['text', 'b', 'strong', 'badge<x-badge>'],
      ['text', ' ', 'badge<x-badge>'],
      ['mention', '<x-mention/>', 'badge<x-badge>'],
    ])
    expect(inline('**a <x-badge>b</x-badge>**')).toEqual([
      ['text', 'a ', 'strong'],
      ['text', 'b', 'strong', 'badge<x-badge>'],
    ])
  })

  it('works in list items, blockquotes and table cells; content may span lines', () => {
    expect(inline('- a <x-badge>b</x-badge>\n')).toEqual([
      ['text', 'a '],
      ['text', 'b', 'badge<x-badge>'],
    ])
    expect(inline('> a <x-badge>b\n> c</x-badge>\n')).toEqual([
      ['text', 'a '],
      ['text', 'b', 'badge<x-badge>'],
      ['soft_break', '', 'badge<x-badge>'],
      ['text', 'c', 'badge<x-badge>'],
    ])
    const t = md.fromMarkdown('| h |\n| - |\n| a <x-badge>b</x-badge> |\n')
    const cell = t.doc.child(0).child(1).child(0)
    expect(cell.child(1).marks.map((m) => m.type.name)).toEqual(['badge'])
  })

  it('unmatched, mismatched, nested-same, split-tag and unknown elements stay html_inline', () => {
    expect(inline('a <x-badge>b').map((n) => n[0])).toEqual(['text', 'html_inline', 'text'])
    expect(inline('a <x-badge>b</y-badge>').map((n) => n[0])).toEqual(['text', 'html_inline', 'text', 'html_inline'])
    expect(inline('**a <x-badge>b** c</x-badge>').map((n) => n[0])).toEqual(['text', 'html_inline', 'text', 'text', 'html_inline'])
    expect(inline('<x-badge\ntone="a">b</x-badge>').map((n) => n[0])).toEqual(['html_inline', 'text', 'html_inline'])
    expect(inline('<x-badge>a <x-badge>b</x-badge> c</x-badge>')).toEqual([
      ['text', 'a ', 'badge<x-badge>'],
      ['html_inline', '<x-badge>', 'badge<x-badge>'],
      ['text', 'b', 'badge<x-badge>'],
      ['html_inline', '</x-badge>', 'badge<x-badge>'],
      ['text', ' c', 'badge<x-badge>'],
    ])
    expect(inline('a <x-other>b</x-other> <x-badge/>').map((n) => n[0])).toEqual(['text', 'html_inline', 'text', 'html_inline', 'text', 'html_inline'])
  })

  it('an empty pair becomes the empty node, with the mark attrs and outer marks', () => {
    const b = md.fromMarkdown('a **<X-Badge tone="x"></x-badge >** c\n')
    checkTree(b)
    checkSegments(b)
    checkMapping(b)
    const node = b.doc.firstChild!.child(1)
    expect(node.type.name).toBe('badge_empty')
    expect(node.type.spec.emptyMark).toBe('badge')
    expect(node.attrs).toEqual({ open: '<X-Badge tone="x">', close: '</x-badge >' })
    expect(node.marks.map((m) => m.type.name)).toEqual(['strong'])
    const s = md.schema
    const fresh = s.node('doc', null, [s.node('paragraph', null, [s.text('a '), s.nodes.badge_empty!.create({ open: '<y-badge tone="x">' })])])
    expect(md.toMarkdown(fresh).markdown).toBe('a <y-badge tone="x"></y-badge>\n')
  })

  it('with empty: false, empty pairs stay html_inline', () => {
    const md2 = createMarkdown({ extensions: [htmlInlineMark({ name: 'badge', match: 'x-badge', empty: false })] })
    expect(md2.schema.nodes.badge_empty).toBeUndefined()
    const types: string[] = []
    md2.fromMarkdown('a <x-badge></x-badge>').doc.firstChild!.forEach((n) => types.push(n.type.name))
    expect(types).toEqual(['text', 'html_inline', 'html_inline'])
  })

  it('an empty <span class="badge"></span> round-trips and typing into it is one insertion', () => {
    const md2 = createMarkdown({ extensions: [gfm(), htmlInlineMark({ name: 'badge', match: 'span' })] })
    const src = 'a <span class="badge"></span> b\n'
    const b = md2.fromMarkdown(src)
    expect(md2.toMarkdown(md2.schema.nodeFromJSON(b.doc.toJSON()), b).markdown).toBe(src)
    expect(md2.toMarkdown(md2.schema.nodeFromJSON(b.doc.toJSON())).markdown).toBe(src)
    const { doc, res } = edit(
      b,
      (tr) => {
        const node = tr.doc.firstChild!.child(1)
        tr.replaceWith(3, 4, md2.schema.text('x', [md2.schema.marks.badge!.create(node.attrs)]))
      },
      md2,
    )
    expect(res.markdown).toBe('a <span class="badge">x</span> b\n')
    expect(res.edits).toEqual([{ from: 22, to: 22, text: 'x' }])
    checkBound(res, doc, { md: md2 })
    // And back: the marked text replaced by the empty node is one deletion.
    const { res: back } = edit(res.bound, (tr) => tr.replaceWith(3, 4, md2.schema.nodes.badge_empty!.create(tr.doc.firstChild!.child(1).marks[0]!.attrs)), md2)
    expect(back.markdown).toBe(src)
    expect(back.edits).toEqual([{ from: 22, to: 23, text: '' }])
  })

  it('coexists with htmlInlineNode for another tag', () => {
    expect(inline('<x-mention>m</x-mention> <y-badge>b</y-badge>')).toEqual([
      ['mention', '<x-mention>m</x-mention>'],
      ['text', ' '],
      ['text', 'b', 'badge<y-badge>'],
    ])
  })

  it('untouched documents round-trip byte for byte', () => {
    for (const src of [
      'Hi <x-mention id="u1" /> and <x-badge tone="green">stable</x-badge>.\n',
      '**a <x-badge>b</x-badge> c** <X-Badge >d</x-BADGE >\n',
      '<x-badge>**a** _b_</x-badge>\n',
      '| h | i |\n| - | - |\n| <x-badge>b</x-badge> | <x-mention/> |\n',
      '- a <x-badge>b\n  c</x-badge>\n  > q <x-badge>c</x-badge>\n',
      '<x-badge>a</x-badge><x-badge>b</x-badge>\n',
      'a <x-badge></x-badge> <x-badge>d\n',
    ])
      roundTrip(src)
  })

  it('typing inside the badge inserts exactly one source character', () => {
    const src = 'a <x-badge tone="green">stable</x-badge> b\n'
    const res = expectEdit(src, (tr) => tr.insertText('Z', posOf(tr.doc, 'able')), 'a <x-badge tone="green">stZable</x-badge> b\n')
    expect(res.edits).toEqual([{ from: 26, to: 26, text: 'Z' }])
  })

  it('deleting and replacing badge text', () => {
    const src = 'a <x-badge>stable</x-badge> b\n'
    expectEdit(src, (tr) => tr.delete(posOf(tr.doc, 'able'), posOf(tr.doc, 'able') + 4), 'a <x-badge>st</x-badge> b\n')
    expectEdit(src, (tr) => tr.insertText('X', posOf(tr.doc, 'tab'), posOf(tr.doc, 'tab') + 3), 'a <x-badge>sXle</x-badge> b\n')
  })

  it('replacing text up to the badge end drops the mark from the new text, as for links (marksAcross skips non-inclusive marks)', () => {
    const src = 'a <x-badge>stable</x-badge> b\n'
    expectEdit(src, (tr) => tr.insertText('ar', posOf(tr.doc, 'able'), posOf(tr.doc, 'able') + 4), 'a <x-badge>st</x-badge>ar b\n')
    expectEdit(src, (tr) => tr.insertText('beta', posOf(tr.doc, 'stable'), posOf(tr.doc, 'stable') + 6), 'a beta b\n')
  })

  it('text typed at either edge lands outside the badge (inclusive: false)', () => {
    const src = 'a <x-badge>b</x-badge> c\n'
    expectEdit(src, (tr) => tr.insertText('Z', posOf(tr.doc, 'b')), 'a Z<x-badge>b</x-badge> c\n')
    expectEdit(src, (tr) => tr.insertText('Z', posOf(tr.doc, 'b') + 1), 'a <x-badge>b</x-badge>Z c\n')
    expect(md.schema.marks.badge!.spec.inclusive).toBe(false)
  })

  it('emptying the badge removes both tags', () => {
    const src = 'a <x-badge>bc</x-badge> d\n'
    expectEdit(src, (tr) => tr.delete(posOf(tr.doc, 'bc'), posOf(tr.doc, 'bc') + 2), 'a  d\n')
  })

  it('changing open rewrites only the opening tag', () => {
    const src = '> a <x-badge tone="green">stable **x**</x-badge> b\n'
    const res = expectEdit(src, setOpen('<x-badge tone="red">'), '> a <x-badge tone="red">stable **x**</x-badge> b\n')
    expect(res.edits).toEqual([{ from: 19, to: 24, text: 'red' }])
    expectEdit('<X-Badge>a</x-BADGE >\n', setOpen('<X-Badge b>'), '<X-Badge b>a</x-BADGE >\n')
    expectEdit('| h |\n| - |\n| <x-badge>b</x-badge> |\n', setOpen('<x-badge c>'), '| h |\n| - |\n| <x-badge c>b</x-badge> |\n')
  })

  it('an open attr that no longer parses as the element is not faithful, without throwing', () => {
    const { doc, res } = edit('x <x-badge>a</x-badge> y\n', setOpen('plain'), md)
    expect(res.faithful).toBe(false)
    checkBound(res, doc, { md })
  })

  it('typed syntax inside the badge is escaped', () => {
    const src = 'a <x-badge>bc</x-badge> d\n'
    const typeAt = (text: string) => (tr: Transaction) => tr.insertText(text, posOf(tr.doc, 'c'))
    expectEdit(src, typeAt('</x-badge>'), 'a <x-badge>b\\</x-badge>c</x-badge> d\n')
    expectEdit(src, typeAt('<x'), 'a <x-badge>b\\<xc</x-badge> d\n')
    expectEdit(src, typeAt('*'), 'a <x-badge>b\\*c</x-badge> d\n')
    expectEdit(src, typeAt(' <'), 'a <x-badge>b \\<c</x-badge> d\n')
    expectEdit(src, typeAt('< '), 'a <x-badge>b< c</x-badge> d\n')
    expectEdit(src, typeAt('&amp;'), 'a <x-badge>b\\&amp;c</x-badge> d\n')
  })

  it('marks applied inside and around the badge', () => {
    const src = 'a <x-badge>bcd</x-badge> e\n'
    expectEdit(src, (tr) => tr.addMark(posOf(tr.doc, 'c'), posOf(tr.doc, 'c') + 1, md.schema.marks.strong!.create()), 'a <x-badge>b**c**d</x-badge> e\n')
    const p = (tr: Transaction) => posOf(tr.doc, 'a ')
    expectEdit(src, (tr) => tr.addMark(p(tr), tr.doc.firstChild!.content.size + 1, md.schema.marks.em!.create()), '*a <x-badge>bcd</x-badge> e*\n')
  })

  it('a new mark prints its open tag and a closing tag spelled like it', () => {
    const s = md.schema
    const doc = s.node('doc', null, [s.node('paragraph', null, [s.text('a '), s.text('b', [s.marks.badge!.create({ open: '<Y-Badge tone="x">' })])])])
    const res = md.toMarkdown(doc)
    expect(res.markdown).toBe('a <Y-Badge tone="x">b</Y-Badge>\n')
    expect(res.faithful).toBe(true)
  })

  it('adjacent equal elements are one run; typing inside one keeps both', () => {
    const src = '<x-badge>a</x-badge><x-badge>b</x-badge>\n'
    expect(inline(src)).toEqual([['text', 'ab', 'badge<x-badge>']])
    expectEdit(src, (tr) => tr.insertText('Z', posOf(tr.doc, 'b')), '<x-badge>aZ</x-badge><x-badge>b</x-badge>\n')
  })
})

describe('htmlInlineMark locality', () => {
  const sources = [
    'a <x-badge tone="green">st *ab* le</x-badge> b\n',
    '> q <x-badge>one\n> two</x-badge> z\n',
    '- **x <x-badge>y</x-badge>** <x-badge>_c_ d</x-badge>\n',
    '| h |\n| - |\n| <x-badge>cell</x-badge> |\n',
  ]
  it('typing a letter at any position is a one-character insertion', () => {
    for (const src of sources) {
      const b = md.fromMarkdown(src)
      const positions: number[] = []
      b.doc.descendants((n, pos) => {
        if (n.isText) for (let i = 0; i <= n.text!.length; i++) positions.push(pos + i)
        return true
      })
      for (const pos of positions) {
        const { doc, res } = edit(b, (tr) => tr.insertText('Z', pos), md)
        expect(res.faithful, `${src} @${pos}`).toBe(true)
        expect(res.edits, `${src} @${pos}: ${res.markdown}`).toHaveLength(1)
        expect(res.edits[0]!.text, `${src} @${pos}`).toBe('Z')
        expect(res.edits[0]!.to - res.edits[0]!.from).toBe(0)
        checkBound(res, doc, { md })
      }
    }
  })
})
