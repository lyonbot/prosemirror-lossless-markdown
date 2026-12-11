// Same Markdown, same edit, two libraries. Prints the git-style diff each one saves.
import { readFileSync } from 'node:fs'
import { EditorState } from 'prosemirror-state'
import { defaultMarkdownParser, defaultMarkdownSerializer } from 'prosemirror-markdown'
import { createMarkdown } from 'prosemirror-lossless-markdown'
import { createTwoFilesPatch } from 'diff'

const file = process.argv[2] ?? 'sample/notes.md'
const source = readFileSync(file, 'utf8')
const FIND = 'Fast parsing', INSERT = 'incremental ', AT = 'Fast '.length

// insert INSERT inside the first text node containing FIND
function edit(doc) {
  let pos = -1
  doc.descendants((n, p) => {
    if (pos < 0 && n.isText && n.text.includes(FIND)) pos = p + n.text.indexOf(FIND) + AT
  })
  const state = EditorState.create({ doc })
  return state.apply(state.tr.insertText(INSERT, pos)).doc
}
const patch = (a, b) => createTwoFilesPatch(file, file, a, b, '', '', { context: 1 })
  .split('\n').slice(2).join('\n')

// prosemirror-markdown
const pmDoc = defaultMarkdownParser.parse(source)
const pmUntouched = defaultMarkdownSerializer.serialize(pmDoc)
const pmOut = defaultMarkdownSerializer.serialize(edit(pmDoc))

// prosemirror-lossless-markdown
const md = createMarkdown()
const bound = md.fromMarkdown(source)
const llUntouched = md.toMarkdown(bound.doc, bound).markdown
const res = md.toMarkdown(edit(bound.doc), bound)

const lines = (s) => patch(source, s).split('\n').filter(l => /^[+-][^+-]/.test(l)).length
const out = {
  prosemirrorMarkdown: { untouchedIdentical: pmUntouched === source, changedLines: lines(pmOut), diff: patch(source, pmOut), markdown: pmOut },
  lossless: { untouchedIdentical: llUntouched === source, changedLines: lines(res.markdown), faithful: res.faithful, edits: res.edits, diff: patch(source, res.markdown), markdown: res.markdown },
}
if (process.argv.includes('--json')) console.log(JSON.stringify(out, null, 2))
else {
  console.log('=== prosemirror-markdown: untouched round trip identical?', out.prosemirrorMarkdown.untouchedIdentical, '| lines changed by 1-word edit:', out.prosemirrorMarkdown.changedLines)
  console.log(out.prosemirrorMarkdown.diff)
  console.log('=== prosemirror-lossless-markdown: untouched round trip identical?', out.lossless.untouchedIdentical, '| lines changed:', out.lossless.changedLines, '| faithful:', res.faithful)
  console.log('edits:', JSON.stringify(res.edits))
  console.log(out.lossless.diff)
}
