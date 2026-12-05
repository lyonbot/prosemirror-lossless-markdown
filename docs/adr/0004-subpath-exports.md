# 0004 — Subpath entry points; annotations in the library

- **Status:** accepted
- **Date:** 2026-12-05

## Context

- One `index.ts` exported everything: conversion, GFM, node helpers, editor plugins, source
  mapping. A server-side converter pulled in `prosemirror-view` through `markBoundary`.
- The comment / anchor helpers lived in the docs site (`apps/site/examples/use-cases/`) and were
  duplicated in the playground (`diffText` as `minimalChange`, range conversion as `caret-sync.ts`).
- Nothing is published yet, so the layout can change without compatibility shims.

## Decision

- **One entry per concern**, re-export files only:

  | Subpath | Entry file | Contents |
  |---|---|---|
  | `.` | `packages/prosemirror/src/index.ts` | configuration, conversion, `Edit`, `Diagnostic`, extension and printer types |
  | `./gfm` | `src/entries/gfm.ts` | GFM extensions, `htmlBreaks` |
  | `./helpers` | `src/entries/helpers.ts` | `codeBlockNode`, `htmlBlockNode`, `htmlInlineNode`, `htmlInlineMark`, tag utilities (`htmlTagAttributes`, `setTagAttributes`, `tagMatcher`) |
  | `./components` | `src/entries/components.ts` | `markComponent` / `atomComponent` / `blockComponent`, `customElements`, `componentAttrs`, `componentAt`, `setComponentAttrs` ([ADR 0005](0005-custom-element-components.md)) |
  | `./editor` | `src/entries/editor.ts` | constraints, bound cache, `markBoundary`, `replaceFromSource` / `sourceReloadMeta` |
  | `./source-map` | `src/entries/source-map.ts` | `createSourceMap`, source-tree types, range conversion, offsets through `Edit`s |
  | `./annotations` | `src/entries/annotations.ts` | `anchorsPlugin` and transactions, `serializeAnchors` / `restoreAnchors` |

- **`.` must not reach `prosemirror-view`.** Only `./editor` and `./annotations` import it. The CI
  dist smoke step walks the import graphs of `.`, `./helpers` and `./components` to check this.
- **Edit and range utilities go to `./source-map`, not `./annotations`.** `diffText`, `applyEdits`,
  `mapOffset`, `mapSourceRange`, `docRangeToSource`, `sourceRangeToDoc`, `sourceLocator` operate on
  source offsets and `Edit`s and are used by caret sync, lint, review and buffers, not only anchors.
  `DocRange` (document positions) is the twin of `SourceRange`; the example's `Range` was dropped
  because it shadows the DOM global.
- **Reloading edited source goes to `./editor`.** `replaceFromSource` and `sourceReloadMeta` describe
  an editor operation that any position-keeping plugin can consume; `anchorsPlugin` is one consumer.
  `replaceFromSource` takes optional exact `edits`, because one text diff of two versions merges
  separate edits and orphans anchors between them.
- **`markdownSource` (bound kept in editor state) stays an example.** It serialises on every
  transaction; a library version would need a debounce policy.
- `package.json` `exports` points at TypeScript source for the workspace; `publishConfig.exports`
  mirrors it for `dist/`.

## Consequences

- Imports name their concern; a new export must pick an entry, and the API page groups by entry.
- Moving an export between entries is a breaking change once published.
- `prosemirror-view` stays a regular dependency for now; an optional peer is a publish-time choice.
