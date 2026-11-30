import type { Mark, Node } from 'prosemirror-model'
import type { Transaction } from 'prosemirror-state'
import { describe, expect, it } from 'vitest'
import { type Escalation, createMarkdown, gfm } from '../src/index.ts'
import { checkBound, edit, posOf } from './edit-helpers.ts'
import { checkMapping, checkSegments, checkText, checkTree } from './invariants.ts'

const md = createMarkdown({ extensions: [gfm()] })
const { schema } = md
const n = schema.node.bind(schema)
const t = (s: string, ...marks: Mark[]) => schema.text(s, marks)

function parsed(src: string): Node {
  const b = md.fromMarkdown(src)
  b.doc.check()
  checkTree(b)
  checkSegments(b)
  checkText(b, md)
  checkMapping(b)
  expect(b.diagnostics).toEqual([])
  return b.doc
}

function expectEdit(src: string, f: (tr: Transaction) => void, out: string, escalation: Escalation = 'inline', faithful = true) {
  const { doc, res } = edit(src, f, md)
  expect(res.markdown).toBe(out)
  expect(res.faithful).toBe(faithful)
  expect(res.escalation).toBe(escalation)
  checkBound(res, doc, { md })
  return res
}

/** Position of the `nth` node of type `name`. */
function nodePos(d: Node, name: string, nth = 0): number {
  const found: number[] = []
  d.descendants((node, pos) => {
    if (node.type.name === name) found.push(pos)
  })
  if (found[nth] === undefined) throw new Error(`no ${name} #${nth}`)
  return found[nth]!
}

const cell = (type: 'table_header' | 'table_cell', align: string | null, ...content: Node[]) => n(type, { align }, content)
const row = (...cells: Node[]) => n('table_row', null, cells)

/** Insert a row of `texts` after row `after` of the first table. */
const insertRow = (after: number, ...texts: string[]) => (tr: Transaction) => {
  const r = tr.doc.nodeAt(nodePos(tr.doc, 'table_row', after))!
  tr.insert(nodePos(tr.doc, 'table_row', after) + r.nodeSize, row(...texts.map((x) => cell('table_cell', null, ...(x ? [t(x)] : [])))))
}

/** Delete row `i` of the first table. */
const deleteRow = (i: number) => (tr: Transaction) => {
  const pos = nodePos(tr.doc, 'table_row', i)
  tr.delete(pos, pos + tr.doc.nodeAt(pos)!.nodeSize)
}

describe('table: parse', () => {
  it('table > table_row > table_header | table_cell, with inline content and per-cell alignment', () => {
    const d = parsed('| a | *b* |\n|:--|--:|\n| c |\n')
    expect(d.toJSON()).toEqual(
      n('doc', null, [
        n('table', null, [row(cell('table_header', 'left', t('a')), cell('table_header', 'right', t('b', schema.mark('em')))), row(cell('table_cell', 'left', t('c')))]),
      ]).toJSON(),
    )
    expect(d.child(0).child(0).child(0).attrs).toEqual({ align: 'left', colspan: 1, rowspan: 1, colwidth: null })
  })

  it('cells are text blocks whose content range excludes pipes and padding', () => {
    const b = md.fromMarkdown('| a  |b|\n|-|-|\n||x\n')
    const [head, body] = b.tree.children[0]!.children
    expect(head!.children.map((c) => [c.from, c.to, c.contentFrom, c.contentTo])).toEqual([
      [1, 5, 2, 3],
      [6, 7, 6, 7],
    ])
    // An empty cell between two pipes sits at its own offset.
    expect(body!.children.map((c) => [c.from, c.to, c.contentFrom, c.contentTo])).toEqual([
      [16, 16, 16, 16],
      [17, 18, 17, 18],
    ])
  })

  it('escaped pipes, also inside code spans, and <br> line breaks', () => {
    const d = parsed('| a \\| `b\\|c` x<br/>y |\n| - |\n')
    const c = d.child(0).child(0).child(0)
    expect(c.toJSON()).toEqual(
      cell('table_header', null, t('a | '), t('b|c', schema.mark('code')), t(' x'), n('hard_break', { style: '<br/>' }), t('y')).toJSON(),
    )
  })

  it('works inside containers and with CRLF', () => {
    for (const src of ['> | a |\n> | - |\n> | b |\n', '- | a |\n  | - |\n  | b |\n', '| a |\r\n| - |\r\n| b |\r\n', 'a | b\n--|--\nc | d\n']) {
      const tables: Node[] = []
      parsed(src).descendants((node) => {
        if (node.type.name === 'table') tables.push(node)
      })
      expect(tables.map((x) => x.textContent), JSON.stringify(src)).toEqual([src.includes('c') ? 'abcd' : 'ab'])
    }
  })
})

