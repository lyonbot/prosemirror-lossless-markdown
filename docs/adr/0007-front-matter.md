# 0007 — Front matter as a raw first-block atom

- **Status:** accepted
- **Date:** 2026-12-12

## Context

- Front matter comes in several fence styles (`---` YAML, `+++` TOML, `;;;` JSON, `---` … `...`) and is only
  front matter at the very start of a document.
- Its content is another language. Round-tripping it through a parser loses comments and spacing.

## Decision

- **`frontmatter()`** (`packages/prosemirror/src/frontmatter/`, entry `./frontmatter`) tokenises with
  `micromark-extension-frontmatter` and `mdast-util-frontmatter`; formats are matters (`yaml` and `toml` by default,
  `jsonFrontmatter`, or custom `marker` / `fence`).
- **One atom node, `frontmatter`, with attrs `value` (raw text, `\n`) and `format`.** It is outside the `block` group and
  `doc` content becomes `frontmatter? block+`, so the schema alone keeps it first and unique. A document of only front
  matter gets a trailing empty paragraph (zero-width, at the end of the source). Untouched, source bytes are kept;
  edited, the block is reprinted with the matter's fences.
- **The library does not parse `value` and ships no YAML editor.** Parsing and dumping YAML drops what this library
  keeps, a generic table cannot cover nested values, and parsers are heavy. Hosts own the editor; the playground has a
  default (text area, format switch, read-only summary).
- **Source map:** an offset that is both the end of an atom and the position of a following zero-width paragraph maps
  to the paragraph under bias `-1`, so positions inside that paragraph round-trip.

## Consequences

- Hosts get one stable node to bind a form to and can use a comment-preserving YAML library.
- A style that is not listed in `formats` stays plain Markdown.
- A `value` containing its closing fence line is not expressible (`faithful: false`).
