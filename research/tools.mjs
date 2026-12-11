// Each tool: { name, roundTrip(src) -> saved markdown with no edits, editWord(src, find, insert) -> saved markdown after inserting a word }
import { EditorState } from 'prosemirror-state'
import { defaultMarkdownParser, defaultMarkdownSerializer } from 'prosemirror-markdown'
import { createMarkdown } from 'prosemirror-lossless-markdown'
import { gfm } from 'prosemirror-lossless-markdown/gfm'
import { MarkdownManager } from '@tiptap/markdown'
import StarterKit from '@tiptap/starter-kit'
import { TableKit } from '@tiptap/extension-table'
import { getExtensionField, flattenExtensions, resolveExtensions } from '@tiptap/core'
import { unified } from 'unified'
import remarkParse from 'remark-parse'
import remarkGfm from 'remark-gfm'
import remarkStringify from 'remark-stringify'
import { visit } from 'unist-util-visit'

function pmInsert(doc, find, insert) {
  let pos = -1
  doc.descendants((n, p) => { if (pos < 0 && n.isText && n.text.includes(find)) pos = p + n.text.indexOf(find) + find.length })
  if (pos < 0) throw new Error('find not found: ' + find)
  const s = EditorState.create({ doc }); return s.apply(s.tr.insertText(insert, pos)).doc
}
function jsonInsert(json, find, insert) {
  let done = false
  ;(function walk(n) { if (done) return; if (n.type === 'text' && n.text?.includes(find)) { const i = n.text.indexOf(find) + find.length; n.text = n.text.slice(0, i) + insert + n.text.slice(i); done = true; return } (n.content || []).forEach(walk) })(json)
  if (!done) throw new Error('find not found: ' + find); return json
}

const lossless = createMarkdown({ extensions: [gfm()] })
const tiptap = new MarkdownManager({ extensions: [StarterKit, TableKit] })
const remark = unified().use(remarkParse).use(remarkGfm).use(remarkStringify)

export const tools = [
  { name: 'prosemirror-markdown',
    roundTrip: s => defaultMarkdownSerializer.serialize(defaultMarkdownParser.parse(s)),
    editWord: (s, f, i) => defaultMarkdownSerializer.serialize(pmInsert(defaultMarkdownParser.parse(s), f, i)) },
  { name: 'Tiptap (@tiptap/markdown)',
    roundTrip: s => tiptap.serialize(tiptap.parse(s)),
    editWord: (s, f, i) => tiptap.serialize(jsonInsert(tiptap.parse(s), f, i)) },
  { name: 'remark (Milkdown, MDXEditor)',
    roundTrip: s => remark.stringify(remark.runSync(remark.parse(s))),
    editWord: (s, f, i) => { const t = remark.runSync(remark.parse(s)); let done = false; visit(t, 'text', n => { if (!done && n.value.includes(f)) { const k = n.value.indexOf(f) + f.length; n.value = n.value.slice(0, k) + i + n.value.slice(k); done = true } }); if (!done) throw new Error('nf'); return remark.stringify(t) } },
  { name: 'prosemirror-lossless-markdown',
    roundTrip: s => { const b = lossless.fromMarkdown(s); return lossless.toMarkdown(b.doc, b).markdown },
    editWord: (s, f, i) => { const b = lossless.fromMarkdown(s); return lossless.toMarkdown(pmInsert(b.doc, f, i), b).markdown } },
]
