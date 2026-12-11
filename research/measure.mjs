// Collateral damage on a no-op save across a corpus of real Markdown files.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { diffLines } from 'diff'
import { tools } from './tools.mjs'
const dir = process.argv[2]
const files = readdirSync(dir).filter(f => f.endsWith('.md'))
function stats(a, b) {
  const parts = diffLines(a, b)
  let oldLn = 0, newLn = 0, removed = 0, keptSame = 0, keptMoved = 0
  for (const p of parts) {
    const n = p.count
    if (p.removed) { removed += n; oldLn += n }
    else if (p.added) newLn += n
    else { if (oldLn === newLn) keptSame += n; else keptMoved += n; oldLn += n; newLn += n }
  }
  const total = a.split('\n').length - (a.endsWith('\n') ? 1 : 0)
  return { total, removed, keptSame, keptMoved, identical: a === b }
}
const rows = []
for (const f of files) {
  const src = readFileSync(`${dir}/${f}`, 'utf8')
  const row = { file: f, lines: src.split('\n').length }
  for (const t of tools) {
    try { const s = stats(src, t.roundTrip(src)); row[t.name] = s } catch (e) { row[t.name] = { error: String(e.message).slice(0, 80) } }
  }
  rows.push(row)
}
writeFileSync('corpus-results.json', JSON.stringify(rows, null, 1))
const names = tools.map(t => t.name)
console.log('file'.padEnd(42), names.map(n => n.split(' ')[0].slice(0, 14).padStart(16)).join(''))
const agg = Object.fromEntries(names.map(n => [n, { total: 0, removed: 0, moved: 0, same: 0, identical: 0, files: 0 }]))
for (const r of rows) {
  console.log(r.file.slice(0, 41).padEnd(42), names.map(n => { const s = r[n]; if (s.error) return 'ERR'.padStart(16); const a = agg[n]; a.total += s.total; a.removed += s.removed; a.moved += s.keptMoved; a.same += s.keptSame; a.identical += s.identical; a.files++; return `${Math.round(100 * s.removed / s.total)}% ch ${Math.round(100 * s.keptSame / s.total)}% pin`.padStart(16) }).join(''))
}
console.log('\nTOTAL')
for (const n of names) { const a = agg[n]; console.log(n.padEnd(34), `files ok ${a.files}, identical ${a.identical}, lines rewritten ${(100 * a.removed / a.total).toFixed(1)}%, lines still at same line number ${(100 * a.same / a.total).toFixed(1)}%, lines ${a.total}`) }
