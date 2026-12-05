---
aside: false
---

# Use cases

Each page has a live demo, the reasons to build it, and the code behind it. The demos have two panes: the **Markdown source** on the left and the **ProseMirror** editor on the right. You can edit either one, and the other follows.

| Case | What it shows |
|---|---|
| [Comments and annotations](./annotations) | Ranges stay anchored through edits on both sides. They are saved as source offsets in a JSON sidecar and restored on reload. |
| [Lint diagnostics](./lint) | Rules run on the Markdown text. Their results are underlined in the editor, and quick fixes produce minimal `edits`. |
| [Outline](./outline) | A live table of contents with source line numbers. Click a heading to jump to it in both panes. |
| [Change review](./review) | Everything changed since load, highlighted in both panes. Revert one change or accept them all. |

## Shared building blocks

All four demos use the same two pieces, both framework-free. The example is tested in [`test/use-cases.test.ts`](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/apps/site/test/use-cases.test.ts), the library in `packages/prosemirror/test`.

- **[`markdown-state.ts`](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/apps/site/examples/use-cases/markdown-state.ts)**: a plugin that keeps the document's Markdown in the editor state. Each document change is serialised through a [bound cache](../guide/editor#undo-restores-bytes), so plugins placed after it can read `bound` (source + source tree) in their own `apply`. `loadSource` swaps in a parse of new source text through `replaceFromSource`. It stays an example rather than a library export because it serialises on every transaction (see the tip below).
- **Library helpers**: `./annotations` (anchors plugin, save and restore), `./source-map` (document ⇄ source ranges, offsets through `Edit`s, `diffText`) and `replaceFromSource` in `./editor` (load edited source in one undoable step). See [API: annotations](../reference/api#annotations).

<<< @/../examples/use-cases/markdown-state.ts#state

| Event | What happens |
|---|---|
| You type in the editor | `markdownSource` serialises the document. `bound.source` gets the new text, and the source pane receives it as a minimal text change, so its caret stays put. |
| You type in the source pane | `loadSource` re-parses the text and replaces the document in one undoable step. The caret keeps its place in the source. The anchors plugin re-anchors through the text change. |
| A plugin needs positions | It reads `markdownKey.getState(state).bound` and calls `createSourceMap(bound)` (see [Source positions](../guide/source-positions)). |

::: tip Large documents
These demos serialise on every keystroke to keep the code short. In a real editor, debounce `toMarkdown` as described in [Editor integration](../guide/editor#mounting-an-editorview). Re-anchor annotations at the same moment.
:::
