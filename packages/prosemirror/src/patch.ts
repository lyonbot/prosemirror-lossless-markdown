import type { Node } from 'prosemirror-model'
import type { NodePatching, PatchEnv } from './extension.ts'
import type { Bound } from './from-markdown.ts'
import { type Edit, patchTextblock } from './patch-inline.ts'
import { joinEdits, splitEdit, splitPoint } from './patch-reuse.ts'
import { gapBetween, isEmptyParagraph, listMarkerOf, printSequence } from './print-block.ts'
import type { PrintContext } from './print-context.ts'
import type { BlockSource } from './source-tree.ts'
import { columnAt } from './syntax.ts'

/** Granularity a block is patched at; see `Escalation` in `to-markdown.ts`. */
export type PatchLevel = 'inline' | 'textblock' | 'block'

/** What happened to one block of the new document. */
export interface DirtyInfo {
  level: PatchLevel
  /** The block was printed whole already; escalating it further cannot change its output. */
  saturated: boolean
}

/**
 * A block of the new document by its path of child indices from the root,
 * joined with `/` (`"3"`: the fourth top-level block, `"3/0"`: its first child).
 */
export type BlockKey = string

/** Key of child `index` of the container at `path`. */
export const blockKey = (path: readonly number[], index: number): BlockKey => [...path, index].join('/')

/** Edits for one patch attempt, and the blocks (keys of the new document) they touched. */
export interface PatchResult {
  edits: Edit[]
  dirty: Map<BlockKey, DirtyInfo>
}

const isListType = (name: string) => name === 'bullet_list' || name === 'ordered_list'

interface State {
  source: string
  eol: string
  ctx: PrintContext
  /** Patching behaviour by node type; containers listed there have their children patched individually. */
  patching: Readonly<Record<string, NodePatching>>
  /** Forced granularity by block. */
  levels: ReadonlyMap<BlockKey, PatchLevel>
  /** Blocks this attempt changed, with the granularity they were patched at. */
  dirty: Map<BlockKey, DirtyInfo>
}

/** A container being patched: its new node and what new lines inside it start with. */
interface Container {
  node: Node
  src: BlockSource
  /** Prefix of a new line inside the container (`> `, item indentation, …). */
  prefix: string
  /** Whether children are separated without blank lines (tight list, or item of one). */
  tight: boolean
  level: PatchLevel
  /** Path of the container in the new document (empty for the document). */
  path: number[]
}

/** A placeholder: an empty paragraph with no source of its own. */
const isPlaceholder = (src: BlockSource) => src.from === src.to

/**
 * Diff `base.doc` against `doc` and return source edits. `levels` forces a
 * granularity per block (by key, see {@link BlockKey}), inherited by its
 * descendants; unlisted blocks are patched as finely as possible.
 *
 * Children of corresponding containers are aligned by object identity
 * (ProseMirror shares untouched subtrees): common prefix and suffix, then an
 * LCS. Between aligned children, old and new children of the same type are
 * paired from both ends and patched recursively; what remains is a group whose
 * old source is replaced by a print of its new blocks. Separators: a deleted
 * run takes the trivia before it, so the original gap after it survives; an
 * inserted run is joined to its neighbour with the canonical gap (one blank
 * line, none in tight lists) and keeps the original gap on its other side.
 */
export function patchDocument(
  base: Bound,
  doc: Node,
  ctx: PrintContext,
  patching: Readonly<Record<string, NodePatching>>,
  eol: string,
  levels: ReadonlyMap<BlockKey, PatchLevel>,
): PatchResult {
  const st: State = { source: base.source, eol, ctx, patching, levels, dirty: new Map() }
  const edits: Edit[] = []
  const root: Container = { node: doc, src: base.tree, prefix: '', tight: false, level: 'inline', path: [] }
  const ok = patchChildren(base.doc, root, st, edits)
  if (!ok) throw new Error('toMarkdown: document has no source to patch')
  return { edits, dirty: st.dirty }
}

