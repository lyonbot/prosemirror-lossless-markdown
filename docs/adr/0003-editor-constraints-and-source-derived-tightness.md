# 0003 — Editor constraints plugin; list tightness derived from source

- **Status:** accepted
- **Date:** 2026-12-01

## Context

- Ordinary keystrokes produce documents Markdown cannot express (a space at a paragraph edge, two
  paragraphs in a tight list item, a hard break ending a paragraph). `toMarkdown` reports those as
  `faithful: false` or writes surprising-but-correct text such as `&#32;`.
- ADR 0001 takes semantics from mdast. For one case mdast disagrees with the CommonMark spec:
  inside a blockquote, a blank line after the last list item marks the list loose.

## Decision

- **The serialiser stays strict; the editor is kept expressible.** `markdownConstraints`
  (`packages/prosemirror/src/constraints.ts`) is an `appendTransaction` plugin that normalises only
  the ranges a transaction changed, and joins the user's undo step. Loosening `semanticEq` or the
  printer instead was rejected: every verification depends on `semanticEq`, and a tolerant printer
  would need zero-width segments that break the SourceTree invariants.
- **List `tight` is computed from the source by the spec rule** (a blank line between items, or
  between direct blocks of one item) in `packages/prosemirror/src/blocks.ts`, not read from mdast's
  `spread`. It agrees with mdast on every CommonMark spec example.
- **Recovering old sources is a separate helper.** `createBoundCache`
  (`packages/prosemirror/src/bound-cache.ts`) remembers recent `Bound`s so undo restores exact bytes;
  `toMarkdown` itself stays a pure function of `(doc, base)`.
- **`escalation` reports only verification-driven widening.** How much source a call replaced is
  reported separately as `ToMarkdownResult.edits`.

## Consequences

- Hosts that want faithful output while typing must install the plugin; without it the library
  still never throws and never corrupts, it reports `faithful: false`.
- A list that micromark renders loose in the blockquote case above is a tight list in the document.
- A transient unfaithful state remains while the caret sits right after a trailing hard break.
