import { codeBlockNode, createMarkdown, gfm, htmlBlockNode, htmlInlineMark, htmlInlineNode, type Markdown, markdownConstraints } from '@lyonbot/prosemirror-lossless-markdown'
import type { Plugin } from 'prosemirror-state'
import type { NodeViewConstructor } from 'prosemirror-view'
import { tableEditingPlugins } from './table-editing.ts'
import { customBlockView } from './views/custom-block-view.ts'
import { htmlInlineView } from './views/html-inline-view.ts'
import { badgeMarkDOM, htmlMarkEditor } from './views/html-mark-editor.ts'
import { mermaidView } from './views/mermaid-view.ts'
import { taskItemView } from './views/task-item-view.ts'

/**
 * Extension points of the playground. The `markdown` instance is the single
 * configuration used by parsing, serialising, the WYSIWYG schema and caret
 * mapping; `nodeViews` and `plugins` are passed to the WYSIWYG pane unchanged.
 */
export interface PlaygroundOptions {
  /** The configured Markdown ⇄ ProseMirror instance; every conversion goes through it. */
  markdown: Markdown
  /** Node views keyed by node type name; override the built-in chips of `node-views.ts`. */
  nodeViews: Record<string, NodeViewConstructor>
  /** Extra ProseMirror plugins, placed before the built-in key bindings so they take precedence. */
  plugins: Plugin[]
  /** Keeps the edited document expressible in Markdown; the toolbar's "Constraints" toggle installs and removes it. */
  constraints: Plugin
}

const markdown = createMarkdown({
  extensions: [
    gfm(),
    codeBlockNode({ name: 'mermaid', lang: 'mermaid' }),
    htmlBlockNode({ name: 'custom_block', tag: 'some-custom-block' }),
    htmlInlineNode({ name: 'mention', tag: 'x-mention' }),
    htmlInlineMark({ name: 'badge', tag: 'x-badge', spec: { toDOM: badgeMarkDOM } }),
  ],
})

export const playgroundOptions: PlaygroundOptions = {
  markdown,
  nodeViews: { mermaid: mermaidView, custom_block: customBlockView, mention: htmlInlineView('mention'), list_item: taskItemView },
  plugins: [...tableEditingPlugins(), htmlMarkEditor('badge')],
  constraints: markdownConstraints(markdown),
}
