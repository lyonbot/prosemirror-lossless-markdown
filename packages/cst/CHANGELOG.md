# @lyonbot/markdown-cst

## 1.0.1

### Patch Changes

- 4abf5a9: Stop shipping `.js.map` / `.d.ts.map` files; they pointed at `src/` files that are not part of the package.
- 57186ef: Faster parsing and serialising of large documents, with identical output:
  
  - `fromMarkdown` (and the re-parse `toMarkdown` verifies with) tokenizes the source once instead of twice.
  - `toMarkdown`'s local re-parse checks append only the link definitions a block could reference, instead of all of them; documents with many definitions print much faster.
  - `@lyonbot/markdown-cst`: new `tokenize(source, options)` and `fromEvents(source, events)`, the two halves of `parse`, so a caller can share one micromark event list with another consumer.
