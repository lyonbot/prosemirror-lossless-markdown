import type { Node } from 'prosemirror-model'
import { describe, expect, it } from 'vitest'
import { type Escalation, type Markdown, createMarkdown } from '../src/index.ts'
import { gfm } from '../src/entries/gfm.ts'
import { codeBlockNode, htmlBlockNode, htmlInlineNode, htmlTagAttributes } from '../src/entries/helpers.ts'
import { checkBound, edit, posOf } from './edit-helpers.ts'
import { checkMapping, checkSegments, checkTree } from './invariants.ts'

const mermaid = codeBlockNode({ name: 'mermaid', lang: 'mermaid' })
const plantuml = codeBlockNode({ name: 'plantuml', lang: ['plantuml', 'puml'] })
const custom = htmlBlockNode({ name: 'custom_block', match: 'some-custom-block' })
const other = htmlBlockNode({ name: 'other_block', match: ['x-other', 'y-other'] })
const md = createMarkdown({ extensions: [mermaid, plantuml, custom, other] })

/** Position of the first node of type `name`. */
function nodePos(doc: Node, name: string): number {
  let found = -1
  doc.descendants((n, pos) => {
    if (found < 0 && n.type.name === name) found = pos
    return found < 0
  })
  if (found < 0) throw new Error(`no ${name}`)
  return found
}

function expectEdit(m: Markdown, src: string, f: Parameters<typeof edit>[1], out: string, escalation: Escalation = 'inline') {
  const { doc, res } = edit(src, f, m)
  expect(res.markdown).toBe(out)
  expect(res.faithful).toBe(true)
  expect(res.escalation).toBe(escalation)
  checkBound(res, doc, { md: m })
  return res
}

/** An edit setting attrs of the first node of type `name`. */
const setAttrs = (name: string, attrs: Record<string, unknown>) => (tr: Parameters<Parameters<typeof edit>[1]>[0]) => {
  const pos = nodePos(tr.doc, name)
  tr.setNodeMarkup(pos, undefined, { ...tr.doc.nodeAt(pos)!.attrs, ...attrs })
}

describe('codeBlockNode', () => {
  it('a fenced block of the language becomes an atom carrying code, language, meta and fence hints', () => {
    const b = md.fromMarkdown('a\n\n~~~~mermaid  title="x"\ngraph TD\n  A-->B\n~~~~\n')
    const node = b.doc.child(1)
    expect(node.type.name).toBe('mermaid')
    expect(node.isAtom).toBe(true)
    expect(node.attrs).toEqual({ code: 'graph TD\n  A-->B', lang: 'mermaid', meta: 'title="x"', fence: '~', fenceLength: 4 })
    expect(b.diagnostics).toEqual([])
    checkTree(b)
    checkSegments(b)
    checkMapping(b)
  })

  it('untouched, its source survives byte for byte', () => {
    const src = '~~~~mermaid  title="x"\nA\n~~~~\n\npara\n'
    expectEdit(md, src, (tr) => tr.insertText('x', posOf(tr.doc, 'para')), '~~~~mermaid  title="x"\nA\n~~~~\n\nxpara\n')
    const b = md.fromMarkdown(src)
    expect(md.toMarkdown(md.schema.nodeFromJSON(b.doc.toJSON()), b).markdown).toBe(src)
  })

  it('an attr edit reprints only the block, keeping fence hints', () => {
    expectEdit(md, 'a\n\n~~~~mermaid\nA\n~~~~\n\nb\n', setAttrs('mermaid', { code: 'B\nC' }), 'a\n\n~~~~mermaid\nB\nC\n~~~~\n\nb\n')
    expectEdit(md, '```mermaid x\nA\n```\n', setAttrs('mermaid', { meta: 'y' }), '```mermaid y\nA\n```\n')
  })

  it('a fence hint that is no longer valid is lengthened', () => {
    expectEdit(md, '```mermaid\nA\n```\n', setAttrs('mermaid', { code: '```\nx' }), '````mermaid\n```\nx\n````\n')
  })

  it('inside containers the reprint gets the container prefix', () => {
    expectEdit(md, '> - ```mermaid\n>   A\n>   ```\n', setAttrs('mermaid', { code: 'B' }), '> - ```mermaid\n>   B\n>   ```\n')
  })

  it('other code blocks are unaffected', () => {
    const b = md.fromMarkdown('```js\nx\n```\n\n    mermaid\n\n```\ny\n```\n')
    expect([b.doc.child(0), b.doc.child(1), b.doc.child(2)].map((n) => n.type.name)).toEqual(['code_block', 'code_block', 'code_block'])
  })

  it('several helpers coexist; a helper may match several languages', () => {
    const b = md.fromMarkdown('```mermaid\nA\n```\n\n```puml\nB\n```\n\n```plantuml\nC\n```\n')
    expect([0, 1, 2].map((i) => [b.doc.child(i).type.name, b.doc.child(i).attrs.lang])).toEqual([
      ['mermaid', 'mermaid'],
      ['plantuml', 'puml'],
      ['plantuml', 'plantuml'],
    ])
  })

  it('a new node prints as a fenced block', () => {
    const doc = md.schema.node('doc', null, [md.schema.node('mermaid', { code: 'A' })])
    const res = md.toMarkdown(doc)
    expect(res.markdown).toBe('```mermaid\nA\n```\n')
    expect(res.faithful).toBe(true)
  })

  it('renders as <pre data-lang> by default', () => {
    const toDOM = md.schema.nodes.mermaid!.spec.toDOM!
    expect(toDOM(md.schema.node('mermaid', { code: 'A' }))).toEqual(['pre', { 'data-lang': 'mermaid' }, ['code', 'A']])
  })
})

