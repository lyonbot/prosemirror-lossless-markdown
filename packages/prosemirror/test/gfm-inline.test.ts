import type { Mark, Node } from 'prosemirror-model'
import { describe, expect, it } from 'vitest'
import { type Escalation, createMarkdown, fromMarkdown, toMarkdown } from '../src/index.ts'
import { gfm } from '../src/entries/gfm.ts'
import { checkBound, edit, posOf } from './edit-helpers.ts'
import { checkMapping, checkSegments, checkTree } from './invariants.ts'

const md = createMarkdown({ extensions: [gfm()] })
const { schema } = md
const n = schema.node.bind(schema)
const t = (s: string, ...marks: Mark[]) => schema.text(s, marks)
const m = schema.mark.bind(schema)
const doc = (...c: Node[]) => n('doc', null, c)
const p = (...c: Node[]) => n('paragraph', null, c)

function parsed(src: string): Node {
  const b = md.fromMarkdown(src)
  b.doc.check()
  checkTree(b)
  checkSegments(b)
  checkMapping(b)
  expect(b.diagnostics).toEqual([])
  return b.doc
}

function expectEdit(src: string, f: Parameters<typeof edit>[1], out: string, escalation: Escalation = 'inline', faithful = true) {
  const { doc: d, res } = edit(src, f, md)
  expect(res.markdown).toBe(out)
  expect(res.faithful).toBe(faithful)
  expect(res.escalation).toBe(escalation)
  checkBound(res, d, { md })
  return res
}

/** Canonical print, asserting it round-trips. */
function print(d: Node): string {
  const res = md.toMarkdown(d)
  expect(res.faithful, res.markdown).toBe(true)
  return res.markdown
}

/** Position of the `i`-th list item. */
function itemPos(d: Node, i = 0): number {
  const found: number[] = []
  d.descendants((node, pos) => {
    if (node.type.name === 'list_item') found.push(pos)
  })
  return found[i]!
}

describe('strikethrough', () => {
  it('parses single and double tildes as one mark with a delimiter hint', () => {
    expect(parsed('~a~ ~~b~~\n').toJSON()).toEqual(doc(p(t('a', m('strikethrough', { marker: '~' })), t(' '), t('b', m('strikethrough', { marker: '~~' })))).toJSON())
  })

  it('adding and removing the mark patches only the marked text', () => {
    expectEdit('a b c\n', (tr) => tr.addMark(3, 4, schema.marks.strikethrough!.create()), 'a ~~b~~ c\n')
    expectEdit('a ~b~ c\n', (tr) => tr.removeMark(1, 6, schema.marks.strikethrough!), 'a b c\n')
    expectEdit('a ~~bc~~ d\n', (tr) => tr.insertText('x', posOf(tr.doc, 'c')), 'a ~~bxc~~ d\n')
  })

  it('a space typed at the edge of the span stays inside it', () => {
    expectEdit('~~a~~\n', (tr) => tr.insertText(' ', 2), '~~a&#32;~~\n')
  })

  it('keeps the hint in canonical print and escapes literal tildes', () => {
    expect(print(parsed('~one~ and ~~two~~\n'))).toBe('~one~ and ~~two~~\n')
    expect(print(doc(p(t('~~x~~ and 2 ~ 3'))))).toBe('\\~\\~x\\~\\~ and 2 ~ 3\n')
    // Without GFM tildes are plain text and need no escape.
    expect(toMarkdown(fromMarkdown('~~x~~\n').doc).markdown).toBe('~~x~~\n')
  })
})

describe('task list items', () => {
  const src = '- [ ] a\n- [X] b\n- c\n'

  it('parse `checked` onto list items; the marker is syntax', () => {
    const d = parsed(src)
    const items = d.child(0)
    expect([0, 1, 2].map((i) => items.child(i).attrs.checked)).toEqual([false, true, null])
    expect(items.child(0).textContent).toBe('a')
  })

  it('toggling patches just the marker character', () => {
    expectEdit(src, (tr) => tr.setNodeMarkup(itemPos(tr.doc, 0), undefined, { checked: true }), '- [x] a\n- [X] b\n- c\n')
    expectEdit(src, (tr) => tr.setNodeMarkup(itemPos(tr.doc, 1), undefined, { checked: false }), '- [ ] a\n- [ ] b\n- c\n')
  })

  it('adding and removing a checkbox', () => {
    expectEdit(src, (tr) => tr.setNodeMarkup(itemPos(tr.doc, 2), undefined, { checked: false }), '- [ ] a\n- [X] b\n- [ ] c\n')
    expectEdit(src, (tr) => tr.setNodeMarkup(itemPos(tr.doc, 1), undefined, { checked: null }), '- [ ] a\n- b\n- c\n')
  })

  it('text edits and new blocks inside a task item keep the checkbox', () => {
    expectEdit(src, (tr) => tr.insertText('x', posOf(tr.doc, 'a') + 1), '- [ ] ax\n- [X] b\n- c\n')
    expectEdit('- [x] a\n\n- b\n', (tr) => tr.insert(posOf(tr.doc, 'a') + 2, p(t('more'))), '- [x] a\n\n  more\n\n- b\n')
  })

  it('new task items print their checkbox', () => {
    const list = n('bullet_list', null, [n('list_item', { checked: true }, [p(t('done'))]), n('list_item', { checked: false }, [p(t('open'))])])
    expect(print(doc(list))).toBe('- [x] done\n- [ ] open\n')
  })
})

