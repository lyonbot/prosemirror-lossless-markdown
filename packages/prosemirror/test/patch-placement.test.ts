import type { Mark, Node } from 'prosemirror-model'
import { describe, expect, it } from 'vitest'
import { type Escalation, schema } from '../src/index.ts'
import { checkBound, edit, posOf } from './edit-helpers.ts'

const n = schema.node.bind(schema)
const t = (s: string, ...marks: Mark[]) => schema.text(s, marks)
const p = (...c: Node[]) => n('paragraph', null, c)
const item = (...c: Node[]) => n('list_item', null, c)

function expectEdit(src: string, f: Parameters<typeof edit>[1], out: string, escalation: Escalation = 'inline') {
  const { doc, res } = edit(src, f)
  expect(res.markdown).toBe(out)
  expect(res.faithful).toBe(true)
  expect(res.escalation).toBe(escalation)
  checkBound(res, doc)
  return res
}

/** Position right after the end of `needle`. */
const after = (doc: Node, needle: string) => posOf(doc, needle) + needle.length

describe('placement of inserted blocks', () => {
  it('a new list item goes right after its sibling, before trailing blank lines of the container', () => {
    expectEdit(
      '> - nested item\n>   second line\n>\n> > deeper\n',
      (tr) => {
        const at = after(tr.doc, 'second line')
        tr.split(at, 2)
        tr.insertText('new', tr.mapping.map(at))
      },
      '> - nested item\n>   second line\n> - new\n>\n> > deeper\n',
    )
  })

  it('after the last block of the document, with and without a final newline', () => {
    expectEdit('a\n', (tr) => tr.insert(tr.doc.content.size, p(t('x'))), 'a\n\nx\n')
    expectEdit('a', (tr) => tr.insert(tr.doc.content.size, p(t('x'))), 'a\n\nx')
    expectEdit('a\n\n\n', (tr) => tr.insert(tr.doc.content.size, p(t('x'))), 'a\n\nx\n\n\n')
  })

  it('before the first block keeps the leading trivia of the document before it', () => {
    expectEdit('\n\na\n', (tr) => tr.insert(0, p(t('x'))), '\n\nx\n\na\n')
  })

  it('inside a blockquote: after the previous sibling, keeping the gap to the next one', () => {
    expectEdit('> a\n>\n>\n> b\n', (tr) => tr.insert(after(tr.doc, 'a') + 1, p(t('x'))), '> a\n>\n> x\n>\n>\n> b\n')
    expectEdit('> a\n>\n', (tr) => tr.insert(after(tr.doc, 'a') + 1, p(t('x'))), '> a\n>\n> x\n>\n')
  })

  it('inside a list item: after the previous child, before the next item', () => {
    expectEdit('- a\n\n- b\n', (tr) => tr.insert(after(tr.doc, 'a') + 1, p(t('x'))), '- a\n\n  x\n\n- b\n')
  })

  it('a new last item of a tight list goes before the blank line ending the list', () => {
    expectEdit('- a\n- b\n\nc\n', (tr) => tr.insert(after(tr.doc, 'b') + 2, item(p(t('x')))), '- a\n- b\n- x\n\nc\n')
    expectEdit('- a\n- b', (tr) => tr.insert(after(tr.doc, 'b') + 2, item(p(t('x')))), '- a\n- b\n- x')
  })
})
