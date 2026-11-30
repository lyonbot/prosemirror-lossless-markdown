import type { Node } from 'prosemirror-model'
import type { InlineMap, InlineSegment, MarkSpan, UnitKind } from './source-tree.ts'

/**
 * Accumulates a textblock's content and its {@link InlineMap} while converters
 * walk the source left to right. `cursor` is the source offset covered so far,
 * `pos` the content size produced so far.
 */
export interface InlineState {
  nodes: Node[]
  segments: InlineSegment[]
  marks: MarkSpan[]
  cursor: number
  pos: number
  /** Characters a backslash escapes inside code spans (GFM table cells: `|`); none in CommonMark. */
  codeEscapes?: string
}

/** Empty state for a textblock whose content starts at source offset `from`. */
export function createInlineState(from: number): InlineState {
  return { nodes: [], segments: [], marks: [], cursor: from, pos: 0 }
}

/** Append a segment starting at `state.cursor`; content nodes are appended by the caller. */
export function pushSegment(
  state: InlineState,
  to: number,
  seg: { kind: 'literal' } | { kind: 'unit'; unit: UnitKind; text: string } | { kind: 'break' | 'atom' | 'delimiter' | 'trivia' },
): void {
  if (to <= state.cursor && seg.kind !== 'unit' && seg.kind !== 'break' && seg.kind !== 'atom') return
  const size = seg.kind === 'literal' ? to - state.cursor : seg.kind === 'unit' ? seg.text.length : seg.kind === 'break' || seg.kind === 'atom' ? 1 : 0
  state.segments.push({ ...seg, from: state.cursor, to, pos: state.pos, size } as InlineSegment)
  state.cursor = to
  state.pos += size
}

/** Cover source the converters skipped (whitespace between mdast siblings, stripped prefixes) as trivia. */
export function fillTo(state: InlineState, to: number): void {
  if (to > state.cursor) pushSegment(state, to, { kind: 'trivia' })
}

/** A proposal for how one CST token contributes to decoded text, before alignment. */
export type Proposal =
  | { from: number; to: number; kind: 'literal' }
  | { from: number; to: number; kind: 'trivia' }
  | { from: number; to: number; kind: 'unit'; unit: UnitKind; text: string }

/** Result of {@link align}: aligned pieces, and whether a fallback `opaque` unit was needed. */
export interface Alignment {
  pieces: Proposal[]
  opaque: boolean
}

const STRIPPABLE = /[ \t]/

/**
 * Match proposals against the text a parser decoded from the same source.
 * Literal characters must equal the expected text, except that unmatched
 * spaces and tabs become trivia (CommonMark strips them around line endings);
 * units must produce exactly their text, except that an unmatched line ending
 * becomes trivia. If the source cannot be matched, the rest becomes a single
 * `opaque` unit producing the rest of `expected`.
 */
export function align(source: string, proposals: readonly Proposal[], expected: string): Alignment {
  const pieces: Proposal[] = []
  let i = 0
  const pushLiteral = (from: number, to: number) => {
    const last = pieces[pieces.length - 1]
    if (last?.kind === 'literal' && last.to === from) last.to = to
    else pieces.push({ from, to, kind: 'literal' })
  }
  const pushTrivia = (from: number, to: number) => {
    const last = pieces[pieces.length - 1]
    if (last?.kind === 'trivia' && last.to === from) last.to = to
    else pieces.push({ from, to, kind: 'trivia' })
  }
  const fail = (from: number): Alignment => {
    const to = proposals[proposals.length - 1]!.to
    pieces.push({ from, to, kind: 'unit', unit: 'opaque', text: expected.slice(i) })
    return { pieces, opaque: true }
  }

  for (const [n, p] of proposals.entries()) {
    if (p.kind === 'trivia') {
      const spaces = p.to > p.from && source[p.to - 1] === '\t' ? tabRemainder(source, proposals, n, expected, i) : 0
      if (spaces === 0) pushTrivia(p.from, p.to)
      else {
        if (p.to - 1 > p.from) pushTrivia(p.from, p.to - 1)
        pieces.push({ from: p.to - 1, to: p.to, kind: 'unit', unit: 'tab', text: ' '.repeat(spaces) })
        i += spaces
      }
    }
    else if (p.kind === 'unit') {
      if (expected.startsWith(p.text, i)) {
        pieces.push(p)
        i += p.text.length
      } else if (p.unit === 'lineEnding') pushTrivia(p.from, p.to)
      else return fail(p.from)
    } else {
      for (let o = p.from; o < p.to; o++) {
        const ch = source[o]!
        if (expected[i] === ch) {
          pushLiteral(o, o + 1)
          i++
        } else if (STRIPPABLE.test(ch)) pushTrivia(o, o + 1)
        else return fail(o)
      }
    }
  }
  if (i < expected.length) return fail(proposals[proposals.length - 1]?.to ?? 0)
  return { pieces, opaque: false }
}

