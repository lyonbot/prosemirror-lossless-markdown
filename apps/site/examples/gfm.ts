// #region setup
import { createMarkdown } from '@lyonbot/prosemirror-lossless-markdown'
import { gfm, gfmStrikethrough, gfmTable, htmlBreaks } from '@lyonbot/prosemirror-lossless-markdown/gfm'
import { EditorState } from 'prosemirror-state'

// Everything: tables (with <br> line breaks), task lists, strikethrough, autolink literals, footnotes.
export const md = createMarkdown({ extensions: [gfm()] })

// Or pick features. `gfmTable()` already includes `htmlBreaks()`; add `htmlBreaks()`
// on its own to read inline `<br>` as a line break outside tables too.
export const tablesOnly = createMarkdown({ extensions: [gfmTable(), gfmStrikethrough(), htmlBreaks()] })
// #endregion setup
import { findNode, findText } from './find-text.ts'

export const source = `| Feature  | Status |
|:---------|:------:|
| Tables   | done   |
| Footnotes| done[^1] |

- [ ] write docs
- [x] ~~ship~~ www.example.com

[^1]: Rendered at the end.
`

// #region task
const bound = md.fromMarkdown(source)
let state = EditorState.create({ doc: bound.doc })

// Tick the first task item: `checked` is an attr of list_item.
const item = findNode(state.doc, 'list_item')
state = state.apply(state.tr.setNodeAttribute(item, 'checked', true))

const toggled = md.toMarkdown(state.doc, bound)
toggled.edits // [{ from: 94, to: 95, text: 'x' }]: one character
// #endregion task

// #region cell
// Edit a table cell; the misaligned pipes of the other rows are left alone.
const tr = EditorState.create({ doc: bound.doc }).tr
tr.insertText('mostly ', findText(tr.doc, 'done'))
const cellEdit = md.toMarkdown(tr.doc, bound)
cellEdit.markdown.split('\n')[2] // '| Tables   | mostly done   |'
// #endregion cell

export { bound, cellEdit, toggled }
