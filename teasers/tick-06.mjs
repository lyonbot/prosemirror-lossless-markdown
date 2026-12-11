import fs from 'fs'
import { EditorState } from 'prosemirror-state'
import { createMarkdown } from 'prosemirror-lossless-markdown'
import { gfm } from 'prosemirror-lossless-markdown/gfm'
import { MarkdownManager } from '@tiptap/markdown'
import StarterKit from '@tiptap/starter-kit'
import { TableKit } from '@tiptap/extension-table'
import { TaskList, TaskItem } from '@tiptap/extension-list'
import { unified } from 'unified'
import remarkParse from 'remark-parse'
import remarkGfm from 'remark-gfm'
import remarkStringify from 'remark-stringify'
import { visit } from 'unist-util-visit'
import { diffArrays } from 'diff'
const [srcPath, find] = process.argv.slice(2)
const src = fs.readFileSync(srcPath, 'utf8')
const txt = n => n.text || (n.content || []).map(txt).join('')
// Tiptap
const tt = new MarkdownManager({ extensions: [StarterKit, TableKit, TaskList, TaskItem.configure({ nested: true })] })
const j = tt.parse(src); let hit = 0
;(function w(n) { if (n.type === 'taskItem' && txt(n).includes(find)) { n.attrs = { ...n.attrs, checked: true }; hit++ } (n.content || []).forEach(w) })(j)
const outT = tt.serialize(j)
// remark
const rm = unified().use(remarkParse).use(remarkGfm).use(remarkStringify)
const t = rm.runSync(rm.parse(src)); let hr = 0
visit(t, 'listItem', n => { if (n.checked === false && JSON.stringify(n).includes(find)) { n.checked = true; hr++ } })
const outR = rm.stringify(t)
// lossless
const md = createMarkdown({ extensions: [gfm()] })
const b = md.fromMarkdown(src); let pos = -1
b.doc.descendants((n, p) => { if (n.type.name === 'list_item' && n.textContent.includes(find)) pos = p })
const s = EditorState.create({ doc: b.doc }); const node = b.doc.nodeAt(pos)
const outL = md.toMarkdown(s.apply(s.tr.setNodeMarkup(pos, null, { ...node.attrs, checked: true })).doc, b).markdown
const res = {}
for (const [k, out] of [['Tiptap', outT], ['remark', outR], ['lossless', outL]]) {
  let a = 0, d = 0; const rows = []
  for (const p of diffArrays(src.split('\n'), out.split('\n'))) for (const x of p.value) { rows.push({ t: p.added ? '+' : p.removed ? '-' : ' ', s: x }); if (p.added) a++; if (p.removed) d++ }
  res[k] = { rows, add: a, del: d }
  console.log('=====', k, '+' + a, '-' + d, k === 'Tiptap' ? 'hits ' + hit : k === 'remark' ? 'hits ' + hr : '')
}
console.log(outT)
fs.writeFileSync(process.argv[4] || '/tmp/demo/teaser6/sides.json', JSON.stringify(res, null, 1))
