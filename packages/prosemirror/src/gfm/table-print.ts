import type { Node } from 'prosemirror-model'
import type { TextblockPatchOptions } from '../extension.ts'
import { childrenOf, definitionLines, verified } from '../print-block.ts'
import type { BlockPrinter, PrintContext } from '../print-context.ts'
import { printInline } from '../print-inline.ts'
import { semanticEq } from '../semantic-eq.ts'
import { BR } from './html-break.ts'

/**
 * Printers inside a table cell, which must stay on one line: a hard break is
 * `<br>` (or its HTML spelling hint), a soft break a space.
 */
export function cellContext(ctx: PrintContext): PrintContext {
  const inlines = {
    ...ctx.printers.inlines,
    hard_break: (node: Node) => (BR.test(String(node.attrs.style)) ? String(node.attrs.style) : '<br>'),
    soft_break: () => ' ',
  }
  return { ...ctx, printers: { ...ctx.printers, inlines } }
}

/**
 * Make printed cell content safe between pipes: every `|` the GFM cell
 * splitter would see gets a backslash (scanning left to right, `\\` and `\|`
 * are pairs it skips; also inside code spans, which GFM unescapes), a lone
 * backslash ending the content (`end`) is doubled so it cannot escape the
 * closing pipe, and line endings become spaces.
 */
export function escapeCell(printed: string, at: { end: boolean }): string {
  let out = ''
  const text = printed.replace(/\r\n|\r|\n/g, ' ')
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!
    if (ch === '\\' && (text[i + 1] === '\\' || text[i + 1] === '|')) {
      out += ch + text[++i]
    } else if (ch === '|') out += '\\|'
    else if (ch === '\\' && i + 1 === text.length && at.end) out += '\\\\'
    else out += ch
  }
  return out
}

/** Whether `content` written as the only cell of a one-column table parses back to `cell`'s content. */
function cellReparsesAs(content: string, cell: Node, ctx: PrintContext): boolean {
  const table = ctx.parse(`| ${content} |\n| --- |\n\n${definitionLines(ctx)}\n`).doc.firstChild
  const parsed = table?.type.name === 'table' ? table.firstChild?.firstChild : null
  return !!parsed && semanticEq(cell.type.create(cell.attrs, parsed.content), cell)
}

/** A cell's content on one line, escaped for its position between pipes, verified by a local re-parse. */
export function printCell(cell: Node, ctx: PrintContext): string {
  return verified(
    cell,
    cellContext(ctx),
    (c) => escapeCell(printInline(childrenOf(cell), c, { blockSyntax: false }), { end: true }),
    (out) => cellReparsesAs(out, cell, ctx),
  )
}

/** Options for patching a cell's content in place. */
export function cellPatchOptions(ctx: PrintContext): TextblockPatchOptions {
  return { ctx: cellContext(ctx), inline: { blockSyntax: false }, finish: escapeCell, printWhole: (node) => printCell(node, ctx) }
}

/** A row on one line, canonically padded: one space each side of every cell's content. */
export function printRow(row: Node, ctx: PrintContext): string {
  return `| ${childrenOf(row).map((cell) => printCell(cell, ctx)).join(' | ')} |`
}

const DELIMITERS: Record<string, string> = { left: ':--', center: ':-:', right: '--:' }

/** The delimiter row for the header row's cells' alignments. */
function delimiterRow(header: Node): string {
  const cells = childrenOf(header).map((cell) => DELIMITERS[String(cell.attrs.align)] ?? '---')
  return `| ${(cells.length ? cells : ['---']).join(' | ')} |`
}

/**
 * Header row, delimiter row (alignment of the header cells), body rows.
 * Column widths are not aligned. Spans, a header cell in a body row, a body
 * cell in the header row, or body alignment differing from the header's cannot
 * be written: such a table prints unfaithfully.
 */
export const printTable: BlockPrinter = (node, ctx) => {
  const rows = childrenOf(node)
  if (rows.length === 0) return []
  return [printRow(rows[0]!, ctx), delimiterRow(rows[0]!), ...rows.slice(1).map((row) => printRow(row, ctx))]
}
