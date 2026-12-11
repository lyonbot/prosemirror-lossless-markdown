import fs from 'fs'
import { createMarkdown } from 'prosemirror-lossless-markdown'
import { gfm } from 'prosemirror-lossless-markdown/gfm'
const [srcPath, find, sidesPath, outPath] = process.argv.slice(2)
const src = fs.readFileSync(srcPath, 'utf8')
const md = createMarkdown({ extensions: [gfm()] })
const { doc } = md.fromMarkdown(src)
const runs = n => { const r = []; n.forEach(c => { if (c.isText) r.push({ text: c.text, marks: c.marks.map(m => m.type.name) }); else if (c.type.name.includes('break')) r.push({ text: ' ', marks: [] }) }); return r }
const blocks = []
function walk(n, ctx) {
  const t = n.type.name
  if (t === 'heading') blocks.push({ type: 'heading', level: n.attrs.level, runs: runs(n) })
  else if (t === 'paragraph') blocks.push({ type: 'paragraph', runs: runs(n), ...ctx })
  else if (t === 'code_block') blocks.push({ type: 'code', text: n.textContent })
  else if (t === 'table') { const rows = []; n.forEach(r => { const c = []; r.forEach(x => c.push(x.textContent)); rows.push(c) }); blocks.push({ type: 'table', rows }) }
  else if (t === 'blockquote') n.forEach(c => walk(c, { quote: true }))
  else if (t.includes('list')) { let k = 0; const ord = t.includes('ordered'); n.forEach(li => { k++; li.forEach((c, _, j) => walk(c, { ...ctx, bullet: j === 0 ? (li.attrs.checked != null ? (li.attrs.checked ? '[x]' : '[ ]') : ord ? `${k}.` : '•') : '', indent: 1, target: li.textContent.includes(find) || undefined })) }) }
  else if (t === 'definition') {}
  else if (n.childCount) n.forEach(c => walk(c, ctx))
}
doc.forEach(c => walk(c, {}))
const S = JSON.parse(fs.readFileSync(sidesPath, 'utf8'))
const sides = { 'prosemirror-markdown': S.Tiptap, 'prosemirror-lossless-markdown': S.lossless }
fs.writeFileSync(outPath, JSON.stringify({ find, insert: 'x', blocks, sides }, null, 1))
console.log(JSON.stringify(blocks.map(b => [b.type, b.bullet || '', b.target || '', b.rows ? b.rows.length : (b.runs || []).map(r => r.text).join('|') || b.text])))
