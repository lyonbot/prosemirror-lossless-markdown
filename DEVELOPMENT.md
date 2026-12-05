# Development

Requires Node ≥ 22 and pnpm.

```sh
pnpm install
pnpm test        # vitest, all packages
pnpm typecheck   # tsc -b
pnpm build       # emit dist/ for publishable packages
```

Deeper property runs: `FUZZ_RUNS=50000` (parse invariants), `PATCH_FUZZ_RUNS=5000 PATCH_FUZZ_SEED=<n>` (random edits, plain and through `markdownConstraints` in `patch-fuzz-constraints.test.ts`; add `PATCH_FUZZ_VERBOSE=1` for unfaithful and non-local cases), `LOCALITY_VERBOSE=1` (single-character edit sites that are not one-character insertions). Each runs for the CommonMark and the GFM configuration; select one with `-t gfm` / `-t commonmark`.

## Playground

```sh
pnpm --filter @lyonbot/playground dev    # http://localhost:5173
pnpm --filter @lyonbot/playground typecheck
pnpm --filter @lyonbot/playground test   # vitest, apps/playground/test (also part of the root `pnpm test`)
pnpm --filter @lyonbot/playground build  # emit apps/playground/dist/
```

Samples: `showcase.md` (default; `apps/playground/src/samples/showcase.md`), `packages/corpus/fixtures`, plus generated CRLF, mixed-EOL and ~100k-character `large.md` variants (`apps/playground/src/samples.ts`). WYSIWYG → source write-back goes through a `createBoundCache` (`apps/playground/src/main.ts`; undo restores exact source bytes) and `apps/playground/src/sync.ts`; the library's `edits` become the source pane changes (`apps/playground/src/source-edits.ts`, text-diff fallback when they do not apply to the pane's source) and the written ranges flash for ~1 s (`apps/playground/src/source-pane.ts`). The status bar shows the last `fromMarkdown` / `toMarkdown` timings and `edits <count> · <removed>→<inserted> chars`. The toolbar checkbox "Constraints" (default on) installs / removes `markdownConstraints` live (`setConstraints` in `apps/playground/src/wysiwyg-pane.ts`); doc replacement from the source pane carries `skipConstraintsMeta`. In dev, `window.playground.setUseCache(false)` bypasses the cache. If port 5173 is taken: `pnpm --filter @lyonbot/playground dev --port <n> --bypass-lock`.

The one `Markdown` instance (GFM, a `mermaid` code-block node, a `custom_block` HTML node, a `mention` inline HTML node, a `badge` inline HTML mark) is built in `apps/playground/src/options.ts`, together with the node views and plugins registered for it:

| Feature | Where |
|---|---|
| Table editing (`prosemirror-tables`, Tab / Enter, column alignment, alignment inheritance for new cells; the header row is kept by `markdownConstraints`; tests `apps/playground/test/table-editing.test.ts`) | `apps/playground/src/table-editing.ts`, toolbar `apps/playground/src/table-toolbar.ts` |
| Task list checkbox | `apps/playground/src/views/task-item-view.ts` |
| Mermaid diagram view | `apps/playground/src/views/mermaid-view.ts`, `apps/playground/src/mermaid-render.ts` |
| Custom block card | `apps/playground/src/views/custom-block-view.ts` |
| Inline HTML chip (`mention`; double-click edits the raw HTML) | `apps/playground/src/views/html-inline-view.ts` |
| Inline HTML mark (`badge`: `toDOM` with tone, caret-inside popover editing the opening tag) | `apps/playground/src/views/html-mark-editor.ts` |
| Shared attribute editor (textarea) | `apps/playground/src/atom-editor.ts` |

## Layout

