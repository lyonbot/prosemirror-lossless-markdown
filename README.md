<div align="center">

<img src="apps/site/docs/public/logo.svg" width="88" height="88" alt="">

# prosemirror-lossless-markdown

**Lossless Markdown ⇄ ProseMirror.** Edit Markdown in a WYSIWYG editor without reformatting the file.

[![CI](https://github.com/lyonbot/prosemirror-lossless-markdown/actions/workflows/ci.yml/badge.svg)](https://github.com/lyonbot/prosemirror-lossless-markdown/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-7c3aed.svg)](LICENSE)

[**Documentation**](https://lyonbot.github.io/prosemirror-lossless-markdown/) ·
[**Live playground**](https://lyonbot.github.io/prosemirror-lossless-markdown/playground/) ·
[Getting started](https://lyonbot.github.io/prosemirror-lossless-markdown/guide/getting-started)

</div>

## Why

- **Byte-identical round trip.** Load and save an unedited document and you get the same bytes. Setext headings, `*` markers, entities, escapes, blank lines and reference links survive.
- **Edits touch only what changed.** Saving patches the original source instead of reprinting it, and reports the exact `edits`, so git diffs stay small.
- **Verified.** Every output is parsed again and compared with your document. Anything Markdown cannot express is flagged (`faithful: false`), never silently corrupted.
- **Source positions.** Map document positions to source offsets, lines and columns, and back.
- **Extensible.** GFM is included. Components written as custom elements (`<x-badge tone="red">beta</x-badge>`) are one declaration each, with minimal-edit attribute changes; `customElements()` gives unregistered ones a generic shape.

## Quick start

```ts
import { createMarkdown } from '@lyonbot/prosemirror-lossless-markdown'
import { createBoundCache, markdownConstraints } from '@lyonbot/prosemirror-lossless-markdown/editor'
import { gfm } from '@lyonbot/prosemirror-lossless-markdown/gfm'
import { EditorState } from 'prosemirror-state'

const md = createMarkdown({ extensions: [gfm()] })
const bound = md.fromMarkdown(source) // bound.doc is a ProseMirror document of md.schema

const state = EditorState.create({ doc: bound.doc, plugins: [markdownConstraints(md)] })
const cache = createBoundCache(md, bound)

// … after edits:
const { markdown, faithful, edits } = cache.toMarkdown(state.doc)
```

Install: `pnpm add @lyonbot/prosemirror-lossless-markdown prosemirror-state prosemirror-view`. Full walkthrough: [Getting started](https://lyonbot.github.io/prosemirror-lossless-markdown/guide/getting-started).

### Entry points

| Import from | Contents | Entry file |
|---|---|---|
| `@lyonbot/prosemirror-lossless-markdown` | `createMarkdown`, conversion, extension and printer types (no `prosemirror-view`) | [`src/index.ts`](packages/prosemirror/src/index.ts) |
| `…/gfm` | GFM extensions | [`src/entries/gfm.ts`](packages/prosemirror/src/entries/gfm.ts) |
| `…/components` | `markComponent`, `atomComponent`, `blockComponent`, `customElements`, `setComponentAttrs` | [`src/entries/components.ts`](packages/prosemirror/src/entries/components.ts) |
| `…/helpers` | `codeBlockNode`, low-level `htmlBlockNode` / `htmlInlineNode` / `htmlInlineMark`, tag utilities | [`src/entries/helpers.ts`](packages/prosemirror/src/entries/helpers.ts) |
| `…/editor` | `markdownConstraints`, `createBoundCache`, `markBoundary`, `replaceFromSource` | [`src/entries/editor.ts`](packages/prosemirror/src/entries/editor.ts) |
| `…/source-map` | Positions ⇄ offsets, range conversion, offsets through edits | [`src/entries/source-map.ts`](packages/prosemirror/src/entries/source-map.ts) |
| `…/annotations` | Comments and other ranges anchored through edits, saved as source offsets | [`src/entries/annotations.ts`](packages/prosemirror/src/entries/annotations.ts) |

## Packages

| Package | Purpose | Entry |
|---|---|---|
| `@lyonbot/prosemirror-lossless-markdown` | Schema, Markdown ⇄ document, editor plugins, source positions, annotations (subpaths above) | [`packages/prosemirror/src/index.ts`](packages/prosemirror/src/index.ts) |
| `@lyonbot/markdown-cst` | Lossless concrete syntax tree for Markdown | [`packages/cst/src/index.ts`](packages/cst/src/index.ts) |

## Learn more

- [Guides](https://lyonbot.github.io/prosemirror-lossless-markdown/guide/getting-started): editor integration, GFM, source positions, custom nodes, node views, recipes
- [Use cases](https://lyonbot.github.io/prosemirror-lossless-markdown/use-cases/): comments anchored through edits, lint diagnostics, outline, change review (live demos)
- [API overview](https://lyonbot.github.io/prosemirror-lossless-markdown/reference/api)
- Design decisions: [`docs/adr/`](docs/adr/)
- Status and backlog: [`docs/status-and-follow-ups.md`](docs/status-and-follow-ups.md)
- Contributing: [`DEVELOPMENT.md`](DEVELOPMENT.md)

## License

[MIT](LICENSE)
