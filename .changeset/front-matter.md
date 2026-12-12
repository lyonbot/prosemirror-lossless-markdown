---
'prosemirror-lossless-markdown': minor
---

Add front matter support: the `prosemirror-lossless-markdown/frontmatter` entry (`frontmatter()`, `getFrontmatter()`; `---` YAML and `+++` TOML by default, `;;;` JSON and custom fences on request). The block is an atom `frontmatter` node that must be the first child of the document and keeps its raw text; untouched, it stays byte-identical. The source map now resolves an offset shared by a block's end and a following empty paragraph to the paragraph.
