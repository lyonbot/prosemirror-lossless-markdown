import { Mark, type Node } from 'prosemirror-model'
import type { TextblockPatchOptions } from './extension.ts'
import type { PrintContext } from './print-context.ts'
import { verified } from './print-block.ts'
import { printInline } from './print-inline.ts'
import { markEq } from './semantic-eq.ts'
import type { BlockSource, InlineSegment, MarkSpan } from './source-tree.ts'

/** A replacement of `[from, to)` of the base source by `text`. */
export interface Edit {
  from: number
  to: number
  text: string
}

/** Where a text block sits: what a new line inside it starts with, and how its content is printed. */
export interface TextblockEnv extends Omit<TextblockPatchOptions, 'ctx'> {
  source: string
  eol: string
  /** Container prefix of new lines (`> `, list indentation). */
  prefix: string
  ctx: PrintContext
  /** Start of the block's source, for headings: whether it is written ATX (`#`) or setext. */
  headingFrom?: number
}

/**
 * A mark span of the old text block as a tree node: spans nest by source
 * range (they come from a parse tree), and each node's `items` are the
 * segments and child spans directly inside it, in source order.
 */
interface SpanNode {
  mark: Mark | null
  /** Marks of this span and its ancestors: the marks open anywhere inside it. */
  chain: Mark[]
  parent: SpanNode | null
  posFrom: number
  posTo: number
  /** Source of the whole span, delimiters included. */
  outerFrom: number
  outerTo: number
  /** Source between the delimiters. */
  innerFrom: number
  innerTo: number
  items: Item[]
}

type Item = { seg: InlineSegment; span?: undefined } | { span: SpanNode; seg?: undefined }

const itemPos = (it: Item): [number, number] => (it.span ? [it.span.posFrom, it.span.posTo] : [it.seg.pos, it.seg.pos + it.seg.size])
const itemSrc = (it: Item): [number, number] => (it.span ? [it.span.outerFrom, it.span.outerTo] : [it.seg.from, it.seg.to])

function buildSpanTree(old: Node, src: BlockSource): SpanNode {
  const inline = src.inline!
  const root: SpanNode = {
    mark: null,
    chain: [],
    parent: null,
    posFrom: 0,
    posTo: old.content.size,
    outerFrom: src.contentFrom,
    outerTo: src.contentTo,
    innerFrom: src.contentFrom,
    innerTo: src.contentTo,
    items: [],
  }
  const spans = [...inline.marks].sort((a, b) => a.open.from - b.open.from || b.close.to - a.close.to)
  const stack: SpanNode[] = [root]
  const all: SpanNode[] = []
  for (const s of spans) {
    while (stack.length > 1 && s.open.from >= stack[stack.length - 1]!.outerTo) stack.pop()
    const parent = stack[stack.length - 1]!
    const mark = markOf(old, s)
    const node: SpanNode = {
      mark,
      chain: mark ? [...parent.chain, mark] : parent.chain,
      parent,
      posFrom: s.posFrom,
      posTo: s.posTo,
      outerFrom: s.open.from,
      outerTo: s.close.to,
      innerFrom: s.open.to,
      innerTo: s.close.from,
      items: [],
    }
    parent.items.push({ span: node })
    stack.push(node)
    all.push(node)
  }
  const inDelimiter = (seg: InlineSegment) => all.some((n) => (seg.from >= n.outerFrom && seg.to <= n.innerFrom) || (seg.from >= n.innerTo && seg.to <= n.outerTo))
  for (const seg of inline.segments) {
    if (inDelimiter(seg)) continue
    let owner = root
    for (const n of all) if (seg.from >= n.innerFrom && seg.to <= n.innerTo && n.innerTo - n.innerFrom <= owner.innerTo - owner.innerFrom) owner = n
    owner.items.push({ seg })
  }
  const sort = (n: SpanNode) => {
    n.items.sort((a, b) => itemSrc(a)[0] - itemSrc(b)[0])
    for (const it of n.items) if (it.span) sort(it.span)
  }
  sort(root)
  return root
}

function markOf(old: Node, span: MarkSpan): Mark | null {
  const node = old.childAfter(span.posFrom).node
  return node?.marks.find((m) => m.type.name === span.mark) ?? null
}

