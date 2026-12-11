// Computes, keystroke by keystroke, what each library would save. Output feeds the GIF renderer.
import { readFileSync, writeFileSync } from 'node:fs'
import { EditorState } from 'prosemirror-state'
import { defaultMarkdownParser, defaultMarkdownSerializer } from 'prosemirror-markdown'
import { createMarkdown } from 'prosemirror-lossless-markdown'
import { structuredPatch } from 'diff'

const file = 'sample/notes.md'
const source = readFileSync(file, 'utf8')
const FIND = 'Fast parsing', WORD = 'incremental '
function insertAt(doc, text) {
  if (!text) return doc
  let pos = -1
  doc.descendants((n, p) => { if (pos < 0 && n.isText && n.text.includes(FIND)) pos = p + n.text.indexOf(FIND) + 5 })
  const s = EditorState.create({ doc }); return s.apply(s.tr.insertText(text, pos)).doc
}
function diffLines(a, b) {
  const p = structuredPatch('notes.md', 'notes.md', a, b, '', '', { context: 1 })
  const out = []; let changed = 0
  for (const h of p.hunks) {
    out.push({ t: '@', s: `@@ -${h.oldStart},${h.oldLines} +${h.newStart},${h.newLines} @@` })
    for (const l of h.lines) {
      if (l.startsWith('\\')) continue
      const t = l[0] === '+' ? '+' : l[0] === '-' ? '-' : ' '
      if (t !== ' ') changed++
      out.push({ t, s: l.slice(1) })
    }
  }
  return { lines: out, changed }
}
const pmDoc = defaultMarkdownParser.parse(source)
const md = createMarkdown(); const bound = md.fromMarkdown(source)
const frames = []
for (let k = 0; k <= WORD.length; k++) {
  const typed = WORD.slice(0, k)
  const pm = diffLines(source, defaultMarkdownSerializer.serialize(insertAt(pmDoc, typed)))
  const res = md.toMarkdown(insertAt(bound.doc, typed), bound)
  const ll = diffLines(source, res.markdown)
  frames.push({ typed, pm, ll, faithful: res.faithful, edits: res.edits })
}
writeFileSync('frames.json', JSON.stringify({ source, frames }, null, 1))
console.log(frames.map(f => `${JSON.stringify(f.typed)} pm=${f.pm.changed} ll=${f.ll.changed} faithful=${f.faithful}`).join('\n'))