describe('table: cell edits patch only the cell content', () => {
  const src = '| a |  b |\n|---|:-:|\n| c   | d |\n'

  it('typing in a cell keeps all other bytes, including uneven padding', () => {
    expectEdit(src, (tr) => tr.insertText('x', posOf(tr.doc, 'c') + 1), '| a |  b |\n|---|:-:|\n| cx   | d |\n')
    expectEdit(src, (tr) => tr.insertText('x', posOf(tr.doc, 'b')), '| a |  xb |\n|---|:-:|\n| c   | d |\n')
  })

  it('a pipe typed in a cell is escaped, also inside code', () => {
    expectEdit(src, (tr) => tr.insertText('|', posOf(tr.doc, 'c') + 1), '| a |  b |\n|---|:-:|\n| c\\|   | d |\n')
    expectEdit('| `ab` |\n| - |\n', (tr) => tr.insertText('|', posOf(tr.doc, 'b')), '| `a\\|b` |\n| - |\n')
  })

  it('a hard break in a cell prints as <br>; an existing spelling is kept', () => {
    expectEdit(src, (tr) => tr.insert(posOf(tr.doc, 'c') + 1, n('hard_break')), '| a |  b |\n|---|:-:|\n| c<br>   | d |\n')
    expectEdit('| a<BR/>b |\n| - |\n', (tr) => tr.insertText('x', posOf(tr.doc, 'b')), '| a<BR/>xb |\n| - |\n')
  })

  it('block syntax in a cell needs no escape', () => {
    expectEdit(src, (tr) => tr.insertText('# - ', posOf(tr.doc, 'd')), '| a |  b |\n|---|:-:|\n| c   | # - d |\n')
  })

  it('an empty cell gets canonical padding', () => {
    expectEdit('| a | b |\n| - | - |\n| | x |\n||y|\n', (tr) => tr.insertText('z', nodePos(tr.doc, 'table_cell', 0) + 1), '| a | b |\n| - | - |\n| z | x |\n||y|\n')
    expectEdit('| a | b |\n| - | - |\n| | x |\n||y|\n', (tr) => tr.insertText('z', nodePos(tr.doc, 'table_cell', 2) + 1), '| a | b |\n| - | - |\n| | x |\n| z |y|\n')
  })

  it('a trailing backslash before an unpadded pipe is escaped', () => {
    expectEdit('|a|\n|-|\n|b|\n', (tr) => tr.insertText('\\', posOf(tr.doc, 'b') + 1), '|a|\n|-|\n|b\\\\|\n')
  })

  it('rows without outer pipes, short rows, containers, CRLF', () => {
    expectEdit('a | b\n--|--\nc | d\n', (tr) => tr.insertText('x', posOf(tr.doc, 'd') + 1), 'a | b\n--|--\nc | dx\n')
    expectEdit('| a | b |\n| - | - |\n| c |\n', (tr) => tr.insertText('x', posOf(tr.doc, 'c') + 1), '| a | b |\n| - | - |\n| cx |\n')
    expectEdit('> | a |\n> | - |\n> | b |\n', (tr) => tr.insertText('x', posOf(tr.doc, 'b')), '> | a |\n> | - |\n> | xb |\n')
    expectEdit('| a |\r\n| - |\r\n| b |\r\n', (tr) => tr.insertText('x', posOf(tr.doc, 'b')), '| a |\r\n| - |\r\n| xb |\r\n')
  })

  it('editing the header text patches the header cell', () => {
    expectEdit(src, (tr) => tr.insertText('x', posOf(tr.doc, 'a')), '| xa |  b |\n|---|:-:|\n| c   | d |\n')
  })
})

