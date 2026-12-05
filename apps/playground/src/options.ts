import { codeBlockNode, createMarkdown, gfm, htmlBlockNode, htmlInlineNode, type Markdown, markdownConstraints } from '@lyonbot/prosemirror-lossless-markdown'
import type { Plugin } from 'prosemirror-state'
import type { NodeViewConstructor } from 'prosemirror-view'
import { tableEditingPlugins } from './table-editing.ts'
import { customBlockView } from './views/custom-block-view.ts'
import { htmlInlineView } from './views/html-inline-view.ts'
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
    htmlInlineNode({ name: 'badge', tag: 'x-badge' }),
  ],
})

export const playgroundOptions: PlaygroundOptions = {
  markdown,
  nodeViews: { mermaid: mermaidView, custom_block: customBlockView, mention: htmlInlineView('mention'), badge: htmlInlineView('badge'), list_item: taskItemView },
  plugins: tableEditingPlugins(),
  constraints: markdownConstraints(markdown),
}