| Path | Contents |
|---|---|
| `packages/cst` | micromark events → lossless tree (`src/parse.ts`), printing (`src/print.ts`), tree helpers (`src/traverse.ts`), offset ↔ line/column (`src/line-index.ts`) |
| `packages/prosemirror` | ProseMirror binding |
| `packages/prosemirror/src/create-markdown.ts` | `createMarkdown`: extensions → configured `schema` / `fromMarkdown` / `toMarkdown` |
| `packages/prosemirror/src/extension.ts` | `MarkdownExtension` and converter / patching / escape types; precedence rules |
| `packages/prosemirror/src/config.ts` | extension resolution: schema assembly, converter and printer chains, patching table |
| `packages/prosemirror/src/commonmark.ts` | CommonMark as the built-in first extension (containers' patching behaviour) |
| `packages/prosemirror/src/schema.ts` | CommonMark node and mark specs; style-hint attrs (`styleAttrs`) |
| `packages/prosemirror/src/semantic-eq.ts` | `semanticEq`: document equality ignoring style hints and empty paragraphs |
| `packages/prosemirror/src/from-markdown.ts` | parse with a configuration: source → `Bound` (doc + SourceTree + diagnostics) |
| `packages/prosemirror/src/source-tree.ts` | SourceTree data types (block ranges, inline segments, mark spans) |
| `packages/prosemirror/src/context.ts` | per-conversion state: CST index, token slices, definitions, handler tables |
| `packages/prosemirror/src/blocks.ts` | mdast flow node → block converters |
| `packages/prosemirror/src/inline.ts` | mdast phrasing node → inline converters |
| `packages/prosemirror/src/segments.ts` | inline segment building and source/decoded-text alignment |
| `packages/prosemirror/src/char-ref.ts` | character reference decoding (micromark-compatible) |
| `packages/prosemirror/src/source-map.ts` | `createSourceMap`: doc position ⇄ source offset |
| `packages/prosemirror/src/to-markdown.ts` | serialise with a configuration: patch or print, verify by re-parsing, escalation ladder (innermost bad container first) |
| `packages/prosemirror/src/constraints.ts` | `markdownConstraints`: editor plugin normalising edge whitespace, list tightness, unwritable breaks, header-less tables |
| `packages/prosemirror/src/bound-cache.ts` | `createBoundCache`: recent bounds; exact-match reuse and best-base choice for undo |
| `packages/prosemirror/src/patch.ts` | block-level diff (identity alignment, groups, separators, container prefixes) → source edits |
| `packages/prosemirror/src/patch-inline.ts` | text block diff (hunks, mark-span placement; mark-attrs-only changes rewrite just the delimiters) → source edits |
| `packages/prosemirror/src/patch-reuse.ts` | splits and joins patched by moving existing source (separator insertion / gap deletion) |
| `packages/prosemirror/src/rebind.ts` | SourceTree for an edited doc from the re-parse; empty paragraph placement |
| `packages/prosemirror/src/print-context.ts` | printer handler tables (`Printers`), block environment, print context |
| `packages/prosemirror/src/print-block.ts` | default block / inline-atom / mark printers, sibling separators, local re-parse check |
| `packages/prosemirror/src/print-inline.ts` | inline printing: mark nesting, emphasis flanking, context-sensitive escaping |
| `packages/prosemirror/src/syntax.ts` | CommonMark syntax predicates and formatters (destinations, titles, columns, line endings) |
| `packages/prosemirror/src/helpers/` | `codeBlockNode`, `htmlBlockNode`: atom nodes built on the public extension API only; `htmlInlineNode` (`html-inline-node.ts`): inline atom; `htmlInlineMark` (`html-inline-mark.ts`): paired element as a mark over editable content (both inline helpers also use conversion internals); both merge paired tags with the mdast transform in `html-inline-pairs.ts` |
| `packages/prosemirror/src/gfm/index.ts` | `gfm()` and per-feature GFM extensions |
| `packages/prosemirror/src/gfm/table*.ts` | GFM tables: schema (`table.ts`), conversion (`table-convert.ts`), cell printing and escaping (`table-print.ts`), row / cell patching (`table-patch.ts`) |
| `packages/prosemirror/src/gfm/html-break.ts` | inline `<br>` as `hard_break` (style hint keeps the spelling) |
| `packages/prosemirror/test/suites/` | property suites parameterised by a configured instance; `*.test.ts` run them for CommonMark and GFM with per-instance skip-lists |
| `packages/prosemirror/test/split-join.test.ts` | property: splitting a corpus paragraph inside a word and joining it back restores the source |
| `apps/playground` | private Vite app: CodeMirror source pane ⇄ ProseMirror pane with caret sync, diff view; entry `src/main.ts`, serialiser adapter `src/sync.ts`, the configured `Markdown` instance, node views and plugins in `src/options.ts` |
| `packages/corpus` | private: CommonMark spec examples and fixtures (`fixtures/*.md`) shared by tests |
| `docs/adr` | architecture decision records, append-only |

## Conventions

- Packages are consumed from TypeScript source inside the workspace; `publishConfig` switches to `dist/`.
- Tests come first; fidelity invariants are listed in ADR 0001 and run over every corpus sample.
- A new formatting case that must survive goes into `packages/corpus/fixtures/` as a `.md` file.
- Conventional Commits; trunk-based, short-lived branches off `main`.
