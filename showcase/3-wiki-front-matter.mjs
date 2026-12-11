// Wiki pages with YAML front matter: keep the front matter out of the editor, patch only the body.
import { createMarkdown } from 'prosemirror-lossless-markdown'
import { gfm } from 'prosemirror-lossless-markdown/gfm'
import { EditorState } from 'prosemirror-state'

const md = createMarkdown({ extensions: [gfm()] })
const FM = /^---\r?\n[\s\S]*?\r?\n---\r?\n/

export function openPage(text) {
  const front = text.match(FM)?.[0] ?? ''
  return { front, bound: md.fromMarkdown(text.slice(front.length)) }
}
export function savePage(page, doc) {
  const res = md.toMarkdown(doc, page.bound)
  // Shift edit offsets so they point into the whole file, front matter included.
  const edits = res.edits.map(e => ({ ...e, from: e.from + page.front.length, to: e.to + page.front.length }))
  return { text: page.front + res.markdown, edits, faithful: res.faithful }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const text = '---\ntitle: Onboarding\nowner: platform\n---\n\n# Onboarding\n\n| Step | Who |\n|:--|--:|\n| Laptop | IT |\n\n- [ ] Get access\n'
  const page = openPage(text)
  let state = EditorState.create({ doc: page.bound.doc })
  let pos = -1
  state.doc.descendants((n, p) => { if (pos < 0 && n.isText && n.text === 'Get access') pos = p + n.nodeSize })
  state = state.apply(state.tr.insertText(' to GitLab', pos))
  const doc = state.doc
  const out = savePage(page, doc)
  console.log(JSON.stringify(out.edits), '\n' + out.text)
}
