// #region create
import { createMarkdown } from '@lyonbot/prosemirror-lossless-markdown'
import { gfm } from '@lyonbot/prosemirror-lossless-markdown/gfm'
import { EditorState } from 'prosemirror-state'

// One instance configures the schema, the parser and the serialiser together.
export const md = createMarkdown({ extensions: [gfm()] })
// #endregion create
import { findText } from './find-text.ts'

// #region load
// Irregular on purpose: setext heading, `*` bullets, `__strong__`, double blank line,
// an entity, escapes and a reference link. A canonical printer would rewrite all of it.
export const source = `Release notes
=============

* Faster  __parsing__
* Fixed _the_ \\*crash\\*


See the [changelog][log] &mdash; thanks!

[log]: https://example.com/changelog
`

const bound = md.fromMarkdown(source)
bound.doc // a ProseMirror document of md.schema
bound.source // the input string, untouched
bound.diagnostics // constructs converted approximately (empty here)
// #endregion load

// #region unedited
// A document that is equal but not the same object, e.g. restored from JSON.
const restored = md.schema.nodeFromJSON(bound.doc.toJSON())
const unedited = md.toMarkdown(restored, bound)

unedited.markdown === source // true: byte-identical
unedited.edits // []: nothing was rewritten
// #endregion unedited

// #region edit
// Any ProseMirror transaction works; here: type a word before "parsing".
const state = EditorState.create({ doc: bound.doc })
const tr = state.tr.insertText('incremental ', findText(state.doc, 'parsing'))

const result = md.toMarkdown(tr.doc, bound)
result.faithful // true: the output parses back to tr.doc
result.edits // [{ from: 39, to: 39, text: 'incremental ' }]
result.markdown // the source with only those bytes inserted

// Use result.bound as the base of the next call.
const next = md.toMarkdown(tr.doc, result.bound) // same doc → source returned untouched
// #endregion edit

export { bound, next, restored, result, tr, unedited }
