# 0006 — One micromark pass per parse; vendored mdast compiler

- **Status:** accepted
- **Date:** 2026-12-06

## Context

- `parseMarkdown` (`packages/prosemirror/src/from-markdown.ts`) needs two trees from the same
  source: the CST (`packages/cst`) and mdast ([ADR 0001](0001-lossless-cst-and-source-patching.md)).
  Both came from separate micromark runs; tokenizing is ~85–90% of each, so about 40–45% of every
  parse was a duplicate. `toMarkdown` verifies by a full re-parse, so this is per keystroke.
- `mdast-util-from-markdown` only exports `fromMarkdown(source)`; the compiler that turns events
  into mdast is internal (no export path, no hook that sees events before it rewrites them).
- The compiler rewrites the event list in place (inserts `listItem` events, retypes line endings
  around list items), so the CST cannot be built from what its `beforeEnter` / `afterExit` hooks see.

## Decision

- **Tokenize once.** `@lyonbot/markdown-cst` exposes `tokenize(source, options)` and
  `fromEvents(source, events)` (`packages/cst/src/parse.ts`); `parse` is their composition.
  `fromEvents` reads token types and offsets only and does not modify the list.
- **Vendor the compiler.** `packages/prosemirror/src/vendor/mdast-compiler.ts` is
  `mdast-util-from-markdown` 2.1.0 `lib/index.js` with `fromMarkdown` removed and `compiler`
  exported (MIT notice in the file). `parseMarkdown` builds the CST first, then compiles the same
  list.
- **Guard against drift.** `packages/prosemirror/test/mdast-compiler.test.ts` checks the vendored
  compiler on shared events against `mdast-util-from-markdown` for every corpus sample and
  configuration. The package stays a dependency (types, GFM mdast extensions).

## Consequences

- One parse costs ~40–45% less (CommonMark and GFM, 100k and 500k characters; `pnpm bench`).
- Upgrading `mdast-util-from-markdown` means re-copying the compiler; the drift test fails until
  done.
- Runtime helpers the compiler imports (`mdast-util-to-string`, `micromark-util-decode-*`,
  `unist-util-stringify-position`) are direct dependencies of `prosemirror-lossless-markdown`.
