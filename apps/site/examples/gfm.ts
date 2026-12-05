// #region setup
import { createMarkdown } from 'prosemirror-lossless-markdown'
import { gfm, gfmStrikethrough, gfmTable, htmlBreaks } from 'prosemirror-lossless-markdown/gfm'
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

// #region list-keys
import type { Markdown } from 'prosemirror-lossless-markdown'
import { chainCommands } from 'prosemirror-commands'
import { keymap } from 'prosemirror-keymap'
import type { NodeType } from 'prosemirror-model'
import { liftListItem, sinkListItem, splitListItem } from 'prosemirror-schema-list'
import { type Command, type Plugin, TextSelection } from 'prosemirror-state'

/** Enter in an item: a new item. A task item's new sibling starts unchecked; plain `splitListItem` copies `checked`. */
export function splitTaskAware(item: NodeType): Command {
  return (state, dispatch) => {
    const { $from } = state.selection
    const checked: unknown = $from.depth > 1 ? $from.node(-1).attrs.checked : null
    return splitListItem(item, typeof checked === 'boolean' ? { checked: false } : undefined)(state, dispatch)
  }
}

/** List keys for `md.schema`; place before `keymap(baseKeymap)`. Enter in an empty last item leaves the list. */
export function listKeymap(md: Markdown): Plugin {
  const item = md.schema.nodes.list_item!
  return keymap({ Enter: chainCommands(splitTaskAware(item), liftListItem(item)), Tab: sinkListItem(item), 'Shift-Tab': liftListItem(item) })
}
// #endregion list-keys

// Enter at the end of a ticked item.
const shipped = md.fromMarkdown('- [x] ship\n')
let tasks = EditorState.create({ doc: shipped.doc })
tasks = tasks.apply(tasks.tr.setSelection(TextSelection.atEnd(tasks.doc)))
splitTaskAware(md.schema.nodes.list_item!)(tasks, (t) => void (tasks = tasks.apply(t)))
tasks = tasks.apply(tasks.tr.insertText('test'))
const splitTask = md.toMarkdown(tasks.doc, shipped)

export { bound, cellEdit, splitTask, toggled }
