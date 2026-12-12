// #region setup
import { createMarkdown } from 'prosemirror-lossless-markdown'
import { frontmatter, getFrontmatter, jsonFrontmatter } from 'prosemirror-lossless-markdown/frontmatter'
import { gfm } from 'prosemirror-lossless-markdown/gfm'

// YAML (`---`) and TOML (`+++`) by default; `jsonFrontmatter` adds `;;;`.
export const md = createMarkdown({ extensions: [gfm(), frontmatter({ formats: ['yaml', 'toml', jsonFrontmatter] })] })
// #endregion setup

export const source = `---   
title:   "Hello"   # kept as typed
tags: [a,   b]
---

# Body
`

// #region read
export const bound = md.fromMarkdown(source)
export const meta = getFrontmatter(bound.doc)
// { format: 'yaml', value: 'title:   "Hello"   # kept as typed\ntags: [a,   b]' }
// #endregion read

// #region edit
const node = bound.doc.firstChild! // the `frontmatter` node, always first
// `value` is plain text: run it through your YAML library, change it, write it back.
const value = (node.attrs.value as string).replace('Hello', 'Hi')
export const edited = md.toMarkdown(bound.doc.copy(bound.doc.content.replaceChild(0, node.type.create({ ...node.attrs, value }))), bound)
// #endregion edit

// #region body
// Editing anything else never touches the block: its fence line keeps the trailing spaces.
const heading = bound.doc.child(1)
export const bodyEdit = md.toMarkdown(bound.doc.copy(bound.doc.content.replaceChild(1, heading.type.create(heading.attrs, md.schema.text('Changed')))), bound)
// #endregion body