describe('autolink literals', () => {
  const link = (href: string) => m('link', { href, title: null, kind: 'literal', label: null })

  it('parse as links whose kind hint says literal and whose text is the URL as written', () => {
    expect(parsed('see www.example.com, https://x.y/z or a@b.co\n').toJSON()).toEqual(
      doc(
        p(
          t('see '),
          t('www.example.com', link('http://www.example.com')),
          t(', '),
          t('https://x.y/z', link('https://x.y/z')),
          t(' or '),
          t('a@b.co', link('mailto:a@b.co')),
        ),
      ).toJSON(),
    )
  })

  it('a text edit that keeps the destination falls back to an inline link', () => {
    expectEdit('see www.example.com now\n', (tr) => tr.insertText('x', posOf(tr.doc, 'mple')), 'see [www.exaxmple.com](http://www.example.com) now\n')
  })

  it('text and destination edited together stay a literal', () => {
    expectEdit(
      'see www.example.com now\n',
      (tr) => {
        const from = posOf(tr.doc, 'www')
        tr.replaceWith(from, from + 'www.example.com'.length, t('www.example.org', link('http://www.example.org')))
      },
      'see www.example.org now\n',
    )
  })

  it('text typed right after a literal keeps both meanings', () => {
    const { res } = edit('www.example.com\n', (tr) => tr.insertText('x', posOf(tr.doc, 'com') + 3), md)
    expect(res.faithful).toBe(true)
    expect(res.markdown).toBe('[www.example.com](http://www.example.com)x\n')
  })

  it('plain text that would become a literal is escaped', () => {
    expect(print(doc(p(t('www.example.com http://a.b a@b.co'))))).toBe('www\\.example.com http\\://a.b a\\@b.co\n')
  })
})

describe('footnotes', () => {
  const src = 'x[^n] y\n\n[^n]: one\n\n    two\n'

  it('reference is an inline atom; definition a block container', () => {
    expect(parsed(src).toJSON()).toEqual(
      doc(
        p(t('x'), n('footnote_reference', { identifier: 'n', label: 'n' }), t(' y')),
        n('footnote_definition', { identifier: 'n', label: 'n' }, [p(t('one')), p(t('two'))]),
      ).toJSON(),
    )
  })

  it('edits inside a definition patch only what changed', () => {
    expectEdit(src, (tr) => tr.insertText('x', posOf(tr.doc, 'two')), 'x[^n] y\n\n[^n]: one\n\n    xtwo\n')
    expectEdit(src, (tr) => tr.insert(tr.doc.content.size - 1, p(t('three'))), 'x[^n] y\n\n[^n]: one\n\n    two\n\n    three\n')
  })

  it('deleting a reference removes only its source', () => {
    expectEdit(src, (tr) => tr.delete(2, 3), 'x y\n\n[^n]: one\n\n    two\n')
  })

  it('canonical print', () => {
    expect(print(parsed(src))).toBe(src)
  })
})

describe('<br> as a line break', () => {
  it('inline <br> in any spelling is a hard break whose style hint records the spelling', () => {
    expect(parsed('a<br>b<BR />c\n').toJSON()).toEqual(
      doc(p(t('a'), n('hard_break', { style: '<br>' }), t('b'), n('hard_break', { style: '<BR />' }), t('c'))).toJSON(),
    )
    expect(print(parsed('a<br/>b\n'))).toBe('a<br/>b\n')
  })

  it('without GFM it stays inline HTML', () => {
    expect(fromMarkdown('a<br>b\n').doc.child(0).child(1).type.name).toBe('html_inline')
  })
})
