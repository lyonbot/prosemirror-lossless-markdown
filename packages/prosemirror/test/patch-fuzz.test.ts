import { allSamples } from '@lyonbot/markdown-corpus'
import type { Node } from 'prosemirror-model'
import { describe } from 'vitest'
import { commonmarkMarkdown } from '../src/index.ts'
import { gfmMarkdown } from './gfm-instance.ts'
import { type OpHandler, pick, randomEditSuite } from './suites/random-edit-suite.ts'

/** Nodes of type `name` with their positions. */
function nodesOf(doc: Node, name: string): { node: Node; pos: number }[] {
  const out: { node: Node; pos: number }[] = []
  doc.descendants((node, pos) => {
    if (node.type.name === name) out.push({ node, pos })
  })
  return out
}

const cells = (doc: Node) => [...nodesOf(doc, 'table_cell'), ...nodesOf(doc, 'table_header')]

/** Edits of GFM node types: typing and line breaks in cells, rows, task checkboxes, strikethrough. */
const GFM_OPS: Record<string, OpHandler> = {
  typeInCell(tr, o) {
    const cell = pick(cells(tr.doc), o.a)
    if (cell) tr.insertText(o.text, cell.pos + 1 + Math.floor(o.b * (cell.node.content.size + 1)))
  },
  breakInCell(tr, o, schema) {
    const cell = pick(cells(tr.doc), o.a)
    if (cell) tr.insert(cell.pos + 1 + Math.floor(o.b * (cell.node.content.size + 1)), schema.nodes.hard_break!.create())
  },
  addRow(tr, o, schema) {
    const row = pick(nodesOf(tr.doc, 'table_row'), o.a)
    if (!row) return
    const cellsOfRow: Node[] = []
    row.node.forEach((c, _o, i) => cellsOfRow.push(schema.nodes.table_cell!.create({ align: c.attrs.align }, o.b < 0.5 && i === 0 ? null : schema.text(o.text.trim() || 'n'))))
    tr.insert(row.pos + row.node.nodeSize, schema.nodes.table_row!.create(null, cellsOfRow))
  },
  deleteRow(tr, o) {
    const row = pick(nodesOf(tr.doc, 'table_row'), o.a)
    // Deleting a header row leaves a table GFM cannot express; do it rarely.
    const header = row?.node.firstChild?.type.name === 'table_header'
    if (row && (!header || o.b < 0.1)) tr.delete(row.pos, row.pos + row.node.nodeSize)
  },
  toggleTask(tr, o) {
    const item = pick(nodesOf(tr.doc, 'list_item'), o.a)
    if (!item) return
    const next = item.node.attrs.checked === null ? false : item.node.attrs.checked === false ? true : o.b < 0.5 ? null : false
    tr.setNodeMarkup(item.pos, undefined, { ...item.node.attrs, checked: next })
  },
  toggleStrike(tr, o, schema) {
    const block = pick(nodesOf(tr.doc, 'paragraph').concat(cells(tr.doc)), o.a)
    if (!block || block.node.content.size === 0) return
    const from = block.pos + 1 + Math.floor(o.b * block.node.content.size)
    const to = Math.min(block.pos + 1 + block.node.content.size, from + 1 + Math.floor(o.b * 5))
    const type = schema.marks.strikethrough!
    if (tr.doc.rangeHasMark(from, to, type)) tr.removeMark(from, to, type)
    else tr.addMark(from, to, type.create())
  },
}

describe('random edits', () => {
  describe('commonmark', () => randomEditSuite(commonmarkMarkdown, allSamples, {}, 'commonmark'))
  describe('gfm', () => randomEditSuite(gfmMarkdown, allSamples, GFM_OPS, 'gfm'))
  // Few samples hold GFM constructs; this run edits only those.
  describe('gfm fixtures', () => randomEditSuite(gfmMarkdown, allSamples.filter((s) => s.name.includes('gfm')), GFM_OPS, 'gfm fixtures'))
})