describe('htmlBlockNode', () => {
  const src = 'a\n\n<some-custom-block foo="1">\nhello\n</some-custom-block>\n\n<div>\nx\n</div>\n'

  it('an HTML block starting with the tag becomes an atom carrying the raw HTML', () => {
    const b = md.fromMarkdown(src)
    expect(b.doc.child(1).type.name).toBe('custom_block')
    expect(b.doc.child(1).attrs).toEqual({ html: '<some-custom-block foo="1">\nhello\n</some-custom-block>' })
    expect(b.doc.child(2).type.name).toBe('html_block')
    checkTree(b)
    checkMapping(b)
  })

  it('only the exact tag name matches, in any case', () => {
    const b = md.fromMarkdown('<some-custom-blockx>\n\n<SOME-CUSTOM-BLOCK/>\n\n<Some-Custom-Block a>\n')
    expect([0, 1, 2].map((i) => b.doc.child(i).type.name)).toEqual(['html_block', 'custom_block', 'custom_block'])
  })

  it('several helpers coexist; a helper may match several tags', () => {
    const b = md.fromMarkdown('<x-other>\n\n<some-custom-block>\n\n<y-other a="1">\n')
    expect([0, 1, 2].map((i) => b.doc.child(i).type.name)).toEqual(['other_block', 'custom_block', 'other_block'])
  })

  it('untouched, its source survives; an attr edit writes the HTML back', () => {
    expectEdit(md, src, (tr) => tr.insertText('x', 1), src.replace('a', 'xa'))
    const html = '<some-custom-block foo="2">\n</some-custom-block>'
    expectEdit(md, src, setAttrs('custom_block', { html }), src.replace('<some-custom-block foo="1">\nhello\n</some-custom-block>', html))
  })

  it('inside a blockquote the HTML gets the container prefix', () => {
    expectEdit(md, '> <some-custom-block>\n> a\n', setAttrs('custom_block', { html: '<some-custom-block>\nb\nc' }), '> <some-custom-block>\n> b\n> c\n')
  })

  it('attributes of the opening tag are derived on demand', () => {
    expect(htmlTagAttributes('<x-y a="1" b=\'2\' c=3 d e="&amp;">')).toEqual({ a: '1', b: '2', c: '3', d: '', e: '&' })
    expect(htmlTagAttributes('not html')).toEqual({})
  })
})

