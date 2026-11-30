import type { Node } from 'prosemirror-model'
import type { Edit } from './patch-inline.ts'
import type { BlockSource, InlineSegment } from './source-tree.ts'
import { charRef } from './syntax.ts'

/**
 * Splits and joins of text blocks patched by moving the source they already
 * have: a split inserts a separator at the split point, a join deletes the
 * source between the two contents. The tail of a split (and the second half
 * of a join) keeps its bytes, line prefixes and lazy lines included. Callers
 * verify the output like any patch and fall back to printing when the reused
 * prefixes are not valid where the content now stands.
 */

const isBreak = (node: Node | null | undefined) => node?.type.name === 'hard_break' || node?.type.name === 'soft_break'
const sameNode = (a: Node, b: Node) => a === b || a.eq(b)

/** The source range between the halves when `n1`, `n2` are `old` split at one text position; `null` otherwise. */
export interface SplitPoint {
  /** Replaced by the separator: the whitespace the split dropped, if any. */
  from: number
  to: number
  /** Text before `from` and after `to` that must be re-encoded as it now meets a line edge. */
  trail: { from: number; text: string }
  lead: { to: number; text: string }
  /** Levels split: 1 for a paragraph alone, 2 for a list item and its paragraph, … */
  depth: number
}

/**
 * Whether `n1` followed by `n2` is `old` split at one point in a paragraph
 * (at any depth: the containers on the path are split too, their other
 * children unchanged), with only spaces or tabs dropped at the split. Both
 * halves must keep some content, and the split must not cut a mark span or a
 * multi-character unit. Returns the source to replace by a separator.
 */
export function splitPoint(old: Node, src: BlockSource, n1: Node, n2: Node, source: string): SplitPoint | null {
  if (!old.sameMarkup(n1) || !old.sameMarkup(n2)) return null
  if (!old.isTextblock) {
    const i = n1.childCount - 1
    if (i < 0 || n2.childCount === 0 || i + n2.childCount !== old.childCount || !src.children[i]) return null
    for (let j = 0; j < i; j++) if (!sameNode(old.child(j), n1.child(j))) return null
    for (let j = 1; j < n2.childCount; j++) if (!sameNode(old.child(i + j), n2.child(j))) return null
    const inner = splitPoint(old.child(i), src.children[i]!, n1.child(i), n2.child(0), source)
    return inner && { ...inner, depth: inner.depth + 1 }
  }
  if (old.type.name !== 'paragraph' || !src.inline) return null
  const size = old.content.size
  const k1 = n1.content.size
  const k2 = size - n2.content.size
  if (k1 === 0 || k2 === size || k1 > k2) return null
  if (!old.content.cut(0, k1).eq(n1.content) || !old.content.cut(k2).eq(n2.content)) return null
  if (isBreak(n1.lastChild) || isBreak(n2.firstChild)) return null
  let dropped = true
  old.content.cut(k1, k2).forEach((c) => {
    if (!c.isText || !/^[ \t]*$/.test(c.text!)) dropped = false
  })
  if (!dropped) return null
  const from = cutOffset(src, k1, 'first')
  const to = cutOffset(src, k2, 'last')
  if (from === null || to === null || from > to) return null
  const trail = edgeWhitespace(src, source, from, -1)
  const lead = edgeWhitespace(src, source, to, 1)
  return { from, to, trail: { from: trail.at, text: trail.text }, lead: { to: lead.at, text: lead.text }, depth: 1 }
}

/** The edit splitting at `point` with `separator` (line ending, blank lines, prefixes and the new block's opening syntax). */
export function splitEdit(point: SplitPoint, separator: string): Edit {
  return { from: point.trail.from, to: point.lead.to, text: point.trail.text + separator + point.lead.text }
}

/**
 * Edits joining `o1` and `o2` (adjacent siblings with sources `s1`, `s2`)
 * into `n`, where `n` is `o1` with the first text block of `o2` appended to
 * its last one (at any depth; the containers on the path are joined too):
 * the source between the two contents goes, as does `o2`'s own syntax after
 * its content. Whitespace written as a character reference at the joined
 * edges is written plainly. `null` when `n` is not such a join.
 */
