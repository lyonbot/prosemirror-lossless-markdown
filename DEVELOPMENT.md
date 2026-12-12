# Development

Requires Node ≥ 22 and pnpm.

```sh
pnpm install
pnpm test        # vitest, all packages
pnpm typecheck   # tsc -b
pnpm build       # emit dist/ for publishable packages
pnpm bench       # editing benchmark on large documents (packages/prosemirror/bench/edit-large.ts)
```

Deeper property runs: `FUZZ_RUNS=50000` (parse invariants), `PATCH_FUZZ_RUNS=5000 PATCH_FUZZ_SEED=<n>` (random edits, plain and through `markdownConstraints` in `patch-fuzz-constraints.test.ts`; add `PATCH_FUZZ_VERBOSE=1` for unfaithful and non-local cases), `LOCALITY_VERBOSE=1` (single-character edit sites that are not one-character insertions). Each runs for the CommonMark and the GFM configuration; select one with `-t gfm` / `-t commonmark`.

## Playground

```sh
pnpm --filter @lyonbot/playground dev    # http://localhost:5173
pnpm --filter @lyonbot/playground typecheck
pnpm --filter @lyonbot/playground test   # vitest, apps/playground/test (also part of the root `pnpm test`)
pnpm --filter @lyonbot/playground build  # emit apps/playground/dist/
```

Samples: `showcase.md` (default; `apps/playground/src/samples/showcase.md`), `packages/corpus/fixtures`, plus generated CRLF, mixed-EOL and ~100k-character `large.md` variants (`apps/playground/src/samples.ts`). WYSIWYG → source write-back goes through a `createBoundCache` (`apps/playground/src/main.ts`; undo restores exact source bytes) and `apps/playground/src/sync.ts`; the library's `edits` become the source pane changes (`apps/playground/src/source-edits.ts`, text-diff fallback when they do not apply to the pane's source) and the written ranges flash for ~1 s (`apps/playground/src/source-pane.ts`). The status bar shows the last `fromMarkdown` / `toMarkdown` timings and `edits <count> · <removed>→<inserted> chars`. The toolbar checkbox "Constraints" (default on) installs / removes `markdownConstraints` live (`setConstraints` in `apps/playground/src/wysiwyg-pane.ts`); doc replacement from the source pane carries `skipConstraintsMeta`. Source → WYSIWYG reloads carry `sourceReloadMeta` with the pane's own change list (`takeEdits` in `apps/playground/src/source-pane.ts`, converted by `changesToEdits` in `apps/playground/src/offsets.ts`), so anchors re-anchor through separate edits instead of one merged text diff. In dev, `window.playground.setUseCache(false)` bypasses the cache. If port 5173 is taken: `pnpm --filter @lyonbot/playground dev --port <n> --bypass-lock`.

The one `Markdown` instance (GFM, front matter, a `mermaid` code-block node, components `custom_block` / `mention` / `badge`, and the `customElements()` fallback) is built in `apps/playground/src/options.ts`, together with the node views and plugins registered for it:

| Feature | Where |
|---|---|
| Table editing (`prosemirror-tables`, Tab / Enter, column alignment, alignment inheritance for new cells; the header row is kept by `markdownConstraints`; tests `apps/playground/test/table-editing.test.ts`) | `apps/playground/src/table-editing.ts`, toolbar `apps/playground/src/table-toolbar.ts` |
| Front matter (`frontmatter` extension: `---` / `+++` / `;;;`; textarea editor, format switch, read-only summary of simple top-level entries; toolbar "+ Front matter") | `apps/playground/src/views/frontmatter-view.ts`, `apps/playground/src/main.ts` |
| Task list checkbox | `apps/playground/src/views/task-item-view.ts` |
| Mermaid diagram view | `apps/playground/src/views/mermaid-view.ts`, `apps/playground/src/mermaid-render.ts` |
| Custom block card | `apps/playground/src/views/custom-block-view.ts` |
| Components `badge` (`markComponent`, `render` by `tone`), `mention` (`atomComponent`), `custom_block` (`blockComponent`); generic `<x-…>` fallback styles (`.md-custom-element`) | `apps/playground/src/options.ts`, `apps/playground/src/style.css` |
| Attribute bar for the component at the selection (declared + written attrs, add / remove; `setComponentAttrs`, works on empty chips, atoms and fallback elements) | `apps/playground/src/views/component-attr-editor.ts` |
| Caret side at component / link edges and empty chips (`markBoundary`, links listed explicitly; caret and empty-chip styles) | `apps/playground/src/options.ts`, `apps/playground/src/style.css` |
| Shared attribute editor (textarea) | `apps/playground/src/atom-editor.ts` |
| Comment sidebar (toolbar "Comments", remembered in `localStorage`; comments saved per sample with `serializeAnchors` and restored with `restoreAnchors` on load, `saveComments` / `loadComments`): `./annotations` anchors highlighted in both panes, cards with doc range and source L:C, orphan state, click to select in both panes, "Copy all" exports plain text `Comment N (Line #a:c-#b:c)` + text (`formatCommentsExport`); tests `apps/playground/test/comments.test.ts` | logic `apps/playground/src/comments.ts`, sidebar `apps/playground/src/comments-panel.ts`, wiring `#region comments` in `apps/playground/src/main.ts`, CodeMirror highlights `commentField` in `apps/playground/src/source-pane.ts` |

