// CMS / blog backend: the browser sends the edited ProseMirror JSON, the server patches the stored file.
// The server re-parses the stored Markdown; nodes are matched structurally, so no shared state is needed.
import { createMarkdown } from 'prosemirror-lossless-markdown'
import { gfm } from 'prosemirror-lossless-markdown/gfm'

const md = createMarkdown({ extensions: [gfm()] })

/** @param {string} stored Markdown currently in your store  @param {object} docJSON editor.state.doc.toJSON() from the client */
export function savePost(stored, docJSON) {
  const base = md.fromMarkdown(stored)
  const doc = md.schema.nodeFromJSON(docJSON)
  const res = md.toMarkdown(doc, base)
  return { markdown: res.markdown, edits: res.edits, faithful: res.faithful }
}

// Demo
if (import.meta.url === `file://${process.argv[1]}`) {
  const stored = 'Release notes\n=============\n\n* Faster *saves*\n* Smaller diffs\n\n[docs]: https://example.com\n'
  const edited = md.fromMarkdown(stored).doc.toJSON()
  edited.content[1].content[1].content[0].content[0].text = 'Much smaller diffs' // what a client might send
  console.log(savePost(stored, edited))
}
