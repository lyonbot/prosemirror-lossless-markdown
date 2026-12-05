---
"@lyonbot/markdown-cst": patch
"prosemirror-lossless-markdown": patch
---

Faster parsing and serialising of large documents, with identical output:

- `fromMarkdown` (and the re-parse `toMarkdown` verifies with) tokenizes the source once instead of twice.
- `toMarkdown`'s local re-parse checks append only the link definitions a block could reference, instead of all of them; documents with many definitions print much faster.
- `@lyonbot/markdown-cst`: new `tokenize(source, options)` and `fromEvents(source, events)`, the two halves of `parse`, so a caller can share one micromark event list with another consumer.