/** How a child of the old container corresponds to the new one: unchanged, changed in place, or a replaced run. */
export type Op = { kind: 'keep' | 'pair'; oi: number; ni: number } | { kind: 'group'; olds: number[]; news: number[] }

function children(node: Node): Node[] {
  const out: Node[] = []
  node.forEach((c) => out.push(c))
  return out
}

/** Align children by identity, then pair same-typed leftovers from both ends. */
export function alignChildren(oldNode: Node, oldSrc: BlockSource, newNode: Node): Op[] {
  const A = children(oldNode)
  const B = children(newNode)
  let i = 0
  while (i < A.length && i < B.length && A[i] === B[i]) i++
  let ja = A.length
  let jb = B.length
  while (ja > i && jb > i && A[ja - 1] === B[jb - 1]) {
    ja--
    jb--
  }
  const keeps: [number, number][] = []
  for (let k = 0; k < i; k++) keeps.push([k, k])
  keeps.push(...lcs(A, B, i, ja, i, jb))
  for (let k = 0; ja + k < A.length; k++) keeps.push([ja + k, jb + k])

  const ops: Op[] = []
  let pa = 0
  let pb = 0
  const fill = (ea: number, eb: number) => {
    const front: Op[] = []
    const back: Op[] = []
    const compatible = (a: number, b: number) => A[a]!.type === B[b]!.type && !isPlaceholder(oldSrc.children[a]!)
    while (pa < ea && pb < eb && compatible(pa, pb)) front.push({ kind: 'pair', oi: pa++, ni: pb++ })
    while (ea > pa && eb > pb && compatible(ea - 1, eb - 1)) back.unshift({ kind: 'pair', oi: --ea, ni: --eb })
    ops.push(...front)
    if (pa < ea || pb < eb) ops.push({ kind: 'group', olds: range(pa, ea), news: range(pb, eb) })
    ops.push(...back)
  }
  for (const [ka, kb] of keeps) {
    fill(ka, kb)
    ops.push({ kind: 'keep', oi: ka, ni: kb })
    pa = ka + 1
    pb = kb + 1
  }
  fill(A.length, B.length)
  return ops.map((op) => (op.kind === 'pair' && A[op.oi]!.eq(B[op.ni]!) ? { ...op, kind: 'keep' } : op))
}

function range(from: number, to: number): number[] {
  return Array.from({ length: Math.max(0, to - from) }, (_, k) => from + k)
}

/** Longest common subsequence by identity of `A[a0, a1)` and `B[b0, b1)`; skipped (no pairs) when too large. */
function lcs(A: Node[], B: Node[], a0: number, a1: number, b0: number, b1: number): [number, number][] {
  const n = a1 - a0
  const m = b1 - b0
  if (n === 0 || m === 0 || n * m > 250_000) return []
  const dp = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1))
  for (let x = n - 1; x >= 0; x--)
    for (let y = m - 1; y >= 0; y--) dp[x]![y] = A[a0 + x] === B[b0 + y] ? dp[x + 1]![y + 1]! + 1 : Math.max(dp[x + 1]![y]!, dp[x]![y + 1]!)
  const out: [number, number][] = []
  let x = 0
  let y = 0
  while (x < n && y < m) {
    if (A[a0 + x] === B[b0 + y]) {
      out.push([a0 + x, b0 + y])
      x++
      y++
    } else if (dp[x + 1]![y]! >= dp[x]![y + 1]!) x++
    else y++
  }
  return out
}

/**
 * Patch the children of `c`. Returns false when the container cannot be
 * patched in place (its old content was only placeholders and new content
 * must be printed with the container's own syntax); the caller then reprints it.
 */
