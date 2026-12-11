<div align="center">

<img src="apps/site/docs/public/logo.svg" width="88" height="88" alt="">

# prosemirror-lossless-markdown

**Edit Markdown in a rich editor. Commit a one-line diff.**

[![npm](https://img.shields.io/npm/v/prosemirror-lossless-markdown.svg)](https://www.npmjs.com/package/prosemirror-lossless-markdown)
[![CI](https://github.com/lyonbot/prosemirror-lossless-markdown/actions/workflows/ci.yml/badge.svg)](https://github.com/lyonbot/prosemirror-lossless-markdown/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-374151.svg)](LICENSE)

[**Live demo**](https://lyonbot.github.io/prosemirror-lossless-markdown/) ·
[**Playground**](https://lyonbot.github.io/prosemirror-lossless-markdown/playground/) ·
[Getting started](https://lyonbot.github.io/prosemirror-lossless-markdown/guide/getting-started)

<img src="docs/assets/before-after.gif" width="880" alt="The same one-word edit saved by prosemirror-markdown (whole file rewritten, +9 −15 lines) and by prosemirror-lossless-markdown (+1 −1 line)">

</div>

Most ProseMirror Markdown setups reprint the whole file on save: headings, list markers, emphasis style, reference links and line wrapping all get rewritten. This library keeps a lossless syntax tree of your file and **patches only the text you edited**. Untouched files save back byte-identical, and every result is verified by re-parsing.

```sh
npm i prosemirror-lossless-markdown prosemirror-state prosemirror-view
```

## Same file, same edit

One word added to a list item in [this file](docs/assets/notes.md):

| | prosemirror-markdown | prosemirror-lossless-markdown |
|---|---|---|
| Save with no edits | +8 −14 lines | no change |
| Add one word | +9 −15 lines | **+1 −1** |
| Setext headings, `__bold__`, `1)` lists, `~~~` fences | rewritten | kept |
| Reference links, `&mdash;`, hand-wrapped lines | inlined, decoded, joined | kept |
| Exact edit offsets | no | `edits: [{ from, to, text }]` |
| Source positions (line, column) | no | both directions |
| Detects what Markdown can't express | no | `faithful: false` |

Reproduce it: [`scripts/compare.mjs`](scripts/compare.mjs).

## Quick start

```ts
import { createMarkdown } from 'prosemirror-lossless-markdown'
import { createBoundCache, markdownConstraints } from 'prosemirror-lossless-markdown/editor'
import { gfm } from 'prosemirror-lossless-markdown/gfm'
import { EditorState } from 'prosemirror-state'

const md = createMarkdown({ extensions: [gfm()] })
const bound = md.fromMarkdown(source) // bound.doc is a ProseMirror document of md.schema

const state = EditorState.create({ doc: bound.doc, plugins: [markdownConstraints(md)] })
const cache = createBoundCache(md, bound)

// … after edits:
const { markdown, faithful, edits } = cache.toMarkdown(state.doc)
```

Full walkthrough: [Getting started](https://lyonbot.github.io/prosemirror-lossless-markdown/guide/getting-started) · React, Vue and vanilla setups: [Editor integration](https://lyonbot.github.io/prosemirror-lossless-markdown/guide/editor#frameworks).

## What people build with it

- **Docs-as-code editing:** writers use a rich editor, reviewers get a pull request with only their changes.
- **CMS and blog backends:** the client sends ProseMirror JSON, the server patches the stored Markdown.
- **Team wikis:** pages stay plain Markdown in git, with GFM tables and task lists.
- **Comments, lint and review:** anchor ranges to source offsets that move with edits ([live use cases](https://lyonbot.github.io/prosemirror-lossless-markdown/use-cases/)).

## FAQ

**Does it work with Tiptap?** Not directly. Tiptap generates its own schema, and lossless saving needs the document to be in this library's `md.schema`. Use plain ProseMirror instead; a React component is about 40 lines ([Frameworks](https://lyonbot.github.io/prosemirror-lossless-markdown/guide/editor#frameworks)).

**Why not just use prosemirror-markdown?** It treats Markdown as an export format and reprints the document in one canonical style. That is fine for chat input, and painful for files people also edit by hand or review in git. Rationale: [ADR 0001](docs/adr/0001-lossless-cst-and-source-patching.md).

**Can I add custom nodes?** Yes. Custom elements like `<x-badge tone="red">beta</x-badge>` are one declaration each ([Custom nodes](https://lyonbot.github.io/prosemirror-lossless-markdown/guide/custom-nodes)).

**Does it need a browser?** No. The core entry imports neither `prosemirror-state` nor `prosemirror-view`, so servers and CLIs can convert Markdown too.

## Packages

| Package | Purpose |
|---|---|
| [`prosemirror-lossless-markdown`](packages/prosemirror/README.md) | Schema, Markdown ⇄ document, editor plugins, source positions, annotations |
| [`@lyonbot/markdown-cst`](packages/cst/README.md) | Lossless concrete syntax tree for Markdown |

## Learn more

- [Guides](https://lyonbot.github.io/prosemirror-lossless-markdown/guide/getting-started) · [API overview](https://lyonbot.github.io/prosemirror-lossless-markdown/reference/api) · [Design decisions](docs/adr/)
- AI coding agents: the package ships an [Agent Skill](https://lyonbot.github.io/prosemirror-lossless-markdown/guide/ai-agents)
- Contributing: [`DEVELOPMENT.md`](DEVELOPMENT.md)

## License

[MIT](LICENSE)
