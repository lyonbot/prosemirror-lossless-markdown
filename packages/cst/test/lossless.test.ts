import { describe, expect, it } from 'vitest'
import { allSamples } from '@lyonbot/markdown-corpus'
import { type CstNode, parse, print } from '../src/index.ts'

function leaves(node: CstNode, out: CstNode[] = []): CstNode[] {
  if (node.children.length === 0) out.push(node)
  else for (const c of node.children) leaves(c, out)
  return out
}

function assertNested(node: CstNode): void {
  let cursor = node.start
  for (const child of node.children) {
    expect(child.start, `${child.type} starts where previous sibling ended, inside ${node.type}`).toBe(cursor)
    assertNested(child)
    cursor = child.end
  }
  if (node.children.length > 0) expect(cursor, `children of ${node.type} reach its end`).toBe(node.end)
}

describe('parse', () => {
  it('returns a root node spanning the whole source', () => {
    const doc = parse('a *b*\n')
    expect(doc.root.type).toBe('document')
    expect([doc.root.start, doc.root.end]).toEqual([0, 6])
  })

  it('exposes syntax markers as their own leaves', () => {
    const doc = parse('a *b*\n')
    expect(leaves(doc.root).map((n) => [n.type, doc.source.slice(n.start, n.end)])).toEqual([
      ['data', 'a '],
      ['emphasisSequence', '*'],
      ['data', 'b'],
      ['emphasisSequence', '*'],
      ['lineEnding', '\n'],
    ])
  })
})

describe('losslessness', () => {
  it.each(allSamples)('$name: print(parse(src)) === src', ({ markdown }) => {
    expect(print(parse(markdown))).toBe(markdown)
  })

  it.each(allSamples)('$name: every node is exactly tiled by its children', ({ markdown }) => {
    const doc = parse(markdown)
    expect([doc.root.start, doc.root.end]).toEqual([0, markdown.length])
    assertNested(doc.root)
  })

  it('preserves a byte order mark', () => {
    const src = '﻿# hi\n'
    expect(print(parse(src))).toBe(src)
  })
})