/**
 * Spaces left over from a tab that ends the prefix proposal `n` and was only
 * partly consumed as indentation: the spaces `expected` has at `i` beyond those
 * the following proposals produce themselves.
 */
function tabRemainder(source: string, proposals: readonly Proposal[], n: number, expected: string, i: number): number {
  let want = 0
  while (expected[i + want] === ' ') want++
  let have = 0
  for (const p of proposals.slice(n + 1)) {
    const text = p.kind === 'unit' ? p.text : p.kind === 'literal' ? source.slice(p.from, p.to) : ''
    const lead = /^ */.exec(text)![0].length
    have += lead
    if (lead < text.length) break
  }
  return Math.max(0, want - have)
}

/** Trivia that may be folded into an adjacent line-ending segment: whitespace and blockquote markers. */
const ABSORBABLE = /^[ \t>]*$/

/**
 * Normalise a finished segment list into an {@link InlineMap} and the content
 * range it tiles: trivia next to a break or line-ending unit is folded into it,
 * adjacent literals are merged (except at the edge of a mark without
 * delimiters), and trivia at either edge is dropped from the content range.
 */
export function finishInline(source: string, state: InlineState, from: number): InlineMap & { contentFrom: number; contentTo: number } {
  const segs = state.segments.map((s) => ({ ...s }))
  const isLine = (s: InlineSegment | undefined) => s !== undefined && (s.kind === 'break' || (s.kind === 'unit' && s.unit === 'lineEnding'))
  const absorbable = (s: InlineSegment | undefined) => s !== undefined && s.kind === 'trivia' && ABSORBABLE.test(source.slice(s.from, s.to))

  // Edges of marks written without delimiters (GFM literal autolinks): literals must not merge across them.
  const edges = new Set<number>()
  for (const m of state.marks) {
    if (m.open.from === m.open.to) edges.add(m.open.from)
    if (m.close.from === m.close.to) edges.add(m.close.from)
  }
  const out: InlineSegment[] = []
  for (const seg of segs) {
    const last = out[out.length - 1]
    if (absorbable(seg) && isLine(last)) last!.to = seg.to
    else if (isLine(seg)) {
      // Trivia before the first content is the first line's own prefix: it stays trivia and is trimmed below.
      if (out.some((s) => s.kind !== 'trivia')) while (absorbable(out[out.length - 1])) seg.from = out.pop()!.from
      out.push(seg)
    } else if (seg.kind === 'literal' && last?.kind === 'literal' && last.to === seg.from && !edges.has(seg.from)) {
      last.to = seg.to
      last.size += seg.size
    } else out.push(seg)
  }

  let start = 0
  let end = out.length
  while (start < end && out[start]!.kind === 'trivia') start++
  while (end > start && out[end - 1]!.kind === 'trivia') end--
  const segments = out.slice(start, end)
  const contentFrom = segments[0]?.from ?? out[0]?.from ?? from
  const contentTo = segments[segments.length - 1]?.to ?? contentFrom
  return { segments, marks: state.marks, contentFrom, contentTo }
}