const hasAll = (marks: readonly Mark[], required: readonly Mark[]) => required.every((r) => marks.some((m) => markEq(m, r)))
/** Whether a span is delimited by runs of `*`, `_` or `~`, which open and close only when not next to whitespace. */
const isDelimiterRun = (n: SpanNode, source: string) => n.mark !== null && /^(?:\*+|_+|~+)$/.test(source.slice(n.outerFrom, n.innerFrom))

/**
 * Edits turning the source of text block `old` into one for `next` (same
 * type and attrs), replacing as little as possible. Returns `null` when the
 * block must be reprinted whole (it had no content source to patch). With
 * `whole`, the entire content range is reprinted (the `textblock` escalation
 * level), trying stricter escaping until a local re-parse gives `next` back.
 *
 * Changed regions come from {@link diffHunks}; each is placed independently,
 * and hunks whose placements meet are merged and placed again. A placement's
 * replaced range is chosen by one rule: it lies inside one mark span `X`
 * (or the block content) and covers whole items of it — segments, or child
 * spans with their delimiters — except that literal segments may be cut
 * anywhere. `X` must keep non-empty content, every new node must carry all
 * marks open in `X`, and no mark may continue across either end of the range
 * (it would be printed as two adjacent spans); each violation widens the range
 * to the offending item or to `X`'s parent, so the result is always properly
 * nested. A change of mark attrs alone rewrites only the affected delimiters
 * (see {@link retagDelimiters}).
 */
export function patchTextblock(old: Node, src: BlockSource, next: Node, env: TextblockEnv, whole: boolean): Edit[] | null {
  if (!src.inline || src.contentFrom === src.contentTo) return null
  const isCode = old.type.spec.code === true
  if (whole && env.printWhole) return [{ from: src.contentFrom, to: src.contentTo, text: env.printWhole(next) }]
  if (whole) {
    const print = (ctx: PrintContext) => render(next, 0, next.content.size, null, src, src.contentFrom, src.contentTo, { ...env, ctx }, isCode)
    const text = isCode ? print(env.ctx) : verified(next, env.ctx, (ctx) => blockLines(next, print(ctx), env)).join('\n')
    return [{ from: src.contentFrom, to: src.contentTo, text: isCode ? text : stripBlockSyntax(next, text, env) }]
  }

  const root = buildSpanTree(old, src)
  const retagged = retagDelimiters(root, old, next, env)
  if (retagged) return retagged
  let hunks = diffHunks(old, next).map((h) => widenOverEdgeEntities(h, old, src))
  for (;;) {
    const placed = hunks.map((h) => place(root, old, next, h, env.source))
    const clash = placed.findIndex((p, i) => i > 0 && placed[i - 1]!.hi >= p.lo)
    if (clash < 0) return placed.map((p) => trimEdit({ from: p.S, to: p.E, text: render(next, p.newFrom, p.newTo, p.x, src, p.S, p.E, env, isCode) }, env.source))
    const a = hunks[clash - 1]!
    const b = hunks[clash]!
    const la = placed[clash - 1]!
    const lb = placed[clash]!
    // Merge two hunks whose widened ranges meet: one hunk covering both widened ranges.
    const merged: Hunk = { a0: la.lo, a1: lb.hi, b0: la.lo + (a.b0 - a.a0), b1: lb.hi + (b.b1 - b.a1) }
    hunks = [...hunks.slice(0, clash - 1), merged, ...hunks.slice(clash + 1)]
  }
}

/**
 * `edit` as a bare insertion or deletion when that is all it does: a
 * placement covers whole items (an atom, a span's delimiters), so turning an
 * empty element `<b></b>` into `<b>x</b>` would otherwise rewrite both tags.
 * Replacements that change bytes on both sides are kept whole.
 */
function trimEdit(edit: Edit, source: string): Edit {
  const { from, to, text } = edit
  const old = source.slice(from, to)
  if (old === text) return edit
  const [long, short] = text.length > old.length ? [text, old] : [old, text]
  let i = 0
  while (i < short.length && long[i] === short[i]) i++
  if (!long.endsWith(short.slice(i))) return edit
  return text.length > old.length ? { from: from + i, to: from + i, text: text.slice(i, i + text.length - old.length) } : { from: from + i, to: from + i + old.length - text.length, text: '' }
}

