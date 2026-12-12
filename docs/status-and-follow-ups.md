# Status and follow-ups

Snapshot as of 2026-12-05, `main` at `6904051`. Read this first when picking the project up in a new
session. Architecture and reasons live in the ADRs; file-level index lives in `DEVELOPMENT.md`.

## Where things stand

| Area | State | Entry point |
|---|---|---|
| Lossless CST | done | `packages/cst/src/parse.ts` |
| Markdown → document, SourceTree, position mapping | done | `packages/prosemirror/src/from-markdown.ts`, `source-map.ts` |
| Document → Markdown by patching the source | done | `packages/prosemirror/src/to-markdown.ts`, `patch.ts`, `patch-inline.ts` |
| Extension mechanism | done | `packages/prosemirror/src/extension.ts`, `create-markdown.ts` |
| GFM (tables, task items, strikethrough, autolink literals, footnotes) | done | `packages/prosemirror/src/gfm/index.ts` |
| Front matter (`frontmatter()`: `---` / `+++` / `;;;` / custom fences, raw first-block atom; ADR 0007; playground view) | done | `packages/prosemirror/src/frontmatter/`, `apps/playground/src/views/frontmatter-view.ts` |
| Node / mark helpers (`codeBlockNode`, `htmlBlockNode`, `htmlInlineNode`, `htmlInlineMark`; `match` selectors) | done | `packages/prosemirror/src/helpers/` |
| Custom-element components (`markComponent` / `atomComponent` / `blockComponent`, `setComponentAttrs` minimal edits, `customElements()` fallback; ADR 0005) | done, playground attribute bar browser-checked in Chrome only | `packages/prosemirror/src/components/`, `apps/playground/src/views/component-attr-editor.ts` |
| Editor constraints plugin, bound cache | done | `packages/prosemirror/src/constraints.ts`, `bound-cache.ts` |
| Mark-edge caret side (`markBoundary`) and empty `htmlInlineMark` elements (`${name}_empty`) | done, browser-checked in Chrome only | `packages/prosemirror/src/mark-boundary.ts`, `helpers/html-inline-mark.ts` |
| Subpath entry points (`.`, `./gfm`, `./helpers`, `./components`, `./editor`, `./source-map`, `./annotations`; ADR 0004) | done; dist smoke-tested in CI | `packages/prosemirror/package.json`, `src/entries/` |
| Annotations (`anchorsPlugin`, sidecar save / restore) and source-edit helpers (`diffText`, `mapOffset`, range conversion, `replaceFromSource`) | done, promoted from the site example | `packages/prosemirror/src/annotations/`, `source-edits.ts`, `source-range.ts`, `source-reload.ts` |
| Playground | done (comment sidebar on `./annotations`, comments saved per sample in `localStorage`) | `apps/playground/src/main.ts`, options in `src/options.ts`, comments `src/comments.ts` |
| Documentation site (VitePress, tested examples, live demo) | done, deployed to GitHub Pages | `apps/site/docs/index.md`, examples `apps/site/examples/` |
| CI, Pages deploy | done | `.github/workflows/` |
| npm publish | `1.0.0` published 2026-12-05: `prosemirror-lossless-markdown` (unscoped) and `@lyonbot/markdown-cst`; old `@lyonbot/prosemirror-lossless-markdown` deprecated; Changesets + release workflow added (needs `NPM_TOKEN` secret) | `packages/*/package.json` |

- Tests: `pnpm test` → 21255 passing; `pnpm typecheck` clean; playground and site have their own `typecheck`.
- Decisions: `docs/adr/0001` (CST + source patching), `0002` (extensions), `0003` (constraints
  plugin, list tightness from source).

## Measured results

"Verified" = re-run or hand-checked by the lead session. "Reported" = from an implementing
subagent's report, not independently reproduced.

