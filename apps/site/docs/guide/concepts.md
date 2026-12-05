# Core concepts

Most Markdown editors treat Markdown as an export format: they parse it into a tree, then print the tree in one house style. Saving an unedited file still rewrites heading styles, list markers, blank lines, entities and reference links. This library treats **the source as the document of record** and the ProseMirror tree as a view of it.

Design records, for depth:
[ADR 0001: lossless CST and source patching](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/docs/adr/0001-lossless-cst-and-source-patching.md) ·
[ADR 0002: extensions](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/docs/adr/0002-extensions.md) ·
[ADR 0003: editor constraints](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/docs/adr/0003-editor-constraints-and-source-derived-tightness.md) ·
[ADR 0004: subpath entry points](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/docs/adr/0004-subpath-exports.md)

## The pipeline

```text
source ──parse──▶ Bound { doc, source, tree }
                       │
               user edits doc (ProseMirror transactions)
                       ▼
 edited doc ──diff against Bound.doc──▶ source edits ──apply──▶ new source
                                                                   │
                                                re-parse and compare with edited doc
                                                                   │
                                     equal ✔ new Bound   ·   not equal ✘ widen the patch and retry
```

## Bound and SourceTree

A [`Bound`](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/packages/prosemirror/src/from-markdown.ts) has four parts:

- `doc`: an ordinary ProseMirror document. Syntax characters are never part of its content.
- `source`: the input string, unmodified (BOM, CRLF, tabs and trailing spaces included).
- `tree`: a **SourceTree** that mirrors `doc`. For every block it records its source range and content range. For text blocks it also holds segments that map each document character to its source characters (literal text, escape, character reference, line ending with container prefix) and where each mark's delimiters are. Types: [`source-tree.ts`](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/packages/prosemirror/src/source-tree.ts).
- `diagnostics`: constructs that were converted only approximately.

Parsing goes through a lossless concrete syntax tree ([`@lyonbot/markdown-cst`](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/packages/cst/src/index.ts), built on micromark), where `print(parse(src)) === src` holds for any input.

## Patch, don't print

`toMarkdown(doc, base)` compares `doc` with `base.doc`. ProseMirror shares untouched subtrees between document versions, so unchanged nodes are found by identity, cheaply. Only the differing regions are written. Source outside them is copied, never regenerated.

- A typed character in a paragraph is usually a one-character insertion. The exceptions are cases where the syntax around it has to change form, such as inside autolink text.
- Toggling a task checkbox rewrites the one byte between `[` and `]`.
- A changed atom, such as a Mermaid block, reprints only that block.

## Verification and escalation

CommonMark depends on context: lazy continuation lines, setext underlines, emphasis flanking rules, reference definitions. A local patch can therefore change how distant text parses. Every output is **parsed again and compared** with your document using `semanticEq`. If they differ, the patch is widened step by step, starting at the innermost block that went wrong:

| `escalation` | What was regenerated |
|---|---|
| `none` | Nothing. The source was returned as is. |
| `inline` | Changed spans of text blocks, plus whole inserted, deleted or replaced blocks. |
| `textblock` | The whole content of a changed text block. |
| `block` | A whole changed block (an item rather than the whole list, where possible). |
| `document` | Everything, printed canonically. Always the case without a `base`. |

If even a full reprint does not parse back, the result has `faithful: false` and returns the patched output that disturbs the rest of the file least. `edits` always tells you exactly how much source was rewritten.

## Style hints

Some node and mark attrs only record **how** something was written: heading `style` (`atx` / `setext`), list `marker`, emphasis `marker`, code fence characters, hard break spelling, link `kind` and `label`. They are listed in each spec's `styleAttrs` ([`schema.ts`](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/packages/prosemirror/src/schema.ts)) and have two uses:

- Newly printed content copies the surrounding style, and the style survives JSON or collaboration round trips.
- `semanticEq` ignores them. A `_x_` that becomes `*x*` is still the same document.

Hints are not what makes the output lossless. Patching is. Hints only steer text that has to be printed fresh.

## Constraints: keep the document expressible

Some documents that ordinary typing produces have no Markdown spelling, for example a space at the start of a paragraph or two paragraphs in a tight list item. The serialiser stays strict and reports them (`faithful: false`, or a correct but surprising `&#32;`). The `markdownConstraints` editor plugin normalises the edited ranges so this rarely happens. See [Editor integration](./editor#constraints).

## Limits

- `faithful: false` documents exist: table cells with spans, a table without its header row, a hard break at the very end of a paragraph. The constraints plugin removes the common ones.
- Serialising costs a re-parse for verification. Early measurements put both directions at a few hundred milliseconds for a 100k-character file, so debounce while typing ([measurements](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/docs/status-and-follow-ups.md#measured-results)).
- Early development: APIs may change before the first release.