/**
 * Edits for a change of mark attrs alone (a link's destination, an HTML
 * mark's opening tag): the content is unchanged but for marks, and every
 * position whose marks changed lies in an old span whose mark is replaced,
 * over exactly that span, by one other mark of its type. Only the delimiters
 * of those spans are rewritten. `null` when the change is anything else, or
 * a span's content doubles as syntax (see {@link contentEditable}).
 */
function retagDelimiters(root: SpanNode, old: Node, next: Node, env: TextblockEnv): Edit[] | null {
  const size = old.content.size
  if (next.content.size !== size) return null
  const A = atoms(old, 0, size)
  const B = atoms(next, 0, size)
  if (A.length !== size || B.length !== size) return null
  const changed = new Set<number>()
  for (let i = 0; i < size; i++) {
    const a = A[i]!
    const b = B[i]!
    if (a.ch !== b.ch || (a.ch === null && !a.node.mark([]).eq(b.node.mark([])))) return null
    if (!Mark.sameSet(a.node.marks, b.node.marks)) changed.add(i)
  }
  if (changed.size === 0) return null
  const edits: Edit[] = []
  const covered = new Set<number>()
  const visit = (x: SpanNode) => {
    for (const it of x.items) if (it.span) visit(it.span)
    const m = x.mark
    if (!m || x.posFrom === x.posTo) return
    const m2 = B[x.posFrom]!.node.marks.find((n) => n.type === m.type)
    if (!m2 || m2.eq(m) || !contentEditable(x, env.source, old, next, x.posFrom, x.posTo, 0, 0)) return
    for (let i = x.posFrom; i < x.posTo; i++) {
      const a = A[i]!.node.marks
      const b = B[i]!.node.marks
      if (!b.some((n) => n.eq(m2)) || !Mark.sameSet(m.removeFromSet(a), m2.removeFromSet(b))) return
    }
    const outside = (i: number) => i >= 0 && i < size && B[i]!.node.marks.some((n) => n.eq(m2))
    if (outside(x.posFrom - 1) || outside(x.posTo)) return
    const printer = env.ctx.printers.marks[m.type.name]
    if (!printer) return
    const content: Node[] = []
    next.content.cut(x.posFrom, x.posTo).forEach((n) => content.push(n))
    const open = printer.open(m2, content, env.ctx)
    const close = printer.close(m2, content, env.ctx)
    if (open !== env.source.slice(x.outerFrom, x.innerFrom)) edits.push({ from: x.outerFrom, to: x.innerFrom, text: open })
    if (close !== env.source.slice(x.innerTo, x.outerTo)) edits.push({ from: x.innerTo, to: x.outerTo, text: close })
    for (let i = x.posFrom; i < x.posTo; i++) covered.add(i)
  }
  visit(root)
  for (const i of changed) if (!covered.has(i)) return null
  return edits.sort((a, b) => a.from - b.from)
}

/** A changed region: old content `[a0, a1)` became new content `[b0, b1)`; content outside hunks is equal. */
interface Hunk {
  a0: number
  a1: number
  b0: number
  b1: number
}

/** Where one hunk is patched: span `x`, old positions `[lo, hi)`, source `[S, E)`, new positions `[newFrom, newTo)`. */
interface Placement {
  x: SpanNode
  lo: number
  hi: number
  S: number
  E: number
  newFrom: number
  newTo: number
}

/** Choose the span and source range for one hunk (see {@link patchTextblock}). */
function place(root: SpanNode, old: Node, next: Node, h: Hunk, source: string): Placement {
  const dl = h.b0 - h.a0
  const dr = h.b1 - h.a1
  const newNodesCarry = (x: SpanNode, lo: number, hi: number) => {
    let ok = true
    if (hi + dr > lo + dl)
      next.nodesBetween(lo + dl, hi + dr, (n) => {
        if (!hasAll(n.marks, x.chain)) ok = false
        return false
      })
    return ok
  }
  const valid = (x: SpanNode, lo: number, hi: number) =>
    x === root || (contentEditable(x, source, old, next, lo, hi, dl, dr) && newNodesCarry(x, lo, hi) && x.posTo + dr - (x.posFrom + dl) > 0)

  let lo = h.a0
  let hi = h.a1
  let x = root
  for (;;) {
    const child = x.items.find((it) => it.span && it.span.posFrom <= lo && hi <= it.span.posTo && valid(it.span, lo, hi))
    if (!child) break
    x = child.span!
  }

  let S = 0
  let E = 0
  for (;;) {
    if (!valid(x, lo, hi)) {
      lo = Math.min(lo, x.posFrom)
      hi = Math.max(hi, x.posTo)
      x = x.parent!
      continue
    }
    ;({ S, lo } = locateStart(x, lo))
    ;({ E, hi } = locateEnd(x, hi, S))
    const widened = widenForContinuity(x, next, lo, hi, dl, dr, S, E)
    if (widened === 'up') {
      lo = Math.min(lo, x.posFrom)
      hi = Math.max(hi, x.posTo)
      x = x.parent!
      continue
    }
    if (widened) {
      ;[lo, hi] = widened
      continue
    }
    return { x, lo, hi, S, E, newFrom: lo + dl, newTo: hi + dr }
  }
}

