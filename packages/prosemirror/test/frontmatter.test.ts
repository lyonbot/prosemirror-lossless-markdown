import { describe, expect, it } from 'vitest'
import { createMarkdown } from '../src/index.ts'
import { frontmatter, getFrontmatter, jsonFrontmatter } from '../src/entries/frontmatter.ts'
import { gfm } from '../src/entries/gfm.ts'

const md = createMarkdown({ extensions: [gfm(), frontmatter({ formats: ['yaml', 'toml', jsonFrontmatter] })] })

const roundTrip = (src: string) => {
  const bound = md.fromMarkdown(src)
  bound.doc.check()
  const out = md.toMarkdown(bound.doc, bound)
  return { bound, out }
}

describe('frontmatter', () => {
  it.each([
    ['yaml', '---\ntitle: A\ntags: [x]\n---\n# Hi\n'],
    ['toml', '+++\ntitle = "A"\n+++\n\ntext\n'],
    ['json', ';;;\n{"a": 1}\n;;;\ntext\n'],
    ['yaml', '---  \r\na: 1\r\n\r\n# c\r\n---\t\r\n\r\nbody\r\n'],
    ['yaml', '---\n---\nx'],
    ['yaml', '---\na: 1\n---\n'],
    ['yaml', '---\na: 1\n---'],
  ])('%s: untouched source is byte-identical', (format, src) => {
    const { bound, out } = roundTrip(src)
    expect(getFrontmatter(bound.doc)?.format).toBe(format)
    expect(out.markdown).toBe(src)
    expect(out.faithful).toBe(true)
  })

  it('stores a normalised value', () => {
    expect(getFrontmatter(md.fromMarkdown('---\r\na: 1\r\nb: 2\r\n---\r\nx').doc)).toEqual({ format: 'yaml', value: 'a: 1\nb: 2' })
  })

  it('only recognises it at the start', () => {
    const doc = md.fromMarkdown('\n---\na: 1\n---\n').doc
    expect(getFrontmatter(doc)).toBeNull()
  })

  it('changing the value rewrites only the block, keeping the fences', () => {
    const base = md.fromMarkdown('---\ntitle: A\n---\n\n# Hi\n')
    const fm = base.doc.firstChild!
    const doc = base.doc.copy(base.doc.content.replaceChild(0, fm.type.create({ ...fm.attrs, value: 'title: B\ndraft: true' })))
    const out = md.toMarkdown(doc, base)
    expect(out.markdown).toBe('---\ntitle: B\ndraft: true\n---\n\n# Hi\n')
    expect(out.faithful).toBe(true)
  })

  it('editing the body leaves the front matter bytes alone', () => {
    const base = md.fromMarkdown('---  \r\na:   1\r\n---\r\n\r\n# Hi\r\n')
    const heading = base.doc.child(1)
    const next = base.doc.copy(base.doc.content.replaceChild(1, heading.type.create(heading.attrs, base.doc.type.schema.text('Yo'))))
    expect(md.toMarkdown(next, base).markdown).toBe('---  \r\na:   1\r\n---\r\n\r\n# Yo\r\n')
  })

  it('removing and adding front matter', () => {
    const base = md.fromMarkdown('---\na: 1\n---\n\ntext\n')
    const without = base.doc.copy(base.doc.content.cut(base.doc.firstChild!.nodeSize))
    expect(md.toMarkdown(without, base).markdown).toBe('text\n')
    const plain = md.fromMarkdown('text\n')
    const fm = md.schema.nodes.frontmatter!.create({ value: 'a = 1', format: 'toml' })
    const withFm = plain.doc.copy(plain.doc.content.addToStart(fm))
    expect(md.toMarkdown(withFm, plain).markdown).toBe('+++\na = 1\n+++\n\ntext\n')
  })

  it('the schema allows it only first', () => {
    const fm = md.schema.nodes.frontmatter!.create({ value: 'a: 1' })
    const p = md.schema.nodes.paragraph!.create()
    expect(() => md.schema.nodes.doc!.create(null, [p, fm, p]).check()).toThrow()
    md.schema.nodes.doc!.create(null, [fm, p]).check()
  })

  it('works without frontmatter', () => {
    expect(roundTrip('# x\n').out.markdown).toBe('# x\n')
  })
})
