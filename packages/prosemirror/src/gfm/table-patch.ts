import type { Node } from 'prosemirror-model'
import type { PatchEnv } from '../extension.ts'
import { type Op, alignChildren } from '../patch.ts'
import type { Edit } from '../patch-inline.ts'
import { semanticEq } from '../semantic-eq.ts'
import type { BlockSource } from '../source-tree.ts'
import { cellPatchOptions, printCell, printRow } from './table-print.ts'

/** End of the line containing `pos` (before its line ending). */
function lineEnd(source: string, pos: number): number {
  let i = pos
  while (i < source.length && source[i] !== '\n' && source[i] !== '\r') i++
  return i
}

/** Start of the line after the one containing `pos`. */
function nextLine(source: string, pos: number): number {
  let i = lineEnd(source, pos)
  if (source[i] === '\r') i++
  if (source[i] === '\n') i++
  return i
}

/** Start of the line ending before the line containing `pos` (where deleting that line starts). */
function previousLineEnd(source: string, pos: number): number {
  let i = pos
  while (i > 0 && source[i - 1] !== '\n' && source[i - 1] !== '\r') i--
  if (source[i - 1] === '\n') i--
  if (source[i - 1] === '\r') i--
  return i
}

type Align = 'left' | 'center' | 'right' | null

const alignOf = (cell: Node): Align => (cell.attrs.align as Align) ?? null

/** Cell attrs ignoring style hints (column widths) and alignment, which belongs to the column. */
const sameCell = (a: Node, b: Node) => a.type === b.type && semanticEq(a.type.create({ ...a.attrs, align: null }), b.type.create({ ...b.attrs, align: null }))

/**
 * Whether every cell can be written: header cells exactly in the first row,
 * no spans, and each cell aligned like its column (the header cell above it;
 * cells beyond the header have no alignment).
 */
function writable(table: Node): boolean {
  const header = table.child(0)
  if (header.childCount === 0) return false
  const types = header.type.schema.nodes
  for (let r = 0; r < table.childCount; r++) {
    const row = table.child(r)
    const type = r === 0 ? types.table_header! : types.table_cell!
    for (let j = 0; j < row.childCount; j++) {
      const align = j < header.childCount ? alignOf(header.child(j)) : null
      const c = row.child(j)
      if (!semanticEq(c.type.create(c.attrs), type.create({ align }))) return false
    }
  }
  return true
}

/** A cell's span in a row line: from after its leading pipe (or the row start) to before the next pipe (or the row end). */
interface Slot {
  from: number
  to: number
}

/**
 * Old and new cells of a row in order: both set for a cell kept or changed in
 * place, `old` only for a deleted cell, `next` only for an inserted one.
 * Within a replaced run, cells pair up by position; extra old cells are
 * deleted before extra new cells are inserted.
 */
type Step = { old: number; next: number } | { old: number; next: null } | { old: null; next: number }

function stepsOf(ops: readonly Op[]): Step[] {
  const out: Step[] = []
  for (const op of ops) {
    if (op.kind !== 'group') {
      out.push({ old: op.oi, next: op.ni })
      continue
    }
    const k = Math.min(op.olds.length, op.news.length)
    for (let i = 0; i < k; i++) out.push({ old: op.olds[i]!, next: op.news[i]! })
    for (const old of op.olds.slice(k)) out.push({ old, next: null })
    for (const next of op.news.slice(k)) out.push({ old: null, next })
  }
  return out
}

/**
 * Edits inserting and deleting cells of a row line. A deleted cell loses its
 * span and its leading pipe, except that a first cell without one keeps the
 * pipe after it (which then leads the row) and a last cell without a trailing
 * pipe keeps its leading one (which then ends the row: a row must keep a pipe
 * to stay a table row). A new cell `text` goes before the next surviving cell
 * as ` text |` (`text | ` at the start of a row without a leading pipe), or
 * after the last cell as ` text |` past its trailing pipe (` | text` without
 * one). `pair` gives the edits of a cell kept in place.
 *
 * Relies on {@link stepsOf}: insertions and deletions between two surviving
 * cells never mix, so an inserted cell never lands next to a pipe a deletion
 * kept.
 */
