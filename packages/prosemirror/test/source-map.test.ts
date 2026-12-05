import { describe, expect, it } from 'vitest'
import { fromMarkdown } from '../src/index.ts'
import { createSourceMap } from '../src/entries/source-map.ts'

const map = (src: string) => createSourceMap(fromMarkdown(src))

describe('createSourceMap', () => {
  it('maps literal text exactly', () => {
    // doc: <p>ab</p>, positions 1..3 are inside the paragraph
    const sm = map('ab')
    expect([1, 2, 3].map((p) => sm.toOffset(p))).toEqual([0, 1, 2])
    expect([0, 1, 2].map((o) => sm.fromOffset(o))).toEqual([1, 2, 3])
  })

  it('positions next to syntax resolve by bias; default is -1', () => {
    // `x *a* y`: the doc position after `a` sits between `a` and the closing `*`
    const sm = map('x *a* y')
    expect(sm.toOffset(4)).toBe(4)
    expect(sm.toOffset(4, -1)).toBe(4)
    expect(sm.toOffset(4, 1)).toBe(5)
    expect(sm.toOffset(3, -1)).toBe(2)
    expect(sm.toOffset(3, 1)).toBe(3)
    // every offset inside a delimiter maps to the single doc position at that delimiter
    expect([sm.fromOffset(2, -1), sm.fromOffset(2, 1), sm.fromOffset(3)]).toEqual([3, 3, 3])
  })

  it('offsets inside atomic units resolve by bias', () => {
    // `a&copy;b`: doc text `a©b`
    const sm = map('a&copy;b')
    expect(sm.toOffset(2)).toBe(1)
    expect(sm.toOffset(3)).toBe(7)
    expect(sm.fromOffset(3, -1)).toBe(2)
    expect(sm.fromOffset(3, 1)).toBe(3)
    expect(sm.fromOffset(7)).toBe(3)
  })

  it('a soft break in a blockquote maps to its line ending and prefix', () => {
    // `> a\n> b`: doc(blockquote(p("a", soft_break, "b"))); paragraph content starts at pos 2
    const sm = map('> a\n> b')
    expect(sm.toOffset(3)).toBe(3)
    expect(sm.toOffset(4, 1)).toBe(6)
    expect(sm.fromOffset(5, -1)).toBe(3)
    expect(sm.fromOffset(5, 1)).toBe(4)
  })

  it('block boundaries map to sibling edges; gaps map to the boundary', () => {
    // `a\n\nb`: <p>a</p> spans pos 0..3, <p>b</p> spans 3..6
    const sm = map('a\n\nb')
    expect(sm.toOffset(0, -1)).toBe(0)
    expect(sm.toOffset(3, -1)).toBe(1)
    expect(sm.toOffset(3, 1)).toBe(3)
    expect(sm.toOffset(6, 1)).toBe(4)
    expect(sm.fromOffset(2)).toBe(3)
  })

  it('block opening syntax maps before the node (-1) or to the content start (1)', () => {
    const sm = map('# ab')
    expect(sm.fromOffset(1, -1)).toBe(0)
    expect(sm.fromOffset(1, 1)).toBe(1)
    expect(sm.toOffset(0, 1)).toBe(0)
    expect(sm.toOffset(1)).toBe(2)
  })

  it('atoms: inside maps before or after', () => {
    const sm = map('***\n')
    expect(sm.fromOffset(1, -1)).toBe(0)
    expect(sm.fromOffset(1, 1)).toBe(1)
    expect(sm.toOffset(1, -1)).toBe(3)
  })

  it('clamps out-of-range input', () => {
    const sm = map('a')
    expect(sm.fromOffset(-5)).toBe(1)
    expect(sm.fromOffset(99)).toBe(2)
    expect(sm.toOffset(99)).toBe(1)
  })
})
