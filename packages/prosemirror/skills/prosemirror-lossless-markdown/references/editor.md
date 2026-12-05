# Editor details: lists, task items, reloading

Additions to the editor setup in [SKILL.md](../SKILL.md). Site guides: [editor integration](https://lyonbot.github.io/prosemirror-lossless-markdown/guide/editor), [GFM](https://lyonbot.github.io/prosemirror-lossless-markdown/guide/gfm), [node views](https://lyonbot.github.io/prosemirror-lossless-markdown/guide/node-views).

## List keys and task checkboxes

`baseKeymap` knows nothing about lists: Enter splits the paragraph inside the item. Use `prosemirror-schema-list` with this schema's `list_item`:

```ts
import { createMarkdown } from 'prosemirror-lossless-markdown'
import { gfm } from 'prosemirror-lossless-markdown/gfm'
import { chainCommands } from 'prosemirror-commands'
import { keymap } from 'prosemirror-keymap'
import { liftListItem, sinkListItem, splitListItem } from 'prosemirror-schema-list'
import type { Command } from 'prosemirror-state'
import type { NodeViewConstructor } from 'prosemirror-view'

const md = createMarkdown({ extensions: [gfm()] })
const item = md.schema.nodes.list_item!

/** Enter in an item: a new item. A task item's new sibling starts unchecked (plain `splitListItem` copies `checked`). */
const splitItem: Command = (state, dispatch) => {
  const { $from } = state.selection
  const checked: unknown = $from.depth > 1 ? $from.node(-1).attrs.checked : null
  return splitListItem(item, typeof checked === 'boolean' ? { checked: false } : undefined)(state, dispatch)
}

/** Place before `keymap(baseKeymap)`. Enter in an empty last item leaves the list. */
export const listKeymap = keymap({
  Enter: chainCommands(splitItem, liftListItem(item)),
  Tab: sinkListItem(item),
  'Shift-Tab': liftListItem(item),
})

/** `list_item` view: a checkbox when GFM's `checked` attr is set; a click rewrites one byte (`[ ]` ↔ `[x]`). */
export const taskItemView: NodeViewConstructor = (initial, view, getPos) => {
  let node = initial
  const dom = document.createElement('li')
  const box = dom.appendChild(document.createElement('input'))
  box.type = 'checkbox'
  box.contentEditable = 'false'
  const contentDOM = dom.appendChild(document.createElement('div'))
  box.addEventListener('change', () => {
    const pos = getPos()
    if (pos !== undefined) view.dispatch(view.state.tr.setNodeAttribute(pos, 'checked', box.checked))
  })
  const sync = () => {
    box.hidden = node.attrs.checked === null
    box.checked = node.attrs.checked === true
  }
  sync()
  return {
    dom,
    contentDOM,
    update(next) {
      if (next.type !== node.type) return false
      node = next
      sync()
      return true
    },
    stopEvent: (e) => e.target === box,
  }
}
// new EditorView(parent, { state, nodeViews: { list_item: taskItemView } })
```

- `checked` is `null` for a plain item, `true` / `false` for a task. Toggle it only with `tr.setNodeAttribute(pos, 'checked', value)`.
- Structural list edits (a list turning loose, sinking an item, splitting at an item's start) can reprint the moved or neighbouring items canonically (`&mdash;` becomes `—`). The result is still faithful; typing inside an item patches only the typed text.

## Reload and switch files

Two different operations; pick by whether undo should cross the change.

```ts
import { createMarkdown } from 'prosemirror-lossless-markdown'
import { createBoundCache, markdownConstraints, replaceFromSource } from 'prosemirror-lossless-markdown/editor'
import { closeHistory, history, undo } from 'prosemirror-history'
import { EditorState, type Transaction } from 'prosemirror-state'

const md = createMarkdown()
const cache = createBoundCache(md, md.fromMarkdown('Title\n=====\n\nA &mdash; B\n'))
let state = EditorState.create({ doc: cache.latest!.doc, plugins: [history(), markdownConstraints(md)] })
const dispatch = (tr: Transaction) => void (state = state.apply(tr))

// The same file changed (on disk, in a source pane): one undoable step.
// `before` must be a bound whose doc `eq`s the current doc (the selection is mapped through it).
// If this result is not faithful, its bound.doc differs: swap that doc in first, as the blur handler in SKILL.md does.
const before = cache.toMarkdown(state.doc).bound
const { tr, bound } = replaceFromSource(state, md, before, '# Other\n') // keeps the selection's source place
dispatch(closeHistory(tr)) // its own undo step, not merged with the last typing
cache.remember(bound) // no clear(): undo returns to a doc bound to the old source

undo(state, dispatch)
cache.toMarkdown(state.doc).markdown // 'Title\n=====\n\nA &mdash; B\n' (with clear() first: 'Title\n=====\n\nA — B\n')

// Another file: fresh state (no undo across files), then an empty cache.
const next = md.fromMarkdown('# Notes\n')
state = EditorState.create({ doc: next.doc, plugins: state.plugins })
cache.clear()
cache.remember(next)
```

- In an `EditorView`, switch files with `view.updateState(EditorState.create(...))`; reloading dispatches the transaction instead. Set the "last saved" text to the loaded text in both cases.
- `replaceFromSource` flags the transaction with `skipConstraintsMeta` (the constraints plugin leaves the parse alone) and `sourceReloadMeta` (`anchorsPlugin` from `./annotations` re-anchors through the text change).
- A non-undoable reload (whole-document `replaceWith(...)` flagged with `skipConstraintsMeta` and `addToHistory: false`) also works; then `clear()` is safe, since undo cannot return past it.
