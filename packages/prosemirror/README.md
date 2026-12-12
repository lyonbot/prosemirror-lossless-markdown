# prosemirror-lossless-markdown

**Lossless Markdown ⇄ ProseMirror.** Edit Markdown in a WYSIWYG editor without reformatting the file.

[Documentation](https://lyonbot.github.io/prosemirror-lossless-markdown/) ·
[Live playground](https://lyonbot.github.io/prosemirror-lossless-markdown/playground/) ·
[GitHub](https://github.com/lyonbot/prosemirror-lossless-markdown)

## Install

```sh
pnpm add prosemirror-lossless-markdown prosemirror-state prosemirror-view
```

The core entry imports neither `prosemirror-state` nor `prosemirror-view`, so a server or CLI can convert Markdown without them.

## Why

- **Byte-identical round trip.** An unedited document saves to the same bytes: setext headings, `*` markers, entities, escapes, blank lines and reference links survive.
- **Minimal edits.** Saving patches the original source instead of reprinting it and reports the exact `edits`, so git diffs stay small.
- **Verified output.** Every result is re-parsed and compared with your document. What Markdown cannot express is flagged (`faithful: false`), never silently corrupted.
- **Source positions.** Map document positions to source offsets, lines and columns, and back.
- **Extensible.** GFM included. Custom elements (`<x-badge tone="red">beta</x-badge>`) are one declaration each.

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

- **`markdownConstraints(md)`** normalises edited ranges into shapes Markdown can write (e.g. stray edge spaces, trailing hard breaks), so `faithful: false` rarely happens.
- **`createBoundCache(md, bound)`** remembers recent bounds, so saving after undo restores the exact original bytes instead of a reprint.

Full walkthrough: [Getting started](https://lyonbot.github.io/prosemirror-lossless-markdown/guide/getting-started).

## When the result is not faithful

A paragraph ending in a hard break has no Markdown spelling:

```ts
const { schema } = md
const base = md.fromMarkdown('Hello\n')
const doc = schema.node('doc', null, [
  schema.node('paragraph', null, [schema.text('Hello'), schema.node('hard_break')]),
])

const res = md.toMarkdown(doc, base)
res.faithful               // false
res.markdown               // 'Hello\\\n' (best effort; the rest of the file is untouched)
res.bound.doc.textContent  // 'Hello\\' (what that Markdown parses back to)
```

Handling: [Editor integration → when the result is not faithful](https://lyonbot.github.io/prosemirror-lossless-markdown/guide/editor#when-the-result-is-not-faithful).

## Entry points

| Import from | Contents | Entry file |
|---|---|---|
| `prosemirror-lossless-markdown` | `createMarkdown`, conversion, extension and printer types (no `prosemirror-view`) | [`src/index.ts`](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/packages/prosemirror/src/index.ts) |
| `…/gfm` | GFM extensions | [`src/entries/gfm.ts`](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/packages/prosemirror/src/entries/gfm.ts) |
| `…/frontmatter` | `frontmatter` (`---` YAML, `+++` TOML, `;;;` JSON, custom fences), `getFrontmatter` | [`src/entries/frontmatter.ts`](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/packages/prosemirror/src/entries/frontmatter.ts) |
| `…/components` | `markComponent`, `atomComponent`, `blockComponent`, `customElements`, `setComponentAttrs` | [`src/entries/components.ts`](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/packages/prosemirror/src/entries/components.ts) |
| `…/helpers` | `codeBlockNode`, low-level `htmlBlockNode` / `htmlInlineNode` / `htmlInlineMark`, tag utilities | [`src/entries/helpers.ts`](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/packages/prosemirror/src/entries/helpers.ts) |
| `…/editor` | `markdownConstraints`, `createBoundCache`, `markBoundary`, `replaceFromSource` | [`src/entries/editor.ts`](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/packages/prosemirror/src/entries/editor.ts) |
| `…/source-map` | Positions ⇄ offsets, range conversion, offsets through edits | [`src/entries/source-map.ts`](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/packages/prosemirror/src/entries/source-map.ts) |
| `…/annotations` | Comments and other ranges anchored through edits, saved as source offsets | [`src/entries/annotations.ts`](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/packages/prosemirror/src/entries/annotations.ts) |

Full list: [API overview](https://lyonbot.github.io/prosemirror-lossless-markdown/reference/api).

## Compared with prosemirror-markdown

- `prosemirror-markdown` treats Markdown as an export format: saving reprints the whole document in one canonical style, so even an unedited round trip rewrites blank-line counts, setext headings, `_` emphasis, hard-break form, entities, list markers, fence characters and reference links.
- This package keeps a lossless syntax tree of the source and patches it, so only edited text changes. Rationale: [ADR 0001](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/docs/adr/0001-lossless-cst-and-source-patching.md).

## AI coding agents

The package ships an [Agent Skill](https://agentskills.io) at `skills/prosemirror-lossless-markdown/` (usage rules, entry points, editor wiring, custom nodes). pnpm ≥ 12.11 links it into `.claude/skills` and similar directories after `pnpm approve`; otherwise run `npx skills add ./node_modules/prosemirror-lossless-markdown/skills` or copy the folder. Details: [Use with AI agents](https://lyonbot.github.io/prosemirror-lossless-markdown/guide/ai-agents).

## Learn more

- [Guides](https://lyonbot.github.io/prosemirror-lossless-markdown/guide/getting-started): editor integration, GFM, source positions, custom nodes, node views, recipes
- [Use cases](https://lyonbot.github.io/prosemirror-lossless-markdown/use-cases/): anchored comments, lint diagnostics, outline, change review
- [Source and issues](https://github.com/lyonbot/prosemirror-lossless-markdown)

## License

[MIT](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/LICENSE)
