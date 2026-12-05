# GitHub Flavored Markdown

<<< @/../examples/gfm.ts#setup

`gfm()` returns a list of extensions. Pass it whole, or pick features. Sources: [`gfm/`](https://github.com/lyonbot/prosemirror-lossless-markdown/tree/main/packages/prosemirror/src/gfm).

| Extension | Adds | Notes |
|---|---|---|
| `gfmTable()` | `table` › `table_row` › `table_header` / `table_cell` | Names, `tableRole` and the `colspan` / `rowspan` / `colwidth` attrs follow [prosemirror-tables](https://github.com/ProseMirror/prosemirror-tables), so its commands work. Column alignment is the cell attr `align`. Includes `htmlBreaks()`. |
| `gfmTaskListItem()` | `checked` attr on `list_item` | `null` for a plain item, `true` / `false` for a task. |
| `gfmStrikethrough()` | `strikethrough` mark | `~a~` and `~~a~~`. |
| `gfmAutolinkLiteral()` | `link` marks for `www.x.com`, `https://…`, `a@b.co` | Printed back as bare text while the URL still matches the text. Plain text that would turn into a link gets an escape. |
| `gfmFootnote()` | `footnote_reference` (inline atom), `footnote_definition` (block) | `[^1]` and `[^1]: …`. |
| `htmlBreaks()` | Inline `<br>` as `hard_break` | Keeps the spelling (`<br/>`, `<BR>`) as a style hint. It is the only line break a table cell can hold. |

## Task lists: one byte per toggle

<<< @/../examples/gfm.ts#task

The `[ ]` marker is syntax that sits between the list marker and the content, so changing `checked` patches one character. To render a clickable checkbox, use a node view on `list_item`. The [site demos](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/apps/site/docs/.vitepress/theme/demo/editor.ts) and the [playground](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/apps/playground/src/views/task-item-view.ts) both have one.

## Lists: Enter and Tab

`baseKeymap` alone makes Enter add a paragraph inside the item. Bind the `prosemirror-schema-list` commands to `md.schema.nodes.list_item`:

<<< @/../examples/gfm.ts#list-keys

Plain `splitListItem` copies the item's attrs, so Enter after `- [x] ship` would start another ticked item. Structural list edits (the list turning loose, sinking an item) may reprint neighbouring items canonically; the result stays faithful.

## Tables: cell by cell

<<< @/../examples/gfm.ts#cell

Tables are patched cell by cell, so hand-aligned or misaligned pipes in other rows stay as they are. Each cell is a text block with its own source map.

For editing (Tab between cells, adding rows and columns), install `prosemirror-tables`. The playground's setup, including alignment inheritance for new cells, is in [`table-editing.ts`](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/apps/playground/src/table-editing.ts).

::: warning What a GFM table cannot express
Cell spans, a missing header row, and a cell whose alignment differs from its column all serialise with `faithful: false`. The `tableHeader` rule of `markdownConstraints` repairs a deleted header row.
:::
