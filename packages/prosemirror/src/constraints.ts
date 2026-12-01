import type { Attrs, Node, NodeType } from 'prosemirror-model'
import { type EditorState, Plugin, type Transaction } from 'prosemirror-state'
import type { Markdown } from './create-markdown.ts'
import { isEmptyParagraph } from './print-block.ts'

/**
 * Transaction meta key: a transaction with `tr.setMeta(skipConstraintsMeta, true)`
 * is not normalised by {@link markdownConstraints} (e.g. a host replacing the
 * document with a freshly parsed one). The plugin flags its own fix-ups with it.
 */
export const skipConstraintsMeta = 'markdownConstraints.skip'

/** Normalisations of {@link markdownConstraints}; each defaults to `true`. */
export interface MarkdownConstraintsOptions {
  /**
   * Spaces and tabs at a line edge (start or end of a non-code text block, or
   * next to a line break) that a structural change (split, join, block or
   * break insertion or deletion) has just put there are removed: Markdown
   * strips them, so they would survive only as character references. A
   * trailing run ending at the caret is kept (the user may be typing a space
   * before the next word); plain typing never removes anything.
   */
  edgeWhitespace?: boolean
  /**
   * A tight list (`tight: true`) with an item whose blocks cannot be written
   * without a blank line between them (two paragraphs, a paragraph after a
   * table, …) becomes loose. A loose list is tightened only when it has a
   * single item holding a single block, which Markdown cannot write loose.
   */
  listTightness?: boolean
  /**
   * Line breaks a paragraph or heading cannot write: breaks ending a text
   * block (with the spaces before them), and soft breaks starting a line, are
   * removed once the selection is outside that text block (while it is
   * inside, the user may be about to type the next line). In headings of
   * level 3 and more, which are written on one line, breaks become spaces at
   * once.
   */
  lineBreaks?: boolean
  /**
   * A table whose first row has no header cells (its header row was
   * deleted) gets that row's cells turned into header cells: GFM tables
   * always start with a header row.
   */
  tableHeader?: boolean
}

/**
 * A ProseMirror plugin keeping the document in shapes Markdown can write, so
 * that `md.toMarkdown` neither reports `faithful: false` nor writes
 * surprising character references for what ordinary editing produces (see
 * {@link MarkdownConstraintsOptions} for the rules).
 *
 * It appends one transaction after each batch that changed the document,
 * touching only the text blocks and lists around the changed ranges (and the
 * text block the selection just left). Appended transactions join the user's
 * history event, so one undo reverts both; the fix-up is idempotent, keeps
 * the selection mapped, and is skipped for transactions flagged with
 * {@link skipConstraintsMeta}.
 */
export function markdownConstraints(md: Markdown, options: MarkdownConstraintsOptions = {}): Plugin {
  const opts: Required<MarkdownConstraintsOptions> = { edgeWhitespace: true, listTightness: true, lineBreaks: true, tableHeader: true, ...options }
  return new Plugin({ appendTransaction: (trs, oldState, newState) => constrain(md, opts, trs, oldState, newState) })
}

/** A changed range of the new document; `structural` when it is more than inline content edited inside one text block. */
interface Changed {
  from: number
  to: number
  structural: boolean
}

const isBreak = (node: Node | string | null | undefined) => typeof node === 'object' && node !== null && (node.type.name === 'hard_break' || node.type.name === 'soft_break')
const isSpace = (ch: string | undefined) => ch === ' ' || ch === '\t'

function constrain(md: Markdown, opts: Required<MarkdownConstraintsOptions>, trs: readonly Transaction[], oldState: EditorState, newState: EditorState): Transaction | null {
  const ranges = changedRanges(trs)
  if (ranges === null) return null
  const doc = newState.doc
  const fix = new Fixes()
  const blocks = textblocksAround(doc, ranges)
  if (opts.edgeWhitespace) for (const r of ranges) if (r.structural) edgeWhitespace(r, blocks, newState, fix)
  if (opts.lineBreaks) {
    const left = leftBlock(trs, oldState, newState)
    if (left !== null && !blocks.has(left)) blocks.set(left, doc.nodeAt(left)!)
    for (const [pos, node] of blocks) lineBreaks(node, pos, newState, fix)
  }
  if (opts.listTightness) for (const [pos, list] of listsAround(doc, ranges)) listTightness(md, list, pos, fix)
  if (opts.tableHeader) for (const r of ranges) tableHeader(doc, r, fix)
  if (fix.empty) return null
  return fix.apply(newState.tr).setMeta(skipConstraintsMeta, true)
}

