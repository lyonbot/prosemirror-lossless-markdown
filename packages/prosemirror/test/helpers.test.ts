import type { Node } from 'prosemirror-model'
import { describe, expect, it } from 'vitest'
import { type Escalation, type Markdown, codeBlockNode, createMarkdown, gfm, htmlBlockNode, htmlTagAttributes } from '../src/index.ts'
import { checkBound, edit, posOf } from './edit-helpers.ts'
import { checkMapping, checkSegments, checkTree } from './invariants.ts'

const mermaid = codeBlockNode({ name: 'mermaid', lang: 'mermaid' })
const plantuml = codeBlockNode({ name: 'plantuml', lang: ['plantuml', 'puml'] })
const custom = htmlBlockNode({ name: 'custom_block', tag: 'some-custom-block' })
const other = htmlBlockNode({ name: 'other_block', tag: ['x-other', 'y-other'] })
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

describe('helpers with gfm', () => {
  it('coexist with GFM', () => {
    const m = createMarkdown({ extensions: [gfm(), mermaid, custom] })
    const src = '| a |\n| - |\n| b |\n\n```mermaid\nA\n```\n\n<some-custom-block/>\n'
    const b = m.fromMarkdown(src)
    expect([0, 1, 2].map((i) => b.doc.child(i).type.name)).toEqual(['table', 'mermaid', 'custom_block'])
    expectEdit(m, src, setAttrs('mermaid', { code: 'B' }), src.replace('A', 'B'))
  })
})
