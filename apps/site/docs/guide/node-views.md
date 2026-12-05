# Node views

The declarations in [Custom nodes](./custom-nodes) define what a node **is**. How it looks in the editor is a component's `render` option (enough for chips and badges), or ordinary ProseMirror: a `toDOM` in the spec, or a [node view](https://prosemirror.net/docs/ref/#view.NodeView) passed to `EditorView`, keyed by the component's `name`. Nothing here is specific to this library, except one rule:

> **Change the document only through transactions.** For a component attribute, run `setComponentAttrs({ tone: 'red' })`; for other attrs (`code`), `tr.setNodeAttribute(pos, name, value)`. `toMarkdown` writes only the bytes that changed. Everything else keeps its bytes.

```ts
new EditorView(parent, {
  state,
  nodeViews: {
    mermaid: diagramView((code) => renderMermaid(code)),
    callout: calloutView,
    mention: mentionView,
  },
})
```

The examples below are type-checked in [`examples/node-views.ts`](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/apps/site/examples/node-views.ts). Fuller versions, and a generic attribute bar for every component (`views/component-attr-editor.ts`), are in the playground's [`views/`](https://github.com/lyonbot/prosemirror-lossless-markdown/tree/main/apps/playground/src/views).

## Diagram (`codeBlockNode`)

<<< @/../examples/node-views.ts#mermaid

- `contentEditable = false` and `ignoreMutation: () => true`: ProseMirror leaves the atom's DOM alone.
- `stopEvent` lets the textarea receive keys instead of the editor.
- `update` re-renders only when `code` changed, and drops stale async results.

## Callout card (`blockComponent`)

<<< @/../examples/node-views.ts#callout

::: danger Do not inject the raw HTML
`html` comes from the document, which may be untrusted. Read attributes with `componentAttrs` (or `htmlTagAttributes`) and text with an inert `DOMParser` as above, or sanitise before using `innerHTML`. A `render` option's `text` is already plain text.
:::

## Mention chip (`atomComponent`)

<<< @/../examples/node-views.ts#mention

## Badge (`markComponent`)

Marks render through `render` (or `toDOM` in `spec`, or a mark view). The content stays editable:

<<< @/../examples/node-views.ts#badge

The root element always gets `data-component`, `data-tag` and `data-open`. An empty element (`badge_empty` node) is drawn with the same output, its content hole removed, so style `:empty` to keep it visible (e.g. a dashed outline with a minimum width).

To edit attributes, run `setComponentAttrs` with the caret in the badge (or an entered empty chip). The playground shows a bar for this under any component at the selection ([`component-attr-editor.ts`](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/apps/playground/src/views/component-attr-editor.ts)).

## Task item checkbox

A `list_item` with GFM's `checked` attr needs a view with a `contentDOM` (the item holds editable blocks) plus a checkbox that dispatches `setNodeAttribute(pos, 'checked', box.checked)`. See [`task-item-view.ts`](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/apps/playground/src/views/task-item-view.ts).

## Raw HTML and other atoms

HTML that no component claims (and, with `customElements()`, that is not a custom element) becomes `html_block` / `html_inline` with a `value` attr. Link reference definitions are `definition` atoms. Their default `toDOM` is minimal: give them node views if users should see them, for example a muted chip showing the raw HTML. The playground's defaults are in [`node-views.ts`](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/apps/playground/src/node-views.ts).