const isBreakNode = (node: Node | null | undefined) => node?.type.name === 'hard_break' || node?.type.name === 'soft_break'

/**
 * Widen a hunk over whitespace written as character references at a line
 * edge right next to it (`hello&#32;` before typing at its end): they were
 * encoded only because of the edge, and are printed again as the hunk's
 * surroundings now require. Entities elsewhere keep their spelling.
 */
function widenOverEdgeEntities(h: Hunk, old: Node, src: BlockSource): Hunk {
  const entityAt = (pos: number) => src.inline!.segments.some((s) => s.pos === pos && s.size === 1 && s.kind === 'unit' && s.unit === 'charref' && /^[ \t]$/.test(s.text))
  let a0 = h.a0
  while (a0 > 0 && entityAt(a0 - 1)) a0--
  const lineEnd = h.a0 === old.content.size || isBreakNode(old.childAfter(h.a0).node)
  let a1 = h.a1
  while (a1 < old.content.size && entityAt(a1)) a1++
  const lineStart = h.a1 === 0 || isBreakNode(old.childBefore(h.a1).node)
  const left = lineEnd ? h.a0 - a0 : 0
  const right = lineStart ? a1 - h.a1 : 0
  return { a0: h.a0 - left, a1: h.a1 + right, b0: h.b0 - left, b1: h.b1 + right }
}

/** One inline unit for diffing: a character of text with its marks, or a non-text inline node. */
interface Atom {
  ch: string | null
  node: Node
}

function atoms(node: Node, from: number, to: number): Atom[] {
  const out: Atom[] = []
  node.forEach((child, offset) => {
    const end = offset + child.nodeSize
    if (end <= from || offset >= to) return
    if (!child.isText) out.push({ ch: null, node: child })
    else for (let i = Math.max(from, offset); i < Math.min(to, end); i++) out.push({ ch: child.text![i - offset]!, node: child })
  })
  return out
}

const atomEq = (a: Atom, b: Atom) => (a.ch === null || b.ch === null ? a.ch === b.ch && a.node.eq(b.node) : a.ch === b.ch && Mark.sameSet(a.node.marks, b.node.marks))

/** Edit distance beyond which a changed region is treated as one hunk. */
const MAX_DIFF = 500

/**
 * Changed regions of a text block's content: common prefix and suffix are
 * trimmed, then the middle is diffed character by character (Myers), so
 * separate edits in one block are patched separately.
 */
export function diffHunks(old: Node, next: Node): Hunk[] {
  const start = old.content.findDiffStart(next.content)
  if (start === null) return []
  const end = old.content.findDiffEnd(next.content)!
  let a1 = end.a
  let b1 = end.b
  const overlap = start - Math.min(a1, b1)
  if (overlap > 0) {
    a1 += overlap
    b1 += overlap
  }
  const A = atoms(old, start, a1)
  const B = atoms(next, start, b1)
  const pairs = myers(A, B)
  if (!pairs) return [{ a0: start, a1, b0: start, b1 }]
  const hunks: Hunk[] = []
  let i = 0
  let j = 0
  for (const [pi, pj] of [...pairs, [A.length, B.length] as const]) {
    if (pi > i || pj > j) hunks.push({ a0: start + i, a1: start + pi, b0: start + j, b1: start + pj })
    i = pi + 1
    j = pj + 1
  }
  return hunks
}

