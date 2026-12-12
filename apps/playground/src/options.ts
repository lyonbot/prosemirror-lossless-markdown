import { createMarkdown, type Markdown } from 'prosemirror-lossless-markdown'
import { markBoundary, markdownConstraints } from 'prosemirror-lossless-markdown/editor'
import { frontmatter, jsonFrontmatter } from 'prosemirror-lossless-markdown/frontmatter'
import { gfm } from 'prosemirror-lossless-markdown/gfm'
import { atomComponent, blockComponent, customElements, markComponent } from 'prosemirror-lossless-markdown/components'
import { codeBlockNode } from 'prosemirror-lossless-markdown/helpers'
import type { Plugin } from 'prosemirror-state'
import type { NodeViewConstructor } from 'prosemirror-view'
import { tableEditingPlugins } from './table-editing.ts'
import { componentAttrEditor } from './views/component-attr-editor.ts'
import { frontmatterView } from './views/frontmatter-view.ts'
import { customBlockView } from './views/custom-block-view.ts'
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

/** `<x-badge tone="green">stable</x-badge>`: editable text, coloured by `tone`. */
const badge = markComponent({
  name: 'badge',
  match: 'x-badge',
  attrs: { tone: 'gray' },
  render: ({ tone }) => ({ class: 'inline-badge-mark', 'data-tone': tone }),
})

/** `<x-mention name="ada" />` or `<x-mention id="u2">grace</x-mention>`: an atom chip. */
const mention = atomComponent({
  name: 'mention',
  match: 'x-mention',
  attrs: { name: '', id: '' },
  render: ({ name, id }, { text }) => ['span', { class: 'inline-chip inline-mention' }, `@${name || text || id || '?'}`],
})

/** `<some-custom-block title="…">` HTML blocks: a card (node view `customBlockView`). */
const customBlock = blockComponent({ name: 'custom_block', match: 'some-custom-block', attrs: { title: '', id: '' } })

const markdown = createMarkdown({
  extensions: [
    gfm(),
    // `---` YAML, `+++` TOML, `;;;` JSON at the very start of the document.
    frontmatter({ formats: ['yaml', 'toml', jsonFrontmatter] }),
    codeBlockNode({ name: 'mermaid', lang: 'mermaid' }),
    customBlock,
    mention,
    badge,
    // Unregistered `<x-…>` elements: generic mark / empty chip / atom / block by shape.
    customElements(),
  ],
})

export const playgroundOptions: PlaygroundOptions = {
  markdown,
  nodeViews: { frontmatter: frontmatterView(['yaml', 'toml', 'json']), mermaid: mermaidView, custom_block: customBlockView, list_item: taskItemView },
  // Component marks get a caret side by default; links are listed explicitly.
  plugins: [...tableEditingPlugins(), markBoundary({ marks: (t) => t.spec.markBoundary === true || t.name === 'link' }), componentAttrEditor()],
  constraints: markdownConstraints(markdown),
}
