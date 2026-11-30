import { parse } from '@lyonbot/markdown-cst'
import type { Root } from 'mdast'
import { type Extension as MdastExtension, type Options as MdastOptions, fromMarkdown as parseMdast } from 'mdast-util-from-markdown'
import type { Node, Schema } from 'prosemirror-model'
import { blockHandlers, convertContainerContent } from './blocks.ts'
import { createContext } from './context.ts'
import { inlineHandlers } from './inline.ts'
import { schema as defaultSchema } from './schema.ts'
import type { BlockSource, Diagnostic } from './source-tree.ts'

/**
 * A document bound to the Markdown source it was parsed from.
 *
 * - `doc` is a valid document of the schema used (`doc.check()` passes).
 * - `tree` mirrors `doc`: see {@link BlockSource}. Its root spans the whole source.
 * - `source` is the input, unmodified (BOM, CRLF, tabs, trailing whitespace kept).
 * - `diagnostics` lists constructs converted approximately; empty for
 *   CommonMark input handled exactly.
 */
export interface Bound {
  doc: Node
  source: string
  tree: BlockSource
  diagnostics: Diagnostic[]
}

/** Options of {@link fromMarkdown}. Omitted options mean CommonMark with the default schema. */
export interface FromMarkdownOptions {
  /** Schema to build with. Must contain the node and mark types of the default {@link defaultSchema schema}. */
  schema?: Schema
  /** micromark syntax extensions, applied to both the CST and the mdast parse. */
  extensions?: NonNullable<MdastOptions['extensions']>
  /** mdast-util-from-markdown extensions turning extension tokens into mdast nodes. */
  mdastExtensions?: MdastExtension[]
}

/**
 * Parse Markdown into a ProseMirror document plus the source mapping needed to
 * patch the source later. Never throws on any input string: mdast node types
 * without a converter become raw `html_block` / `html_inline` atoms holding
 * their exact source, reported in `diagnostics`.
 */
export function fromMarkdown(source: string, options: FromMarkdownOptions = {}): Bound {
  const schema = options.schema ?? defaultSchema
  const extensions = options.extensions ?? []
  const cst = parse(source, { extensions })
  const mdast: Root = parseMdast(source, { extensions, mdastExtensions: options.mdastExtensions ?? [] })
  const ctx = createContext(source, schema, cst, mdast, { blockHandlers, inlineHandlers })
  const children = convertContainerContent(mdast.children, ctx, 0)
  const doc = schema.nodes.doc!.create(null, children.map((c) => c.node))
  const tree: BlockSource = { from: 0, to: source.length, contentFrom: 0, contentTo: source.length, children: children.map((c) => c.source), inline: null }
  return { doc, source, tree, diagnostics: ctx.diagnostics }
}