## Documentation site

```sh
pnpm --filter @lyonbot/site dev        # VitePress dev server; also serves apps/playground with HMR at <base>playground/ (apps/site/docs/.vitepress/playground-dev.ts)
pnpm --filter @lyonbot/site typecheck  # examples, test, theme TS (not .vue files)
pnpm --filter @lyonbot/site build      # emit apps/site/docs/.vitepress/dist/
pnpm --filter @lyonbot/site preview
```

- Pages: `apps/site/docs/` (config `docs/.vitepress/config.ts`, base `/prosemirror-lossless-markdown/`); theme and live demos in `docs/.vitepress/theme/` (Vue components `theme/components/`, DOM glue `theme/demo/`; shared two-pane editor `theme/demo/editor.ts`).
- Guide code is imported from `apps/site/examples/*.ts` with `<<< @/../examples/<file>.ts#<region>`; `apps/site/test/examples.test.ts` runs them and asserts what the guides claim (part of the root `pnpm test`). Use-case pages (`docs/use-cases/`) embed `examples/use-cases/*.ts`, asserted by `test/use-cases.test.ts`; they build on the library's `./annotations`, `./source-map` and `./editor` entries (tested in `packages/prosemirror/test`). Change an example → update the test and the prose together.
- Deployment (`.github/workflows/pages.yml`): site at the Pages root, `apps/playground/dist` copied to `playground/`.

## Releasing

- Versioning and changelogs: [Changesets](.changeset/config.json). A user-visible change to `packages/*` ships with a changeset (`pnpm changeset`).
- PR assets (see Conventions): the "version packages" PR deletes `docs/pr-assets/` (`pnpm version-packages` = `changeset version` + `rm -rf docs/pr-assets`), so they leave `main` with the next release.
- Publishing: [`.github/workflows/release.yml`](.github/workflows/release.yml) opens a "version packages" PR on `main`; merging it runs `pnpm release` (`pnpm build && changeset publish`; skips versions already on npm, so it is safe to re-run). New packages can 404 on the registry for a few minutes after publish. Needs the `NPM_TOKEN` repo secret and "Allow GitHub Actions to create and approve pull requests".
- Publish through pnpm only: it rewrites `workspace:*` and `publishConfig.exports`; `npm publish` would ship the TS-source `exports`.
- `prosemirror-model` is a required peer of `packages/prosemirror`; `-state`, `-transform`, `-view` are optional peers (only `./editor`, `./components`, `./annotations` import them; the core entry never imports `-view`).

## Layout