function patchChildren(oldNode: Node, c: Container, st: State, out: Edit[]): boolean {
  const ops = forceGroups(alignChildren(oldNode, c.src, c.node), st.levels, c.path)
  const oldSrc = (i: number) => c.src.children[i]!
  const key = (ni: number) => blockKey(c.path, ni)
  const levelOf = (ni: number) => st.levels.get(key(ni)) ?? c.level

  let pending: { olds: number[]; news: number[] } | null = null
  let left: { src: BlockSource; ni: number } | null = null

  const flush = (right: { src: BlockSource; ni: number } | null): boolean => {
    if (!pending) return true
    const g = pending
    pending = null
    const before = out.length
    if (!applyGroup(c, g.olds, g.news, left, right, st, out)) return false
    if (out.length > before) for (const ni of g.news) st.dirty.set(key(ni), { level: levelOf(ni), saturated: true })
    return true
  }

  for (let k = 0; k < ops.length; k++) {
    const op = ops[k]!
    const reused = op.kind === 'pair' && levelOf(op.ni) === 'inline' ? reuseSource(oldNode, c, op, ops[k + 1], st) : null
    if (reused && op.kind === 'pair') {
      if (!flush({ src: oldSrc(op.oi), ni: op.ni })) return false
      out.push(...reused.edits)
      for (const ni of [op.ni, reused.anchor.ni]) st.dirty.set(key(ni), { level: 'inline', saturated: false })
      left = reused.anchor
      k++
      continue
    }
    if (op.kind === 'group') {
      pending = pending ? { olds: [...pending.olds, ...op.olds], news: [...pending.news, ...op.news] } : { olds: [...op.olds], news: [...op.news] }
      continue
    }
    const src = oldSrc(op.oi)
    const local: Edit[] = []
    const level = levelOf(op.ni)
    const ok = op.kind === 'keep' || patchPair(oldNode.child(op.oi), src, c.node.child(op.ni), op.ni, c, level, st, local)
    if (!ok) {
      pending = pending ? { olds: [...pending.olds, op.oi], news: [...pending.news, op.ni] } : { olds: [op.oi], news: [op.ni] }
      continue
    }
    const anchor = isPlaceholder(src) ? null : { src, ni: op.ni }
    if (anchor || !pending) {
      if (!flush(anchor)) return false
    }
    out.push(...local)
    if (local.length > 0) st.dirty.set(key(op.ni), { level, saturated: false })
    if (anchor) left = anchor
  }
  if (!flush(null)) return false
  if (c.node.type.name === 'ordered_list') fixListStart(oldNode, c, ops, st, out)
  if (isListType(c.node.type.name) && (oldNode.attrs.tight !== false) !== c.tight) fixListGaps(c, ops, st, out)
  return true
}

/**
 * After a list's tightness changed, give each item that keeps its source the
 * separator the new tightness needs from what precedes it, when that is an
 * item keeping its source or a deleted run after one (a deleted run leaves
 * the gap after it): a blank line when loose, none when tight (the lines in
 * between are removed up to the item's line). New items get the separator
 * when printed.
 */
function fixListGaps(c: Container, ops: Op[], st: State, out: Edit[]): void {
  const bare = c.prefix.trimEnd()
  let end: number | null = null
  for (const op of ops) {
    if (op.kind === 'group') {
      const olds = op.olds.filter((i) => !isPlaceholder(c.src.children[i]!))
      if (end !== null && olds.length > 0) end = c.src.children[olds[olds.length - 1]!]!.to
      continue
    }
    const src = c.src.children[op.oi]!
    if (isPlaceholder(src)) continue
    if (end !== null) {
      const lines = st.source.slice(end, src.from).match(/\r\n|\r|\n/g)?.length ?? 0
      if (!c.tight && lines < 2) out.push({ from: end, to: end, text: st.eol + bare })
      if (c.tight && lines >= 2) out.push({ from: end, to: lineStart(st.source, src.from), text: st.eol })
    }
    end = src.to
  }
}

/** Start of the line containing `pos`. */
function lineStart(source: string, pos: number): number {
  let i = pos
  while (i > 0 && source[i - 1] !== '\n' && source[i - 1] !== '\r') i--
  return i
}

