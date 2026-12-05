import type { Mark, Node } from 'prosemirror-model'
import { EditorState } from 'prosemirror-state'
import { liftTarget } from 'prosemirror-transform'
import { describe, expect, it } from 'vitest'
import { type Escalation, createMarkdown, fromMarkdown, schema, toMarkdown } from '../src/index.ts'
import { checkBound, edit, posOf } from './edit-helpers.ts'

const n = schema.node.bind(schema)
const t = (s: string, ...marks: Mark[]) => schema.text(s, marks)
const p = (...c: Node[]) => n('paragraph', null, c)

/** Assert an edit's exact output, escalation level and rebinding. */
function expectEdit(src: string, f: Parameters<typeof edit>[1], out: string, escalation: Escalation = 'inline', faithful = true) {
  const { doc, res } = edit(src, f)
  expect(res.markdown).toBe(out)
  expect(res.faithful).toBe(faithful)
  expect(res.escalation).toBe(escalation)
  checkBound(res, doc)
  return res
}

describe('toMarkdown with base: identity', () => {
  it('returns the base when the document is the base document', () => {
    const b = fromMarkdown('a  \n*b*\n')
    const res = toMarkdown(b.doc, b)
    expect(res).toEqual({ markdown: b.source, bound: b, faithful: true, escalation: 'none', edits: [] })
  })

  it('a structurally equal but distinct document changes nothing', () => {
    const b = fromMarkdown('a\n\n\n* b\n')
    const res = toMarkdown(schema.nodeFromJSON(b.doc.toJSON()), b)
    expect(res.markdown).toBe(b.source)
  })
})

describe('toMarkdown with base: inline edits', () => {
  it('typing one character inserts exactly that character', () => {
    expectEdit('Hello _world_ &amp; more\n', (tr) => tr.insertText('x', posOf(tr.doc, 'orld')), 'Hello _wxorld_ &amp; more\n')
  })

  it('deleting a word deletes only its source', () => {
    expectEdit('a *bc* d\n\n\n\ne\n', (tr) => tr.delete(posOf(tr.doc, 'd') - 1, posOf(tr.doc, 'd') + 1), 'a *bc*\n\n\n\ne\n')
  })

  it('inserted text is escaped for its context', () => {
    expectEdit('a\n', (tr) => tr.insertText('*', 2), 'a\\*\n')
    expectEdit('a\n', (tr) => tr.insertText('# ', 1), '\\# a\n')
    expectEdit('a_b\n', (tr) => tr.insertText('_c', 4), 'a_b_c\n')
    expectEdit('x\n', (tr) => tr.insertText(' [Unreleased]', 2), 'x [Unreleased]\n')
  })

  it('adding a mark wraps only the marked text', () => {
    expectEdit('a b c\n', (tr) => tr.addMark(3, 4, schema.marks.strong!.create()), 'a **b** c\n')
  })

  it('removing a mark from part of a span rewrites only that span', () => {
    expectEdit('x *abc* y\n', (tr) => tr.removeMark(posOf(tr.doc, 'c'), posOf(tr.doc, 'c') + 1, schema.marks.em!), 'x *ab*c y\n')
  })

  it('extending a link moves its closing syntax', () => {
    expectEdit('[ab](u) c\n', (tr) => tr.addMark(1, 5, schema.marks.link!.create({ href: 'u' })), '[ab c](u)\n')
  })

  it('changing only mark attrs rewrites only the changed bytes of the delimiters', () => {
    const relink = (href: string) => (tr: Parameters<Parameters<typeof edit>[1]>[0]) => tr.addMark(posOf(tr.doc, 'ab'), posOf(tr.doc, 'ab') + 5, schema.marks.link!.create({ href }))
    const res = expectEdit('x [ab *c*d](u "t") y\n', relink('v'), 'x [ab *c*d](v) y\n')
    expect(res.edits).toEqual([{ from: 12, to: 17, text: 'v' }])
    expectEdit('x <http://a> y\n', (tr) => tr.addMark(3, 11, schema.marks.link!.create({ href: 'http://b', kind: 'autolink' })), 'x [http://a](http://b) y\n')
  })

  it('a space typed at the end of emphasis stays inside it', () => {
    expectEdit('**a**\n', (tr) => tr.insertText(' ', 2), '**a&#32;**\n')
  })

  it('a hard break inside a nested container gets the container prefix', () => {
    expectEdit('> - ab\n', (tr) => tr.insert(posOf(tr.doc, 'b'), n('hard_break')), '> - a\\\n>   b\n')
  })

  it('a soft break inside a list item is indented to the item content', () => {
    expectEdit('10. ab\n', (tr) => tr.insert(posOf(tr.doc, 'b'), n('soft_break')), '10. a\n    b\n')
  })

  it('new lines in a tab-indented item are indented to its content column', () => {
    expectEdit('-\tab\n', (tr) => tr.insert(posOf(tr.doc, 'b'), n('soft_break')), '-\ta\n    b\n')
  })

  it('separate edits in one text block are patched separately', () => {
    expectEdit('a \\* b\nc *d* e\n', (tr) => tr.insertText('x', posOf(tr.doc, 'a') + 1).insertText('y', posOf(tr.doc, 'e') + 1), 'ax \\* b\nc *d* ey\n')
  })

  it('code span content is patched in place unless its fence must change', () => {
    expectEdit('`` a`b ``\n', (tr) => tr.insertText('x', posOf(tr.doc, 'b')), '`` a`xb ``\n')
    expectEdit('`a`\n', (tr) => tr.insertText('``', 2), '` a`` `\n')
  })

  it('editing the text of a shortcut reference keeps the reference as a full one', () => {
    expectEdit('[foo]\n\n[foo]: /u\n', (tr) => tr.insertText('x', 2), '[fxoo][foo]\n\n[foo]: /u\n')
  })

  it('CRLF documents get CRLF in new text', () => {
    expectEdit('ab\r\n', (tr) => tr.insert(2, n('soft_break')), 'a\r\nb\r\n')
  })

  it('code block content is patched raw', () => {
    expectEdit('```\nab\n```\n', (tr) => tr.insertText('*\n', posOf(tr.doc, 'b')), '```\na*\nb\n```\n')
    expectEdit('- x\n\n      ab\n', (tr) => tr.insertText('\n', posOf(tr.doc, 'b')), '- x\n\n      a\n      b\n')
  })

  it('content that would close a fence escalates to a reprint of the block', () => {
    expectEdit('p\n\n```\na\n```\n', (tr) => tr.insertText('\n```', posOf(tr.doc, 'a') + 1), 'p\n\n````\na\n```\n````\n', 'block')
  })
})

