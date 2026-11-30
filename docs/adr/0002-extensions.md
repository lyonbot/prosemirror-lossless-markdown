# 0002 — Extensions as one composable unit

- **Status:** accepted
- **Date:** 2026-12-01

## Context

- Supporting a Markdown feature touches every stage of [ADR 0001](0001-lossless-cst-and-source-patching.md): schema,
  micromark syntax, mdast construction, mdast → document converters, printers, and the patcher's knowledge of which
  node types it may patch in place.
- Consumers had to assemble these by hand and pass matching options to both `fromMarkdown` and `toMarkdown`.
- Typical requests match a *subset* of an existing construct (a `code` node whose language is `mermaid`, an `html`
  node whose root tag is `some-custom-block`), so a converter must be able to pass a node on.

## Decision

- **`MarkdownExtension`** (`packages/prosemirror/src/extension.ts`) is plain data bundling a feature's schema
  additions, micromark and mdast extensions, converters keyed by mdast type, printers keyed by node / mark type,
  patching behaviour keyed by node type (`container`, `patchAttrs`, `patch`), and text escapes.
- **`createMarkdown({ extensions })`** (`packages/prosemirror/src/create-markdown.ts`) resolves them
  (`packages/prosemirror/src/config.ts`) into one configured object: `schema`, `fromMarkdown`, `toMarkdown`,
  `createSourceMap`, `semanticEq`. The top-level `fromMarkdown` / `toMarkdown` / `schema` are its CommonMark instance.
- **CommonMark is itself an extension** (`packages/prosemirror/src/commonmark.ts`), always applied first: the tables
  are sufficient for the core.
- **Precedence is list order.** For one key, the last extension is asked first; returning nothing declines to the
  previous one, CommonMark last, then the raw-atom fallback (converters) or `MissingPrinterError` (printers).
- **High-level helpers hide fidelity work.** `codeBlockNode` and `htmlBlockNode` (`packages/prosemirror/src/helpers/`)
  produce atom nodes using only the public API; untouched atoms keep their bytes, edited ones are reprinted and verified
  like any block.
- **GFM** (`packages/prosemirror/src/gfm/`) is a set of extensions. Tables patch cell by cell through a custom
  `patch`; cells are text blocks with their own content range and InlineMap.

```mermaid
flowchart LR
  EXT["MarkdownExtension[]"] -->|flatten, dedupe by name| CFG[Config]
  CM[commonmark] --> CFG
  CFG --> SCHEMA[Schema]
  CFG --> PARSE["fromMarkdown: micromark + mdast ext → converter chains"]
  CFG --> PRINT["toMarkdown: printer chains, patching table, text escapes"]
  PARSE --> BOUND[Bound]
  BOUND --> PRINT
```

## Consequences

- One object configures both directions; options can no longer disagree between parse and serialise.
- Documents must be built with the instance's `schema`: node types compare by identity.
- Every property suite runs per configured instance (`packages/prosemirror/test/suites/`), so an extension inherits the
  fidelity invariants of ADR 0001.
- GFM semantics follow micromark's tokenisation: the mdast transform that links URL-like text micromark did not
  tokenise is not used, so an escape such as `www\.` keeps text plain.
- A GFM table cannot express spans, a missing header row, or per-cell alignment differing from its column; such
  documents serialise with `faithful: false`.
