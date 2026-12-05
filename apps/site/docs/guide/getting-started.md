# Getting started

`@lyonbot/prosemirror-lossless-markdown` turns Markdown into a ProseMirror document and back without reformatting it. Use it when the Markdown file is the source of truth (docs in git, notes, READMEs) and a WYSIWYG editor must not produce noisy diffs.

## Install

```sh
pnpm add @lyonbot/prosemirror-lossless-markdown prosemirror-state prosemirror-view
```

::: warning Early development
Not published to npm yet. Inside this monorepo, depend on it with `"workspace:*"`. The package ships TypeScript source; see [DEVELOPMENT.md](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/DEVELOPMENT.md).
:::

### Entry points

Import from the subpath that holds what you need. The core entry has no `prosemirror-view` dependency, so a server or CLI can convert Markdown with only the first row.

| Import from | For |
|---|---|
| `@lyonbot/prosemirror-lossless-markdown` | `createMarkdown`, `fromMarkdown` / `toMarkdown`, extension and printer types |
| `@lyonbot/prosemirror-lossless-markdown/gfm` | `gfm()` and per-feature GFM extensions |
| `@lyonbot/prosemirror-lossless-markdown/components` | `markComponent`, `atomComponent`, `blockComponent`, `customElements`, `setComponentAttrs` |
| `@lyonbot/prosemirror-lossless-markdown/helpers` | `codeBlockNode`, low-level `htmlBlockNode` / `htmlInlineNode` / `htmlInlineMark`, tag utilities |
| `@lyonbot/prosemirror-lossless-markdown/editor` | `markdownConstraints`, `createBoundCache`, `markBoundary`, `replaceFromSource` |
| `@lyonbot/prosemirror-lossless-markdown/source-map` | `createSourceMap`, range conversion, offsets through `Edit`s |
| `@lyonbot/prosemirror-lossless-markdown/annotations` | Anchored ranges (comments) and their sidecar format |

Full list: [API overview](../reference/api).

## 1. Create a configuration

<<< @/../examples/getting-started.ts#create

`createMarkdown` returns one object holding `schema`, `fromMarkdown`, `toMarkdown`, `createSourceMap` and `semanticEq`. Parsing and serialising always agree, because they come from the same extensions.

- No extensions: plain CommonMark.
- `gfm()`: tables, task lists, strikethrough, autolink literals, footnotes ([GFM guide](./gfm)).
- Your own nodes: see [Custom nodes](./custom-nodes).

::: tip Use md.schema
Build documents with `md.schema`. Node types are compared by identity, so a document from another schema never matches.
:::

## 2. Parse

<<< @/../examples/getting-started.ts#load

`fromMarkdown` returns a **`Bound`**: the document plus the source it came from and a map between the two. It never throws. Constructs no converter accepts become raw HTML atoms that keep their exact source, and they are listed in `diagnostics`.

## 3. Serialise without edits

<<< @/../examples/getting-started.ts#unedited

Passing the bound as `base` makes `toMarkdown` **patch** `base.source` instead of printing from scratch. When nothing changed, the source comes back as it was.

## 4. Edit and serialise

<<< @/../examples/getting-started.ts#edit

Only the typed words are inserted. The `*` bullets, the `__strong__`, the double blank line, the `&mdash;` and the reference link are not touched.

## The result

`toMarkdown(doc, base?)` returns a [`ToMarkdownResult`](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/packages/prosemirror/src/to-markdown.ts):

| Field | Meaning |
|---|---|
| `markdown` | The new source text. |
| `faithful` | `true` when parsing `markdown` gives back your document (style hints ignored). `false` means Markdown cannot express it exactly. The output is still the best effort and leaves the rest of the file alone. |
| `edits` | `{ from, to, text }` replacements, sorted and non-overlapping, with offsets into `base.source`. `[]` means nothing changed. Without a base, one edit covers everything. |
| `escalation` | How far verification had to widen a patch: `none` → `inline` → `textblock` → `block` → `document`. See [Core concepts](./concepts#verification-and-escalation). |
| `bound` | The result bound to its document. Pass it as `base` next time. If `faithful` is false, `bound.doc` is the re-parse of `markdown`, not your document. |

Without `base`, the document is printed canonically, following the style hints stored in it. Use that for documents created from scratch.

## Next

- [Core concepts](./concepts): why this works and where it stops.
- [Editor integration](./editor): an `EditorView`, the constraints plugin, undo.
- [Live playground](/playground/){target="_self"}: a source pane and a WYSIWYG pane side by side.