describe('table: structural edits', () => {
  const src = '| a | b |\n|---|---|\n| c | d |\n| e | f |\n'

  it('adding a row appends one canonical line', () => {
    expectEdit(src, insertRow(2, 'g', 'h'), '| a | b |\n|---|---|\n| c | d |\n| e | f |\n| g | h |\n')
    expectEdit(src, insertRow(0, '', 'h'), '| a | b |\n|---|---|\n|  | h |\n| c | d |\n| e | f |\n')
  })

  it('deleting rows, including the last body row', () => {
    expectEdit(src, deleteRow(2), '| a | b |\n|---|---|\n| c | d |\n')
    expectEdit(src, deleteRow(1), '| a | b |\n|---|---|\n| e | f |\n')
    expectEdit('| a |\n| - |\n| b |\n', deleteRow(1), '| a |\n| - |\n')
  })

  it('reordering rows moves their lines', () => {
    expectEdit(src, (tr) => {
      const pos = nodePos(tr.doc, 'table_row', 2)
      const r = tr.doc.nodeAt(pos)!
      tr.delete(pos, pos + r.nodeSize)
      tr.insert(nodePos(tr.doc, 'table_row', 1), r)
    }, '| a | b |\n|---|---|\n| e | f |\n| c | d |\n')
  })

  it('a row in a container or a CRLF document gets the prefix and line ending', () => {
    expectEdit('> | a |\n> | - |\n> | b |\n', insertRow(1, 'c'), '> | a |\n> | - |\n> | b |\n> | c |\n')
    expectEdit('- | a |\n  | - |\n  | b |\n', insertRow(1, 'c'), '- | a |\n  | - |\n  | b |\n  | c |\n')
    expectEdit('| a |\r\n| - |\r\n| b |\r\n', insertRow(1, 'c'), '| a |\r\n| - |\r\n| b |\r\n| c |\r\n')
  })

  it('rows without outer pipes are deleted and appended like any other', () => {
    expectEdit('a | b\n--|--\nc | d\ne | f\n', deleteRow(1), 'a | b\n--|--\ne | f\n')
    expectEdit('a | b\n--|--\nc | d\n', insertRow(1, 'e', 'f'), 'a | b\n--|--\nc | d\n| e | f |\n')
  })

  it('deleting a row of a table in a container keeps the other prefixes', () => {
    expectEdit('> | a |\n> | - |\n> | b |\n> | c |\n', deleteRow(1), '> | a |\n> | - |\n> | c |\n')
    expectEdit('- | a |\n  | - |\n  | b |\n\n  after\n', deleteRow(1), '- | a |\n  | - |\n\n  after\n')
  })

  it('adding a cell to a short row reprints that row', () => {
    expectEdit('| a | b |\n| - | - |\n| c |\n', (tr) => tr.insert(nodePos(tr.doc, 'table_cell', 0) + tr.doc.nodeAt(nodePos(tr.doc, 'table_cell', 0))!.nodeSize, cell('table_cell', null)), '| a | b |\n| - | - |\n| c |  |\n')
  })

  it('adding a column or changing alignment reprints the table canonically', () => {
    const addColumn = (tr: Transaction) => {
      for (let i = 2; i >= 0; i--) {
        const pos = nodePos(tr.doc, 'table_row', i)
        const r = tr.doc.nodeAt(pos)!
        tr.insert(pos + r.nodeSize - 1, cell(i === 0 ? 'table_header' : 'table_cell', 'center', t('z')))
      }
    }
    expectEdit(src, addColumn, '| a | b | z |\n| --- | --- | :-: |\n| c | d | z |\n| e | f | z |\n')
    const align = (tr: Transaction) => {
      for (const name of ['table_header', 'table_cell'])
        tr.doc.descendants((node, pos) => {
          if (node.type.name === name && node.textContent < 'b') tr.setNodeMarkup(pos, undefined, { ...node.attrs, align: 'right' })
        })
    }
    expectEdit('| a | b |\n|---|---|\n| a | x |\n', align, '| a | b |\n| --: | --- |\n| a | x |\n')
  })

  it('spans cannot be written in GFM: the document is not faithful', () => {
    const { res } = edit(src, (tr) => tr.setNodeMarkup(nodePos(tr.doc, 'table_cell', 0), undefined, { align: null, colspan: 2, rowspan: 1, colwidth: null }), md)
    expect(res.faithful).toBe(false)
  })

  it('column widths are style hints and leave the source alone', () => {
    expectEdit(src, (tr) => tr.setNodeMarkup(nodePos(tr.doc, 'table_cell', 0), undefined, { align: null, colspan: 1, rowspan: 1, colwidth: [120] }), src, 'none')
  })
})

describe('table: canonical print', () => {
  it('pads one space each side; delimiter cells show alignment', () => {
    const table = n('table', null, [
      row(cell('table_header', null, t('a|b')), cell('table_header', 'left', t('c')), cell('table_header', 'center'), cell('table_header', 'right', t('e'))),
      row(cell('table_cell', null, t('x'), n('hard_break'), t('y')), cell('table_cell', 'left', t('`', schema.mark('code')))),
    ])
    const res = md.toMarkdown(n('doc', null, [table]))
    expect(res.markdown).toBe('| a\\|b | c |  | e |\n| --- | :-- | :-: | --: |\n| x<br>y | `` ` `` |\n')
    expect(res.faithful).toBe(true)
  })
})
