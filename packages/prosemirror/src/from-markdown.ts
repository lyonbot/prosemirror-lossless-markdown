import { fromEvents, tokenize } from '@lyonbot/markdown-cst'
import type { Node } from 'prosemirror-model'
import { convertContainerContent } from './blocks.ts'
import type { Config } from './config.ts'
import { createContext } from './context.ts'
import type { BlockSource, Diagnostic } from './source-tree.ts'
import { compiler } from './vendor/mdast-compiler.ts'

/**
 * A document bound to the Markdown source it was parsed from.
 *
 * - `doc` is a valid document of the configuration's schema (`doc.check()` passes).
 * - `tree` mirrors `doc`: see {@link BlockSource}. Its root spans the whole source.
 * - `source` is the input, unmodified (BOM, CRLF, tabs, trailing whitespace kept).
 * - `diagnostics` lists constructs converted approximately; empty for
 *   input every construct of which has an exact converter.
 */
export interface Bound {
  doc: Node
  source: string
  tree: BlockSource
  diagnostics: Diagnostic[]
}

/**
 * Parse Markdown into a ProseMirror document plus the source mapping needed to
 * patch the source later. Never throws on any input string: mdast node types
 * no converter accepts become raw `html_block` / `html_inline` atoms holding
 * their exact source, reported in `diagnostics`.
 */
export function parseMarkdown(source: string, config: Config): Bound {
  const { schema } = config
  // One micromark pass feeds both trees. The CST is built first: the mdast
  // compiler splices list items into the event list and retypes line endings.
  const events = tokenize(source, { extensions: config.micromark })
  const cst = fromEvents(source, events)
  const mdast = compiler({ mdastExtensions: config.mdast })(events)
  const ctx = createContext(source, schema, cst, mdast, config)
  const children = convertContainerContent(mdast.children, ctx, 0)
  const doc = schema.nodes.doc!.create(null, children.map((c) => c.node))
  const tree: BlockSource = { from: 0, to: source.length, contentFrom: 0, contentTo: source.length, children: children.map((c) => c.source), inline: null }
  return { doc, source, tree, diagnostics: ctx.diagnostics }
}
