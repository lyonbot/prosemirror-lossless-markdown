import type { Mark, Node } from 'prosemirror-model'
import { describe, expect, it } from 'vitest'
import { createMarkdown, fromMarkdown, schema, semanticEq, toMarkdown } from '../src/index.ts'

const n = schema.node.bind(schema)
const t = (s: string, ...marks: Mark[]) => schema.text(s, marks)
const m = schema.mark.bind(schema)
const doc = (...c: Node[]) => n('doc', null, c)
const p = (...c: Node[]) => n('paragraph', null, c)

/** Canonical print of `d`, asserting it round-trips. */
function print(d: Node): string {
  const res = toMarkdown(d)
  expect(res.escalation).toBe('document')
  expect(res.faithful, `not faithful: ${JSON.stringify(res.markdown)}`).toBe(true)
  expect(semanticEq(fromMarkdown(res.markdown).doc, d)).toBe(true)
  return res.markdown
}

/** Sources whose canonical print is the source itself: hints carry every style choice they make. */
const canonical = [
  'a\n\nb\n',
  '# a\n\n###### b\n\n#\n',
  'Title\n=====\n\nSub\n---\n',
  '*a* _b_ **c** __d__ `e` ``f`g``\n',
  'a\\\nb  \nc\nd\n',
  '[a](/u "t") [b][r] [r][] [r] <http://x.y> <m@x.y> ![i](/s) ![j][r]\n\n[r]: /z\n',
  '> a\n> b\n>\n> > c\n',
  '- a\n- b\n\n<!-- -->\n\n* c\n\n  d\n\n* e\n',
  '3. a\n4. b\n\n1) c\n',
  '- a\n  - b\n\n    c\n',
  '```js\nx\n```\n\n~~~~\n```\n~~~~\n\n    indented\n',
  '***\n\n- - -\n',
  '<div>\nhtml\n</div>\n\npara <b>x</b>\n',
  '[Foo Bar]: </my url> "title \\" q"\n',
  '-\n- x\n',
]

describe('toMarkdown without base: canonical print', () => {
  it.each(canonical)('%j prints as itself', (src) => {
    expect(print(fromMarkdown(src).doc)).toBe(src)
  })

  it('an empty document prints as nothing', () => {
    expect(print(doc(p()))).toBe('')
  })

  it('escapes only where a reparse would differ', () => {
    const cases: [string, string][] = [
      ['[Unreleased]', '[Unreleased]'],
      ['snake_case and a_b_c', 'snake_case and a_b_c'],
      ['1986. A great year', '1986\\. A great year'],
      ['# not heading', '\\# not heading'],
      ['- not item', '\\- not item'],
      ['+ not item', '\\+ not item'],
      ['> not quote', '\\> not quote'],
      ['a*b*c', 'a\\*b\\*c'],
      ['2 * 3', '2 * 3'],
      ['_under_', '\\_under\\_'],
      ['<div> and <b>', '\\<div> and \\<b>'],
      ['a < b > c', 'a < b > c'],
      ['AT&T &copy; &#35; &nope;', 'AT&T \\&copy; \\&#35; &nope;'],
      ['back\\slash \\* end\\', 'back\\slash \\\\\\* end\\'],
      ['[x](y)', '[x\\](y)'],
      ['`tick`', '\\`tick\\`'],
      ['  lead and trail  ', '&#32; lead and trail &#32;'],
      ['***', '\\*\\*\\*'],
      ['---', '\\---'],
      ['```', '\\`\\`\\`'],
      ['~~~ x', '\\~~~ x'],
      ['    four', '&#32;   four'],
    ]
    for (const [text, out] of cases) expect(print(doc(p(t(text))))).toBe(`${out}\n`)
  })

  it('escapes block syntax at the start of every line, not only the first', () => {
    expect(print(doc(p(t('a'), n('soft_break'), t('# b'), n('soft_break'), t('==='), n('hard_break'), t('- c'))))).toBe('a\n\\# b\n\\===\\\n\\- c\n')
  })

  it('escapes a shortcut reference look-alike only when the definition exists', () => {
    expect(print(doc(p(t('[r] and [s]')), n('definition', { identifier: 'r', label: 'r', url: '/u' })))).toBe('\\[r] and [s]\n\n[r]: /u\n')
  })

  it('escapes a closing ATX sequence look-alike', () => {
    expect(print(doc(n('heading', { level: 2 }, [t('C #')])))).toBe('## C \\#\n')
    expect(print(doc(n('heading', { level: 1 }, [t('#')])))).toBe('# \\#\n')
  })

  it('prints an ATX heading with a line break as setext when the level allows', () => {
    expect(print(doc(n('heading', { level: 2 }, [t('a'), n('hard_break'), t('b')])))).toBe('a\\\nb\n---\n')
  })

  it('code fences outgrow fence-like content; backtick info strings use tildes', () => {
    expect(print(doc(n('code_block', null, [t('```\nx\n````')])))).toBe('`````\n```\nx\n````\n`````\n')
    expect(print(doc(n('code_block', { info: 'a`b' }, [t('x')])))).toBe('~~~a`b\nx\n~~~\n')
  })

  it('indented code that cannot be indented is fenced', () => {
    expect(print(doc(n('code_block', { style: 'indented' }, [t('\nx')])))).toBe('```\n\nx\n```\n')
    expect(print(doc(n('bullet_list', null, [n('list_item', null, [p(t('a'))])]), n('code_block', { style: 'indented' }, [t('x')])))).toBe('- a\n\n```\nx\n```\n')
  })

  it('adjacent lists of the same kind get distinct markers', () => {
    const list = (type: string, attrs: object | null, text: string) => n(type, attrs, [n('list_item', null, [p(t(text))])])
    expect(print(doc(list('bullet_list', null, 'a'), list('bullet_list', null, 'b')))).toBe('- a\n\n* b\n')
    expect(print(doc(list('ordered_list', null, 'a'), list('ordered_list', null, 'b')))).toBe('1. a\n\n1) b\n')
  })

  it('code spans pad and lengthen their fences as needed', () => {
    expect(print(doc(p(t('`a', m('code')))))).toBe('`` `a ``\n')
    expect(print(doc(p(t(' a ', m('code')))))).toBe('`  a  `\n')
    expect(print(doc(p(t('  ', m('code')))))).toBe('`  `\n')
  })

  it('links fall back to inline form when their reference does not resolve', () => {
    const link = m('link', { href: '/u', kind: 'full', label: 'missing' })
    expect(print(doc(p(t('a', link))))).toBe('[a](/u)\n')
    expect(print(doc(p(t('a b', m('link', { href: '/a b)' })))))).toBe('[a b](</a b)>)\n')
  })

  it('emphasis hints are honoured where they parse, replaced where they do not', () => {
    const em = m('em', { marker: '_' })
    expect(print(doc(p(t('a'), t('b', em), t('c'))))).toBe('a*b*c\n')
    expect(print(doc(p(t('b', em), t(' c'))))).toBe('_b_ c\n')
  })

  it('newly printed empty paragraphs become blank lines', () => {
    expect(print(doc(p(t('a')), p(), p(t('b'))))).toBe('a\n\n\nb\n')
  })

  it('throws a clear error for node types without a printer', () => {
    const md = createMarkdown({ extensions: [{ name: 'widget', nodes: { widget: { group: 'block', atom: true } } }] })
    const custom = md.schema.node('doc', null, [md.schema.node('widget')])
    expect(() => md.toMarkdown(custom)).toThrow(/node type "widget"/)
  })
})