/**
 * A pair followed by the insertion of one new sibling that is the paired
 * child's split-off tail, or by the deletion of the old sibling the paired
 * child absorbed: edits moving the source both already have (see
 * `patch-reuse.ts`), and the insertion anchor after them. `null` otherwise.
 */
function reuseSource(oldNode: Node, c: Container, op: { oi: number; ni: number }, next: Op | undefined, st: State): { edits: Edit[]; anchor: { src: BlockSource; ni: number } } | null {
  if (next?.kind !== 'group') return null
  const src = c.src.children[op.oi]!
  if (isPlaceholder(src)) return null
  if (next.olds.length === 0 && next.news.length === 1 && next.news[0] === op.ni + 1) {
    const tail = c.node.child(op.ni + 1)
    const point = splitPoint(oldNode.child(op.oi), src, c.node.child(op.ni), tail, st.source)
    const printed = point && openingSyntax(c, tail, op.ni + 1, { src, ni: op.ni }, st)
    if (point === null || printed === null) return null
    const opening = isListType(c.node.type.name) && point.depth === 2 ? itemOpening(c, src, printed, st) : printed
    const { eol } = st
    const bare = c.prefix.trimEnd()
    const gap = isListType(c.node.type.name) ? (c.tight ? 0 : 1) : gapBetween(c.node.child(op.ni), tail, c.tight)
    return { edits: [splitEdit(point, eol + (bare + eol).repeat(gap) + c.prefix + opening)], anchor: { src, ni: op.ni + 1 } }
  }
  if (next.olds.length === 1 && next.olds[0] === op.oi + 1 && next.news.length === 0) {
    const src2 = c.src.children[op.oi + 1]!
    if (isPlaceholder(src2)) return null
    const edits = joinEdits(oldNode.child(op.oi), src, oldNode.child(op.oi + 1), src2, c.node.child(op.ni), st.source)
    return edits && { edits, anchor: { src: { ...src, to: src2.to }, ni: op.ni } }
  }
  return null
}

/**
 * What the first line of `node`, a new child of `c` at index `ni`, starts
 * with before its first text block's content (`- `, `> `, nothing for a
 * paragraph), as printed after `left`; `null` if it cannot be told.
 */
function openingSyntax(c: Container, node: Node, ni: number, left: { src: BlockSource; ni: number }, st: State): string | null {
  const sentinel = '\uE000'
  const firstLine = (n: Node): Node | null => {
    if (n.isTextblock) return n.type.create(n.attrs, n.type.schema.text(sentinel))
    const first = n.firstChild && firstLine(n.firstChild)
    return first && n.type.create(n.attrs, first)
  }
  const probe = firstLine(node)
  if (!probe) return null
  const around = { prev: c.node.child(left.ni), prevMarker: null, next: null, nextMarker: null }
  const line = printGroup(c, [probe], [ni], left, st, around).lines[0] ?? ''
  const at = line.indexOf(sentinel)
  return at < 0 ? null : line.slice(0, at)
}

/**
 * The opening of an item split off item `src`: the split item's own marker
 * line up to its content (indentation, marker, spacing, extension syntax such
 * as a task checkbox), so the blocks moving with the tail keep their column;
 * an ordered marker takes the number of `printed`. Verification catches the
 * cases where the column still differs (a container prefix written wider
 * than its canonical form).
 */
function itemOpening(c: Container, src: BlockSource, printed: string, st: State): string {
  // Indentation before the marker counts only under a prefix of spaces, whose width is the source's columns.
  let from = src.from
  const indented = /^ *$/.test(c.prefix)
  while (indented && from > 0 && (st.source[from - 1] === ' ' || st.source[from - 1] === '\t') && columnAt(st.source, from - 1) >= c.prefix.length) from--
  const own = st.source.slice(from, src.contentFrom)
  if (/[\r\n]/.test(own) || listMarkerOf(own) === null) return printed
  const number = /^\d+/.exec(printed)?.[0]
  return number === undefined ? own : own.replace(/\d{1,9}/, number)
}

