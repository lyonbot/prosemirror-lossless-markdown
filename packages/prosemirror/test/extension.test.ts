import { describe, expect, it } from 'vitest'
import { type MarkdownExtension, MissingPrinterError, createMarkdown } from '../src/index.ts'
import { codeBlockNode } from '../src/entries/helpers.ts'

const types = (md: ReturnType<typeof createMarkdown>, src: string) => {
  const out: string[] = []
  md.fromMarkdown(src).doc.forEach((c) => out.push(c.type.name))
  return out
}

describe('createMarkdown', () => {
  it('applies CommonMark first, then extensions in order', () => {
    const md = createMarkdown({ extensions: [codeBlockNode({ name: 'a', lang: 'x' })] })
    expect(md.extensions.map((e) => e.name)).toEqual(['commonmark', 'codeBlockNode:a'])
    expect(Object.keys(md.schema.nodes)).toContain('a')
  })

  it('asks the last extension first; a declining converter passes to the previous one, CommonMark last', () => {
    const md = createMarkdown({ extensions: [codeBlockNode({ name: 'a', lang: ['x', 'y'] }), codeBlockNode({ name: 'b', lang: 'x' })] })
    expect(types(md, '```x\n```\n\n```y\n```\n\n```z\n```\n')).toEqual(['b', 'a', 'code_block'])
  })

  it('flattens nested lists and keeps the first extension of a name', () => {
    const a = codeBlockNode({ name: 'a', lang: 'x' })
    const shadow: MarkdownExtension = { ...codeBlockNode({ name: 'z', lang: 'x' }), name: a.name }
    const md = createMarkdown({ extensions: [[a, [shadow]]] })
    expect(md.extensions.map((e) => e.name)).toEqual(['commonmark', 'codeBlockNode:a'])
    expect(types(md, '```x\n```\n')).toEqual(['a'])
  })

  it('updateNodes transforms existing specs; an unknown type is a clear error', () => {
    const md = createMarkdown({ extensions: [{ name: 'tagged', updateNodes: { paragraph: (spec) => ({ ...spec, attrs: { tag: { default: 't' } } }) } }] })
    expect(md.fromMarkdown('a\n').doc.child(0).attrs).toEqual({ tag: 't' })
    expect(() => createMarkdown({ extensions: [{ name: 'bad', updateNodes: { nope: (s) => s } }] })).toThrow(/extension "bad" updates unknown node type "nope"/)
  })

  it('printers decline by returning undefined', () => {
    const md = createMarkdown({ extensions: [{ name: 'loud', printers: { blocks: { paragraph: (node) => (node.textContent === 'x' ? ['X'] : undefined) } } }] })
    const { schema } = md
    const doc = schema.node('doc', null, [schema.node('paragraph', null, [schema.text('x')]), schema.node('paragraph', null, [schema.text('y')])])
    expect(md.toMarkdown(doc).markdown).toBe('X\n\ny\n')
  })

  it('a node or mark type no printer accepts is a MissingPrinterError naming it', () => {
    const md = createMarkdown({ extensions: [{ name: 'hl', marks: { highlight: {} } }] })
    const { schema } = md
    const doc = schema.node('doc', null, [schema.node('paragraph', null, [schema.text('x', [schema.mark('highlight')])])])
    expect(() => md.toMarkdown(doc)).toThrow(MissingPrinterError)
    expect(() => md.toMarkdown(doc)).toThrow(/mark type "highlight"/)
  })

  it('documents of another schema are not semantically equal', () => {
    const a = createMarkdown()
    const b = createMarkdown()
    expect(a.semanticEq(a.fromMarkdown('x\n').doc, b.fromMarkdown('x\n').doc)).toBe(false)
  })
})