function rowEdits(source: string, rowFrom: number, slots: readonly Slot[], steps: readonly Step[], printNew: (ni: number) => string, pair: (oi: number, ni: number) => Edit[] | null): Edit[] | null {
  const leadingPipe = (oi: number) => (oi > 0 || slots[oi]!.from > rowFrom) && source[slots[oi]!.from - 1] === '|'
  const last = slots[slots.length - 1]!
  const edits: Edit[] = []
  for (const [k, step] of steps.entries()) {
    if (step.old !== null && step.next !== null) {
      const e = pair(step.old, step.next)
      if (e === null) return null
      edits.push(...e)
    } else if (step.old !== null) {
      const s = slots[step.old]!
      const ownPipe = leadingPipe(step.old) && (s !== last || source[s.to] === '|')
      edits.push({ from: ownPipe ? s.from - 1 : s.from, to: s.to, text: '' })
    } else {
      const text = printNew(step.next!)
      const anchor = steps.slice(k + 1).find((s) => s.old !== null && s.next !== null)?.old ?? null
      if (anchor !== null) {
        const at = slots[anchor]!.from
        edits.push({ from: at, to: at, text: leadingPipe(anchor) ? ` ${text} |` : `${text} | ` })
      } else if (source[last.to] === '|') edits.push({ from: last.to + 1, to: last.to + 1, text: ` ${text} |` })
      else edits.push({ from: last.to, to: last.to, text: ` | ${text}` })
    }
  }
  return edits
}

/** A delimiter row cell: its slot, the colons and dashes within it, and the alignment they spell. */
interface DelimiterCell extends Slot {
  coreFrom: number
  coreTo: number
  align: Align
}

const DELIMITER_CHAR = /[|:\- \t]/

/**
 * The delimiter row's cells, read from the line after the header row: the
 * line's trailing run of `|`, `:`, `-`, spaces and tabs (container prefixes
 * contain other characters or only indentation), split on pipes, with or
 * without outer pipes. `null` when it does not look like a delimiter row.
 */
function delimiterCells(source: string, headerTo: number): { from: number; cells: DelimiterCell[] } | null {
  const end = lineEnd(source, nextLine(source, headerTo))
  let from = end
  while (from > 0 && DELIMITER_CHAR.test(source[from - 1]!)) from--
  while (from < end && (source[from] === ' ' || source[from] === '\t')) from++
  let to = end
  while (to > from && (source[to - 1] === ' ' || source[to - 1] === '\t')) to--
  if (to - from < 2 && source[from] === '|') return null
  // Pipe positions around the cells; a missing outer pipe sits just outside the row.
  const bounds = [source[from] === '|' ? from : from - 1]
  for (let i = from + 1; i < to - 1; i++) if (source[i] === '|') bounds.push(i)
  bounds.push(source[to - 1] === '|' ? to - 1 : to)
  const cells: DelimiterCell[] = []
  for (let k = 0; k + 1 < bounds.length; k++) {
    const slot = { from: bounds[k]! + 1, to: bounds[k + 1]! }
    const text = source.slice(slot.from, slot.to)
    const m = /^([ \t]*)(:?)-+(:?)[ \t]*$/.exec(text)
    if (!m) return null
    const coreFrom = slot.from + m[1]!.length
    const coreTo = slot.from + text.trimEnd().length
    const align: Align = m[2] && m[3] ? 'center' : m[2] ? 'left' : m[3] ? 'right' : null
    cells.push({ ...slot, coreFrom, coreTo, align })
  }
  return { from, cells }
}

/** Colons and dashes spelling `align` in `width` characters, widened to keep at least one dash. */
function delimiterCore(align: Align, width: number): string {
  const colons = align === 'center' ? 2 : align ? 1 : 0
  const dashes = '-'.repeat(Math.max(1, width - colons))
  return align === 'center' ? `:${dashes}:` : align === 'left' ? `:${dashes}` : align === 'right' ? `${dashes}:` : dashes
}

const DELIMITERS: Record<string, string> = { left: ':--', center: ':-:', right: '--:' }

/** Edits for the delimiter row following the header row's cell steps: alignments rewritten in place, cells added and removed with their columns. */
function delimiterEdits(old: Node, src: BlockSource, next: Node, steps: readonly Step[], source: string): Edit[] | null {
  const row = delimiterCells(source, src.children[0]!.to)
  const header = old.child(0)
  if (!row || row.cells.length !== header.childCount || row.cells.some((c, j) => c.align !== alignOf(header.child(j)))) return null
  const newHeader = next.child(0)
  const printNew = (ni: number) => DELIMITERS[String(alignOf(newHeader.child(ni)))] ?? '---'
  const pair = (oi: number, ni: number): Edit[] => {
    const c = row.cells[oi]!
    const align = alignOf(newHeader.child(ni))
    return c.align === align ? [] : [{ from: c.coreFrom, to: c.coreTo, text: delimiterCore(align, c.coreTo - c.coreFrom) }]
  }
  return rowEdits(source, row.from, row.cells, steps, printNew, pair)
}

