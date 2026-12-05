import { skipConstraintsMeta } from '@lyonbot/prosemirror-lossless-markdown/editor'
import { EditorState, TextSelection } from 'prosemirror-state'
import { addColumnAfter, addRowAfter, deleteRow } from 'prosemirror-tables'
import type { Command } from 'prosemirror-state'
import { describe, expect, it } from 'vitest'
import { playgroundOptions } from '../src/options.ts'
import { type Align, setColumnAlign } from '../src/table-editing.ts'

const { markdown: md, plugins, constraints } = playgroundOptions

const SOURCE = '| a | b |\n| :-- | --: |\n| 1 | 2 |\n| 3 | 4 |\n'

/** Editor state over the table with the caret inside the cell containing `text`. */
function stateAt(text: string, withConstraints = true): { state: EditorState; bound: ReturnType<typeof md.fromMarkdown> } {
  const bound = md.fromMarkdown(SOURCE)
  let state = EditorState.create({ doc: bound.doc, plugins: [...(withConstraints ? [constraints] : []), ...plugins] })
  let pos = 0
  state.doc.descendants((node, p) => {
    if (node.isText && node.text === text) pos = p + 1
  })
  state = state.apply(state.tr.setSelection(TextSelection.create(state.doc, pos)).setMeta(skipConstraintsMeta, true))
  return { state, bound }
}

const run = (state: EditorState, command: Command): EditorState => {
  let next = state
  expect(command(state, (tr) => void (next = state.apply(tr)))).toBe(true)
  return next
}

const cellsOf = (state: EditorState) => {
  const rows: Array<Array<{ type: string; align: Align }>> = []
  state.doc.descendants((node) => {
    if (node.type.name === 'table_row') {
      const row: Array<{ type: string; align: Align }> = []
      node.forEach((c) => row.push({ type: c.type.name, align: (c.attrs.align as Align) ?? null }))
      rows.push(row)
    }
  })
  return rows
}

describe('table editing with markdownConstraints', () => {
  it('a row added below the header is body cells on the column alignments', () => {
    const { state, bound } = stateAt('a')
    const next = run(state, addRowAfter)
    const rows = cellsOf(next)
    expect(rows).toHaveLength(4)
    expect(rows[1]!.map((c) => c.type)).toEqual(['table_cell', 'table_cell'])
    expect(rows[1]!.map((c) => c.align)).toEqual(['left', 'right'])
    expect(md.toMarkdown(next.doc, bound).faithful).toBe(true)
  })

  it('a column added at the end takes no alignment, in every row, and is written faithfully', () => {
    const { state, bound } = stateAt('b')
    const next = run(state, addColumnAfter)
    const rows = cellsOf(next)
    expect(rows.every((r) => r.length === 3)).toBe(true)
    expect(rows[0]!.map((c) => c.type)).toEqual(['table_header', 'table_header', 'table_header'])
    expect(rows.map((r) => r[2]!.align)).toEqual([null, null, null])
    const res = md.toMarkdown(next.doc, bound)
    expect(res.faithful).toBe(true)
    expect(res.markdown).toContain('| 1 | 2 |')
  })

  it('deleting the header row makes the next row the header', () => {
    const { state, bound } = stateAt('a')
    const next = run(state, deleteRow)
    const rows = cellsOf(next)
    expect(rows).toHaveLength(2)
    expect(rows[0]!.map((c) => c.type)).toEqual(['table_header', 'table_header'])
    expect(rows[1]!.map((c) => c.type)).toEqual(['table_cell', 'table_cell'])
    const res = md.toMarkdown(next.doc, bound)
    expect(res.faithful).toBe(true)
    expect(res.markdown).toContain('| 1 | 2 |\n| :-- | --: |\n| 3 | 4 |')
  })

  it('without the plugin the deleted header row stays headerless (the library does the header part)', () => {
    const { state } = stateAt('a', false)
    const rows = cellsOf(run(state, deleteRow))
    expect(rows[0]!.map((c) => c.type)).toEqual(['table_cell', 'table_cell'])
  })

  it('changing a column alignment writes only the delimiter row', () => {
    const { state, bound } = stateAt('b')
    const next = run(state, setColumnAlign('center'))
    expect(cellsOf(next).every((r) => r[1]!.align === 'center')).toBe(true)
    const res = md.toMarkdown(next.doc, bound)
    expect(res.faithful).toBe(true)
    expect(res.markdown).toBe('| a | b |\n| :-- | :-: |\n| 1 | 2 |\n| 3 | 4 |\n')
    expect(res.edits).toHaveLength(1)
  })
})