describe('toMarkdown with base: block edits', () => {
  it('inserting a paragraph keeps the separators around it', () => {
    expectEdit('a\n\n\n\nb\n', (tr) => tr.insert(3, p(t('x'))), 'a\n\nx\n\n\n\nb\n')
  })

  it('deleting a block removes one separator, not both', () => {
    expectEdit('a\n\nb\n\n\nc\n', (tr) => tr.delete(3, 6), 'a\n\n\nc\n')
    expectEdit('a\n\nb\n', (tr) => tr.delete(0, 3), 'b\n')
  })

  it('splitting and joining paragraphs', () => {
    expectEdit('ab\n', (tr) => tr.split(2), 'a\n\nb\n')
    expectEdit('a\n\nb\n', (tr) => tr.join(3), 'ab\n')
  })

  it('splitting inside a blockquote', () => {
    expectEdit('> ab\n> c\n', (tr) => tr.split(posOf(tr.doc, 'b')), '> a\n>\n> b\n> c\n')
  })

  it('new list items imitate the list', () => {
    expectEdit('* a\n* b\n', (tr) => tr.split(posOf(tr.doc, 'a') + 1, 2), '* a\n*\n* b\n')
    expectEdit('1. a\n2. b\n', (tr) => tr.insert(tr.doc.content.size - 1, n('list_item', null, [p(t('c'))])), '1. a\n2. b\n3. c\n')
    expectEdit('1) a\n1) b\n', (tr) => tr.insert(tr.doc.content.size - 1, n('list_item', null, [p(t('c'))])), '1) a\n1) b\n1) c\n')
  })

  it('new items in a loose list are separated by a blank line', () => {
    expectEdit('- a\n\n- b\n', (tr) => tr.insert(tr.doc.content.size - 1, n('list_item', null, [p(t('c'))])), '- a\n\n- b\n\n- c\n')
  })

  it('changing an ordered list start rewrites only the first number', () => {
    expectEdit('3. a\n4. b\n', (tr) => tr.setNodeMarkup(0, undefined, { ...tr.doc.child(0).attrs, start: 1 }), '1. a\n4. b\n')
  })

  it('deleting the first ordered item renumbers only the new first item', () => {
    expectEdit('1. a\n2. b\n3. c\n', (tr) => tr.delete(1, 6), '1. b\n3. c\n')
  })

  it('changing heading level or block type reprints only that block', () => {
    expectEdit('# a\n\nb\n', (tr) => tr.setNodeMarkup(0, undefined, { level: 2 }), '## a\n\nb\n')
    expectEdit('x\n\na\n', (tr) => tr.setBlockType(4, 5, schema.nodes.code_block!), 'x\n\n```\na\n```\n')
  })

  it('wrapping in and lifting out of a blockquote', () => {
    expectEdit('a\n\nb\n', (tr) => tr.wrap(tr.doc.resolve(4).blockRange()!, [{ type: schema.nodes.blockquote! }]), 'a\n\n> b\n')
    expectEdit('a\n\n> b\n', (tr) => {
      const range = tr.doc.resolve(posOf(tr.doc, 'b')).blockRange()!
      tr.lift(range, liftTarget(range)!)
    }, 'a\n\nb\n')
  })

  it('a changed atom is reprinted alone', () => {
    expectEdit('a ![i](/s) b\n\n<div>\n</div>\n', (tr) => tr.setNodeMarkup(posOf(tr.doc, ' b') - 1, undefined, { src: '/t', alt: 'i' }), 'a ![i](/t) b\n\n<div>\n</div>\n')
    expectEdit('a\n\n<div>\n</div>\n', (tr) => tr.setNodeMarkup(3, undefined, { value: '<p>\n</p>' }), 'a\n\n<p>\n</p>\n')
  })

  it('untouched blocks keep irregular prefixes and lazy lines', () => {
    expectEdit('> a\nlazy\n\n-   b\n\nc\n', (tr) => tr.insertText('x', posOf(tr.doc, 'c')), '> a\nlazy\n\n-   b\n\nxc\n')
  })

  it('an empty paragraph becomes a blank line and keeps a place in the tree', () => {
    expectEdit('a\n\nb\n', (tr) => tr.insert(3, p()), 'a\n\n\nb\n')
  })

  it('deleting everything leaves an empty document', () => {
    expectEdit('a\n\nb\n', (tr) => tr.replaceWith(0, tr.doc.content.size, p()), '\n')
  })

  it('typing into an empty list item', () => {
    expectEdit('-\n- b\n', (tr) => tr.insertText('a', 3), '- a\n- b\n')
  })
})