/** Turn kept or paired children of the container at `path` forced to `block` level into groups, merging adjacent groups. */
function forceGroups(ops: Op[], levels: ReadonlyMap<BlockKey, PatchLevel>, path: number[]): Op[] {
  const out: Op[] = []
  for (const op of ops) {
    const g = op.kind === 'group' ? op : levels.get(blockKey(path, op.ni)) === 'block' ? { kind: 'group' as const, olds: [op.oi], news: [op.ni] } : null
    const last = out[out.length - 1]
    if (g && last?.kind === 'group') out[out.length - 1] = { kind: 'group', olds: [...last.olds, ...g.olds], news: [...last.news, ...g.news] }
    else out.push(g ?? op)
  }
  return out
}

/** Patch one old child into its paired new child; false when it must be reprinted instead. */
function patchPair(oldChild: Node, src: BlockSource, newChild: Node, ni: number, c: Container, level: PatchLevel, st: State, out: Edit[]): boolean {
  const behaviour = st.patching[newChild.type.name]
  if (behaviour?.patch) {
    if (level === 'block') return false
    const edits = behaviour.patch(oldChild, src, newChild, patchEnv(c, level, st))
    if (!edits) return false
    out.push(...edits)
    return true
  }
  if (oldChild.isTextblock) {
    if (!oldChild.sameMarkup(newChild)) return false
    const edits = patchTextblock(oldChild, src, newChild, { source: st.source, eol: st.eol, prefix: c.prefix, ctx: st.ctx, headingFrom: src.from }, level === 'textblock')
    if (!edits) return false
    out.push(...edits)
    return true
  }
  const container = behaviour?.container
  const attrEdits = container ? containerAttrEdits(oldChild, newChild, src, behaviour, st) : null
  if (!container || !attrEdits) return false
  const inner: Container = {
    node: newChild,
    src,
    prefix: container.prefix(oldChild, src, st.source, c.prefix),
    tight: container.tight?.(newChild, c.tight) ?? false,
    level,
    path: [...c.path, ni],
  }
  // Attribute edits go first: one inserting at the content start must precede a child edit starting there.
  out.push(...attrEdits)
  return patchChildren(oldChild, inner, st, out)
}

/** The environment a custom {@link NodePatching.patch} runs in. */
function patchEnv(c: Container, level: PatchLevel, st: State): PatchEnv {
  return {
    source: st.source,
    eol: st.eol,
    prefix: c.prefix,
    ctx: st.ctx,
    level: level === 'textblock' ? 'textblock' : 'inline',
    patchTextblock: (old, src, next, options = {}) =>
      patchTextblock(old, src, next, { ...options, source: st.source, eol: st.eol, prefix: c.prefix, ctx: options.ctx ?? st.ctx }, level === 'textblock'),
  }
}

/**
 * Source edits for a container's attribute change, or `null` when it cannot
 * be patched. An ordered list's `start` is fixed up by {@link fixListStart}.
 */
function containerAttrEdits(a: Node, b: Node, src: BlockSource, behaviour: NodePatching, st: State): Edit[] | null {
  if (a.sameMarkup(b)) return []
  if (a.type !== b.type) return null
  if (isListType(a.type.name) && a.type.create({ ...a.attrs, start: b.attrs.start, tight: b.attrs.tight }).sameMarkup(b)) return []
  return behaviour.patchAttrs?.(a, b, src, st.source) ?? null
}

/** The number written on an ordered list item's marker. */
function itemNumber(src: BlockSource, source: string): number | null {
  const m = /^(\d{1,9})[.)]/.exec(source.slice(src.from, src.from + 11))
  return m ? Number(m[1]) : null
}

