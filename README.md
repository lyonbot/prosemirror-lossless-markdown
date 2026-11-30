# prosemirror-lossless-markdown

High-fidelity Markdown ⇄ ProseMirror. Loading and saving an unedited document returns the same
bytes; an edit changes only the source it touches; document positions map to source line and column.

**Status:** early development, nothing published yet.

## Packages

| Package | Purpose | Entry |
|---|---|---|
| `@lyonbot/markdown-cst` | Lossless concrete syntax tree for Markdown | `packages/cst/src/index.ts` |
| `@lyonbot/prosemirror-lossless-markdown` | Schema, Markdown ⇄ document, source positions | `packages/prosemirror/src/index.ts` |

## Why it is built this way

See `docs/adr/0001-lossless-cst-and-source-patching.md`.

## Contributing

See `DEVELOPMENT.md`.
