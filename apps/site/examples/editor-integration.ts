import { createMarkdown } from '@lyonbot/prosemirror-lossless-markdown'
import { createBoundCache, markdownConstraints, skipConstraintsMeta } from '@lyonbot/prosemirror-lossless-markdown/editor'
import { gfm } from '@lyonbot/prosemirror-lossless-markdown/gfm'
import { history, undo } from 'prosemirror-history'
import { EditorState, type Transaction } from 'prosemirror-state'

export const md = createMarkdown({ extensions: [gfm()] })

export const source = 'Title\n=====\n\n* one\n* two\n\nSome *text*  \nwith a hard break.\n'

// #region state
const bound = md.fromMarkdown(source)

let state = EditorState.create({
  doc: bound.doc,
  plugins: [
    history(),
    // Keeps the document in shapes Markdown can write (edge spaces, list tightness,
    // trailing breaks, table header rows). Its fix-ups join the user's undo step.
    markdownConstraints(md),
  ],
})

// Remembers recent bounds so a document the editor returns to (undo, redo)
// is written with the exact bytes it was loaded or saved with.
const cache = createBoundCache(md, bound)
// #endregion state

/** Apply a transaction the way an EditorView's dispatch would. */
function dispatch(tr: Transaction): void {
  state = state.apply(tr)
}

// #region undo
// "Select all, delete, type": the document no longer shares anything with the source.
dispatch(state.tr.delete(0, state.doc.content.size))
dispatch(state.tr.insertText('Rewritten'))
const afterDelete = cache.toMarkdown(state.doc)
afterDelete.markdown // 'Rewritten\n'

// Undo twice: the document is equal to the loaded one again, and the cache
// returns the original bytes instead of a canonical reprint.
undo(state, dispatch)
undo(state, dispatch)
const afterUndo = cache.toMarkdown(state.doc)
afterUndo.markdown === source // true (setext heading, `*` markers, two-space break kept)
afterUndo.edits // []
// #endregion undo

// #region replace
/**
 * Replace the editor document with a fresh parse of `text` (the user edited the
 * Markdown elsewhere). The transaction is flagged so markdownConstraints leaves
 * the parsed document as it is, and it is kept out of the undo history.
 */
function loadSource(text: string): void {
  const next = md.fromMarkdown(text)
  const tr = state.tr.replaceWith(0, state.doc.content.size, next.doc.content)
  tr.setMeta(skipConstraintsMeta, true).setMeta('addToHistory', false)
  dispatch(tr)
  // The new state.doc is a different object than next.doc, but equal to it:
  // the cache matches it by equality and keeps the loaded bytes.
  cache.clear()
  cache.remember(next)
}
// #endregion replace

loadSource('Changed  *elsewhere*\n')
const afterLoad = cache.toMarkdown(state.doc)

export { afterDelete, afterLoad, afterUndo, loadSource }
