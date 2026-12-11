import { tools } from '../tools.mjs'
const [pm, tt, rm] = tools
let s = 'A few minutes &mdash; no purge. Cost: 5 * 3 = 15. Use a_b_c and <br> here.\n'
for (let i = 1; i <= 4; i++) { s = tt.roundTrip(s); console.log('tiptap save', i, JSON.stringify(s)) }
s = 'A few minutes &mdash; no purge. Cost: 5 * 3 = 15. Use a_b_c and <br> here.\n'
for (let i = 1; i <= 3; i++) { s = pm.roundTrip(s); console.log('pm save', i, JSON.stringify(s)) }
let x = 'A few minutes &mdash; no purge.\n'
for (let i = 1; i <= 4; i++) { x = i % 2 ? tt.roundTrip(x) : pm.roundTrip(x); console.log('alternate', i, JSON.stringify(x)) }
