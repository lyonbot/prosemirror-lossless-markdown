# Development

Requires Node ≥ 22 and pnpm.

```sh
pnpm install
pnpm test        # vitest, all packages
pnpm typecheck   # tsc -b
pnpm build       # emit dist/ for publishable packages
```

## Layout

| Path | Contents |
|---|---|
| `packages/cst` | micromark events → lossless tree (`src/parse.ts`), printing (`src/print.ts`), tree helpers (`src/traverse.ts`), offset ↔ line/column (`src/line-index.ts`) |
| `packages/prosemirror` | ProseMirror binding |
| `packages/prosemirror/src/schema.ts` | CommonMark ProseMirror schema; style-hint attrs (`styleAttrs`) |
| `packages/prosemirror/src/semantic-eq.ts` | `semanticEq`: document equality ignoring style hints and empty paragraphs |
| `packages/prosemirror/src/from-markdown.ts` | `fromMarkdown`: source → `Bound` (doc + SourceTree + diagnostics) |
| `packages/prosemirror/src/source-tree.ts` | SourceTree data types (block ranges, inline segments, mark spans) |
| `packages/prosemirror/src/context.ts` | per-conversion state: CST index, token slices, definitions, handler tables |
| `packages/prosemirror/src/blocks.ts` | mdast flow node → block converters |
| `packages/prosemirror/src/inline.ts` | mdast phrasing node → inline converters |
| `packages/prosemirror/src/segments.ts` | inline segment building and source/decoded-text alignment |
| `packages/prosemirror/src/char-ref.ts` | character reference decoding (micromark-compatible) |
| `packages/prosemirror/src/source-map.ts` | `createSourceMap`: doc position ⇄ source offset |
| `packages/corpus` | private: CommonMark spec examples and fixtures (`fixtures/*.md`) shared by tests |
| `docs/adr` | architecture decision records, append-only |

## Conventions

- Packages are consumed from TypeScript source inside the workspace; `publishConfig` switches to `dist/`.
- Tests come first; fidelity invariants are listed in ADR 0001 and run over every corpus sample.
- A new formatting case that must survive goes into `packages/corpus/fixtures/` as a `.md` file.
- Conventional Commits; trunk-based, short-lived branches off `main`.
