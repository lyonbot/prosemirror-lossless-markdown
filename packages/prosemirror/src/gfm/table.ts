import type { Table } from 'mdast'
import { gfmTableFromMarkdown } from 'mdast-util-gfm-table'
import { gfmTable as syntax } from 'micromark-extension-gfm-table'
import type { Node, NodeSpec } from 'prosemirror-model'
import type { MarkdownExtension } from '../extension.ts'
import { htmlBreaks } from './html-break.ts'
import { convertTable } from './table-convert.ts'
import { patchTable } from './table-patch.ts'
import { printTable } from './table-print.ts'

/** Cell DOM attributes in the form `prosemirror-tables` reads and writes. */
function cellDOM(node: Node): Record<string, string | null> {
  const { align, colspan, rowspan, colwidth } = node.attrs as { align: string | null; colspan: number; rowspan: number; colwidth: number[] | null }
  return {
    style: align ? `text-align: ${align}` : null,
    colspan: colspan === 1 ? null : String(colspan),
    rowspan: rowspan === 1 ? null : String(rowspan),
    'data-colwidth': colwidth ? colwidth.join(',') : null,
  }
}

function cellSpec(tag: 'td' | 'th', tableRole: string): NodeSpec {
  return {
    content: 'inline*',
    attrs: { align: { default: null }, colspan: { default: 1 }, rowspan: { default: 1 }, colwidth: { default: null } },
    styleAttrs: ['colwidth'],
    tableRole,
    isolating: true,
    parseDOM: [
      {
        tag,
        getAttrs: (dom) => {
          const el = dom as HTMLElement
          const widths = el.getAttribute('data-colwidth')
          const align = el.style.textAlign || el.getAttribute('align')
          return {
            align: align === 'left' || align === 'center' || align === 'right' ? align : null,
            colspan: Number(el.getAttribute('colspan') ?? 1),
            rowspan: Number(el.getAttribute('rowspan') ?? 1),
            colwidth: widths ? widths.split(',').map(Number) : null,
          }
        },
      },
    ],
    toDOM: (node) => [tag, cellDOM(node), 0],
  }
}

/**
 * GFM tables: `table` > `table_row` > `table_header` | `table_cell`, cells
 * holding inline content. Node names, `tableRole` and the cell attrs
 * `colspan` / `rowspan` / `colwidth` follow `prosemirror-tables`, so its
 * commands apply. Column alignment is the semantic cell attr `align`
 * (`left` | `center` | `right` | `null`), set on every cell of the column;
 * `colwidth` is a style hint. Includes {@link htmlBreaks}: `<br>` is a cell's
 * line break, and a `hard_break` in a cell always prints as `<br>`.
 */
export function gfmTable(): MarkdownExtension[] {
  return [
    htmlBreaks(),
    {
      name: 'gfmTable',
      nodes: {
        table: { group: 'block', content: 'table_row+', tableRole: 'table', isolating: true, parseDOM: [{ tag: 'table' }], toDOM: () => ['table', ['tbody', 0]] },
        table_row: { content: '(table_cell | table_header)*', tableRole: 'row', parseDOM: [{ tag: 'tr' }], toDOM: () => ['tr', 0] },
        table_cell: cellSpec('td', 'cell'),
        table_header: cellSpec('th', 'header_cell'),
      },
      micromark: [syntax()],
      mdast: [gfmTableFromMarkdown()],
      blocks: { table: (node, ctx) => convertTable(node as Table, ctx) },
      printers: { blocks: { table: printTable } },
      patching: { table: { patch: patchTable } },
    },
  ]
}
