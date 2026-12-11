import fs from 'fs'
import { createMarkdown } from 'prosemirror-lossless-markdown'
import { gfm } from 'prosemirror-lossless-markdown/gfm'
import { tools } from '../tools.mjs'
import { diffArrays } from 'diff'
const [srcPath, find, insert, outPath] = process.argv.slice(2)
const src = fs.readFileSync(srcPath, 'utf8')
const md = createMarkdown({ extensions: [gfm()] })
const { doc } = md.fromMarkdown(src)
const runs = n => { const r = []; n.forEach(c => { if (c.isText) r.push({ text: c.text, marks: c.marks.map(m => m.type.name) }); else if (c.type.name.includes('break')) r.push({ text: ' ', marks: [] }) }); return r }
let marked = false
const mark = rs => { if (marked) return rs; for (const r of rs) { const i = r.text.indexOf(find); if (i >= 0) { r.text = r.text.slice(0, i + find.length) + '\u0001' + r.text.slice(i + find.length); marked = true; break } } return rs }
const blocks = []
function walk(n, ctx) {
  const t = n.type.name
  if (t === 'heading') blocks.push({ type: 'heading', level: n.attrs.level, runs: mark(runs(n)) })
  else if (t === 'paragraph') blocks.push({ type: 'paragraph', runs: mark(runs(n)), ...ctx })
  else if (t === 'code_block') blocks.push({ type: 'code', text: n.textContent, lang: n.attrs.language || n.attrs.params || '' })
  else if (t === 'blockquote') n.forEach(c => walk(c, { quote: true }))
  else if (t.includes('list')) { let k = 0; const ord = t.includes('ordered'); n.forEach(li => { k++; li.forEach((c, _, j) => walk(c, { ...ctx, bullet: j === 0 ? (ord ? `${k}.` : '•') : '', indent: 1 })) }) }
  else if (n.childCount) n.forEach(c => walk(c, ctx))
}
doc.forEach(c => walk(c, {}))
const sides = {}
for (const t of [tools[0], tools[3]]) {
  const out = t.editWord(src, find, insert)
  const rows = []; let add = 0, del = 0
  for (const p of diffArrays(src.split('\n'), out.split('\n'))) for (const s of p.value) { rows.push({ t: p.added ? '+' : p.removed ? '-' : ' ', s }); if (p.added) add++; if (p.removed) del++ }
  sides[t.name] = { rows, add, del }
}
fs.writeFileSync(outPath, JSON.stringify({ find, insert, blocks, sides, nodeTypes: Object.keys(md.schema.nodes) }, null, 1))
console.log(JSON.stringify(blocks.map(b => [b.type, b.level || b.bullet || '', (b.runs || []).map(r => r.text + (r.marks.length ? '[' + r.marks + ']' : '')).join('|') || b.text])))
