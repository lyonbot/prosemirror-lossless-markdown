import fs from 'fs'
import { tools } from '../tools.mjs'
import { diffLines } from 'diff'
const src = fs.readFileSync('teaser/deploy.md', 'utf8')
const [pm, tt, rm, ll] = tools
const ch = (a, b) => { let n = 0; for (const p of diffLines(a, b)) if (p.added || p.removed) n += p.count; return n }
// format war: Alice uses Tiptap, Bob uses a prosemirror-markdown editor, each fixes one word
let cur = src, log = []
const seq = [[tt, 'Alice (Tiptap editor)'], [pm, 'Bob (prosemirror-markdown editor)'], [tt, 'Alice'], [pm, 'Bob'], [rm, 'Carol (remark editor)'], [tt, 'Alice']]
for (const [t, who] of seq) { const nx = t.roundTrip(cur); log.push(`${who}: ${ch(cur, nx)} lines changed with no edit`); cur = nx }
console.log(log.join('\n'))
// line references: where did lines go after one prosemirror-markdown save?
const out = pm.editWord(src, 'Upload ', 'the contents of ')
const a = src.split('\n'), b = out.split('\n')
for (const key of ['pnpm build', 'Rollback', 'Upload ', 'never publish', 'incident']) {
  const i = a.findIndex(l => l.includes(key)), j = b.findIndex(l => l.includes(key))
  console.log(`"${key}": L${i + 1} -> L${j + 1}; old L${i + 1} now reads: ${JSON.stringify(b[i])}`)
}
console.log('lines before', a.length, 'after', b.length)
