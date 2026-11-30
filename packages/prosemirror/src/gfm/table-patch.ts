import type { Node } from 'prosemirror-model'
import type { PatchEnv } from '../extension.ts'
import { alignChildren } from '../patch.ts'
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

/** Cell attrs ignoring style hints (column widths). */
const sameCell = (a: Node, b: Node) => a.type === b.type && semanticEq(a.type.create(a.attrs), b.type.create(b.attrs))

/** Same number of header cells with the same alignment: the delimiter row stays valid. */
function sameColumns(a: Node, b: Node): boolean {
  if (a.childCount !== b.childCount) return false
  for (let j = 0; j < a.childCount; j++) if (!sameCell(a.child(j), b.child(j))) return false
  return true
}

/**
 * Patch a table row by row and cell by cell. Changed cell content is patched
 * inside the cell's content range (an empty cell's whole interior is replaced,
 * padded one space each side); a row whose cell count changed is reprinted on
 * its line; new rows are inserted as canonical lines, deleted rows lose their
 * line. Untouched cells, padding, pipes and the delimiter row keep their bytes.
 * `null` (reprint the whole table) when the columns change: header cell
 * count or alignment, a changed header row, or a cell's type or semantic attrs.
 */
export function patchTable(old: Node, src: BlockSource, next: Node, env: PatchEnv): Edit[] | null {
  if (old.childCount === 0 || next.childCount === 0 || !sameColumns(old.child(0), next.child(0))) return null
  const ops = alignChildren(old, src, next)
  const head = ops[0]
  if (!head || head.kind === 'group' || head.oi !== 0 || head.ni !== 0) return null
  const { source } = env
  const edits: Edit[] = []
  const rowSrc = (oi: number) => src.children[oi]!
  let anchor = lineEnd(source, nextLine(source, rowSrc(0).to))
  for (const op of ops) {
    if (op.kind === 'group') {
      for (const ni of op.news) edits.push({ from: anchor, to: anchor, text: env.eol + env.prefix + printRow(next.child(ni), env.ctx) })
      for (const oi of op.olds) edits.push({ from: previousLineEnd(source, rowSrc(oi).from), to: lineEnd(source, rowSrc(oi).to), text: '' })
      continue
    }
    if (op.kind === 'pair') {
      const row = patchRow(old.child(op.oi), rowSrc(op.oi), next.child(op.ni), env)
      if (row === null) return null
      edits.push(...row)
    }
    if (op.oi > 0) anchor = lineEnd(source, rowSrc(op.oi).to)
  }
  return edits
}

/** Edits for a changed row; `null` when the table must be reprinted. */
function patchRow(old: Node, src: BlockSource, next: Node, env: PatchEnv): Edit[] | null {
  if (old.childCount !== next.childCount) return [{ from: src.from, to: lineEnd(env.source, src.to), text: printRow(next, env.ctx) }]
  const edits: Edit[] = []
  for (let j = 0; j < old.childCount; j++) {
    const a = old.child(j)
    const b = next.child(j)
    const cell = src.children[j]!
    if (a === b || (sameCell(a, b) && a.content.eq(b.content))) continue
    if (!sameCell(a, b)) return null
    if (cell.contentFrom === cell.contentTo) {
      edits.push({ from: cell.from, to: cell.to, text: ` ${printCell(b, env.ctx)} ` })
      continue
    }
    edits.push(...(env.patchTextblock(a, cell, b, cellPatchOptions(env.ctx)) ?? [{ from: cell.contentFrom, to: cell.contentTo, text: printCell(b, env.ctx) }]))
  }
  return edits
}