/** Make the first item's number equal the list's `start` when that item kept its old source. */
function fixListStart(oldNode: Node, c: Container, ops: Op[], st: State, out: Edit[]): void {
  const first = ops.find((op) => op.kind !== 'group' && op.ni === 0) as { oi: number } | undefined
  if (!first) return
  const src = c.src.children[first.oi]!
  const digits = /^\d{1,9}/.exec(st.source.slice(src.from, src.from + 9))?.[0]
  const start = Number(c.node.attrs.start ?? 1)
  if (digits === undefined || Number(digits) === start || oldNode.childCount === 0) return
  out.push({ from: src.from, to: src.from + digits.length, text: String(start) })
}

/**
 * Replace the old children `olds` by the new children `news`. `left`/`right`
 * are the nearest remaining old siblings with source (insertion anchors).
 */
function applyGroup(
  c: Container,
  olds: number[],
  news: number[],
  left: { src: BlockSource; ni: number } | null,
  right: { src: BlockSource; ni: number } | null,
  st: State,
  out: Edit[],
): boolean {
  const real = olds.filter((i) => !isPlaceholder(c.src.children[i]!))
  const newNodes = news.map((j) => c.node.child(j))
  const neighbour = (from: number, step: number): Node | null => {
    for (let j = from; j >= 0 && j < c.node.childCount; j += step) if (!isEmptyParagraph(c.node.child(j))) return c.node.child(j)
    return null
  }
  const prevNode = news.length ? neighbour(news[0]! - 1, -1) : left ? c.node.child(left.ni) : null
  const nextNode = news.length ? neighbour(news[news.length - 1]! + 1, 1) : right ? c.node.child(right.ni) : null
  const markerAt = (a: { src: BlockSource } | null) => (a ? listMarkerOf(st.source.slice(a.src.from, a.src.from + 12)) : null)
  const printed = printGroup(c, newNodes, news, left, st, { prev: prevNode, prevMarker: markerAt(left), next: nextNode, nextMarker: markerAt(right) })
  const { eol } = st
  const bare = c.prefix.trimEnd()
  const blanks = (k: number) => (eol + bare).repeat(k)
  const join = (lines: readonly string[]) => lines.map((l, i) => (i === 0 ? l : eol + (l === '' ? bare : c.prefix + l))).join('')
  const isList = isListType(c.node.type.name)
  const gap = (a: Node | null, b: Node | null) => (isList ? (c.tight ? 0 : 1) : a && b ? gapBetween(a, b, c.tight) : 1)
  const empties = c.tight ? 0 : 1
  const begin = (src: BlockSource) => lineContentStart(st.source, src.from, c.prefix.length, c.src.contentFrom)

  // Without a printed sibling before them, leading empty paragraphs become blank lines at the container start.
  const leading = printed.first ? printed.leading : printed.trailing
  const maxLeading = st.patching[c.node.type.name]?.container?.leadingBlankLines ?? 0
  const lead = prevNode ? [] : Array<string>(Math.min(maxLeading, leading)).fill('')
  if (real.length > 0) {
    const from = begin(c.src.children[real[0]!]!)
    const to = c.src.children[real[real.length - 1]!]!.to
    if (printed.lines.length > 0) {
      if (printed.leading > 0 && left) out.push({ from: left.src.to, to: left.src.to, text: blanks(printed.leading * empties) })
      out.push({ from, to, text: join([...lead, ...printed.lines]) + blanks(printed.trailing * empties) })
      return true
    }
    const k = (printed.leading + printed.trailing) * empties
    if (left) out.push({ from: left.src.to, to, text: blanks(k) })
    else if (right) out.push({ from, to: begin(right.src), text: lead.length > 0 ? eol + (bare + eol).repeat(lead.length - 1) + c.prefix : '' })
    else return false
    return true
  }
  if (printed.lines.length === 0) {
    const k = (printed.leading + printed.trailing) * empties
    if (k > 0 && left) out.push({ from: left.src.to, to: left.src.to, text: blanks(k) })
    else if (right && !prevNode && lead.length > 0) {
      const at = begin(right.src)
      out.push({ from: at, to: at, text: eol + (bare + eol).repeat(lead.length - 1) + c.prefix })
    }
    return left !== null || right !== null || k === 0
  }
  if (left) {
    // An anchor that is now an empty paragraph prints nothing: the new blocks start the content.
    const k = (prevNode ? gap(prevNode, printed.first) : 0) + printed.leading * empties
    out.push({ from: left.src.to, to: left.src.to, text: eol + (bare + eol).repeat(k) + c.prefix + join(printed.lines) + blanks(printed.trailing * empties) })
    return true
  }
  if (right) {
    const k = gap(printed.last, c.node.child(right.ni)) + printed.trailing * empties
    const at = begin(right.src)
    out.push({ from: at, to: at, text: join([...lead, ...printed.lines]) + blanks(k) + eol + c.prefix })
    return true
  }
  return false
}