| Claim | Value | Basis |
|---|---|---|
| No-edit round trip is byte-identical | 1319 / 1319 corpus samples | verified (suite is green) |
| Canonical print (no base) re-parses semantically equal | 1319 / 1319 | verified (suite is green) |
| Single-character insertion is exactly one inserted source character | 996 of 1079 interior sites (CommonMark) | reported |
| …remaining sites | 63 inside reference/autolink text (link must change form); 20 on a named skip-list where the letter changes meaning | reported |
| Single-block random edits stay within the block's lines | 98.8–100 % | reported |
| Unfaithful rate, random edits, without → with constraints plugin | CommonMark 2.8 → 0.3 %; GFM all samples 5.0 → 3.9 %; GFM fixtures 11.2 → 0.4 % | reported |
| `fromMarkdown` on ~100k characters | ≈ 320 ms | reported, **measured before GFM/extensions landed** |
| `toMarkdown` for one typed character on ~100k characters | ≈ 240 ms | reported, same caveat |

## Open decisions (owner: project owner)

1. **Join after split loses the space.** With constraints on, Enter after `Three ` then Backspace
   gives `Threeblank`: the edge space is removed at the split and the join cannot know it existed.
   Options: insert a space when joining two text blocks whose edges are both non-space; or keep the
   space as a pending trailing space until the caret leaves. Rule lives in
   `packages/prosemirror/src/constraints.ts` (edge whitespace).
2. **A list loosened by a join is not re-tightened.** Split an item, join it back twice: the list
   ends loose and differs from the original source. The plugin only tightens "single item, single
   block". Option: re-tighten when every item is back to one block *and* the list was tight in the
   bound source.
3. **Deleting a soft break joins two source lines without a space.** Now that the playground hides
   the `↵` marker by default, a soft break looks like a space but deleting it removes the line
   break. Option: constraints rule replacing a deleted soft break with a space.
