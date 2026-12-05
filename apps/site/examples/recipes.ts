import { type Bound, type Edit, type ToMarkdownResult, createMarkdown } from '@lyonbot/prosemirror-lossless-markdown'
import { createBoundCache } from '@lyonbot/prosemirror-lossless-markdown/editor'
import { gfm } from '@lyonbot/prosemirror-lossless-markdown/gfm'
import type { Node } from 'prosemirror-model'
import { EditorState } from 'prosemirror-state'
import { findText } from './find-text.ts'

export const md = createMarkdown({ extensions: [gfm()] })

// #region save-if-changed
/** Write the file only when serialising actually changed the Markdown. */
export function saveIfChanged(doc: Node, base: Bound, write: (text: string) => void): Bound {
  const res = md.toMarkdown(doc, base)
  if (res.edits.length > 0) write(res.markdown)
  return res.bound // the base for the next save
}
// #endregion save-if-changed

// #region apply-edits
import { applyEdits, diffText } from '@lyonbot/prosemirror-lossless-markdown/source-map'

/**
 * Turn a result into changes for an external buffer holding `current`.
 * `edits` are relative to the base `toMarkdown` used. With a bound cache that
 * base may be an older source (after undo), so check before using them and
 * fall back to one minimal text diff.
 */
export function changesFor(current: string, res: ToMarkdownResult): Edit[] {
  if (applyEdits(current, res.edits) === res.markdown) return [...res.edits]
  const change = diffText(current, res.markdown)
  return change ? [change] : []
}
// #endregion apply-edits

// #region unfaithful
/** Serialise and report documents Markdown cannot express. */
export function serialiseChecked(doc: Node, base: Bound): ToMarkdownResult {
  const res = md.toMarkdown(doc, base)
  if (!res.faithful) {
    // res.markdown is still the best effort and never corrupts the rest of the file.
    // res.bound.doc is what that Markdown parses back to: show it to the user,
    // e.g. by replacing the editor document once it loses focus.
    console.warn(`Markdown cannot express this edit (escalation: ${res.escalation})`)
  }
  return res
}
// #endregion unfaithful

// --- runnable demonstrations, asserted in test/examples.test.ts ---

const base = md.fromMarkdown('# Notes\n\n- one\n- two\n')
let saved = 0
saveIfChanged(base.doc, base, () => saved++) // same doc → no write

const tr = EditorState.create({ doc: base.doc }).tr.insertText('!', findText(base.doc, 'two') + 3)
const res = md.toMarkdown(tr.doc, base)
const buffer = applyEdits(base.source, res.edits) // '# Notes\n\n- one\n- two!\n'

// A hard break at the very end of a paragraph has no Markdown spelling.
const { schema } = md
const hello = md.fromMarkdown('Hello\n')
const trailingBreak = schema.node('doc', null, [schema.node('paragraph', null, [schema.text('Hello'), schema.node('hard_break')])])
const unfaithful = md.toMarkdown(trailingBreak, hello)

// #region raw-html
// HTML the configuration has no node for stays a raw atom holding its exact source.
const html = md.fromMarkdown('<div align="center">\n  <img src="logo.svg">\n</div>\n\nPress <kbd>Ctrl</kbd>\n')
html.doc.child(0).type.name // 'html_block', attrs.value = the three lines as written
html.doc.child(1).child(1).type.name // 'html_inline', attrs.value = '<kbd>'
// #endregion raw-html

// After undo, a bound cache patches the source the document was bound to,
// so its edits are relative to that older source, not the buffer's.
const cache = createBoundCache(md, base)
cache.toMarkdown(tr.doc) // buffer is now base.source + '!'
const undone = cache.toMarkdown(base.doc) // back to the loaded doc
const undoChanges = changesFor(buffer, undone)

export { buffer, html, saved, undoChanges, unfaithful }
