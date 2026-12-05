import type { Nodes, Parent } from 'mdast'
import { fromMarkdown as parseMdast } from 'mdast-util-from-markdown'
import type { Node } from 'prosemirror-model'
import { expect } from 'vitest'
import { type Bound, type Markdown, commonmarkMarkdown } from '../src/index.ts'
import { type BlockSource, createSourceMap } from '../src/entries/source-map.ts'

/** Visit every block node with its source description and the document position of its content start. */
export function eachBlock(node: Node, src: BlockSource, start: number, f: (node: Node, src: BlockSource, start: number) => void): void {
  f(node, src, start)
  if (src.inline) return
  let pos = start
  node.forEach((child, _offset, i) => {
    eachBlock(child, src.children[i]!, pos + 1, f)
    pos += child.nodeSize
  })
}


/** Text values mdast decodes, concatenated; line endings stay as in the source. */
function mdastText(node: Nodes): string {
  if (node.type === 'text' || node.type === 'inlineCode' || node.type === 'code') return node.value
  return ((node as Partial<Parent>).children ?? []).map(mdastText).join('')
}

/**
 * The document's text in mdast's terms: text nodes, plus each soft break and
 * each line ending in code (which the document holds as `\n`, or a space in
 * code spans) written as the raw line ending of its source segment.
 */
function docText(bound: Bound): string {
  let out = ''
  const eol = (from: number, to: number) => /\r\n|\r|\n/.exec(bound.source.slice(from, to))![0]
  eachBlock(bound.doc, bound.tree, 0, (node, src) => {
    if (!src.inline) return
    for (const seg of src.inline.segments) {
      if (seg.kind === 'unit' && seg.unit === 'lineEnding') out += eol(seg.from, seg.to)
      else if (seg.kind === 'break' && node.childAfter(seg.pos).node!.type.name === 'soft_break') out += eol(seg.from, seg.to)
      else if (seg.size > 0 && seg.kind !== 'break' && seg.kind !== 'atom') out += node.textBetween(seg.pos, seg.pos + seg.size)
    }
  })
  return out
}

/**
 * Content positions strictly inside a unit producing several characters (a
 * tab expanded to spaces, a reference decoding to a surrogate pair) have no
 * source offset of their own, so they cannot round-trip. All others must.
 */
function insideMultiCharUnit(src: BlockSource, p: number): boolean {
  return src.inline!.segments.some((s) => s.kind === 'unit' && s.pos < p && p < s.pos + s.size)
}


/** The SourceTree mirrors the document; ranges are nested, ordered and in bounds. */
export function checkTree(bound: Bound): void {
  const { doc, tree, source } = bound
  expect([tree.from, tree.to]).toEqual([0, source.length])
  eachBlock(doc, tree, 0, (node, src) => {
    expect(src.from).toBeGreaterThanOrEqual(0)
    expect(src.from <= src.contentFrom && src.contentFrom <= src.contentTo && src.contentTo <= src.to, `${node.type.name} ranges ${JSON.stringify(src)}`).toBe(true)
    expect(src.to).toBeLessThanOrEqual(source.length)
    if (node.isTextblock) {
      expect(src.inline).not.toBeNull()
      expect(src.children).toEqual([])
      return
    }
    expect(src.inline).toBeNull()
    expect(src.children.length).toBe(node.childCount)
    let cursor = src.contentFrom
    for (const c of src.children) {
      expect(c.from, `child of ${node.type.name} starts after previous sibling`).toBeGreaterThanOrEqual(cursor)
      cursor = c.to
    }
    expect(cursor).toBeLessThanOrEqual(src.contentTo)
  })
}

/** Inline segments tile each textblock's content and decode to its content. */
export function checkSegments(bound: Bound): void {
  const { doc, tree, source } = bound
  eachBlock(doc, tree, 0, (node, src) => {
    if (!src.inline) return
    const segs = src.inline.segments
    let at = src.contentFrom
    let pos = 0
    for (const seg of segs) {
      const where = `${node.type.name} segment ${JSON.stringify(seg)}`
      expect([seg.from, seg.pos], where).toEqual([at, pos])
      expect(seg.to, where).toBeGreaterThan(seg.from)
      const raw = source.slice(seg.from, seg.to)
      const content = node.textBetween(seg.pos, seg.pos + seg.size, undefined, () => '￼')
      switch (seg.kind) {
        case 'literal':
          expect(content, where).toBe(raw)
          break
        case 'unit':
          expect(content, where).toBe(seg.text)
          if (seg.unit === 'escape') expect(raw, where).toBe(`\\${seg.text}`)
          if (seg.unit === 'charref') expect(raw, where).toMatch(/^&(#[0-9]{1,7}|#[xX][0-9a-fA-F]{1,6}|[a-zA-Z][a-zA-Z0-9]*);$/)
          if (seg.unit === 'lineEnding') expect(raw, where).toMatch(/^[ \t]*(\r\n|\n|\r)/)
          if (seg.unit === 'tab') expect(raw, where).toContain('\t')
          break
        case 'break':
        case 'atom': {
          const child = node.childAfter(seg.pos).node
          expect(seg.size, where).toBe(1)
          if (seg.kind === 'break') expect(child?.type.name, where).toMatch(/^(soft|hard)_break$/)
          else expect(child?.isLeaf && !child.isText, where).toBe(true)
          break
        }
        default:
          expect(seg.size, where).toBe(0)
      }
      at = seg.to
      pos += seg.size
    }
    expect(at).toBe(src.contentTo)
    expect(pos).toBe(node.content.size)
  })
}

/** The document's text equals what mdast decodes from the source (parsed with `md`'s syntax extensions). */
export function checkText(bound: Bound, md: Markdown = commonmarkMarkdown): void {
  const options = { extensions: md.extensions.flatMap((e) => e.micromark ?? []), mdastExtensions: md.extensions.flatMap((e) => e.mdast ?? []) }
  expect(docText(bound)).toBe(mdastText(parseMdast(bound.source, options)))
}

/** Positions inside textblocks round-trip through offsets; toOffset is monotonic. */
export function checkMapping(bound: Bound): void {
  const map = createSourceMap(bound)
  const size = bound.doc.content.size
  for (const bias of [-1, 1] as const) {
    let prev = -1
    for (let p = 0; p <= size; p++) {
      const o = map.toOffset(p, bias)
      expect(o, `toOffset(${p}, ${bias}) after ${prev}`).toBeGreaterThanOrEqual(prev)
      prev = o
    }
  }
  eachBlock(bound.doc, bound.tree, 0, (node, src, start) => {
    if (!node.isTextblock) return
    for (let p = start; p <= start + node.content.size; p++) {
      if (insideMultiCharUnit(src, p - start)) continue
      for (const b of [-1, 1] as const) {
        for (const b2 of [-1, 1] as const) expect(map.fromOffset(map.toOffset(p, b), b2), `pos ${p} biases ${b},${b2}`).toBe(p)
      }
    }
  })
}
