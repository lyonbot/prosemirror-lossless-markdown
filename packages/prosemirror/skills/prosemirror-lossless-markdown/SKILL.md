---
name: prosemirror-lossless-markdown
description: >-
  Lossless Markdown <-> ProseMirror with prosemirror-lossless-markdown: parse Markdown into a
  ProseMirror document and save edits back by patching the original source, so unedited text
  keeps its exact bytes. Use when code imports prosemirror-lossless-markdown, or when editing
  Markdown files in a ProseMirror / WYSIWYG editor without reformatting them; round-tripping
  Markdown with minimal git diffs (setext headings, list markers, escapes, entities, reference
  links preserved); wiring an EditorView with markdownConstraints and createBoundCache; handling
  `faithful: false` results; mapping document positions to source offsets or line:column;
  anchoring comments to a Markdown file; GFM tables, task lists and list keys; YAML or TOML
  front matter; reloading a changed file with undo; or adding custom Markdown nodes (custom
  elements like <x-badge>, Mermaid fences, new syntax extensions).
license: MIT
metadata:
  derived-from: "apps/site/docs/guide/*.md, apps/site/docs/reference/api.md, packages/prosemirror/README.md, packages/prosemirror/src/index.ts, packages/prosemirror/src/entries/*.ts, packages/prosemirror/src/create-markdown.ts, packages/prosemirror/src/bound-cache.ts, packages/prosemirror/src/constraints.ts, packages/prosemirror/src/source-reload.ts, packages/prosemirror/src/extension.ts, packages/prosemirror/src/components/components.ts, packages/prosemirror/src/components/commands.ts, packages/prosemirror/src/gfm/task-list-item.ts, apps/site/examples/*.ts, apps/site/docs/.vitepress/theme/demo/editor.ts"
  docs: "https://lyonbot.github.io/prosemirror-lossless-markdown/"
---

# prosemirror-lossless-markdown

## Mental model

The **Markdown source is the document of record**; the ProseMirror doc is a view of it. `md.fromMarkdown(source)` returns a **`Bound`** `{ doc, source, tree, diagnostics }`: the doc plus a map from every node and character to its source bytes. `md.toMarkdown(doc, base)` **patches** `base.source`: it diffs `doc` against `base.doc` (unchanged subtrees are found by identity) and rewrites only the differing regions; everything else is copied, never reprinted. Every output is **re-parsed and compared** with `doc`; if a patch does not parse back, it is widened (`escalation`: `none` → `inline` → `textblock` → `block` → `document`). If even a full reprint cannot express the doc, the result has **`faithful: false`** (best-effort Markdown, rest of the file untouched). Attrs such as heading `style`, list `marker`, emphasis `marker` and fence characters are **style hints**: they only steer freshly printed text and are ignored by equality (`md.semanticEq`).

Signatures and contracts are in the JSDoc of the shipped `.d.ts` files (`dist/src/**`). This file covers how to use them correctly.

## Which entry point

| Task | Import from |
|---|---|
| Configure, parse, serialise (server, CLI, no DOM) | `prosemirror-lossless-markdown` (`createMarkdown`, types) |
| Tables, task lists, strikethrough, autolinks, footnotes | `prosemirror-lossless-markdown/gfm` (`gfm()` or per feature) |
| YAML / TOML / JSON front matter at the top of the file (1.2.0+) | `prosemirror-lossless-markdown/frontmatter` (`frontmatter()`, `getFrontmatter()`) |
| Editor plugins, undo-safe saving, reloading edited source | `prosemirror-lossless-markdown/editor` (`markdownConstraints`, `skipConstraintsMeta`, `createBoundCache`, `replaceFromSource`, `markBoundary`) |
| Custom elements `<x-…>` as marks / atoms / blocks | `prosemirror-lossless-markdown/components` |
| Fenced code as its own node (Mermaid, math), raw HTML helpers, tag attribute utilities | `prosemirror-lossless-markdown/helpers` |
| Doc position ⇄ source offset, ranges, offsets through edits | `prosemirror-lossless-markdown/source-map` |
| Comments / review ranges anchored through edits, saved as source offsets | `prosemirror-lossless-markdown/annotations` |

Types: `Bound`, `ToMarkdownResult`, `Edit`, `Escalation`, `Markdown` and the extension types come from the core entry; `BoundCache`, `SourceReload` from `./editor`; `SourceMap`, `DocRange` from `./source-map`; `ComponentAttrs`, `ComponentLookup` from `./components`.

Peers: `prosemirror-model` always; `prosemirror-state` for `./editor` and `./components`; `prosemirror-view` for `./editor` and `./annotations`. The core entry never imports `prosemirror-view`.

## Core usage

