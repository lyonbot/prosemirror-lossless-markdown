// Two people edit different parts of the same file. Alice uses the WYSIWYG editor, Bob a text editor. Does git merge cleanly?
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { tools } from './tools.mjs'
const base = readFileSync(process.argv[2] ?? 'sample/notes.md', 'utf8')
const bob = base.replace('about five minutes.', 'about ten minutes.') // Bob's edit, far from Alice's
for (const t of tools) {
  const alice = t.editWord(base, 'Fast ', 'incremental ')
  const d = mkdtempSync(tmpdir() + '/m-')
  writeFileSync(d + '/a', alice); writeFileSync(d + '/o', base); writeFileSync(d + '/b', bob)
  let conflicts = 0
  try { execFileSync('git', ['merge-file', '-p', d + '/a', d + '/o', d + '/b'], { stdio: ['ignore', 'pipe', 'pipe'] }) } catch (e) { conflicts = e.status }
  console.log(t.name.padEnd(34), conflicts ? `${conflicts} conflict(s)` : 'clean merge')
}
