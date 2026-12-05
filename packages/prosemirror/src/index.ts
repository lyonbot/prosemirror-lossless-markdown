import type { Node } from 'prosemirror-model'
import { createMarkdown } from './create-markdown.ts'
import type { Bound } from './from-markdown.ts'
import type { ToMarkdownResult } from './to-markdown.ts'

export { type Markdown, type MarkdownOptions, createMarkdown } from './create-markdown.ts'
export type {
  BlockConverter,
  ContainerPatching,
  Extensions,
  InlineConverter,
  MarkdownExtension,
  MdastExtension,
  MicromarkExtension,
  NodePatching,
  PatchEnv,
  TextblockPatchOptions,
  TextEscaper,
} from './extension.ts'
export type { Converted } from './blocks.ts'
export type { ConvertContext } from './context.ts'
export type { InlineState } from './segments.ts'
export type { Edit } from './patch-inline.ts'
export { styleAttrs } from './schema.ts'
export { semanticEq } from './semantic-eq.ts'
export { type CodeBlockNodeOptions, codeBlockNode } from './helpers/code-block-node.ts'
export { type HtmlBlockNodeOptions, htmlBlockNode, htmlTagAttributes } from './helpers/html-block-node.ts'
export { type HtmlInlineNodeOptions, htmlInlineNode } from './helpers/html-inline-node.ts'
export { type HtmlInlineMarkOptions, htmlInlineMark } from './helpers/html-inline-mark.ts'
export { gfm, gfmAutolinkLiteral, gfmFootnote, gfmStrikethrough, gfmTable, gfmTaskListItem, htmlBreaks } from './gfm/index.ts'
export type { Bound } from './from-markdown.ts'
export { type MarkdownConstraintsOptions, markdownConstraints, skipConstraintsMeta } from './constraints.ts'
export { type BoundCache, type BoundCacheOptions, createBoundCache } from './bound-cache.ts'
export type { BlockSource, Diagnostic, InlineMap, InlineSegment, MarkSpan, SourceRange, UnitKind } from './source-tree.ts'
export { type Bias, type SourceMap, createSourceMap } from './source-map.ts'
export type { Escalation, ToMarkdownResult } from './to-markdown.ts'
export { type BlockEnv, type BlockPrinter, type InlinePrinter, type MarkPrinter, MissingPrinterError, type PrintContext, type Printers } from './print-context.ts'

/** The plain CommonMark configuration behind {@link schema}, {@link fromMarkdown} and {@link toMarkdown}. */
export const commonmarkMarkdown = createMarkdown()

/** CommonMark schema. Inline content of paragraphs and headings may hold any inline node and mark. */
export const schema = commonmarkMarkdown.schema

/** `fromMarkdown` of the plain CommonMark configuration; see {@link createMarkdown}. */
export function fromMarkdown(source: string): Bound {
  return commonmarkMarkdown.fromMarkdown(source)
}

/** `toMarkdown` of the plain CommonMark configuration; `doc` must use {@link schema}. See {@link createMarkdown}. */
export function toMarkdown(doc: Node, base?: Bound): ToMarkdownResult {
  return commonmarkMarkdown.toMarkdown(doc, base)
}
