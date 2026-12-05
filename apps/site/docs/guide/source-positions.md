# Source positions

Every `Bound` knows where each document character came from. `md.createSourceMap(bound)` (or `createSourceMap` from `…/source-map`) turns that into two functions:

- `toOffset(pos, bias?)`: ProseMirror position → UTF-16 offset in `bound.source`.
- `fromOffset(offset, bias?)`: source offset → ProseMirror position.

Inputs out of range are clamped. Building the map is cheap: it walks `bound.tree` on each query. Contract and edge cases: [`source-map.ts`](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/packages/prosemirror/src/source-map.ts).

## Offsets, lines and columns

<<< @/../examples/source-positions.ts#map

`LineIndex` from [`@lyonbot/markdown-cst`](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/packages/cst/src/line-index.ts) converts offsets to 1-based line and column and back. `\n`, `\r\n` and a lone `\r` each count as one line ending.

## Bias

Where syntax lies between two characters, one document position has two candidate offsets:

<<< @/../examples/source-positions.ts#bias

- **`-1`** (default): the end of the earlier unit, before the syntax.
- **`1`**: the start of the later unit, after the syntax.

Going the other way, an offset inside an atomic unit (an escape like `\*`, an entity like `&amp;`, an atom) maps to the position before (`-1`) or after (`1`) it. An offset inside syntax maps to the single position at that syntax.

Inside text, `fromOffset(toOffset(p, b), b') === p` for any biases. The one exception is a position strictly inside a unit that produces several characters, such as a reference that decodes to a surrogate pair.

## Caret sync with a code editor

The playground draws the WYSIWYG caret in its CodeMirror pane and the CodeMirror caret in ProseMirror. `docRangeToSource` and `sourceRangeToDoc` from `@lyonbot/prosemirror-lossless-markdown/source-map` do the conversion. A caret maps with the default bias. A range maps tightly, so selecting `**bold**` in the source selects the word `bold`:

<<< @/../examples/source-positions.ts#caret

Rules that keep it correct:

- **Only map while both sides agree.** The map describes `bound.doc` and `bound.source`. While an edit is waiting to be serialised or re-parsed, hide the secondary caret, as the playground does with its `inSync` check in [`main.ts`](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/apps/playground/src/main.ts).
- **Rebuild after every write-back.** Use `res.bound` from the last `toMarkdown` (faithful results are bound to your document) or the last `fromMarkdown`. Memoise the map per bound.
- An equal document (`bound.doc.eq(view.state.doc)`) maps the same way as the identical one.

A CodeMirror version, together with writing `edits` into the pane:

<<< @/../examples/codemirror-sync.ts#sync

## Other uses

- Jump from a linter or spell-check result (`line:column`) to the editor: `lines.offsetAt` → `map.fromOffset`.
- Show "line 12, col 4" for the editor caret: `map.toOffset` → `lines.positionAt`.
- `bound.tree` itself ([`source-tree.ts`](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/packages/prosemirror/src/source-tree.ts)) gives the source range of every block, for example to highlight the source of the block under the caret.