/** Changed ranges of all transactions not flagged to skip, mapped to the final document; `null` when there is nothing to check. */
function changedRanges(trs: readonly Transaction[]): Changed[] | null {
  let ranges: Changed[] = []
  let selectionMoved = false
  for (const tr of trs) {
    if (tr.getMeta(skipConstraintsMeta)) {
      for (const step of tr.steps) ranges = ranges.map((r) => mapRange(r, step.getMap()))
      continue
    }
    if (tr.selectionSet) selectionMoved = true
    tr.steps.forEach((step, i) => {
      const map = step.getMap()
      ranges = ranges.map((r) => mapRange(r, map))
      const before = tr.docs[i]!
      const after = tr.docs[i + 1] ?? tr.doc
      map.forEach((oFrom, oTo, nFrom, nTo) => ranges.push({ from: nFrom, to: nTo, structural: !inlineEdit(before, oFrom, oTo) || !inlineEdit(after, nFrom, nTo) }))
    })
  }
  return ranges.length > 0 || selectionMoved ? ranges : null
}

function mapRange(r: Changed, map: { map(pos: number, assoc?: number): number }): Changed {
  return { ...r, from: map.map(r.from, -1), to: map.map(r.to, 1) }
}

/** Whether `[from, to]` of `doc` lies inside one text block and holds no line break. */
function inlineEdit(doc: Node, from: number, to: number): boolean {
  const $from = doc.resolve(from)
  if (!$from.parent.isTextblock || !$from.sameParent(doc.resolve(to))) return false
  let breaks = false
  doc.nodesBetween(from, to, (node) => {
    if (isBreak(node)) breaks = true
  })
  return !breaks
}

/** Text blocks overlapping or touching a changed range, by position. */
function textblocksAround(doc: Node, ranges: readonly Changed[]): Map<number, Node> {
  const out = new Map<number, Node>()
  for (const r of ranges) {
    for (const p of [r.from, r.to]) {
      const $p = doc.resolve(p)
      if ($p.parent.isTextblock) out.set($p.before(), $p.parent)
    }
    doc.nodesBetween(r.from, r.to, (node, pos) => {
      if (node.isTextblock) out.set(pos, node)
      return !node.isTextblock
    })
  }
  return out
}

/** The text block the selection head was in before the transactions, if the head is now elsewhere. */
function leftBlock(trs: readonly Transaction[], oldState: EditorState, newState: EditorState): number | null {
  let head = oldState.selection.head
  for (const tr of trs) head = tr.mapping.map(head, -1)
  const $old = newState.doc.resolve(head)
  if (!$old.parent.isTextblock) return null
  const $new = newState.selection.$head
  return $new.parent.isTextblock && $new.before() === $old.before() ? null : $old.before()
}

/** Pending replacements and attribute changes in the new document, applied together. */
class Fixes {
  private edits: { from: number; to: number; text: string | Node }[] = []
  private markup: { pos: number; type: NodeType | undefined; attrs: Attrs }[] = []

  get empty(): boolean {
    return this.edits.length === 0 && this.markup.length === 0
  }

  /** Replace `[from, to)` by text (nothing: delete) or an inline node; ignored when it overlaps a replacement already made. */
  replace(from: number, to: number, text: string | Node = ''): void {
    if (to > from && !this.edits.some((e) => e.from < to && from < e.to)) this.edits.push({ from, to, text })
  }

  setMarkup(pos: number, attrs: Attrs, type?: NodeType): void {
    if (!this.markup.some((m) => m.pos === pos)) this.markup.push({ pos, type, attrs })
  }

  apply(tr: Transaction): Transaction {
    for (const m of this.markup) tr.setNodeMarkup(m.pos, m.type, m.attrs)
    for (const e of [...this.edits].sort((a, b) => b.from - a.from)) {
      if (typeof e.text !== 'string') tr.replaceWith(e.from, e.to, e.text)
      else if (e.text) tr.insertText(e.text, e.from, e.to)
      else tr.delete(e.from, e.to)
    }
    return tr
  }
}

/** A text block's content by offset: UTF-16 code units of text, and the other inline nodes. */
function units(block: Node): (string | Node)[] {
  const out: (string | Node)[] = []
  block.forEach((child) => {
    if (child.isText) {
      const text = child.text!
      for (let i = 0; i < text.length; i++) out.push(text[i]!)
    } else out.push(child)
  })
  return out
}

const isSpaceUnit = (u: string | Node | undefined) => typeof u === 'string' && isSpace(u)

/** Line edges of a text block's content (offsets): its ends and both sides of each line break. */
function lineEdges(block: Node): { at: number; end: boolean }[] {
  const out = [
    { at: 0, end: false },
    { at: block.content.size, end: true },
  ]
  block.forEach((child, offset) => {
    if (isBreak(child)) out.push({ at: offset, end: true }, { at: offset + 1, end: false })
  })
  return out
}

function edgeWhitespace(r: Changed, blocks: ReadonlyMap<number, Node>, state: EditorState, fix: Fixes): void {
  const sel = state.selection
  for (const [pos, block] of blocks) {
    if (block.type.spec.code) continue
    const start = pos + 1
    const text = units(block)
    for (const edge of lineEdges(block)) {
      const e = start + edge.at
      if (e < r.from || e > r.to) continue
      let k = edge.at
      if (edge.end) {
        while (k > 0 && isSpaceUnit(text[k - 1])) k--
        const typing = sel.empty && sel.head === e && sel.$head.parent.isTextblock && sel.$head.start() === start
        if (k < edge.at && !typing) fix.replace(start + k, e)
      } else {
        while (k < text.length && isSpaceUnit(text[k])) k++
        if (k > edge.at) fix.replace(e, start + k)
      }
    }
  }
}

