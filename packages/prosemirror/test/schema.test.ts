import { Schema } from 'prosemirror-model'
import { describe, expect, it } from 'vitest'
import { schema, semanticEq, styleAttrs } from '../src/index.ts'

const { node, text } = {
  node: schema.node.bind(schema),
  text: schema.text.bind(schema),
}

describe('schema', () => {
  it('declares the CommonMark node and mark types', () => {
    expect(Object.keys(schema.nodes).sort()).toEqual(
      [
        'blockquote',
        'bullet_list',
        'code_block',
        'definition',
        'doc',
        'hard_break',
        'heading',
        'horizontal_rule',
        'html_block',
        'html_inline',
        'image',
        'list_item',
        'ordered_list',
        'paragraph',
        'soft_break',
        'text',
      ].sort(),
    )
    expect(Object.keys(schema.marks).sort()).toEqual(['code', 'em', 'link', 'strong'])
  })

  it('exposes style-hint attrs per type', () => {
    expect(styleAttrs(schema.nodes.heading!)).toEqual(['style'])
    expect(styleAttrs(schema.marks.em!)).toEqual(['marker'])
    expect(styleAttrs(schema.marks.link!)).toEqual(['kind', 'label'])
    expect(styleAttrs(schema.nodes.paragraph!)).toEqual([])
  })

  it('every style attr has a default, so editors can create nodes without hints', () => {
    for (const type of [...Object.values(schema.nodes), ...Object.values(schema.marks)]) {
      for (const name of styleAttrs(type)) expect(type.spec.attrs?.[name], `${type.name}.${name}`).toHaveProperty('default')
    }
  })

  it('renders soft_break as a space and definition as nothing visible', () => {
    expect(schema.nodes.soft_break!.spec.leafText?.(node('soft_break'))).toBe(' ')
    expect(schema.nodes.definition!.spec.toDOM).toBeTypeOf('function')
  })
})

describe('semanticEq', () => {
  it('ignores style attrs on nodes and marks', () => {
    const a = node('doc', null, [node('heading', { level: 1, style: 'atx' }, [text('x', [schema.mark('em', { marker: '*' })])])])
    const b = node('doc', null, [node('heading', { level: 1, style: 'setext' }, [text('x', [schema.mark('em', { marker: '_' })])])])
    expect(a.eq(b)).toBe(false)
    expect(semanticEq(a, b)).toBe(true)
  })

  it('compares semantic attrs, text and marks', () => {
    const h = (level: number) => node('doc', null, [node('heading', { level }, [text('x')])])
    expect(semanticEq(h(1), h(2))).toBe(false)
    const p = (s: string) => node('doc', null, [node('paragraph', null, s ? [text(s)] : [])])
    expect(semanticEq(p('a'), p('b'))).toBe(false)
    const strong = node('doc', null, [node('paragraph', null, [text('a', [schema.mark('strong')])])])
    expect(semanticEq(p('a'), strong)).toBe(false)
  })

  it('treats empty paragraphs as absent', () => {
    const para = node('paragraph', null, [text('a')])
    const empty = node('paragraph')
    expect(semanticEq(node('doc', null, [empty, para, empty]), node('doc', null, [para]))).toBe(true)
    const item = (c: ReturnType<typeof node>[]) => node('doc', null, [node('bullet_list', null, [node('list_item', null, c)])])
    expect(semanticEq(item([empty]), item([empty, empty]))).toBe(true)
    expect(semanticEq(item([empty]), item([para]))).toBe(false)
  })

  it('treats attrs of unknown types as semantic', () => {
    const custom = new Schema({
      nodes: schema.spec.nodes.append({
        widget: { group: 'block', atom: true, attrs: { kind: {}, look: { default: 'a' } }, styleAttrs: ['look'] },
      }),
      marks: schema.spec.marks,
    })
    const w = (kind: string, look: string) => custom.node('doc', null, [custom.node('widget', { kind, look })])
    expect(semanticEq(w('x', 'a'), w('x', 'b'))).toBe(true)
    expect(semanticEq(w('x', 'a'), w('y', 'a'))).toBe(false)
  })
})
