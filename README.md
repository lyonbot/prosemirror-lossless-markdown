<div align="center">

<img src="apps/site/docs/public/logo.svg" width="72" height="72" alt="">

# prosemirror-lossless-markdown

### Edit what you see. Change only what you meant.

Change one line. Commit one line.

[![npm](https://img.shields.io/npm/v/prosemirror-lossless-markdown.svg?color=374151)](https://www.npmjs.com/package/prosemirror-lossless-markdown)
[![CI](https://github.com/lyonbot/prosemirror-lossless-markdown/actions/workflows/ci.yml/badge.svg)](https://github.com/lyonbot/prosemirror-lossless-markdown/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-374151.svg)](LICENSE)

[**Website**](https://lyonbot.github.io/prosemirror-lossless-markdown/) ·
[**Live playground**](https://lyonbot.github.io/prosemirror-lossless-markdown/playground/) ·
[Getting started](https://lyonbot.github.io/prosemirror-lossless-markdown/guide/getting-started)

<a href="https://lyonbot.github.io/prosemirror-lossless-markdown/#see-it"><img src="apps/site/docs/public/media/teaser-fix-one-line.gif" width="840" alt="Fixing one line of a release checklist in a rich editor. A typical WYSIWYG editor saves it as 34 changed lines; prosemirror-lossless-markdown saves it as 1."></a>

</div>

Your users edit Markdown in a rich, visual editor for ProseMirror. The file underneath changes only where they typed: headings, list markers, line wrapping and links everywhere else stay exactly as people wrote them.

## What this unblocks

- **Docs-as-code teams.** People who don't write code can edit the docs in your repo, and the pull request still shows only what they changed.
- **CMS and blogs that store Markdown.** Posts stay hand-written Markdown, however many people open and save them.
- **Wikis in git.** Tables and task lists in a visual editor, a history you can read, and fewer merge conflicts.
- **People and AI agents on one file.** You tick a box in the editor, and the agent's line numbers still point to the right place ([watch](https://lyonbot.github.io/prosemirror-lossless-markdown/media/teaser-agent-tick.mp4)).
- **Git-backed and local-first note apps.** Opening a note never rewrites it.
- **Review tools.** Comments, lint and suggestions stay pinned to the right text while people edit ([live demos](https://lyonbot.github.io/prosemirror-lossless-markdown/use-cases/)).

## Quick start

```sh
npm install prosemirror-lossless-markdown prosemirror-state prosemirror-view
```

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
// markdown: your original file, changed only where the document changed
// edits:    exactly what changed, as [{ from, to, text }]
```

Walkthrough: [Getting started](https://lyonbot.github.io/prosemirror-lossless-markdown/guide/getting-started) · Vue, React and vanilla setups: [Editor integration](https://lyonbot.github.io/prosemirror-lossless-markdown/guide/editor#frameworks).

## Why the file stays yours

Most rich editors read Markdown into a document and print it back in their own style when you save. Even when nobody edits anything, that rewrites a large part of the file. We opened and saved 19 popular READMEs (React, Rust, Vite, Tiptap and others) without touching them:

| Saved by | Lines rewritten without any edit |
|---|---|
| prosemirror-markdown | 25.6% |
| Tiptap (`@tiptap/markdown`) | 18.8% |
| remark (`remark-stringify`) | 8.4% |
| **prosemirror-lossless-markdown** | **0%**, every file unchanged |

All three also rewrite Chinese bold such as `**重要（注意）**` into `\*\*重要（注意）\*\*` ([watch](https://lyonbot.github.io/prosemirror-lossless-markdown/media/teaser-chinese-bold.mp4)). Default settings, measured December 2026 with [`research/measure.mjs`](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/launch-materials/research/measure.mjs).

How it works:

- **It keeps your original text** and patches it where the document changed, instead of printing a new file.
- **Unedited files save back byte-identical**, including setext headings, `*` or `_`, entities, escapes, blank lines and reference links.
- **Every save is checked** by parsing the result again. What Markdown can't express is reported as `faithful: false`, never silently changed.
- **Positions map both ways** between the editor and the source (offsets, lines and columns), so tools built on the source keep working.
- **GFM is included**, and custom elements like `<x-badge tone="red">beta</x-badge>` are one declaration each.

Design: [ADR 0001](docs/adr/0001-lossless-cst-and-source-patching.md).

## FAQ

**Does it work with Tiptap?** Not directly. Tiptap builds its own schema from its extensions, and this library needs the document to use `md.schema`. Use plain ProseMirror instead: create the `EditorView` once when your component mounts ([React, Vue and vanilla notes](https://lyonbot.github.io/prosemirror-lossless-markdown/guide/editor#frameworks)).

**Does it support front matter?** Yes, with the `prosemirror-lossless-markdown/frontmatter` extension: YAML (`---`) and TOML (`+++`) by default, JSON or your own fences on request. A block you don't touch saves back unchanged. It ships in the next npm release; see [Front matter](https://lyonbot.github.io/prosemirror-lossless-markdown/guide/frontmatter).

**Does it need a browser?** No. The core entry imports neither `prosemirror-state` nor `prosemirror-view`, so a server can patch stored Markdown from the editor's JSON.

**What are the limits?** A few documents have no Markdown spelling, such as table cells with spans or a hard break at the very end of a paragraph; those are flagged with `faithful: false`. Saving re-parses the file to check it, which takes a few hundred milliseconds for a 100,000-character file, so debounce while typing ([details](https://lyonbot.github.io/prosemirror-lossless-markdown/guide/concepts#limits)).

**Using an AI coding agent?** The package ships an [Agent Skill](https://lyonbot.github.io/prosemirror-lossless-markdown/guide/ai-agents) with the usage rules and entry points.

## Packages

| Package | Purpose |
|---|---|
| [`prosemirror-lossless-markdown`](packages/prosemirror/README.md) | Schema, Markdown ⇄ document, editor plugins, source positions, annotations |
| [`@lyonbot/markdown-cst`](packages/cst/README.md) | Lossless concrete syntax tree for Markdown |

## Learn more

- [Guides](https://lyonbot.github.io/prosemirror-lossless-markdown/guide/getting-started) · [Use cases](https://lyonbot.github.io/prosemirror-lossless-markdown/use-cases/) · [API overview](https://lyonbot.github.io/prosemirror-lossless-markdown/reference/api)
- Design decisions: [`docs/adr/`](docs/adr/) · Status: [`docs/status-and-follow-ups.md`](docs/status-and-follow-ups.md)
- Contributing: [`DEVELOPMENT.md`](DEVELOPMENT.md)

## License

[MIT](LICENSE)
