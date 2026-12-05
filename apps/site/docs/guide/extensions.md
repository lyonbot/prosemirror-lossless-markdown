# Writing an extension

The helpers cover common cases. For anything else, write a `MarkdownExtension`: plain data that bundles everything one feature needs in both directions. CommonMark itself is the built-in first extension ([`commonmark.ts`](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/packages/prosemirror/src/commonmark.ts)), and GFM is a list of them ([`gfm/`](https://github.com/lyonbot/prosemirror-lossless-markdown/tree/main/packages/prosemirror/src/gfm)).

Field-by-field contracts live in the JSDoc of [`extension.ts`](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/packages/prosemirror/src/extension.ts). This page is the map.

## Example: a `<!-- toc -->` marker

<<< @/../examples/raw-extension.ts#extension

<<< @/../examples/raw-extension.ts#use

## The fields

| Field | Stage | Purpose |
|---|---|---|
| `name` | all | Unique. A later extension with a name already seen is ignored. |
| `nodes`, `marks` | schema | Specs to add. Mark order is nesting rank: earlier marks print outside later ones. List style-hint attrs in `styleAttrs`, each with a default. |
| `updateNodes` | schema | Transform existing specs, for example add an attr to `list_item` (as GFM task lists do). |
| `micromark`, `mdast` | parse | Syntax and mdast extensions (`micromark-extension-*`, `mdast-util-*`) for new syntax. |
| `blocks` | parse | mdast flow node type → `BlockConverter`. Return `Converted[]` (node plus `BlockSource`), or `undefined` to decline. |
| `inlines` | parse | mdast phrasing node type → `InlineConverter`. Return `true` when handled. |
| `printers` | serialise | Node or mark type name → printer. Block printers return lines, inline printers a string, mark printers `open` / `close`. Return `undefined` (or `accepts: false` for marks) to decline. |
| `patching` | serialise | Node type name → `NodePatching`: `container` (children patched one by one), `patchAttrs`, or a custom `patch`. Without an entry, a changed non-text block is reprinted whole. |
| `textEscapes` | serialise | Characters to backslash-escape in text so it is not read as your syntax. |

## Precedence

Precedence follows list order and is deterministic. Nested lists are flattened.

- **Converters and printers:** for the same key, the **last** extension is asked first. Declining passes to the previous one, with CommonMark last. Converters then fall back to raw HTML atoms, printers to `MissingPrinterError`.
- **Schema:** `nodes` and `marks` are added in order (a known name is replaced in place), then `updateNodes` run in order.
- **`patching`:** later entries replace earlier fields per node type.
- **`micromark`, `mdast`, `textEscapes`:** all apply.

Because of declining, you can claim a **subset** of an existing construct, such as only `html` nodes that are a TOC comment, and leave the rest to CommonMark. That is how all four helpers work.

## The source contract

A converter must say where its node came from: a `BlockSource` with `from`, `to`, `contentFrom`, `contentTo`, `children` and `inline`. The invariants are in [`source-tree.ts`](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/packages/prosemirror/src/source-tree.ts). For an **atom**, use the node's full range for all four offsets with no children, as above. That gives you byte-identical round trips and a whole-node reprint on change, with no extra work.

Text blocks with inline content and containers need segment maps and patching rules. Read the GFM extensions before attempting one: [`table-convert.ts`](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/packages/prosemirror/src/gfm/table-convert.ts), [`task-list-item.ts`](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/packages/prosemirror/src/gfm/task-list-item.ts), [`strikethrough.ts`](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/packages/prosemirror/src/gfm/strikethrough.ts).

::: warning Public API vs internals
`codeBlockNode` and `htmlBlockNode` use only the public API, so they are good templates. `htmlInlineNode` and `htmlInlineMark` also use conversion internals (`rangeOf`, `pushSegment`, `convertInlineChildren`, `finishMark`) that are not exported.
:::

## Verified for free

Whatever your printer writes is parsed again and compared with the document, just like built-in output. A printer that produces text which does not parse back gets escalated, and in the worst case reported as `faithful: false`. It cannot silently corrupt the file. The library's own property suites ([`test/suites/`](https://github.com/lyonbot/prosemirror-lossless-markdown/tree/main/packages/prosemirror/test/suites)) are parameterised by a configured instance: a model for testing your configuration the same way.