describe('htmlInlineNode', () => {
  const mention = htmlInlineNode({ name: 'mention', match: 'x-mention' })
  const badge = htmlInlineNode({ name: 'badge', match: ['x-badge', 'y-badge'] })
  const im = createMarkdown({ extensions: [gfm(), mention, badge] })

  /** Inline content of the first text block as `[type, html | value | text]` pairs, with mark names for atoms. */
  function inline(src: string): [string, string, ...string[]][] {
    const b = im.fromMarkdown(src)
    checkTree(b)
    checkSegments(b)
    checkMapping(b)
    let block: Node | undefined
    b.doc.descendants((n) => {
      if (!block && n.isTextblock) block = n
      return !block
    })
    const out: [string, string, ...string[]][] = []
    block!.forEach((n) => out.push([n.type.name, n.isText ? n.text! : String(n.attrs.html ?? n.attrs.value), ...n.marks.map((m) => m.type.name)]))
    return out
  }

  const roundTrip = (src: string) => {
    const b = im.fromMarkdown(src)
    expect(im.toMarkdown(im.schema.nodeFromJSON(b.doc.toJSON()), b).markdown).toBe(src)
    const res = im.toMarkdown(im.schema.nodeFromJSON(b.doc.toJSON()))
    expect(res.faithful).toBe(true)
  }

  it('a self-closing tag becomes an atom carrying its raw HTML', () => {
    expect(inline('Hi <x-mention id="u1" /> there')).toEqual([
      ['text', 'Hi '],
      ['mention', '<x-mention id="u1" />'],
      ['text', ' there'],
    ])
  })

  it('a paired element on one line becomes one atom spanning open to close', () => {
    expect(inline('a <x-badge tone="green">stable *x*</x-badge> b')).toEqual([
      ['text', 'a '],
      ['badge', '<x-badge tone="green">stable *x*</x-badge>'],
      ['text', ' b'],
    ])
    expect(inline('<X-Badge>a</x-BADGE> <x-mention></x-mention>')).toEqual([
      ['badge', '<X-Badge>a</x-BADGE>'],
      ['text', ' '],
      ['mention', '<x-mention></x-mention>'],
    ])
  })

  it('nesting of the same tag is counted', () => {
    expect(inline('<x-badge>a <x-badge>b</x-badge> c</x-badge>!')).toEqual([
      ['badge', '<x-badge>a <x-badge>b</x-badge> c</x-badge>'],
      ['text', '!'],
    ])
    expect(inline('<x-badge>a <x-badge>b</x-badge>')).toEqual([
      ['html_inline', '<x-badge>'],
      ['text', 'a '],
      ['badge', '<x-badge>b</x-badge>'],
    ])
  })

  it('marks around the atom apply to it', () => {
    expect(inline('**a <x-badge>b</x-badge> c**')).toEqual([
      ['text', 'a ', 'strong'],
      ['badge', '<x-badge>b</x-badge>', 'strong'],
      ['text', ' c', 'strong'],
    ])
  })

  it('works in table cells, list items and blockquotes', () => {
    const t = im.fromMarkdown('| h |\n| - |\n| a <x-badge>b</x-badge> |\n')
    const cell = t.doc.child(0).child(1).child(0)
    expect([cell.type.name, cell.child(1).type.name, cell.child(1).attrs.html]).toEqual(['table_cell', 'badge', '<x-badge>b</x-badge>'])
    expect(inline('- a <x-mention id="1"/>\n')).toEqual([
      ['text', 'a '],
      ['mention', '<x-mention id="1"/>'],
    ])
    expect(inline('> b <x-badge>c</x-badge>\n')).toEqual([
      ['text', 'b '],
      ['badge', '<x-badge>c</x-badge>'],
    ])
  })

  it('unmatched, mismatched, multi-line and unknown tags stay html_inline', () => {
    expect(inline('a <x-badge>b')).toEqual([
      ['text', 'a '],
      ['html_inline', '<x-badge>'],
      ['text', 'b'],
    ])
    expect(inline('a <x-badge>b</y-badge>')).toEqual([
      ['text', 'a '],
      ['html_inline', '<x-badge>'],
      ['text', 'b'],
      ['html_inline', '</y-badge>'],
    ])
    expect(inline('a <x-badge>b\nc</x-badge>').map((n) => n[0])).toEqual(['text', 'html_inline', 'text', 'soft_break', 'text', 'html_inline'])
    expect(inline('a <x-other/> <x-mentionx/> </x-badge>').map((n) => n[0])).toEqual(['text', 'html_inline', 'text', 'html_inline', 'text', 'html_inline'])
    expect(inline('**a <x-badge>b** c</x-badge>').map((n) => n[0])).toEqual(['text', 'html_inline', 'text', 'text', 'html_inline'])
  })

  it('two instances with different tags coexist', () => {
    expect(inline('<x-mention/><y-badge>1</y-badge><x-badge/>').map((n) => n[0])).toEqual(['mention', 'badge', 'badge'])
  })

  it('untouched documents round-trip byte for byte', () => {
    for (const src of [
      'Hi <x-mention id="u1" /> and <x-badge tone="green">stable</x-badge>.\n',
      '**a <x-badge>b</x-badge> c**\n',
      '| h | i |\n| - | - |\n| <x-badge>b</x-badge> | <x-mention/> |\n',
      '- a <x-mention id="1"/>\n  > q <x-badge>c</x-badge>\n',
      'a <x-badge>b\nc</x-badge> <x-badge>d\n',
    ])
      roundTrip(src)
  })

  it('an attr edit rewrites only the element', () => {
    const src = '> a <x-badge tone="green">stable</x-badge> b\n'
    expectEdit(im, src, setAttrs('badge', { html: '<x-badge tone="red">beta</x-badge>' }), '> a <x-badge tone="red">beta</x-badge> b\n')
    const res = expectEdit(im, 'x <x-mention id="1"/> y\n', setAttrs('mention', { html: '<x-mention id="2"/>' }), 'x <x-mention id="2"/> y\n')
    expect(res.edits).toEqual([{ from: 17, to: 18, text: '2' }])
    expectEdit(im, '| h |\n| - |\n| a <x-badge>b</x-badge> |\n', setAttrs('badge', { html: '<x-badge>c</x-badge>' }), '| h |\n| - |\n| a <x-badge>c</x-badge> |\n')
  })

  it('an edited html that no longer parses as the element is not faithful, without throwing', () => {
    const { doc, res } = edit('x <x-mention id="1"/> y\n', setAttrs('mention', { html: 'plain' }), im)
    expect(res.faithful).toBe(false)
    checkBound(res, doc, { md: im })
  })

  it('text typed right before and after the atom', () => {
    const src = 'a <x-badge>b</x-badge> c\n'
    expectEdit(im, src, (tr) => tr.insertText('Z', nodePos(tr.doc, 'badge')), 'a Z<x-badge>b</x-badge> c\n')
    expectEdit(im, src, (tr) => tr.insertText('Z', nodePos(tr.doc, 'badge') + 1), 'a <x-badge>b</x-badge>Z c\n')
  })

  it('a new node prints its html', () => {
    const doc = im.schema.node('doc', null, [im.schema.node('paragraph', null, [im.schema.text('a '), im.schema.node('mention', { html: '<x-mention id="9"/>' })])])
    const res = im.toMarkdown(doc)
    expect(res.markdown).toBe('a <x-mention id="9"/>\n')
    expect(res.faithful).toBe(true)
  })
})

describe('helpers with gfm', () => {
  it('coexist with GFM', () => {
    const m = createMarkdown({ extensions: [gfm(), mermaid, custom] })
    const src = '| a |\n| - |\n| b |\n\n```mermaid\nA\n```\n\n<some-custom-block/>\n'
    const b = m.fromMarkdown(src)
    expect([0, 1, 2].map((i) => b.doc.child(i).type.name)).toEqual(['table', 'mermaid', 'custom_block'])
    expectEdit(m, src, setAttrs('mermaid', { code: 'B' }), src.replace('A', 'B'))
  })
})
