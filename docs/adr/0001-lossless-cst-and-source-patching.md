# 0001 — Lossless CST and source patching

- **Status:** accepted
- **Date:** 2026-11-30

## Context

Markdown WYSIWYG editors built on ProseMirror treat Markdown as a lossy export format: the document
is an abstract tree and saving reprints it in one canonical style. An unedited round trip through
`prosemirror-markdown` already rewrites blank-line counts, setext headings, `_` emphasis, hard-break
form, entities, list markers, fence characters and reference links.

Goals, in priority order:

1. **Unedited round trip is byte-identical.**
2. **An edit changes only the source it touches** (one typed character → one changed line).
3. **Exact bidirectional mapping** between ProseMirror positions and source offset / line / column.
4. The ProseMirror document stays a normal semantic document: no syntax characters as content.

## Decision

```mermaid
flowchart LR
  SRC[source text] -->|micromark events| CST[lossless CST]
  CST --> BOUND["Bound = doc + source + SourceTree"]
  BOUND -->|user edits| DOC2[edited doc]
  BOUND --> DIFF[tree diff base doc vs edited doc]
  DOC2 --> DIFF
  DIFF -->|patches on source| OUT[new source]
  OUT -->|re-parse| VERIFY{semantically equal<br/>to edited doc?}
  VERIFY -->|yes| REBIND[new Bound for edited doc]
  VERIFY -->|no| WIDEN[widen patch to parent,<br/>finally reprint all] --> OUT
```

- **CST on micromark events.** micromark is CommonMark-conformant and its leaf tokens cover every
  source character. The CST is that event stream as a tree whose leaves tile the source.
  Implemented in `packages/cst/src/parse.ts`.
- **Semantics from mdast, concreteness from the CST.** `mdast-util-from-markdown` supplies decoded
  values (URLs, entity values, resolved references); the CST supplies marker and trivia ranges.
  They are joined by source offset. This costs a second parse and is an internal detail that may be
  replaced by a direct event compiler.
- **`Bound`.** Parsing yields the ProseMirror doc, the source, and a `SourceTree` mirroring the doc:
  for every node its source range, content range, and for inline content the segment map between
  document characters and source characters (literal / escape / character reference / line ending
  plus container prefix).
- **Serialising is patching, not printing.** The edited doc is diffed against the bound doc, using
  ProseMirror's structural sharing (untouched subtrees are the same objects). Only differing
  regions are replaced in the original source. Text outside a patch is never regenerated.
- **Style attrs are hints, not the fidelity mechanism.** Nodes and marks carry style attrs
  (heading style, list marker, fence, emphasis delimiter, hard-break form, reference label) so
  that newly printed regions imitate surrounding style and survive JSON / collaboration. They are
  excluded from semantic equality.
- **Every patched output is verified** by re-parsing and comparing to the edited doc with style
  attrs ignored. On mismatch the patch is widened to the parent node, ending at a full canonical
  reprint. RStudio disabled its diff-based write-back after corruption reports; verification is
  what makes local patching safe against CommonMark's context sensitivity (lazy continuation,
  setext underlines, emphasis flanking, reference definitions).
- **Syntax with no visible rendering is an atom node** holding its raw source: HTML blocks, inline
  HTML and comments, link reference definitions.

## Rejected alternatives

- **Style hints only.** Cannot express inter-block trivia, escapes, entities, or irregular
  container prefixes; the attr list never ends.
- **Zero-width inline token nodes for all trivia.** Pollutes cursor movement, deletion, IME and
  selection, and goes stale on structural edits.
- **Source text as the document (CodeMirror-style decorations).** Trivially lossless, but not a
  structured ProseMirror document.
- **`@lezer/markdown` as the parser.** Incremental and fast, but does not resolve link references
  and leaves text and whitespace out of the tree. Remains the fallback if full-parse latency
  (≈300 ms per 100k characters) becomes the bottleneck.

## Consequences

- Fidelity never depends on enumerating every Markdown style choice.
- Serialising costs a re-parse for verification; windowed verification is a later optimisation.
- The invariants below are enforced by tests over the CommonMark spec examples and fixtures in
  `packages/corpus`:
  1. `print(parse(src)) === src`
  2. `toMarkdown(fromMarkdown(src)) === src`
  3. after any edit, `fromMarkdown(toMarkdown(doc))` is semantically equal to `doc`
  4. a one-character text edit changes exactly the lines containing that character
