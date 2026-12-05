---
aside: false
---

# Outline

**Line numbers and `README.md#L42` links point into the file, so a WYSIWYG editor has to <mark>know which source line each heading sits on</mark>.** This one does: the outline and click-to-jump work in both panes.

**Use it for:** a document outline sidebar, "jump to section", breadcrumbs, or anchor links that show the source line (`README.md#L42`).

<ClientOnly>
  <OutlineDemo />
</ClientOnly>

**Try this:** add a heading in either pane, turn a paragraph into `### Something` in the source, or move the caret around the editor. The outline, the line numbers and the highlighted source line all follow.

## Headings from the source tree

`bound.tree` has the same shape as the document: child `i` of a node has source `children[i]`. Walking both together gives each heading's source range directly, without searching. A setext heading spans two lines.

<<< @/../examples/use-cases/outline.ts#outline

- The outline is recomputed only when `markdownSource` produces a new bound. Moving the caret only reruns `headingAt`.
- Headings inside containers (block quotes, list items) are found too.

Code: [`outline.ts`](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/apps/site/examples/use-cases/outline.ts). Demo wiring: [`outline-demo.ts`](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/apps/site/docs/.vitepress/theme/demo/outline-demo.ts).
