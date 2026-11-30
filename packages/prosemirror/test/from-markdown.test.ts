import type { Mark, Node } from 'prosemirror-model'
import { describe, expect, it } from 'vitest'
import { createMarkdown, fromMarkdown, schema } from '../src/index.ts'

const n = schema.node.bind(schema)
const t = (s: string, ...marks: Mark[]) => schema.text(s, marks)
const m = schema.mark.bind(schema)
const doc = (...c: Node[]) => n('doc', null, c)
const p = (...c: Node[]) => n('paragraph', null, c)

function parsed(src: string): Node {
  const { doc } = fromMarkdown(src)
  doc.check()
  return doc
}

function expectDoc(src: string, expected: Node): void {
  expect(parsed(src).toJSON()).toEqual(expected.toJSON())
}

describe('fromMarkdown: blocks', () => {
  it('paragraphs', () => expectDoc('a\n\nb\n', doc(p(t('a')), p(t('b')))))

  it('empty document gets a placeholder paragraph', () => {
    expectDoc('', doc(p()))
    expectDoc('\n\n', doc(p()))
  })

  it('ATX and setext headings', () => {
    expectDoc('## a ##\n', doc(n('heading', { level: 2, style: 'atx' }, [t('a')])))
    expectDoc('a\n---\n', doc(n('heading', { level: 2, style: 'setext' }, [t('a')])))
    expectDoc('#\n', doc(n('heading', { level: 1, style: 'atx' })))
  })

  it('blockquote, with placeholder when empty', () => {
    expectDoc('> a\n', doc(n('blockquote', null, [p(t('a'))])))
    expectDoc('>\n', doc(n('blockquote', null, [p()])))
  })

  it('a blank line ending the last item does not loosen a list (CommonMark, unlike micromark inside a blockquote)', () => {
    const quoted = (tight: boolean) =>
      doc(n('blockquote', null, [n('bullet_list', { marker: '-', tight }, [n('list_item', null, [p(t('a'))])]), n('blockquote', null, [p(t('b'))])]))
    expectDoc('> - a\n>\n> > b\n', quoted(true))
    expectDoc('> - a\n>\n> - c\n', doc(n('blockquote', null, [n('bullet_list', { marker: '-', tight: false }, [n('list_item', null, [p(t('a'))]), n('list_item', null, [p(t('c'))])])])))
  })

  it('bullet lists: marker, tightness, empty items', () => {
    expectDoc('+ a\n+ b\n', doc(n('bullet_list', { marker: '+', tight: true }, [n('list_item', null, [p(t('a'))]), n('list_item', null, [p(t('b'))])])))
    expectDoc('* a\n\n* b\n', doc(n('bullet_list', { marker: '*', tight: false }, [n('list_item', null, [p(t('a'))]), n('list_item', null, [p(t('b'))])])))
    expectDoc('-\n', doc(n('bullet_list', { marker: '-', tight: true }, [n('list_item', null, [p()])])))
  })

  it('ordered lists: start and delimiter', () => {
    expectDoc('3) a\n', doc(n('ordered_list', { start: 3, delimiter: ')', tight: true }, [n('list_item', null, [p(t('a'))])])))
  })

  it('fenced and indented code', () => {
    expectDoc('~~~~js  x &amp; y\na\n\n b\n~~~~\n', doc(n('code_block', { info: 'js x & y', style: 'fenced', fence: '~', fenceLength: 4 }, [t('a\n\n b')])))
    expectDoc('    a\n      b\n', doc(n('code_block', { info: '', style: 'indented', fence: '`', fenceLength: 3 }, [t('a\n  b')])))
    expectDoc('```\n```\n', doc(n('code_block', { info: '', style: 'fenced', fence: '`', fenceLength: 3 })))
  })

  it('follows mdast in dropping a valueless first code line between a lone CR and an LF', () => {
    // mdast strips a leading `\r\n` from the fenced code value even when the CR and LF end different lines
    const bound = fromMarkdown('2) ```\r  \n   a')
    expect(bound.doc.toJSON()).toEqual(
      doc(n('ordered_list', { start: 2, delimiter: ')' }, [n('list_item', null, [n('code_block', { style: 'fenced' }, [t('a')])])])).toJSON(),
    )
    expect(bound.diagnostics).toEqual([])
  })

  it('code line endings become \\n whatever their source form, without merging a lone CR with the next LF', () => {
    expectDoc('    a\r\t\n    b\r\n    c\n', doc(n('code_block', { style: 'indented', info: '' }, [t('a\n\nb\nc')])))
  })

  it('thematic break, html block, definition', () => {
    expectDoc('* * *\n', doc(n('horizontal_rule', { markup: '* * *' })))
    expectDoc('> <div>\n> x\n', doc(n('blockquote', null, [n('html_block', { value: '<div>\nx' })])))
    expectDoc('[Foo Bar]: /u "t"\n', doc(n('definition', { identifier: 'foo bar', label: 'Foo Bar', url: '/u', title: 't' })))
  })
})

