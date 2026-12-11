import fs from 'fs'
import { tools } from '../tools.mjs'
import { diffLines } from 'diff'
const [pm, tt] = tools
const src = fs.readFileSync('teaser/deploy.md', 'utf8')
const a = pm.roundTrip(tt.roundTrip(tt.roundTrip(src))), b = tt.roundTrip(a)
for (const p of diffLines(a, b)) if (p.added || p.removed) console.log((p.added ? '+ ' : '- ') + p.value.trimEnd().replace(/\n/g, '\n' + (p.added ? '+ ' : '- ')))