/** Matched index pairs of a shortest edit script, or `null` beyond {@link MAX_DIFF}. */
function myers(A: Atom[], B: Atom[]): [number, number][] | null {
  const n = A.length
  const m = B.length
  const max = Math.min(n + m, MAX_DIFF)
  const off = max + 1
  let v = new Int32Array(2 * max + 3)
  const trace: Int32Array[] = []
  for (let d = 0; d <= max; d++) {
    trace.push(v.slice())
    const nv = v.slice()
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[off + k - 1]! < v[off + k + 1]!) ? v[off + k + 1]! : v[off + k - 1]! + 1
      let y = x - k
      while (x < n && y < m && atomEq(A[x]!, B[y]!)) {
        x++
        y++
      }
      nv[off + k] = x
      if (x >= n && y >= m) return backtrack(trace, off, d, n, m, A, B)
    }
    v = nv
  }
  return null
}

/** Walk the saved frontiers back from the end, collecting the diagonal (matching) steps. */
function backtrack(trace: Int32Array[], off: number, dEnd: number, n: number, m: number, A: Atom[], B: Atom[]): [number, number][] {
  const pairs: [number, number][] = []
  let x = n
  let y = m
  for (let d = dEnd; d > 0; d--) {
    const prev = trace[d]!
    const k = x - y
    const pk = k === -d || (k !== d && prev[off + k - 1]! < prev[off + k + 1]!) ? k + 1 : k - 1
    const px = prev[off + pk]!
    const py = px - pk
    while (x > px && y > py) {
      x--
      y--
      pairs.push([x, y])
    }
    x = px
    y = py
  }
  while (x > 0 && y > 0) {
    x--
    y--
    pairs.push([x, y])
  }
  return pairs.reverse()
}

/**
 * Whether the content of span `x` can be edited without rewriting its
 * delimiters: not when the content doubles as syntax (a shortcut or collapsed
 * reference, whose text is its label; an autolink or literal autolink, whose
 * text is its destination), and in code spans only strictly inside the content and
 * without backticks (fence length and padding depend on the content's edges
 * and backtick runs).
 */