describe('toMarkdown: the edits applied to the base source', () => {
  it('a typed character is one one-character insertion', () => {
    const res = expectEdit('a *b*\n\nc\n', (tr) => tr.insertText('x', posOf(tr.doc, 'c')), 'a *b*\n\nxc\n')
    expect(res.edits).toEqual([{ from: 7, to: 7, text: 'x' }])
  })

  it('a block reprinted whole is one edit, trimmed to the bytes that changed; the escalation is inline', () => {
    const res = expectEdit('a\n\n# b\n\nc\n', (tr) => tr.setNodeMarkup(3, undefined, { level: 2 }), 'a\n\n## b\n\nc\n')
    expect(res.edits).toEqual([{ from: 4, to: 4, text: '#' }])
    const swap = expectEdit('a\n\n# b\n\nc\n', (tr) => tr.replaceWith(3, 6, schema.nodes.paragraph!.create(null, schema.text('z'))), 'a\n\nz\n\nc\n')
    expect(swap.edits).toEqual([{ from: 3, to: 6, text: 'z' }])
  })

  it('replaying the edits on the base source gives the output', () => {
    const { base, res } = edit('> a\n> b\n\n- c\n- d\n', (tr) => tr.insertText('yy', posOf(tr.doc, 'd')).split(posOf(tr.doc, 'b')))
    let out = base.source
    for (const e of [...res.edits].sort((x, y) => y.from - x.from)) out = out.slice(0, e.from) + e.text + out.slice(e.to)
    expect(out).toBe(res.markdown)
  })

  it('without a base, or printed whole, one edit replaces everything', () => {
    const doc = fromMarkdown('a\n').doc
    expect(toMarkdown(doc).edits).toEqual([{ from: 0, to: 0, text: 'a\n' }])
  })
})

describe('toMarkdown with base: printers', () => {
  it('a node type without a printer is an error naming the type', () => {
    const md = createMarkdown({ extensions: [{ name: 'widget', nodes: { widget: { group: 'block', atom: true } } }] })
    const b = md.fromMarkdown('a\n\n---\n')
    const tr = EditorState.create({ doc: b.doc }).tr.insert(3, md.schema.node('widget'))
    expect(() => md.toMarkdown(tr.doc, b)).toThrow(/node type "widget"/)
  })
})

describe('toMarkdown with base: verification and escalation', () => {
  it('a changed definition reprints the blocks that use it', () => {
    expectEdit(
      '[a][r]  x\n\n*b*\n\n[r]: /u\n',
      (tr) => {
        let pos = -1
        tr.doc.forEach((c, offset) => {
          if (c.type.name === 'definition') pos = offset
        })
        tr.setNodeMarkup(pos, undefined, { identifier: 'r', label: 'r', url: '/v' })
      },
      '[a](/u)  x\n\n*b*\n\n[r]: /v\n',
      'block',
    )
  })

  it('a block that must be reprinted deep inside a list is reprinted alone, not the whole list', () => {
    expectEdit(
      '* a &copy;\n* b\n* ```\n  x\n  ```\n* c &amp;\n',
      (tr) => tr.insertText('\n```', posOf(tr.doc, 'x') + 1),
      '* a &copy;\n* b\n* ````\n  x\n  ```\n  ````\n* c &amp;\n',
      'block',
    )
    expectEdit(
      '> - a &copy;\n>   - ```\n>     x\n>     ```\n> - c &amp;\n',
      (tr) => tr.insertText('\n```', posOf(tr.doc, 'x') + 1),
      '> - a &copy;\n>   - ````\n>     x\n>     ```\n>     ````\n> - c &amp;\n',
      'block',
    )
  })

  it('an inexpressible block is printed best-effort without disturbing others', () => {
    const res = expectEdit('a\n\n* b\n*  c\n', (tr) => tr.insert(1, n('soft_break')), '\na\n\n* b\n*  c\n', 'block', false)
    expect(res.bound.source).toBe(res.markdown)
  })
})