/**
 * Where a block's first line content starts: before indentation that lies
 * beyond the container prefix (`width` columns), which belongs to the block's
 * own layout and must be replaced with it, but not before `floor` (the
 * container's content start: what precedes it is the container's own syntax).
 */
function lineContentStart(source: string, from: number, width: number, floor: number): number {
  let o = from
  while (o > floor && (source[o - 1] === ' ' || source[o - 1] === '\t') && columnAt(source, o - 1) >= width) o--
  return o
}

/** Print new children of `c`; list items get markers imitating the list's existing items. */
function printGroup(
  c: Container,
  nodes: Node[],
  news: number[],
  left: { src: BlockSource; ni: number } | null,
  st: State,
  around: { prev: Node | null; prevMarker: string | null; next: Node | null; nextMarker: string | null },
): { lines: string[]; leading: number; trailing: number; first: Node | null; last: Node | null } {
  if (!isListType(c.node.type.name)) return printSequence(c.node, nodes, st.ctx, c.tight, around)
  const ordered = c.node.type.name === 'ordered_list'
  const oldItems = c.src.children.filter((s) => !isPlaceholder(s))
  const sample = oldItems[0] ? st.source.slice(oldItems[0].from, oldItems[0].from + 12) : ''
  const char = listMarkerOf(sample) ?? String(ordered ? c.node.attrs.delimiter : c.node.attrs.marker)
  const numbers = oldItems.map((s) => itemNumber(s, st.source))
  const same = numbers.length > 1 && numbers.every((x) => x === numbers[0]) ? numbers[0]! : null
  let num = left ? (itemNumber(left.src, st.source) ?? Number(c.node.attrs.start ?? 1)) : Number(c.node.attrs.start ?? 1) - 1
  const lines: string[] = []
  for (const [k, item] of nodes.entries()) {
    num = k === 0 && news[0] === 0 ? Number(c.node.attrs.start ?? 1) : same ?? num + 1
    if (k > 0 && !c.tight) lines.push('')
    const listMarker = ordered ? `${num}${char === ')' ? ')' : '.'}` : char
    lines.push(...st.ctx.printBlock(item, { parent: c.node, prev: nodes[k - 1] ?? null, next: nodes[k + 1] ?? null, gapBefore: 0, prevMarker: null, nextMarker: null, listMarker }))
  }
  return { lines, leading: 0, trailing: 0, first: nodes[0] ?? null, last: nodes[nodes.length - 1] ?? null }
}

/** Apply edits (sorted by position, ties in creation order) to `source`. Edits must not overlap. */
export function applyEdits(source: string, edits: readonly Edit[]): string {
  const sorted = edits.map((e, i) => ({ e, i })).sort((a, b) => a.e.from - b.e.from || a.i - b.i)
  let out = ''
  let cursor = 0
  for (const { e } of sorted) {
    if (e.from < cursor) throw new Error(`toMarkdown: overlapping edits at ${e.from}`)
    out += source.slice(cursor, e.from) + e.text
    cursor = e.to
  }
  return out + source.slice(cursor)
}