| Path | Contents |
|---|---|
| `packages/cst` | micromark events → lossless tree (`src/parse.ts`: `tokenize` + `fromEvents`, `parse` = both), printing (`src/print.ts`), tree helpers (`src/traverse.ts`), offset ↔ line/column (`src/line-index.ts`) |
| `packages/prosemirror` | ProseMirror binding; `package.json` `exports` (workspace: TS source) and `publishConfig.exports` (dist) list one entry per subpath ([ADR 0004](docs/adr/0004-subpath-exports.md)) |
| `packages/prosemirror/src/index.ts` | core entry `.`: configuration, conversion, extension and printer types; must not import `prosemirror-view` (checked by the dist smoke step in `.github/workflows/ci.yml`) |
| `packages/prosemirror/src/entries/` | subpath entries: `gfm.ts`, `helpers.ts`, `components.ts`, `editor.ts`, `source-map.ts`, `annotations.ts` (re-exports only) |
| `packages/prosemirror/src/create-markdown.ts` | `createMarkdown`: extensions → configured `schema` / `fromMarkdown` / `toMarkdown` |
| `packages/prosemirror/src/extension.ts` | `MarkdownExtension` and converter / patching / escape types; precedence rules |
| `packages/prosemirror/src/config.ts` | extension resolution: schema assembly, converter and printer chains, patching table |
| `packages/prosemirror/src/commonmark.ts` | CommonMark as the built-in first extension (containers' patching behaviour) |
| `packages/prosemirror/src/schema.ts` | CommonMark node and mark specs; style-hint attrs (`styleAttrs`) |
| `packages/prosemirror/src/semantic-eq.ts` | `semanticEq`: document equality ignoring style hints and empty paragraphs |
| `packages/prosemirror/src/from-markdown.ts` | parse with a configuration: source → `Bound` (doc + SourceTree + diagnostics); one micromark pass feeds the CST and the mdast compiler ([ADR 0006](docs/adr/0006-one-micromark-pass.md)) |
| `packages/prosemirror/src/vendor/mdast-compiler.ts` | vendored `mdast-util-from-markdown` compiler (events → mdast), MIT notice in the file; `test/mdast-compiler.test.ts` checks it against the package |
| `packages/prosemirror/src/source-tree.ts` | SourceTree data types (block ranges, inline segments, mark spans) |
| `packages/prosemirror/src/context.ts` | per-conversion state: CST index, token slices, definitions, handler tables |
| `packages/prosemirror/src/blocks.ts` | mdast flow node → block converters |
| `packages/prosemirror/src/inline.ts` | mdast phrasing node → inline converters |
| `packages/prosemirror/src/segments.ts` | inline segment building and source/decoded-text alignment |
| `packages/prosemirror/src/char-ref.ts` | character reference decoding (micromark-compatible) |
| `packages/prosemirror/src/source-map.ts` | `createSourceMap`: doc position ⇄ source offset |
| `packages/prosemirror/src/source-range.ts` | `docRangeToSource` / `sourceRangeToDoc` (tight range mapping), `sourceLocator` (line:column) |
| `packages/prosemirror/src/source-edits.ts` | `diffText`, `applyEdits`, `mapOffset` / `mapSourceRange`: source offsets through `Edit`s with `StepMap` rules |
| `packages/prosemirror/src/source-reload.ts` | `replaceFromSource` and `sourceReloadMeta`: replace the doc with a parse of edited source so position-keeping plugins can map through the text change |
| `packages/prosemirror/src/annotations/` | `anchorsPlugin` and anchor transactions (`anchors.ts`); `serializeAnchors` / `restoreAnchors` sidecar format (`persist.ts`) |
| `packages/prosemirror/src/to-markdown.ts` | serialise with a configuration: patch or print, verify by re-parsing, escalation ladder (innermost bad container first) |
| `packages/prosemirror/src/constraints.ts` | `markdownConstraints`: editor plugin normalising edge whitespace, list tightness, unwritable breaks, header-less tables |
| `packages/prosemirror/src/mark-boundary.ts` | `markBoundary`: editor plugin giving the caret an inside / outside side at mark edges (default: marks with spec `markBoundary: true`; stored marks, fake-caret widget); keeps and enters empty-form nodes (`emptyMark` spec); spec field names in `mark-boundary-spec.ts` (no view import) |
| `packages/prosemirror/src/bound-cache.ts` | `createBoundCache`: recent bounds; exact-match reuse and best-base choice for undo |
| `packages/prosemirror/src/patch.ts` | block-level diff (identity alignment, groups, separators, container prefixes) → source edits |
| `packages/prosemirror/src/patch-inline.ts` | text block diff (hunks, mark-span placement; mark-attrs-only changes rewrite just the delimiters) → source edits |
| `packages/prosemirror/src/patch-reuse.ts` | splits and joins patched by moving existing source (separator insertion / gap deletion) |
| `packages/prosemirror/src/rebind.ts` | SourceTree for an edited doc from the re-parse; empty paragraph placement |
| `packages/prosemirror/src/print-context.ts` | printer handler tables (`Printers`), block environment, print context |
| `packages/prosemirror/src/print-block.ts` | default block / inline-atom / mark printers, sibling separators, local re-parse check (`parseWithDefinitions`: appends only the definitions a snippet could reference; tests `test/print-definitions.test.ts`) |
| `packages/prosemirror/src/print-inline.ts` | inline printing: mark nesting, emphasis flanking, context-sensitive escaping |
| `packages/prosemirror/src/syntax.ts` | CommonMark syntax predicates and formatters (destinations, titles, columns, line endings) |
| `packages/prosemirror/src/helpers/` | `codeBlockNode`, `htmlBlockNode`: atom nodes; `htmlInlineNode` (`html-inline-node.ts`): inline atom; `htmlInlineMark` (`html-inline-mark.ts`): paired element as a mark over editable content, empty pair as a `${name}_empty` atom (both inline helpers also use conversion internals); both merge paired tags with the mdast transform in `html-inline-pairs.ts`; `match` selectors (`tag-match.ts`), tag attribute read / minimal write (`tag-attributes.ts`), the `htmlElement` spec field and claim registries the fallback consults (`html-element.ts`) |
| `packages/prosemirror/src/components/` | [ADR 0005](docs/adr/0005-custom-element-components.md): `markComponent` / `atomComponent` / `blockComponent` and `componentAttrs` (`components.ts`), `componentAt` / `setComponentAttrs` (`commands.ts`), `customElements` fallback (`custom-elements.ts`); tests `test/components.test.ts`, `test/tag-utils.test.ts` |
| `packages/prosemirror/src/gfm/index.ts` | `gfm()` and per-feature GFM extensions |
| `packages/prosemirror/src/gfm/table*.ts` | GFM tables: schema (`table.ts`), conversion (`table-convert.ts`), cell printing and escaping (`table-print.ts`), row / cell patching (`table-patch.ts`) |
| `packages/prosemirror/src/gfm/html-break.ts` | inline `<br>` as `hard_break` (style hint keeps the spelling) |
| `packages/prosemirror/test/suites/` | property suites parameterised by a configured instance; `*.test.ts` run them for CommonMark and GFM with per-instance skip-lists |
| `packages/prosemirror/skills/` | Agent Skill shipped in the npm tarball (`files` in `package.json`): `prosemirror-lossless-markdown/SKILL.md` plus `references/`. Its `ts` code blocks are type-checked against the package by `test/skill-snippets.test.ts` (they may import only the package's dependencies and devDependencies, hence `prosemirror-commands` / `-keymap` / `-schema-list` there); frontmatter `metadata.derived-from` lists the docs and sources it summarises, so recheck the skill when those change |
| `packages/prosemirror/bench/` | `edit-large.ts`: per-keystroke `toMarkdown` / constraints / source-map timings on generated 10k–500k documents, outputs checked faithful (env knobs in its header); `parse-counter.ts`: load hook counting the parses `toMarkdown` runs |
| `packages/prosemirror/test/split-join.test.ts` | property: splitting a corpus paragraph inside a word and joining it back restores the source |
| `apps/playground` | private Vite app: CodeMirror source pane ⇄ ProseMirror pane with caret sync, diff view, comment sidebar, component attribute bar; entry `src/main.ts`, serialiser adapter `src/sync.ts`, the configured `Markdown` instance, node views and plugins in `src/options.ts` |
| `apps/site` | private VitePress documentation site: guides `docs/guide/`, use cases `docs/use-cases/` (code `examples/use-cases/`), API overview `docs/reference/api.md`, tested examples `examples/`, live demos `docs/.vitepress/theme/` |
| `packages/corpus` | private: CommonMark spec examples and fixtures (`fixtures/*.md`) shared by tests |
| `docs/adr` | architecture decision records, append-only |

## Conventions

- Packages are consumed from TypeScript source inside the workspace; `publishConfig` switches to `dist/`.
- Tests come first; fidelity invariants are listed in ADR 0001 and run over every corpus sample.
- A new formatting case that must survive goes into `packages/corpus/fixtures/` as a `.md` file.
- Conventional Commits; trunk-based, short-lived branches off `main`.
- **PR assets** (screenshots, recordings and other files that exist only to illustrate a pull request) go in `docs/pr-assets/`, and nowhere else. Link them from the PR description (`https://github.com/<owner>/<repo>/blob/<branch>/docs/pr-assets/<file>?raw=true`). They are not part of the product: the "version packages" PR deletes the whole folder when a version is published (`pnpm version-packages`, see Releasing), so never reference them from docs, code or tests.
