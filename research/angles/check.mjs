import fs from 'fs'
import { tools } from '../tools.mjs'
import { diffLines } from 'diff'
const src = fs.readFileSync(process.argv[2], 'utf8')
for (const t of tools) {
  const out = t.roundTrip(src)
  console.log('=====', t.name, out === src ? 'IDENTICAL' : 'CHANGED')
  if (out !== src) for (const p of diffLines(src, out)) if (p.added || p.removed) process.stdout.write(p.value.split('\n').filter(Boolean).map(l => (p.added ? '+ ' : '- ') + l).join('\n') + '\n')
}
