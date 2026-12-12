# prosemirror-lossless-markdown

## 1.2.0

### Minor Changes

- d132b93: Add front matter support: the `prosemirror-lossless-markdown/frontmatter` entry (`frontmatter()`, `getFrontmatter()`; `---` YAML and `+++` TOML by default, `;;;` JSON and custom fences on request). The block is an atom `frontmatter` node that must be the first child of the document and keeps its raw text; untouched, it stays byte-identical. The source map now resolves an offset shared by a block's end and a following empty paragraph to the paragraph.

## 1.1.0

### Minor Changes

- b205283: Ship an [Agent Skill](https://agentskills.io) in the package (`skills/prosemirror-lossless-markdown/`), so AI coding agents learn the entry points and usage rules (always serialise against a base, bound cache, `markdownConstraints`, `faithful`, custom nodes). pnpm ≥ 12.11 links it after `pnpm approve`; other setups can use `npx skills add ./node_modules/prosemirror-lossless-markdown/skills`.

### Patch Changes

- 4abf5a9: Stop shipping `.js.map` / `.d.ts.map` files; they pointed at `src/` files that are not part of the package.
- 57186ef: Faster parsing and serialising of large documents, with identical output:
  
  - `fromMarkdown` (and the re-parse `toMarkdown` verifies with) tokenizes the source once instead of twice.
  - `toMarkdown`'s local re-parse checks append only the link definitions a block could reference, instead of all of them; documents with many definitions print much faster.
  - `@lyonbot/markdown-cst`: new `tokenize(source, options)` and `fromEvents(source, events)`, the two halves of `parse`, so a caller can share one micromark event list with another consumer.
- Updated dependencies [4abf5a9]
- Updated dependencies [57186ef]
  - @lyonbot/markdown-cst@1.0.1