export function joinEdits(o1: Node, s1: BlockSource, o2: Node, s2: BlockSource, n: Node, source: string): Edit[] | null {
  if (!o1.sameMarkup(n)) return null
  if (!o1.isTextblock) {
    if (o2.type !== o1.type || o1.childCount === 0 || o2.childCount === 0) return null
    const i = o1.childCount - 1
    if (n.childCount !== i + o2.childCount) return null
    for (let j = 0; j < i; j++) if (!sameNode(o1.child(j), n.child(j))) return null
    for (let j = 1; j < o2.childCount; j++) if (!sameNode(o2.child(j), n.child(i + j))) return null
    const c1 = s1.children[i]
    const c2 = s2.children[0]
    if (!c1 || !c2) return null
    return joinEdits(o1.child(i), c1, o2.child(0), c2, n.child(i), source)
  }
  if (!o2.isTextblock || o1.type.spec.code || o2.type.spec.code || !s1.inline || !s2.inline) return null
  if (o1.content.size === 0 || o2.content.size === 0 || !n.content.eq(o1.content.append(o2.content))) return null
  const trail = entityWhitespace(s1.inline.segments, s1.contentTo, -1)
  const lead = entityWhitespace(s2.inline.segments, s2.contentFrom, 1)
  const edits: Edit[] = [{ from: trail.at, to: lead.at, text: trail.text + lead.text }]
  if (s2.to > s2.contentTo) edits.push({ from: s2.contentTo, to: s2.to, text: '' })
  return edits
}

/**
 * A source offset for content position `k` with every mark span wholly on one
 * side; `first` / `last` picks among several (delimiters and trivia between).
 * `null` when `k` lies inside a mark span or a multi-character unit.
 */
function cutOffset(src: BlockSource, k: number, pick: 'first' | 'last'): number | null {
  const { segments, marks } = src.inline!
  if (marks.some((m) => m.posFrom < k && k < m.posTo)) return null
  let min = src.contentFrom
  let max = src.contentTo
  for (const m of marks) {
    if (m.posTo <= k) min = Math.max(min, m.close.to)
    if (m.posFrom >= k) max = Math.min(max, m.open.from)
  }
  const candidates: number[] = []
  for (const s of segments) {
    if (s.pos < k && k < s.pos + s.size) {
      if (s.kind !== 'literal') return null
      candidates.push(s.from + (k - s.pos))
    }
    if (s.pos === k) candidates.push(s.from)
    if (s.pos + s.size === k) candidates.push(s.to)
  }
  const valid = candidates.filter((o) => o >= min && o <= max).sort((a, b) => a - b)
  if (valid.length === 0) return null
  return pick === 'first' ? valid[0]! : valid[valid.length - 1]!
}

const segmentAt = (src: BlockSource, offset: number) => src.inline!.segments.find((s) => s.from <= offset && offset < s.to)

/**
 * Literal spaces and tabs ending (`dir` -1) or starting (`dir` 1) at `offset`,
 * which will meet a line edge: the range to replace (`at` is its far end) and
 * the replacement, character references.
 */
function edgeWhitespace(src: BlockSource, source: string, offset: number, dir: -1 | 1): { at: number; text: string } {
  let at = offset
  for (;;) {
    const o = dir < 0 ? at - 1 : at
    if (o < src.contentFrom || o >= src.contentTo || (source[o] !== ' ' && source[o] !== '\t') || segmentAt(src, o)?.kind !== 'literal') break
    at += dir
  }
  const ws = dir < 0 ? source.slice(at, offset) : source.slice(offset, at)
  return { at, text: [...ws].map(charRef).join('') }
}

/**
 * Whitespace character references ending (`dir` -1) or starting (`dir` 1) at
 * `offset`, which will no longer be at a line edge: the range to replace (`at`
 * is its far end) and the replacement, the plain characters.
 */
function entityWhitespace(segments: readonly InlineSegment[], offset: number, dir: -1 | 1): { at: number; text: string } {
  let at = offset
  let text = ''
  for (;;) {
    const s = segments.find((x) => (dir < 0 ? x.to === at : x.from === at) && x.to > x.from)
    if (!s || s.kind !== 'unit' || s.unit !== 'charref' || !/^[ \t]$/.test(s.text)) break
    text = dir < 0 ? s.text + text : text + s.text
    at = dir < 0 ? s.from : s.to
  }
  return { at, text }
}