function contentEditable(x: SpanNode, source: string, old: Node, next: Node, lo: number, hi: number, dl: number, dr: number): boolean {
  if (!x.mark) return true
  if (x.mark.type.name === 'link') {
    const close = source.slice(x.innerTo, x.outerTo)
    // A link without delimiters (a GFM literal) is all syntax too.
    return x.outerFrom !== x.innerFrom && source[x.outerFrom] !== '<' && close !== ']' && close !== '][]'
  }
  if (x.mark.type.spec.code) {
    const before = old.textBetween(x.posFrom, x.posTo)
    const after = next.textBetween(x.posFrom + dl, x.posTo + dr)
    const runs = (t: string) => (t.match(/`+/g) ?? []).map((r) => r.length).sort().join()
    return lo > x.posFrom && hi < x.posTo && before.trim() !== '' && after.trim() !== '' && runs(before) === runs(after) && !/[\r\n]/.test(after)
  }
  return true
}

/** Leftmost source boundary at `lo` among `x`'s items; inside an atomic item, snaps to its start. */
function locateStart(x: SpanNode, lo: number): { S: number; lo: number } {
  for (const it of x.items) {
    const [p0, p1] = itemPos(it)
    const [f] = itemSrc(it)
    if (p0 === lo) return { S: f, lo }
    if (p0 < lo && lo < p1) return it.seg?.kind === 'literal' ? { S: f + (lo - p0), lo } : { S: f, lo: p0 }
  }
  return { S: x.innerTo, lo }
}

/** Leftmost source boundary at `hi` not before `S`; inside an atomic item, snaps to its end. */
function locateEnd(x: SpanNode, hi: number, S: number): { E: number; hi: number } {
  for (const it of x.items) {
    const [p0, p1] = itemPos(it)
    const [f, t] = itemSrc(it)
    if (p0 === hi && f >= S) return { E: f, hi }
    if (p0 < hi && hi < p1) return it.seg?.kind === 'literal' ? { E: f + (hi - p0), hi } : { E: t, hi: p1 }
  }
  return { E: x.innerTo, hi }
}

/**
 * A mark shared across an end of the replaced range (and not open in all
 * of `x`) would be printed as two touching spans. Widen to the neighbouring
 * child span, or report `'up'` when the neighbour lies outside `x`.
 */
function widenForContinuity(x: SpanNode, next: Node, lo: number, hi: number, dl: number, dr: number, S: number, E: number): [number, number] | 'up' | null {
  const newFrom = lo + dl
  const newTo = hi + dr
  const shares = (a: Node | null | undefined, b: Node | null | undefined) =>
    !!a && !!b && a.marks.some((m) => !x.chain.some((c) => markEq(c, m)) && b.marks.some((n) => markEq(m, n)))
  const before = newFrom > 0 ? next.childBefore(newFrom).node : null
  const firstNew = next.childAfter(newFrom).node
  if (shares(before, newFrom < newTo ? firstNew : next.childAfter(newTo).node)) {
    if (lo === x.posFrom) return 'up'
    const left = x.items.findLast((it) => itemSrc(it)[1] === S && it.span)
    if (left?.span) return [left.span.posFrom, hi]
  }
  const lastNew = newTo > 0 ? next.childBefore(newTo).node : null
  const after = newTo < next.content.size ? next.childAfter(newTo).node : null
  if (shares(newTo > newFrom ? lastNew : before, after)) {
    if (hi === x.posTo) return 'up'
    const right = x.items.find((it) => itemSrc(it)[0] === E && it.span)
    if (right?.span) return [lo, right.span.posTo]
  }
  return null
}

/**
 * The printed content as the lines of its block written alone (container
 * prefixes removed, the block's own syntax added in its source form), so that
 * it can be checked by a local re-parse.
 */
function blockLines(node: Node, content: string, env: TextblockEnv): string[] {
  const lines = content.split(env.eol + env.prefix)
  if (node.type.name !== 'heading') return lines
  if (env.source[env.headingFrom ?? -1] === '#') return [`${'#'.repeat(Number(node.attrs.level))} ${lines.join(' ')}`]
  return [...lines, Number(node.attrs.level) === 1 ? '===' : '---']
}

/** Undo {@link blockLines}: back to content with line endings and prefixes. */
function stripBlockSyntax(node: Node, joined: string, env: TextblockEnv): string {
  let lines = joined.split('\n')
  if (node.type.name === 'heading') {
    if (env.source[env.headingFrom ?? -1] === '#') lines = [lines[0]!.replace(/^#+ /, '')]
    else lines = lines.slice(0, -1)
  }
  return lines.join(env.eol + env.prefix)
}

/** Print `next`'s content `[from, to)` for the source range `[S, E)` inside span `x` (`null`: the whole block). */
function render(next: Node, from: number, to: number, x: SpanNode | null, src: BlockSource, S: number, E: number, env: TextblockEnv, isCode: boolean): string {
  const segs = src.inline!.segments
  const isLine = (s: InlineSegment | undefined) => s !== undefined && (s.kind === 'break' || (s.kind === 'unit' && s.unit === 'lineEnding'))
  const finish = (printed: string) => (env.finish ? env.finish(printed, { start: S === src.contentFrom, end: E === src.contentTo }) : printed)
  if (x?.chain.some((m) => m.type.spec.code)) return finish(next.textBetween(from, to).replace(/\r\n|\r|\n/g, ' '))
  if (isCode) {
    const indent = /^[`~]/.test(env.source[src.from] ?? '') ? '' : '    '
    return next.textBetween(from, to).replace(/\n/g, env.eol + env.prefix + indent)
  }
  const lineStart = S === src.contentFrom || segs.some((s) => isLine(s) && s.to === S)
  const breakAfter = segs.some((s) => isLine(s) && s.from === E)
  const lineEnd = E === src.contentTo || breakAfter
  const fragment: Node[] = []
  next.content.cut(from, to).forEach((n) => fragment.push(n))
  const printed = printInline(fragment, env.ctx, {
    ambient: x?.chain ?? [],
    before: lineStart ? '' : (env.source[S - 1] ?? ''),
    after: E === src.contentTo ? '' : breakAfter ? '\n' : (env.source[E] ?? ''),
    lineStart,
    blockSyntax: env.inline?.blockSyntax !== false,
    lineEnd,
    firstLine: !segs.some((s) => isLine(s) && s.to <= S),
    atxEnd: next.type.name === 'heading' && env.source[src.from] === '#' && E === src.contentTo,
    leadAfterOpener: x !== null && isDelimiterRun(x, env.source) && S === x.innerFrom,
    trailBeforeCloser: x !== null && isDelimiterRun(x, env.source) && E === x.innerTo,
  })
  return finish(printed).replace(/\n/g, env.eol + env.prefix)
}
