import type { FromMarkdownOptions } from '@lyonbot/prosemirror-lossless-markdown'
import type { NodeViewConstructor } from 'prosemirror-view'
import type { Plugin } from 'prosemirror-state'

/**
 * Extension points of the playground. Everything here is passed through
 * unchanged: `fromMarkdown` receives {@link PlaygroundOptions.fromMarkdown}, the
 * WYSIWYG pane receives `nodeViews` and `plugins`. Registering table editing, a
 * `mermaid` code-block view or a custom atom means editing only this object.
 */
export interface PlaygroundOptions {
  /** Options for every `fromMarkdown` call (extensions, mdast extensions, schema). */
  fromMarkdown: FromMarkdownOptions
  /** Node views keyed by node type name; override the built-in chips of `node-views.ts`. */
  nodeViews: Record<string, NodeViewConstructor>
  /** Extra ProseMirror plugins, appended after the built-in ones. */
  plugins: Plugin[]
}

export const playgroundOptions: PlaygroundOptions = {
  fromMarkdown: {},
  nodeViews: {},
  plugins: [],
}
