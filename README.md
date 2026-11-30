# prosemirror-lossless-markdown

High-fidelity Markdown ⇄ ProseMirror. Loading and saving an unedited document returns the same
bytes; an edit changes only the source it touches; document positions map to source line and column.

**Status:** early development, nothing published yet.

## Packages

| Package | Purpose | Entry |
|---|---|---|
| `@lyonbot/markdown-cst` | Lossless concrete syntax tree for Markdown | `packages/cst/src/index.ts` |
| `@lyonbot/prosemirror-lossless-markdown` | Schema, Markdown ⇄ document, source positions | `packages/prosemirror/src/index.ts` |

## Usage

```ts
import { codeBlockNode, createBoundCache, createMarkdown, gfm, markdownConstraints } from '@lyonbot/prosemirror-lossless-markdown'
import { EditorState } from 'prosemirror-state'

const md = createMarkdown({ extensions: [gfm(), codeBlockNode({ name: 'mermaid', lang: 'mermaid' })] })

const bound = md.fromMarkdown(source) // bound.doc uses md.schema
// … edit bound.doc in a ProseMirror editor, then:
const { markdown, faithful, edits } = md.toMarkdown(editedDoc, bound)

// In an editor: keep the document in shapes Markdown can write, and serialise
// against the best remembered source (undo after "delete all" restores the bytes).
const state = EditorState.create({ doc: bound.doc, plugins: [markdownConstraints(md)] })
const cache = createBoundCache(md, bound)
const result = cache.toMarkdown(state.doc)
```

- Factory and options: `packages/prosemirror/src/create-markdown.ts`
- Writing an extension: `packages/prosemirror/src/extension.ts`
- Helpers: `packages/prosemirror/src/helpers/code-block-node.ts`, `packages/prosemirror/src/helpers/html-block-node.ts`
- GFM (tables, task lists, strikethrough, autolink literals, footnotes): `packages/prosemirror/src/gfm/index.ts`
- Editor plugin `markdownConstraints` and its rules: `packages/prosemirror/src/constraints.ts`
- Bound history `createBoundCache`: `packages/prosemirror/src/bound-cache.ts`

## Why it is built this way

See `docs/adr/0001-lossless-cst-and-source-patching.md` and `docs/adr/0002-extensions.md`.

## Status

Current state, open decisions and the follow-up backlog: `docs/status-and-follow-ups.md`.

## Contributing

See `DEVELOPMENT.md`.