describe('fromMarkdown: inline', () => {
  it('emphasis and strong with marker hints', () => {
    expectDoc('*a* _b_ __c__\n', doc(p(t('a', m('em', { marker: '*' })), t(' '), t('b', m('em', { marker: '_' })), t(' '), t('c', m('strong', { marker: '_' })))))
  })

  it('code spans strip padding and turn line endings into spaces', () => {
    expectDoc('`` a`b ``\n', doc(p(t('a`b', m('code')))))
    expectDoc('`a\nb`\n', doc(p(t('a b', m('code')))))
  })

  it('escapes and character references are decoded', () => {
    expectDoc('\\* &copy; &#35; &#0; &NotEqualTilde;\n', doc(p(t('* © # � ≂̸'))))
  })

  it('soft and hard breaks', () => {
    expectDoc('a\nb  \nc\\\nd\n', doc(p(t('a'), n('soft_break'), t('b'), n('hard_break', { style: 'spaces' }), t('c'), n('hard_break', { style: 'backslash' }), t('d'))))
  })

  it('links: inline, references, autolinks', () => {
    const src = '[a](/u "t") [b][R] [r][] [r] <http://x.y> <m@x.y>\n\n[r]: /z\n'
    const link = (href: string, kind: string, label: string | null, title: string | null = null) => m('link', { href, title, kind, label })
    expectDoc(
      src,
      doc(
        p(
          t('a', link('/u', 'inline', null, 't')),
          t(' '),
          t('b', link('/z', 'full', 'R')),
          t(' '),
          t('r', link('/z', 'collapsed', 'r')),
          t(' '),
          t('r', link('/z', 'shortcut', 'r')),
          t(' '),
          t('http://x.y', link('http://x.y', 'autolink', null)),
          t(' '),
          t('m@x.y', link('mailto:m@x.y', 'autolink', null)),
        ),
        n('definition', { identifier: 'r', label: 'r', url: '/z', title: null }),
      ),
    )
  })

  it('images and inline html are atoms', () => {
    expectDoc(
      '![a *b*](/s "t") ![c][r] <b>x</b>\n\n[r]: /z\n',
      doc(
        p(
          n('image', { src: '/s', alt: 'a b', title: 't', kind: 'inline', label: null }),
          t(' '),
          n('image', { src: '/z', alt: 'c', title: null, kind: 'full', label: 'r' }),
          t(' '),
          n('html_inline', { value: '<b>' }),
          t('x'),
          n('html_inline', { value: '</b>' }),
        ),
        n('definition', { identifier: 'r', label: 'r', url: '/z', title: null }),
      ),
    )
  })
})

describe('fromMarkdown: unknown mdast nodes', () => {
  it('degrade to raw atoms carrying their source and are reported', () => {
    const md = createMarkdown({
      extensions: [{ name: 'mystery', mdast: [{ enter: { thematicBreak(token) { this.enter({ type: 'mystery' } as never, token) } } }] }],
    })
    const bound = md.fromMarkdown('a\n\n***\n')
    expect(bound.doc.toJSON()).toEqual(doc(p(t('a')), n('html_block', { value: '***' })).toJSON())
    expect(bound.diagnostics).toEqual([{ kind: 'unknownNode', nodeType: 'mystery', from: 3, to: 6 }])
  })
})

describe('fromMarkdown: source preservation', () => {
  it('keeps the source verbatim (BOM, CRLF, no final newline)', () => {
    const src = '﻿# a\r\n\r\nb'
    const bound = fromMarkdown(src)
    expect(bound.source).toBe(src)
    expect(bound.doc.toJSON()).toEqual(doc(n('heading', { level: 1 }, [t('a')]), p(t('b'))).toJSON())
  })
})
