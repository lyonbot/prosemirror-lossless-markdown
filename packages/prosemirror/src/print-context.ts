import type { Mark, Node, Schema } from 'prosemirror-model'
import type { TextEscaper } from './extension.ts'
import type { Bound } from './from-markdown.ts'
import { normalizeLabel } from './syntax.ts'

/**
 * Where a block is being printed. Printers return lines without container
 * prefixes or line endings; the container that prints them adds both.
 */
export interface BlockEnv {
  /** The node whose child is printed (the document for top-level blocks). */
  parent: Node
  /** Siblings as they will appear in the output; `null` at the container edges. */
  prev: Node | null
  next: Node | null
  /** Blank lines that will separate this block from `prev` (0 inside tight lists). */
  gapBefore: number
  /**
   * Marker of `prev` as it actually appears in the output, when `prev` is a
   * list; lets a list pick a marker that does not continue its predecessor.
   */
  prevMarker: string | null
  /** Marker of `next` as it appears in the output, when `next` is a list. */
  nextMarker: string | null
  /** For list items: the marker the list chose for this item (`-`, `3.`, …). */
  listMarker?: string
  /** Last line `prev` printed as, when known (without container prefix). */
  prevLine?: string | null
}

/** Prints one block node as lines; `undefined` declines (the next printer for the type is asked). */
export type BlockPrinter = (node: Node, ctx: PrintContext, env: BlockEnv) => string[] | undefined

/**
 * How a mark is written around its content. `open`/`close` receive the nodes
 * the mark covers in this run (already known when the mark opens).
 */
export interface MarkPrinter {
  /** Whether this printer handles the mark here; absent means always. Declined marks go to the next printer for the type. */
  accepts?(mark: Mark, content: readonly Node[], ctx: PrintContext): boolean
  open(mark: Mark, content: readonly Node[], ctx: PrintContext): string
  close(mark: Mark, content: readonly Node[], ctx: PrintContext): string
  /**
   * Whether the content is printed verbatim (no escaping, no nested marks),
   * as in code spans and autolinks. Such a mark is printed innermost, around
   * runs of text nodes sharing one mark set.
   */
  rawContent?(mark: Mark, content: readonly Node[], ctx: PrintContext): boolean
}

/** Prints one inline non-text node (text is handled by the inline printer itself); `undefined` declines. */
export type InlinePrinter = (node: Node, ctx: PrintContext) => string | undefined

/**
 * Printing handlers by node / mark type name, each already composed from the
 * extensions' printers. Every node type that can occur in a printed document
 * needs a handler (text excepted); a missing or declining one is an error
 * naming the type.
 */
export interface Printers {
  blocks: Partial<Record<string, BlockPrinter>>
  inlines: Partial<Record<string, InlinePrinter>>
  marks: Partial<Record<string, MarkPrinter>>
}

/** A link reference definition as the printed document resolves it. */
export interface DefinitionInfo {
  url: string
  title: string | null
}

/**
 * Inline escaping policy. `minimal` escapes only what the rules in
 * `print-inline.ts` predict would otherwise parse as syntax; `strict` escapes
 * every character that can start inline syntax. `markers` chooses emphasis
 * delimiters: as hinted, or always `*`.
 */
export interface InlineStyle {
  escape: 'minimal' | 'strict'
  markers: 'hint' | 'star'
}

/** State shared by printers during one `toMarkdown` call. */
export interface PrintContext {
  schema: Schema
  printers: Printers
  /** Definitions of the document being printed, by normalised label; the first one of a label wins. */
  definitions: Map<string, DefinitionInfo>
  /** Parse with the configuration being printed for, as local re-parse checks need. */
  parse(source: string): Bound
  /** Extension escapes applied to inline text. */
  textEscapes: readonly TextEscaper[]
  style: InlineStyle
  /** Print a block, or throw naming its type when no printer exists. */
  printBlock(node: Node, env: BlockEnv): string[]
}

/** Error thrown when a node or mark type has no printer. */
export class MissingPrinterError extends Error {
  constructor(kind: 'node' | 'mark', type: string) {
    super(`toMarkdown: no printer for ${kind} type "${type}"`)
    this.name = 'MissingPrinterError'
  }
}

/** Collect the definitions of a document; the first of each normalised label wins, as in CommonMark. */
export function collectDefinitions(doc: Node): Map<string, DefinitionInfo> {
  const defs = new Map<string, DefinitionInfo>()
  doc.descendants((node) => {
    if (node.type.name === 'definition') {
      const id = normalizeLabel(String(node.attrs.identifier ?? ''))
      if (!defs.has(id)) defs.set(id, { url: String(node.attrs.url ?? ''), title: (node.attrs.title as string | null) ?? null })
      return false
    }
    return !node.isTextblock
  })
  return defs
}

/** Build a print context over `printers`. */
export function createPrintContext(
  doc: Node,
  printers: Printers,
  parse: (source: string) => Bound,
  textEscapes: readonly TextEscaper[],
  style: InlineStyle,
): PrintContext {
  const ctx: PrintContext = {
    schema: doc.type.schema,
    printers,
    definitions: collectDefinitions(doc),
    parse,
    textEscapes,
    style,
    printBlock(node, env) {
      const lines = printers.blocks[node.type.name]?.(node, ctx, env)
      if (!lines) throw new MissingPrinterError('node', node.type.name)
      return lines
    },
  }
  return ctx
}
