import { gfm } from 'micromark-extension-gfm'
import { describe, expect, it } from 'vitest'
import { allSamples, fixtures } from '@lyonbot/markdown-corpus'
import { type CstNode, parse, print, walk } from '../src/index.ts'

const options = { extensions: [gfm()] }

function assertNested(node: CstNode): void {
  let cursor = node.start
  for (const child of node.children) {
    expect(child.start, `${child.type} starts where previous sibling ended, inside ${node.type}`).toBe(cursor)
    assertNested(child)
    cursor = child.end
  }
  if (node.children.length > 0) expect(cursor, `children of ${node.type} reach its end`).toBe(node.end)
}

describe('GFM', () => {
  it.each(allSamples)('$name: print(parse(src)) === src', ({ markdown }) => {
    expect(print(parse(markdown, options))).toBe(markdown)
  })

  it.each(allSamples)('$name: every node is exactly tiled by its children', ({ markdown }) => {
    const doc = parse(markdown, options)
    expect([doc.root.start, doc.root.end]).toEqual([0, markdown.length])
    assertNested(doc.root)
  })

  it('produces GFM-specific tokens for the gfm fixture', () => {
    const src = fixtures.find((f) => f.name === 'fixture gfm.md')!.markdown
    const types = new Set<string>()
    walk(parse(src, options).root, { enter: (n) => void types.add(n.type) })
    for (const t of [
      'table',
      'tableDelimiterRow',
      'taskListCheck',
      'strikethroughSequence',
      'literalAutolink',
      'gfmFootnoteCall',
      'gfmFootnoteDefinition',
    ]) {
      expect(types, t).toContain(t)
    }
  })
})
