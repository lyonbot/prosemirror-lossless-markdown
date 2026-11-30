import type { Nodes } from 'mdast'
import type { Extension as MdastExtension, Options as MdastOptions } from 'mdast-util-from-markdown'
import type { Mark, MarkSpec, Node, NodeSpec } from 'prosemirror-model'
import type { Converted } from './blocks.ts'
import type { ConvertContext } from './context.ts'
import type { Edit } from './patch-inline.ts'
import type { BlockPrinter, InlinePrinter, MarkPrinter, PrintContext } from './print-context.ts'
import type { InlineState } from './segments.ts'
import type { BlockSource } from './source-tree.ts'

/** A micromark syntax extension (tokenizer constructs), as `micromark-extension-*` packages export. */
export type MicromarkExtension = NonNullable<MdastOptions['extensions']>[number]

export type { MdastExtension }

/**
 * Converts one mdast flow node into blocks. Returning `undefined` declines:
 * the next converter registered for the mdast type is tried (see
 * {@link MarkdownExtension} for the order), and when all decline the node
 * becomes a raw `html_block` atom holding its exact source.
 *
 * Every returned block must come with a {@link BlockSource} satisfying the
 * SourceTree invariants of `source-tree.ts`.
 */
export type BlockConverter = (node: Nodes, ctx: ConvertContext) => Converted[] | undefined

/**
 * Converts one mdast phrasing node into inline content of `state`. Returns
 * `true` when it converted the node; anything else declines (then it must not
 * have touched `state`), and the next converter for the type is tried, ending
 * at a raw `html_inline` atom. A converter that handles the node must leave
 * `state.cursor` at or before the node's end and cover what it consumed with
 * segments.
 */
export type InlineConverter = (node: Nodes, ctx: ConvertContext, state: InlineState, marks: readonly Mark[]) => boolean | void

/**
 * Chooses escapes in inline text so it is not read as syntax of an extension
 * (e.g. `~` for strikethrough). Returns indices into `text` of ASCII
 * punctuation characters to prefix with a backslash. `before` / `after` are
 * the characters around `text` (`''` at a line edge); `inLink` tells whether
 * `text` is link text; `strict` is set when a minimal escape did not reparse
 * and every possibly-significant character should be escaped.
 */
export type TextEscaper = (text: string, around: { before: string; after: string; inLink: boolean; strict: boolean }) => Iterable<number>

/** How the patcher treats the block children of a container node type. */
export interface ContainerPatching {
  /**
   * What new lines inside the container start with, given the prefix of new
   * lines around it (`> ` for a blockquote, item indentation for a list item).
   * `src` is the container's source in the base document.
   */
  prefix(node: Node, src: BlockSource, source: string, outer: string): string
  /** Whether children are separated without blank lines; default `false`. */
  tight?(node: Node, outerTight: boolean): boolean
  /** Most blank lines the container's content may start with (places for leading empty paragraphs); default 0. */
  leadingBlankLines?: number
}

/** Options for patching a text block from a custom {@link NodePatching.patch}. */
export interface TextblockPatchOptions {
  /** Print context for new inline content (e.g. with printers replaced for this text block). */
  ctx?: PrintContext
  /** Inline print options for new content. `blockSyntax: false`: line starts cannot be read as block syntax (table cells), so need no escapes for it. */
  inline?: { blockSyntax?: boolean }
  /** Applied to every printed run; `start` / `end` tell whether it touches the content edges. */
  finish?: (printed: string, at: { start: boolean; end: boolean }) => string
  /** Prints the whole content when the text block must be reprinted (escalation `textblock`). */
  printWhole?: (node: Node) => string
}

/** Where a custom patcher runs. */
export interface PatchEnv {
  source: string
  /** Line ending of new lines. */
  eol: string
  /** What new lines inside the node start with (container prefixes). */
  prefix: string
  ctx: PrintContext
  /** `inline`: patch as finely as possible; `textblock`: changed text blocks must be reprinted whole. */
  level: 'inline' | 'textblock'
  /**
   * Edits turning the content of text block `old` (source `src`) into that of
   * `next` (attrs are not written), at the current level; `null` when it has
   * no content source.
   */
  patchTextblock(old: Node, src: BlockSource, next: Node, options?: TextblockPatchOptions): Edit[] | null
}

/**
 * How the patcher may change the source of a node type in place instead of
 * reprinting it. Without an entry, a changed non-text block is reprinted
 * whole (text blocks are always patched span by span).
 */
export interface NodePatching {
  /** Children may be patched one by one. */
  container?: ContainerPatching
  /**
   * Edits for an attribute change of a container whose children are then
   * patched as usual (e.g. toggling a task checkbox); `null` reprints the node.
   * Called only when attrs differ.
   */
  patchAttrs?(old: Node, next: Node, src: BlockSource, source: string): Edit[] | null
  /**
   * Patch the node entirely (it is not a container then). Return the edits,
   * or `null` to have the node reprinted. Output is always verified by a
   * re-parse; escalation calls it again at level `textblock`, then reprints.
   */
  patch?(old: Node, src: BlockSource, next: Node, env: PatchEnv): Edit[] | null
}

/**
 * Everything one Markdown feature needs, as plain data. Pass extensions to
 * `createMarkdown`; CommonMark itself is the built-in first extension.
 *
 * Precedence, deterministic by list order (nested lists are flattened; a
 * name seen before is skipped):
 * - schema: `nodes` / `marks` are added in order (a known name is replaced in
 *   place); `updateNodes` run afterwards, in order.
 * - `micromark` / `mdast`: concatenated in order.
 * - converters and printers for the same key: the last extension is asked
 *   first; declining passes to the previous one, CommonMark last. Converters
 *   then fall back to raw atoms; printers to a `MissingPrinterError`.
 * - `patching`: fields of later entries replace earlier ones per node type.
 * - `textEscapes`: all apply.
 */
export interface MarkdownExtension {
  /** Unique name; a later extension with a name already seen is ignored. */
  name: string
  /** Node types to add, in order. List hint attrs in `styleAttrs` (each needs a default). */
  nodes?: Record<string, NodeSpec>
  /** Mark types to add, in order. Order is nesting rank: earlier marks print outside later ones. */
  marks?: Record<string, MarkSpec>
  /** Transform existing node specs (e.g. add an attr to `list_item`). */
  updateNodes?: Record<string, (spec: NodeSpec) => NodeSpec>
  micromark?: MicromarkExtension[]
  mdast?: MdastExtension[]
  /** Flow converters by mdast node type. */
  blocks?: Record<string, BlockConverter>
  /** Phrasing converters by mdast node type. */
  inlines?: Record<string, InlineConverter>
  /** Printers by ProseMirror node / mark type name. Block and inline printers decline by returning `undefined`; mark printers by `accepts`. */
  printers?: {
    blocks?: Record<string, BlockPrinter>
    inlines?: Record<string, InlinePrinter>
    marks?: Record<string, MarkPrinter>
  }
  /** Patching behaviour by ProseMirror node type name. */
  patching?: Record<string, NodePatching>
  textEscapes?: TextEscaper[]
}

/** Extensions as accepted by `createMarkdown`: arbitrarily nested lists, flattened in order. */
export type Extensions = MarkdownExtension | readonly Extensions[]