```ts
import { createMarkdown } from 'prosemirror-lossless-markdown'
import { gfm } from 'prosemirror-lossless-markdown/gfm'
import { EditorState } from 'prosemirror-state'

// One instance: schema, parser and serialiser always agree.
const md = createMarkdown({ extensions: [gfm()] })

const source = 'Title\n=====\n\n* one\n* [ ] two\n'
const bound = md.fromMarkdown(source) // never throws

// Any ProseMirror transaction; here: append "!" after "one".
const tr = EditorState.create({ doc: bound.doc }).tr.insertText('!', 13)

const res = md.toMarkdown(tr.doc, bound) // pass the bound as base: patch, don't print
res.markdown // 'Title\n=====\n\n* one!\n* [ ] two\n' (setext heading and `*` kept)
res.edits // [{ from: 18, to: 18, text: '!' }], offsets into bound.source
res.faithful // true
const nextBase = res.bound // base for the next toMarkdown call
```

## Editor setup

```ts
import { type Bound, createMarkdown } from 'prosemirror-lossless-markdown'
import { createBoundCache, markdownConstraints, skipConstraintsMeta } from 'prosemirror-lossless-markdown/editor'
import { gfm } from 'prosemirror-lossless-markdown/gfm'
import { baseKeymap } from 'prosemirror-commands'
import { history, redo, undo } from 'prosemirror-history'
import { keymap } from 'prosemirror-keymap'
import { EditorState } from 'prosemirror-state'
import { EditorView } from 'prosemirror-view'

const md = createMarkdown({ extensions: [gfm()] })

export function mountEditor(parent: HTMLElement, initial: string, save: (markdown: string) => void) {
  const cache = createBoundCache(md, md.fromMarkdown(initial))
  let saved = initial // save guard only (not for display): compare with this, not `edits.length`, since after undo the cache patches an older source
  let timer: ReturnType<typeof setTimeout> | undefined
  let reparsed: Bound | null = null // unfaithful result, shown once the editor loses focus

  const view = new EditorView(parent, {
    state: EditorState.create({
      doc: cache.latest!.doc,
      // List keys (Enter, Tab), task checkboxes, reloading: references/editor.md
      plugins: [history(), markdownConstraints(md), keymap({ 'Mod-z': undo, 'Shift-Mod-z': redo }), keymap(baseKeymap)],
    }),
    dispatchTransaction(tr) {
      view.updateState(view.state.apply(tr))
      if (!tr.docChanged || tr.getMeta(skipConstraintsMeta)) return
      reparsed = null
      clearTimeout(timer) // toMarkdown re-parses to verify: debounce it
      timer = setTimeout(flush, 300)
    },
    handleDOMEvents: { blur: () => void showReparsed() },
  })

  function flush(): void {
    clearTimeout(timer)
    const res = cache.toMarkdown(view.state.doc)
    if (res.markdown !== saved) save((saved = res.markdown))
    if (res.faithful) return
    reparsed = res.bound // what the written Markdown parses back to; tell the user
    if (!view.hasFocus()) showReparsed()
  }

  function showReparsed(): void {
    if (!reparsed) return
    cache.remember(reparsed)
    const { content } = reparsed.doc
    reparsed = null
    view.dispatch(view.state.tr.replaceWith(0, view.state.doc.content.size, content).setMeta(skipConstraintsMeta, true))
  }

  /** Source offset of the caret; null while an edit awaits serialisation (the map would be stale). */
  function caretOffset(): number | null {
    const bound = cache.latest
    const { doc, selection } = view.state
    if (!bound || (bound.doc !== doc && !bound.doc.eq(doc))) return null
    return md.createSourceMap(bound).toOffset(selection.head)
  }

  return { view, flush, caretOffset }
}
```

For the caret as `line:column`, use the same in-sync check, then `sourceLocator(bound)({ from: head, to: head }).start` (`./source-map`; 1-based). Load `prosemirror-view/style/prosemirror.css` (or set `white-space: pre-wrap` on the editor) so spaces and breaks display as typed. Call `flush()` before reading the Markdown elsewhere (focus moves to a source pane, the page closes).

## Rules

