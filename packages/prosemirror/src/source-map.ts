import type { Node } from 'prosemirror-model'
import type { Bound } from './from-markdown.ts'
import type { BlockSource, InlineSegment } from './source-tree.ts'

/** Which side to resolve an ambiguous position or offset to: `-1` before, `1` after. */
export type Bias = -1 | 1

/**
 * Bidirectional mapping between ProseMirror positions in `bound.doc` and UTF-16
 * offsets in `bound.source`. Inputs out of range are clamped. `bias` defaults to `-1`.
 *
 * Inside a textblock's content:
 * - A position between two document characters maps to the boundary between
 *   their source units. When syntax (delimiters, trivia) lies between those
 *   units, `-1` gives the end of the earlier unit, `1` the start of the later.
 * - An offset strictly inside an atomic unit (escape, character reference,
 *   break, atom) maps to the position before (`-1`) or after (`1`) its content;
 *   an offset inside syntax maps to the one position at that syntax.
 *
 * Between blocks (a position at child index `i` of a non-textblock node):
 * - `toOffset` gives `child(i - 1).to` under `-1` (the parent's `contentFrom`
 *   when `i` is 0), and `child(i).from` under `1` (the parent's `contentTo` when
 *   `i` is past the last child).
 * - `fromOffset` resolves to the innermost node whose range contains the
 *   offset. Offsets in a block's opening syntax (before `contentFrom`) map to
 *   the position before the block under `-1`, else to its content start; offsets
 *   in its closing syntax map to its content end under `-1`, else after the
 *   block; offsets inside a leaf atom map before / after it. Offsets in trivia
 *   between siblings map to the position between them.
 *
 * For every position `p` inside a textblock and any biases,
 * `fromOffset(toOffset(p, b), b') === p` — except positions strictly inside a
 * unit producing several characters (a partially consumed tab, a reference
 * decoding to a surrogate pair), which have no offset of their own and map to
 * the unit's edges. `toOffset` with a fixed bias is non-decreasing in `p`.
 */
export interface SourceMap {
  toOffset(pos: number, bias?: Bias): number
  fromOffset(offset: number, bias?: Bias): number
}

/** Build the {@link SourceMap} of a bound document. Cheap: it walks `bound.tree` on each query. */
export function createSourceMap(bound: Bound): SourceMap {
  const { doc, tree, source } = bound
  return {
    toOffset(pos, bias = -1) {
      return toOffsetIn(doc, tree, 0, clamp(pos, 0, doc.content.size), bias)
    },
    fromOffset(offset, bias = -1) {
      return fromOffsetIn(doc, tree, 0, clamp(offset, tree.contentFrom, Math.min(tree.contentTo, source.length)), bias)
    },
  }
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(Math.max(n, lo), hi)
}

/** `start`: document position of `node`'s content start; `pos` lies within its content. */
function toOffsetIn(node: Node, src: BlockSource, start: number, pos: number, bias: Bias): number {
  if (src.inline) return inlineToOffset(src, src.inline.segments, pos - start, bias)
  let childStart = start
  for (let i = 0; i < node.childCount; i++) {
    const child = node.child(i)
    const childSrc = src.children[i]!
    if (pos === childStart) return bias < 0 ? (src.children[i - 1]?.to ?? src.contentFrom) : childSrc.from
    const childEnd = childStart + child.nodeSize
    if (pos < childEnd) return toOffsetIn(child, childSrc, childStart + 1, pos, bias)
    childStart = childEnd
  }
  return bias < 0 ? (src.children[src.children.length - 1]?.to ?? src.contentFrom) : src.contentTo
}

function inlineToOffset(src: BlockSource, segments: readonly InlineSegment[], p: number, bias: Bias): number {
  if (bias < 0) {
    let result = src.contentFrom
    for (const seg of segments) {
      if (seg.size === 0) continue
      if (seg.pos + seg.size <= p) result = seg.to
      else {
        if (seg.pos < p) result = seg.kind === 'literal' ? seg.from + (p - seg.pos) : seg.from
        break
      }
    }
    return result
  }
  for (const seg of segments) {
    if (seg.size === 0 || seg.pos + seg.size <= p) continue
    if (seg.kind === 'literal') return seg.from + (p - seg.pos)
    return seg.pos === p ? seg.from : seg.to
  }
  return src.contentTo
}

/** `offset` lies within `[src.contentFrom, src.contentTo]`; `start` is the position of `node`'s content start. */
function fromOffsetIn(node: Node, src: BlockSource, start: number, offset: number, bias: Bias): number {
  if (src.inline) return start + inlineFromOffset(src.inline.segments, offset, bias)

  let hit = -1
  for (let i = 0; i < src.children.length; i++) {
    const c = src.children[i]!
    if (c.from <= offset && offset <= c.to) {
      hit = i
      // A zero-width block (the empty paragraph after a document-ending atom) owns an offset its predecessor merely ends at.
      const next = src.children[i + 1]
      if (bias < 0 && !(c.to === offset && next && next.from === offset && next.to === offset)) break
    } else if (c.from > offset) break
  }

  let childStart = start
  if (hit < 0) {
    for (let i = 0; i < node.childCount && src.children[i]!.to <= offset; i++) childStart += node.child(i).nodeSize
    return childStart
  }
  for (let i = 0; i < hit; i++) childStart += node.child(i).nodeSize
  const child = node.child(hit)
  const c = src.children[hit]!
  const childEnd = childStart + child.nodeSize
  if (child.isLeaf) {
    if (offset === c.from) return childStart
    if (offset === c.to) return childEnd
    return bias < 0 ? childStart : childEnd
  }
  if (offset < c.contentFrom) return bias < 0 ? childStart : fromOffsetIn(child, c, childStart + 1, c.contentFrom, bias)
  if (offset > c.contentTo) return bias > 0 ? childEnd : fromOffsetIn(child, c, childStart + 1, c.contentTo, bias)
  return fromOffsetIn(child, c, childStart + 1, offset, bias)
}

function inlineFromOffset(segments: readonly InlineSegment[], offset: number, bias: Bias): number {
  let end = 0
  for (const seg of segments) {
    if (offset < seg.from) break
    if (offset === seg.from) return seg.pos
    if (offset < seg.to) {
      if (seg.kind === 'literal') return seg.pos + (offset - seg.from)
      return bias < 0 ? seg.pos : seg.pos + seg.size
    }
    end = seg.pos + seg.size
  }
  return end
}
