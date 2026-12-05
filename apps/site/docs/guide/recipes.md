# Recipes

Short answers to common tasks. Code from [`examples/recipes.ts`](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/apps/site/examples/recipes.ts) unless noted, tested in `apps/site/test/examples.test.ts`.

## Save only when something changed

<<< @/../examples/recipes.ts#save-if-changed

`edits` is `[]` when nothing was rewritten. A document that is the same object as `base.doc` returns immediately, without parsing. Compare `res.markdown !== base.source` if you need strict byte equality: a rewrite can, in principle, produce the same text.

## Apply edits to a text buffer

`edits` are sorted, non-overlapping `{ from, to, text }` replacements with offsets into the base source, the same coordinates CodeMirror's `changes` and most text-buffer APIs use.

<<< @/../examples/recipes.ts#apply-edits

`changesFor` exists because of the [bound cache](./editor#undo-restores-bytes). After an undo, the cache patches the older source that the document was bound to, so its `edits` do not apply to what your buffer holds now. The playground does the same check ([`source-edits.ts`](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/apps/playground/src/source-edits.ts)) and falls back to a minimal text diff.

## Keep a Markdown file and a WYSIWYG editor in sync

The playground's loop, reduced:

| Event | Action |
|---|---|
| File or source pane changed | Debounce, then `bound = md.fromMarkdown(text)`, `cache.clear()`, `cache.remember(bound)`, replace the editor doc with `skipConstraintsMeta` and `addToHistory: false`. For an undoable reload use `replaceFromSource` and skip `clear()` ([why](./editor#reloading-edited-source)). |
| Editor changed | Debounce, then `res = cache.toMarkdown(doc)` and write `changesFor(buffer, res)` to the buffer. Set `bound = res.bound`. |
| Focus moves to the other side | Flush the pending conversion first, so neither side discards the other's edit. |
| Caret moved | If `buffer === bound.source` and the doc equals `bound.doc`, mirror the caret through the [source map](./source-positions). |

Code: [Editor integration](./editor#mounting-an-editorview), [CodeMirror sync](./source-positions#caret-sync-with-a-code-editor), and the playground's [`main.ts`](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/apps/playground/src/main.ts).

## Detect unfaithful output

<<< @/../examples/recipes.ts#unfaithful

For example, a paragraph ending in a hard break has no Markdown spelling: `toMarkdown` writes `Hello\` and reports `faithful: false`, and `res.bound.doc` holds the text `Hello\`. The `markdownConstraints` plugin removes such breaks once the caret leaves the paragraph.

## Handle unknown HTML

<<< @/../examples/recipes.ts#raw-html

- Raw atoms are never rewritten unless you change their `value`, so arbitrary HTML is safe to load and save.
- To make a tag a first-class node, declare it as a [component](./custom-nodes); `customElements()` gives every unregistered `<x-…>` tag a generic shape.
- To show them in the editor, give `html_block` / `html_inline` [node views](./node-views#raw-html-and-other-atoms). Never inject `value` as HTML without sanitising it.
- `bound.diagnostics` lists mdast nodes that no converter accepted (`unknownNode`) and text kept opaque (`opaqueText`). Both kinds keep their exact source.

## Compare documents by meaning

`md.semanticEq(a, b)` ignores style hints and empty paragraphs. Use it to answer "did the user change anything that matters?" independently of the source. ([`semantic-eq.ts`](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/packages/prosemirror/src/semantic-eq.ts))

## Store documents as JSON

`doc.toJSON()` keeps style hints, so a new document printed from it (no `base`) keeps the heading, list and emphasis style. To restore exact bytes, keep the source too and serialise against `md.fromMarkdown(source)`. As [Getting started](./getting-started#_3-serialise-without-edits) shows, a restored but unedited document gives back the source with no edits.

## Framework integration

See [Editor integration → Frameworks](./editor#frameworks).