/** Edits for a changed row, cell by cell; `steps` relate its old and new cells. */
function patchRow(old: Node, src: BlockSource, next: Node, steps: readonly Step[], env: PatchEnv): Edit[] | null {
  if (src.children.length === 0) return [{ from: src.from, to: lineEnd(env.source, src.to), text: printRow(next, env.ctx) }]
  const pair = (oi: number, ni: number): Edit[] | null => {
    const a = old.child(oi)
    const b = next.child(ni)
    const cell = src.children[oi]!
    if (a === b || (sameCell(a, b) && a.content.eq(b.content))) return []
    if (!sameCell(a, b)) return null
    if (cell.contentFrom === cell.contentTo) return [{ from: cell.from, to: cell.to, text: ` ${printCell(b, env.ctx)} ` }]
    return env.patchTextblock(a, cell, b, cellPatchOptions(env.ctx)) ?? [{ from: cell.contentFrom, to: cell.contentTo, text: printCell(b, env.ctx) }]
  }
  return rowEdits(env.source, src.from, src.children, steps, (ni) => printCell(next.child(ni), env.ctx), pair)
}

/**
 * Patch a table row by row and cell by cell.
 *
 * - Changed cell content is patched inside the cell's content range (an empty
 *   cell's whole interior is replaced, padded one space each side).
 * - Cells are paired by identity, then by position; a new cell is inserted
 *   canonically padded (` x |`) before the next surviving cell or after the
 *   last one, a deleted cell loses its span and one pipe. Rows too short to
 *   have a cell are left alone. Adding or deleting a column is such an edit in
 *   every row; the delimiter row follows the header row's cells.
 * - A column whose alignment changed (on every cell) gets its delimiter cell
 *   rewritten in place, keeping its width and spacing (widened when too narrow
 *   to keep a dash); other delimiter bytes stay.
 * - New rows are inserted as canonical lines, deleted rows lose their line.
 * - Untouched cells, padding and pipes keep their bytes.
 *
 * `null` (reprint the whole table) when the table cannot be written: an empty
 * header row, spans, a misplaced header or body cell, or alignment differing
 * within a column; or when the delimiter row cannot be read back from the source.
 */
export function patchTable(old: Node, src: BlockSource, next: Node, env: PatchEnv): Edit[] | null {
  if (old.childCount === 0 || next.childCount === 0 || !writable(next)) return null
  const ops = alignChildren(old, src, next)
  const head = ops[0]
  if (!head || head.kind === 'group' || head.oi !== 0 || head.ni !== 0) return null
  const { source } = env
  const rowSrc = (oi: number) => src.children[oi]!
  const cellSteps = (oi: number, ni: number) => stepsOf(alignChildren(old.child(oi), rowSrc(oi), next.child(ni)))
  const headerSteps = cellSteps(0, 0)
  const delimiter = delimiterEdits(old, src, next, headerSteps, source)
  if (delimiter === null) return null
  const edits: Edit[] = []
  let anchor = lineEnd(source, nextLine(source, rowSrc(0).to))
  for (const op of ops) {
    if (op.kind === 'group') {
      for (const ni of op.news) edits.push({ from: anchor, to: anchor, text: env.eol + env.prefix + printRow(next.child(ni), env.ctx) })
      for (const oi of op.olds) edits.push({ from: previousLineEnd(source, rowSrc(oi).from), to: lineEnd(source, rowSrc(oi).to), text: '' })
      continue
    }
    if (op.kind === 'pair') {
      const row = patchRow(old.child(op.oi), rowSrc(op.oi), next.child(op.ni), op.oi === 0 ? headerSteps : cellSteps(op.oi, op.ni), env)
      if (row === null) return null
      edits.push(...row)
    }
    // The delimiter row's edits precede anything inserted or deleted after its line.
    if (op.oi === 0) edits.push(...delimiter)
    else anchor = lineEnd(source, rowSrc(op.oi).to)
  }
  return edits
}