function lineBreaks(block: Node, pos: number, state: EditorState, fix: Fixes): void {
  const name = block.type.name
  if (name !== 'paragraph' && name !== 'heading') return
  const start = pos + 1
  const text = units(block)
  if (name === 'heading' && Number(block.attrs.level) >= 3) {
    block.forEach((child, offset) => {
      if (!isBreak(child)) return
      const around = [text[offset - 1], text[offset + 1]]
      const spaced = around.some((c) => c === undefined || isBreak(c) || isSpaceUnit(c))
      fix.replace(start + offset, start + offset + 1, spaced ? '' : ' ')
    })
    return
  }
  // A mark on a break can only be written inside a span that continues on both sides; at the end of the
  // block the next node is still to be typed, so a trailing break keeps its marks.
  block.forEach((child, offset, i) => {
    if (!isBreak(child) || i === block.childCount - 1) return
    const shared = child.marks.filter((m) => (i === 0 || m.isInSet(block.child(i - 1).marks)) && m.isInSet(block.child(i + 1).marks))
    if (shared.length < child.marks.length) fix.replace(start + offset, start + offset + 1, child.type.create(child.attrs, null, shared))
  })
  const $head = state.selection.$head
  if ($head.parent.isTextblock && $head.start() === start) return
  let end = text.length
  let breaks = false
  for (let u = text[end - 1]; end > 0 && (isSpaceUnit(u) || isBreak(u)); u = text[--end - 1]) if (typeof u !== 'string') breaks = true
  if (breaks) fix.replace(start + end, start + text.length)
  block.forEach((child, offset) => {
    if (child.type.name !== 'soft_break' || offset >= end) return
    if (offset === 0 || isBreak(block.childBefore(offset).node)) fix.replace(start + offset, start + offset + 1)
  })
}

/** Lists that are ancestors of a structural range's ends or inside it, by position. */
function listsAround(doc: Node, ranges: readonly Changed[]): Map<number, Node> {
  const out = new Map<number, Node>()
  const isList = (node: Node) => node.type.spec.attrs?.tight !== undefined
  for (const r of ranges) {
    if (!r.structural) continue
    for (const p of [r.from, r.to]) {
      const $p = doc.resolve(p)
      for (let d = $p.depth; d > 0; d--) if (isList($p.node(d))) out.set($p.before(d), $p.node(d))
    }
    doc.nodesBetween(r.from, r.to, (node, pos) => {
      if (isList(node)) out.set(pos, node)
      return !node.isTextblock
    })
  }
  return out
}

const significant = (node: Node) => {
  const out: Node[] = []
  node.forEach((c) => {
    if (!isEmptyParagraph(c)) out.push(c)
  })
  return out
}

function listTightness(md: Markdown, list: Node, pos: number, fix: Fixes): void {
  if (list.attrs.tight === false) {
    if (list.childCount === 1 && significant(list.child(0)).length <= 1) fix.setMarkup(pos, { ...list.attrs, tight: true })
    return
  }
  const loose = (item: Node) => {
    const blocks = significant(item)
    if (blocks.length < 2) return false
    if (blocks.some((b, i) => i > 0 && b.type.name === 'paragraph' && blocks[i - 1]!.type.name === 'paragraph')) return true
    const alone = (tight: boolean) => list.type.schema.topNodeType.create(null, list.type.create({ ...list.attrs, tight }, item))
    return !md.toMarkdown(alone(true)).faithful && md.toMarkdown(alone(false)).faithful
  }
  let found = false
  list.forEach((item) => {
    if (!found && loose(item)) found = true
  })
  if (found) fix.setMarkup(pos, { ...list.attrs, tight: false })
}

function tableHeader(doc: Node, r: Changed, fix: Fixes): void {
  const header = doc.type.schema.nodes.table_header
  if (!header || !r.structural) return
  const $p = doc.resolve(r.from)
  const tables: [number, Node][] = []
  for (let d = $p.depth; d > 0; d--) if ($p.node(d).type.spec.tableRole === 'table') tables.push([$p.before(d), $p.node(d)])
  doc.nodesBetween(r.from, r.to, (node, pos) => {
    if (node.type.spec.tableRole === 'table') tables.push([pos, node])
    return !node.isTextblock
  })
  for (const [pos, table] of tables) {
    const first = table.firstChild
    if (!first || first.childCount === 0) continue
    let headers = 0
    first.forEach((cell) => {
      if (cell.type === header) headers++
    })
    if (headers > 0) continue
    first.forEach((cell, offset) => fix.setMarkup(pos + 2 + offset, cell.attrs, header))
  }
}
