import { keymap } from 'prosemirror-keymap'
import type { Node } from 'prosemirror-model'
import { type Command, Plugin, TextSelection } from 'prosemirror-state'
import { addRowAfter, goToNextCell, isInTable, selectedRect, tableEditing } from 'prosemirror-tables'
import { externalMeta } from './meta.ts'

/** Column alignment as stored in the cells' `align` attr. */
export type Align = 'left' | 'center' | 'right' | null

/**
 * Tab / Shift-Tab move between cells; Tab in the last cell appends a row.
 * Inside a table both are always handled, so focus never leaves the editor.
 */
const nextCell = (direction: 1 | -1): Command => (state, dispatch, view) => {
  if (!isInTable(state)) return false
  if (goToNextCell(direction)(state, dispatch)) return true
  if (direction === 1 && dispatch && view && addRowAfter(state, dispatch)) goToNextCell(1)(view.state, view.dispatch)
  return true
}

/** Enter in a cell moves to the cell below (or stays): a cell holds inline content only, so it never splits. */
const enterInCell: Command = (state, dispatch) => {
  if (!isInTable(state)) return false
  const rect = selectedRect(state)
  if (dispatch && rect.bottom < rect.map.height) {
    const pos = rect.tableStart + rect.map.map[rect.bottom * rect.map.width + rect.left]!
    const cell = state.doc.nodeAt(pos)!
    dispatch(state.tr.setSelection(TextSelection.create(state.doc, pos + cell.nodeSize - 1)).scrollIntoView())
  }
  return true
}

/** Set `align` on every cell of the selected column(s). */
export function setColumnAlign(align: Align): Command {
  return (state, dispatch) => {
    if (!isInTable(state)) return false
    if (dispatch) {
      const rect = selectedRect(state)
      const tr = state.tr
      for (let row = 0; row < rect.map.height; row++) {
        for (let col = rect.left; col < rect.right; col++) {
          const pos = rect.tableStart + rect.map.map[row * rect.map.width + col]!
          const cell = tr.doc.nodeAt(pos)!
          if (cell.attrs.align !== align) tr.setNodeMarkup(pos, undefined, { ...cell.attrs, align })
        }
      }
      dispatch(tr)
    }
    return true
  }
}

/** Alignment of the first selected column, read from the selected cell. */
export function currentAlign(state: Parameters<Command>[0]): Align {
  if (!isInTable(state)) return null
  const rect = selectedRect(state)
  const cell = state.doc.nodeAt(rect.tableStart + rect.map.map[rect.top * rect.map.width + rect.left]!)
  return (cell?.attrs.align as Align | undefined) ?? null
}

/**
 * GFM tables have exactly one header row and one alignment per column. After any
 * user edit, cells of the first row become headers, other rows plain cells, and
 * every cell takes the alignment of its column (the first non-null one), so cells
 * created by `prosemirror-tables` commands (default attrs) fit their column.
 */
function normalizeTables(): Plugin {
  return new Plugin({
    appendTransaction(trs, _old, state) {
      if (!trs.some((tr) => tr.docChanged && !tr.getMeta(externalMeta))) return null
      const tr = state.tr
      state.doc.descendants((node: Node, pos: number) => {
        if (node.type.spec.tableRole !== 'table') return true
        const header = state.schema.nodes.table_header!
        const cell = state.schema.nodes.table_cell!
        // The `forEach` index is the child index, which is the column since the model has no spans.
        const aligns: Align[] = []
        node.forEach((row) => row.forEach((c, _o, col) => void (aligns[col] ??= (c.attrs.align as Align) ?? null)))
        node.forEach((row, rowOffset, r) => {
          row.forEach((c, cellOffset, col) => {
            const type = r === 0 ? header : cell
            const align = aligns[col] ?? null
            if (c.type === type && (c.attrs.align ?? null) === align) return
            tr.setNodeMarkup(pos + 1 + rowOffset + 1 + cellOffset, type, { ...c.attrs, align })
          })
        })
        return false
      })
      return tr.docChanged ? tr : null
    },
  })
}

/** Plugins for editing GFM tables: `prosemirror-tables` editing, cell navigation, normalisation. */
export function tableEditingPlugins(): Plugin[] {
  return [tableEditing(), keymap({ Tab: nextCell(1), 'Shift-Tab': nextCell(-1), Enter: enterInCell }), normalizeTables()]
}
