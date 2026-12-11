// Docs-as-code: edit a Markdown file in your repo through ProseMirror, write back only what changed.
// Run: node 1-docs-as-code.mjs ../sample/notes.md   (then `git diff` shows a one-line change)
import { readFileSync, writeFileSync } from 'node:fs'
import { createMarkdown } from 'prosemirror-lossless-markdown'
import { gfm } from 'prosemirror-lossless-markdown/gfm'
import { EditorState } from 'prosemirror-state'

const md = createMarkdown({ extensions: [gfm()] })
const path = process.argv[2]
const source = readFileSync(path, 'utf8')
const bound = md.fromMarkdown(source)

// Stand-in for a user's edit in the editor: insert a word after "Fast ".
let state = EditorState.create({ doc: bound.doc })
let pos = -1
state.doc.descendants((n, p) => { if (pos < 0 && n.isText && n.text.includes('Fast ')) pos = p + n.text.indexOf('Fast ') + 5 })
state = state.apply(state.tr.insertText('incremental ', pos))

const { markdown, faithful, edits } = md.toMarkdown(state.doc, bound)
if (!faithful) console.warn('Some content has no exact Markdown spelling; the rest of the file is untouched.')
console.log('edits:', JSON.stringify(edits))
if (process.argv.includes('--write')) writeFileSync(path, markdown)