4. **Which invisible markers the playground shows.** Soft-break markers are opt-in ("Show soft
   breaks"). Hard breaks, HTML comments and definitions still render as chips.
5. **Next priority**: performance, release tooling, or editing polish (see below).

## Follow-ups

### Performance
- Every `toMarkdown` re-parses the whole output to verify, up to 16 attempts
  (`MAX_ATTEMPTS` in `to-markdown.ts`), plus small isolated re-parses. Windowed verification (re-parse
  only the top-level blocks around each edit, with context for definitions and lazy continuation) is
  the main lever.
- Parsing runs micromark once: the CST and the vendored mdast compiler share the event list
  ([ADR 0006](adr/0006-one-micromark-pass.md)). Keep `src/vendor/mdast-compiler.ts` in step with
  `mdast-util-from-markdown` upgrades (`test/mdast-compiler.test.ts` compares them).
- Local re-parse checks append only the definitions the snippet could reference
  (`parseWithDefinitions` in `print-block.ts`).
- `createSourceMap(...).fromOffset` walks the tree per call (linear in siblings). Binary search over
  a per-fragment prefix-size array was tried and is slower per keystroke: every edit makes a new top
  fragment, so the array is rebuilt per query batch; it would only pay off for many queries per doc.
- 500k-character parses take ~8× the 100k time, not 5×; not yet profiled.
- Re-measure the 100k-character timings; the numbers above predate GFM.
- `@lezer/markdown` (incremental) remains the recorded fallback if full parses stay too slow.

### Fidelity and patch granularity
- Editing a `codeBlockNode` atom (e.g. mermaid) rewrites its whole fenced block, not the changed
  lines (`packages/prosemirror/src/helpers/code-block-node.ts`).
- Deleting a table's header row reprints the row promoted to header
  (`packages/prosemirror/src/gfm/table-patch.ts`).
- Structural list edits reprint unchanged item text canonically (faithful, but entities and escapes
  are lost): a tight list turning loose (new paragraph in an item) reprints every following item at
  escalation `block` although `fixListGaps` (`patch.ts`) is meant to keep them; sinking an item or
  splitting at an item's start reprints the moved item (`- two &mdash;` → `- two —`). Repro: GFM,
  `- one\n- two &mdash; x\n- three &amp;\n`, `splitBlock` after "one", type `para`.
- Split reuse relies on verification when a container prefix is wider than canonical
  (`patch-reuse.ts`).
- Character-level inline diff gives up above 500 edit steps and treats the region as one hunk.
- Whether a kept code-block neighbour is indented is judged from its style hint, not its source.
- Remaining unfaithful classes with the plugin on: strikethrough/emphasis that cannot close because
  of punctuation flanking (`~~[~~a]`); marks inside reference-link text; a task checkbox on an item
  not starting with a paragraph; content after an unclosed type-1 HTML block; a trailing hard break
  while the caret still sits after it (transient by design).
- Other documents Markdown cannot express (reported `faithful: false`, never thrown): table spans,
  body alignment differing from the header's, a raw newline in a code span, a hard break in an ATX
  heading of level ≥ 3.

### Semantics to be aware of
- List `tight` is computed from the source by the CommonMark rule, deliberately differing from
  micromark's `spread` in one blockquote case (ADR 0003).
- `mdast-util-from-markdown` drops a blank line after a fence line ending in a lone CR inside a
  container; the library follows mdast there.
- GFM autolink literals that micromark does not tokenise (e.g. `www\.x`) stay plain text; GitHub may
  still link them.
- `<br>` maps to `hard_break` only when `gfm()` (via `htmlBreaks()`) is enabled.
- `htmlBlockNode` has no inline counterpart: micromark splits inline HTML into open tag, text, close
  tag.

### Library gaps
- The table fix-ups the playground needs for `prosemirror-tables` (new cells inherit their column's
  `align`) live in `apps/playground/src/table-editing.ts`; they belong in the library, likely as part
  of `markdownConstraints` or a `gfmTableEditing` helper.
- No real undo test for `markdownConstraints` inside the package (it only asserts the appended
  transaction); the browser run covered it. Adding `prosemirror-history` as a devDependency would
  allow one.
- GFM modules import internal files; only the two helpers are proven to work on the public extension
  API alone.
- Collaboration / JSON persistence is unverified: style hints are attrs and survive JSON, but a
  `Bound` is tied to object identity, so a doc rebuilt from JSON needs `toMarkdown(doc)` without a
  base (canonical print) or a base chosen by `createBoundCache` (`eq` match). Not tested with Yjs.
- No ProseMirror plugin that owns the `Bound` in editor state; hosts wire `createBoundCache`
  themselves (see `apps/playground/src/main.ts`). The site's `markdownSource` example
  (`apps/site/examples/use-cases/markdown-state.ts`) does it but serialises on every transaction,
  so it was not promoted to `./editor`; a debounced version would be the candidate.
- Canonical print (no base) of a CRLF document with a multi-line HTML block is unfaithful: the
  `html_block` value keeps `\r\n` but printing writes `\n` (e.g. `'<div>\r\nb\r\n'`). Pre-existing;
  the `custom-elements.md` fixture uses a one-line block component to stay out of it.
- Components: a `customElements()` pair nested in another fallback mark stays raw; components have
  no insert helper (create marks with the type's default `open`, which satisfies the selector; a
  predicate `match` falls back to `<span>` / `<div>`).

### Release and repo hygiene
- Publish with `pnpm publish` (not `npm publish`): only pnpm rewrites `workspace:*` and `publishConfig.exports`. Publish `@lyonbot/markdown-cst` first.
- Releasing: see `DEVELOPMENT.md` (Releasing). CI already builds and smoke-tests the `publishConfig` exports (`dist/src/...`).
- Commit `eb1c5e2` was made after a test run that timed out under heavy machine load; `af8a11c`
  raises the fuzz time floor. `eb1c5e2` alone can time out on a loaded machine.
- Seeded fuzz suites take ≈ 15–20 s of the test run; deeper runs via `FUZZ_RUNS`,
  `PATCH_FUZZ_RUNS`, `PATCH_FUZZ_SEED` (see `DEVELOPMENT.md`).
- Screenshots from browser verification are in `apps/playground/.screenshots/` (git-ignored).

### Playground
- Run: `pnpm --filter @lyonbot/playground dev --port 5273` (5173 was occupied by another project on
  the owner's machine).
- Pending conversions flush on focus change; edits made without a focus change rely on the debounce.
- Tab into a table cell selects its content (standard `prosemirror-tables`), so typing replaces it.

## How the work was run

- Lead session wrote the ADRs and briefs, reviewed diffs, re-ran the suite, hand-checked samples,
  and committed; opus subagents implemented the core (parse side, serialiser, extensions, fixes),
  sonnet subagents did utilities, the playground and browser verification.
- Strict test-first; corpus-wide properties are parameterised per configured instance in
  `packages/prosemirror/test/suites/`. A property that cannot pass gets an explicit named skip-list,
  never a silent weakening.
- Agents working in parallel were kept to disjoint directories and never committed themselves.
