import type { Table, TableCell, TableRow } from 'mdast'
import { type Converted, container } from '../blocks.ts'
import { type ConvertContext, rangeOf } from '../context.ts'
import { convertInlineChildren } from '../inline.ts'
import { createInlineState, finishInline } from '../segments.ts'
import type { BlockSource } from '../source-tree.ts'

type CellType = 'table_header' | 'table_cell'

/**
 * A GFM table: rows mirror the source (a short row keeps its few cells, extra
 * cells are kept), the first row holds `table_header` cells, every cell gets
 * the `align` of its column from the delimiter row.
 *
 * Source: the table and each row span their lines (the delimiter row is
 * trivia between the first two rows). A cell spans from after its leading
 * pipe to before the next pipe (padding included); its content range is the
 * text between the padding, or for an empty cell one offset inside its
 * padding.
 */
export function convertTable(node: Table, ctx: ConvertContext): Converted[] | undefined {
  const r = rangeOf(node)
  const align = node.align ?? []
  const rows: Converted[] = []
  for (const [i, row] of node.children.entries()) {
    const converted = convertRow(row, ctx, i === 0 ? 'table_header' : 'table_cell', align)
    if (!converted) return undefined
    rows.push(converted)
  }
  const table = ctx.schema.nodes.table!.create(null, rows.map((c) => c.node))
  return [container(ctx, table, r, r.from, rows)]
}

function convertRow(row: TableRow, ctx: ConvertContext, type: CellType, align: readonly (string | null | undefined)[]): Converted | undefined {
  const r = rangeOf(row)
  const cells: Converted[] = []
  for (const [j, cell] of row.children.entries()) {
    const converted = convertCell(cell, ctx, type, align[j] ?? null)
    if (!converted) return undefined
    cells.push(converted)
  }
  const source: BlockSource = { ...r, contentFrom: r.from, contentTo: r.to, children: cells.map((c) => c.source), inline: null }
  return { node: ctx.schema.nodes.table_row!.create(null, cells.map((c) => c.node)), source }
}

function convertCell(cell: TableCell, ctx: ConvertContext, type: CellType, align: string | null): Converted | undefined {
  const r = rangeOf(cell)
  const cst = ctx.findCst(type === 'table_header' ? 'tableHeader' : 'tableData', r.from)
  if (!cst || cst.start !== r.from) return undefined
  const parts = cst.children
  const from = parts[0]?.type === 'tableCellDivider' ? parts[0].end : cst.start
  const to = parts.length > 1 && parts[parts.length - 1]!.type === 'tableCellDivider' ? parts[parts.length - 1]!.start : cst.end
  const content = parts.find((p) => p.type === 'tableContent')
  const at = content ? content.start : Math.min(from + 1, to)
  const state = createInlineState(at)
  state.codeEscapes = '|'
  convertInlineChildren(cell.children, ctx, state, [], content ? content.end : at)
  const { segments, marks, contentFrom, contentTo } = finishInline(ctx.source, state, at)
  const node = ctx.schema.nodes[type]!.create({ align }, state.nodes)
  return { node, source: { from, to, contentFrom, contentTo, children: [], inline: { segments, marks } } }
}