- **Build every node with `md.schema`** from the same `createMarkdown` instance that parses and serialises. Node types are compared by identity; a doc from another schema never matches.
- **Always serialise against a base.** `toMarkdown(doc)` without a base reprints the whole file canonically (escalation `document`, one edit covering everything). Use it only for documents created from scratch.
- **Chain bases:** the next base is `res.bound` (or the latest `fromMarkdown` result). In an editor, use **`createBoundCache`** instead of tracking it yourself: after undo it picks the bound sharing the most nodes, so the original bytes come back. `cache.remember(bound)` after every load. **Never `cache.clear()` after an undoable reload** (`replaceFromSource`): undoing it would print the old document canonically against the new source. Clear only when switching files, together with a fresh `EditorState` ([reloading](references/editor.md#reload-and-switch-files)).
- **Debounce** serialisation while typing (≥ 200 ms or a few times the last duration); never serialise on every keystroke.
- **Install `markdownConstraints(md)`** in every editable state. It normalises edited ranges (edge spaces, list tightness, trailing breaks, header-less tables) so `faithful: false` rarely happens. Flag programmatic whole-document replacements with `tr.setMeta(skipConstraintsMeta, true)` so it does not "fix" a fresh parse.
- **Check `faithful`.** On `false`, still write `res.markdown` (best effort), tell the user, and once the editor loses focus (a `blur` handler, as above) replace the doc with `res.bound.doc` and `cache.remember(res.bound)`. Not while typing: the state may be transient (a hard break before the next word).
- **Save when the text changed:** `res.markdown !== lastSaved`. `res.edits` is `[]` whenever the doc matches a remembered bound, e.g. after undoing back to the loaded text.
- **`edits` are relative to the base actually used.** With a bound cache that can be an older source than your text buffer holds (after undo). Before applying them to a buffer, check `applyEdits(buffer, res.edits) === res.markdown` (`./source-map`), else fall back to `diffText(buffer, res.markdown)`.
- **Do not use `prosemirror-markdown`'s `MarkdownParser` / `MarkdownSerializer`**, `doc.textContent`, or HTML-to-Markdown converters for this schema: they reprint canonically and lose the source. Do not edit `bound.source` by hand and keep the old bound: re-parse with `fromMarkdown` / `replaceFromSource`.
- **Change atoms and components only through transactions** (`tr.setNodeAttribute`, `setComponentAttrs(changes, { pos, type })` from `./components`; without `pos` it acts at the selection); node views must not mutate state through the DOM.
- **Lists need `prosemirror-schema-list`.** With only `baseKeymap`, Enter adds a paragraph inside the item. Bind `splitListItem` / `sinkListItem` / `liftListItem` with `md.schema.nodes.list_item`. Task items render as `<li data-checked>` without a checkbox: add a `list_item` node view. Both in [references/editor.md](references/editor.md).
- **Every node or mark type needs a printer.** `toMarkdown` throws `MissingPrinterError` for a type no extension prints. Adding nodes to the schema by hand (outside a `MarkdownExtension`) is wrong; see [custom nodes](references/custom-nodes.md).
- **Unknown constructs are safe:** `fromMarkdown` turns what no converter accepts into `html_block` / `html_inline` atoms (attr `value`, exact source, listed in `bound.diagnostics`). Never inject `value` or a component's `html` into the DOM without sanitising.
- **Source maps describe one bound.** Build `md.createSourceMap(bound)` only from a bound whose doc is the current doc (or `eq` to it), and rebuild after every write-back or reload. Between a doc change and the debounced serialisation there is no such bound: hide mapped carets (`caretOffset` above returns `null`).

## Source positions

```ts
import { createMarkdown } from 'prosemirror-lossless-markdown'
import { docRangeToSource, sourceLocator } from 'prosemirror-lossless-markdown/source-map'

const md = createMarkdown()
const bound = md.fromMarkdown('# Title\n\n> Quoted **bold** text\n')
const map = md.createSourceMap(bound) // valid for bound.doc and bound.source only

const pos = 16 // document position before "bold"
map.toOffset(pos) // 18: bias -1 (default) ends before the `**`
map.toOffset(pos, 1) // 20: bias 1 starts after it
map.fromOffset(20) // 16
docRangeToSource(map, { from: pos, to: pos + 4 }) // { from: 20, to: 24 }: tight, no asterisks

const locate = sourceLocator(bound) // build once per bound
locate({ from: pos, to: pos + 4 }) // { from: 20, to: 24, start: { line: 3, column: 12 }, end: { line: 3, column: 16 }, text: 'bold' }
```

## Going deeper

- [references/editor.md](references/editor.md): list keys, task checkboxes, reloading a file and switching files.
- [references/custom-nodes.md](references/custom-nodes.md): components, fenced-code nodes, writing a `MarkdownExtension`.
- Docs: [concepts](https://lyonbot.github.io/prosemirror-lossless-markdown/guide/concepts) · [editor integration](https://lyonbot.github.io/prosemirror-lossless-markdown/guide/editor) · [GFM](https://lyonbot.github.io/prosemirror-lossless-markdown/guide/gfm) · [front matter](https://lyonbot.github.io/prosemirror-lossless-markdown/guide/frontmatter) · [source positions](https://lyonbot.github.io/prosemirror-lossless-markdown/guide/source-positions) · [recipes](https://lyonbot.github.io/prosemirror-lossless-markdown/guide/recipes) · [API overview](https://lyonbot.github.io/prosemirror-lossless-markdown/reference/api) · [annotations use case](https://lyonbot.github.io/prosemirror-lossless-markdown/use-cases/annotations)
