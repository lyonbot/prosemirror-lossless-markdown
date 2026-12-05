import type { Sidecar } from './annotations.ts'

/** Documents the use-case demos start with; the tests use them too. */

export const notes = `# Release notes

The new parser keeps **every byte** of the file you loaded.
Saving rewrites only what you changed, so diffs stay small.

## Known issues

- Tables with merged cells are not supported
- Comments survive edits on *both* sides
`

const quote = (text: string) => ({ from: notes.indexOf(text), to: notes.indexOf(text) + text.length, quote: text })

/** `notes.md.comments.json`: two comments stored as source offsets. */
export const notesSidecar: Sidecar = {
  version: 1,
  comments: [
    { id: 'c-parser', ...quote('new parser'), data: { text: 'Name the parser: micromark-based CST.', quote: 'new parser' } },
    { id: 'c-diffs', ...quote('diffs stay small'), data: { text: 'Link to the patching section?', quote: 'diffs stay small' } },
  ],
}

export const lintSample = `# Lint the the source

TODO: explain why rules run on the Markdown text, not on the document.

Read more at https://lyonbot.github.io/prosemirror-lossless-markdown/ or [the guide](https://lyonbot.github.io/).

This sentence is deliberately long so that it goes past the eighty character limit of the rule.
`

export const outlineSample = `Lossless Markdown
=================

## Why

Round trips keep every byte.

## How it works

### Parsing

A CST with exact offsets.

### Patching

Only changed bytes are rewritten.

> ### Quoted heading
>
> Headings inside containers count too.

## Next steps
`

export const reviewSample = `# Meeting notes

- Ship the *docs site* on Friday
- Review the patch fuzz results

Decisions are final unless someone objects.
`
