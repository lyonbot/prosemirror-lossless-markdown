import { describe, expect, it } from 'vitest'
import { allSamples } from '@lyonbot/markdown-corpus'
import { type CstNode, leaves, nodeAt, parse, walk } from '../src/index.ts'

const doc = parse('a *b*\n')

describe('walk', () => {
  it('calls enter before and leave after the children, depth first', () => {
    const log: string[] = []
    walk(doc.root, {
      enter: (n) => void log.push(`+${n.type}`),
      leave: (n) => void log.push(`-${n.type}`),
    })
    expect(log[0]).toBe('+document')
    expect(log.at(-1)).toBe('-document')
    expect(log.indexOf('+emphasis')).toBeLessThan(log.indexOf('+emphasisSequence'))
    expect(log.indexOf('-emphasisSequence')).toBeLessThan(log.indexOf('-emphasis'))
  })

  it('skips the children of a node when enter returns false, but still calls leave', () => {
    const seen: string[] = []
    walk(doc.root, {
      enter: (n) => (n.type === 'emphasis' ? false : void seen.push(n.type)),
      leave: (n) => void (n.type === 'emphasis' && seen.push('left emphasis')),
    })
    expect(seen).toContain('left emphasis')
    expect(seen).not.toContain('emphasisSequence')
  })

  it('passes the parent to the visitor', () => {
    const parents = new Map<CstNode, CstNode | undefined>()
    walk(doc.root, { enter: (n, p) => void parents.set(n, p) })
    expect(parents.get(doc.root)).toBeUndefined()
    expect(parents.get(doc.root.children[0]!)).toBe(doc.root)
  })
})

describe('leaves', () => {
  it('yields the childless nodes in source order', () => {
    expect([...leaves(doc.root)].map((n) => doc.source.slice(n.start, n.end)).join('')).toBe(doc.source)
  })

  it('yields a leaf node itself', () => {
    const leaf = [...leaves(doc.root)][0]!
    expect([...leaves(leaf)]).toEqual([leaf])
  })
})

describe('nodeAt', () => {
  const src = 'a *b*\n'
  const d = parse(src)
  const types = (path: CstNode[]) => path.map((n) => n.type)

  it('returns the path from root to the deepest node containing the offset', () => {
    const path = nodeAt(d.root, 3)
    expect(path[0]).toBe(d.root)
    const last = path.at(-1)!
    expect(last.type).toBe('data')
    expect(src.slice(last.start, last.end)).toBe('b')
    expect(types(path)).toContain('emphasis')
  })

  it('at a boundary, bias 1 picks the node starting there and bias -1 the node ending there', () => {
    // offset 2 is between 'data "a "' and the emphasis opening sequence '*'
    expect(src.slice(2, 3)).toBe('*')
    const after = nodeAt(d.root, 2, 1).at(-1)!
    const before = nodeAt(d.root, 2, -1).at(-1)!
    expect([after.type, after.start]).toEqual(['emphasisSequence', 2])
    expect([before.type, before.end]).toEqual(['data', 2])
  })

  it('defaults to bias 1', () => {
    expect(nodeAt(d.root, 2)).toEqual(nodeAt(d.root, 2, 1))
  })

  it('stops at the root for the offsets only the root contains', () => {
    expect(nodeAt(d.root, 0, -1)).toEqual([d.root])
    expect(nodeAt(d.root, src.length, 1)).toEqual([d.root])
  })

  it('returns an empty path outside the root', () => {
    expect(nodeAt(d.root, -1)).toEqual([])
    expect(nodeAt(d.root, src.length + 1)).toEqual([])
  })

  it.each(allSamples.slice(0, 200))('$name: the last node of a path contains its offset', ({ markdown }) => {
    const { root } = parse(markdown)
    for (let o = 0; o <= markdown.length; o++) {
      for (const bias of [-1, 1] as const) {
        const path = nodeAt(root, o, bias)
        const n = path.at(-1)!
        expect(n.start <= o && o <= n.end).toBe(true)
        if (n.children.length === 0 && n !== root) expect(bias === 1 ? n.start <= o && o < n.end : n.start < o && o <= n.end).toBe(true)
      }
    }
  })
})
