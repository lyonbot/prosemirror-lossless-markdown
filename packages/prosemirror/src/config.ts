import { type Mark, type MarkSpec, type Node, type NodeSpec, Schema } from 'prosemirror-model'
import type {
  BlockConverter,
  Extensions,
  InlineConverter,
  MarkdownExtension,
  MdastExtension,
  MicromarkExtension,
  NodePatching,
  TextEscaper,
} from './extension.ts'
import { type BlockPrinter, type InlinePrinter, type MarkPrinter, MissingPrinterError, type PrintContext, type Printers } from './print-context.ts'

/** Extensions resolved into the tables parsing and serialising consult. */
export interface Config {
  schema: Schema
  /** Flattened, deduplicated, in application order (CommonMark first). */
  extensions: readonly MarkdownExtension[]
  micromark: MicromarkExtension[]
  mdast: MdastExtension[]
  /** Converter chains by mdast type, in the order they are tried (last extension first). */
  blockConverters: Record<string, BlockConverter[]>
  inlineConverters: Record<string, InlineConverter[]>
  printers: Printers
  patching: Record<string, NodePatching>
  textEscapes: TextEscaper[]
}

/** Flatten nested extension lists in order, keeping the first extension of each name. */
export function flattenExtensions(list: Extensions): MarkdownExtension[] {
  const out: MarkdownExtension[] = []
  const seen = new Set<string>()
  const visit = (e: Extensions) => {
    if (Array.isArray(e)) for (const x of e as readonly Extensions[]) visit(x)
    else if (!seen.has((e as MarkdownExtension).name)) {
      seen.add((e as MarkdownExtension).name)
      out.push(e as MarkdownExtension)
    }
  }
  visit(list)
  return out
}

/** Resolve extensions (see the precedence rules on `MarkdownExtension`). */
export function resolveConfig(list: Extensions): Config {
  const extensions = flattenExtensions(list)
  const nodes: Record<string, NodeSpec> = {}
  const marks: Record<string, MarkSpec> = {}
  for (const ext of extensions) {
    Object.assign(nodes, ext.nodes)
    Object.assign(marks, ext.marks)
  }
  for (const ext of extensions) {
    for (const [name, update] of Object.entries(ext.updateNodes ?? {})) {
      const spec = nodes[name]
      if (!spec) throw new Error(`createMarkdown: extension "${ext.name}" updates unknown node type "${name}"`)
      nodes[name] = update(spec)
    }
  }

  const chains = <T>(pick: (e: MarkdownExtension) => Record<string, T> | undefined) => {
    const out: Record<string, T[]> = {}
    for (const ext of extensions) for (const [key, value] of Object.entries(pick(ext) ?? {})) (out[key] ??= []).unshift(value)
    return out
  }
  const patching: Record<string, NodePatching> = {}
  for (const ext of extensions) for (const [name, p] of Object.entries(ext.patching ?? {})) patching[name] = { ...patching[name], ...p }

  return {
    schema: new Schema({ nodes, marks }),
    extensions,
    micromark: extensions.flatMap((e) => e.micromark ?? []),
    mdast: runLastToEnd(extensions.flatMap((e) => e.mdast ?? [])),
    blockConverters: chains((e) => e.blocks),
    inlineConverters: chains((e) => e.inlines),
    printers: composePrinters(
      chains((e) => e.printers?.blocks),
      chains((e) => e.printers?.inlines),
      chains((e) => e.printers?.marks),
    ),
    patching,
    textEscapes: extensions.flatMap((e) => e.textEscapes ?? []),
  }
}

/**
 * Marks an mdast extension whose transforms must see every other extension's
 * result (the custom-element fallback merges only pairs no registered helper
 * claimed). Internal: such extensions run after all others, in list order.
 */
export const RUN_LAST: unique symbol = Symbol('runLast')

function runLastToEnd(list: MdastExtension[]): MdastExtension[] {
  const last = (e: MdastExtension) => (e as { [RUN_LAST]?: boolean })[RUN_LAST] === true
  return [...list.filter((e) => !last(e)), ...list.filter(last)]
}

/** One printer per type that asks the chain in order until one does not decline. */
function composePrinters(blocks: Record<string, BlockPrinter[]>, inlines: Record<string, InlinePrinter[]>, marks: Record<string, MarkPrinter[]>): Printers {
  const out: Printers = { blocks: {}, inlines: {}, marks: {} }
  for (const [name, chain] of Object.entries(blocks)) {
    out.blocks[name] = chain.length === 1 ? chain[0] : (node, ctx, env) => firstDefined(chain, (p) => p(node, ctx, env))
  }
  for (const [name, chain] of Object.entries(inlines)) {
    out.inlines[name] = chain.length === 1 ? chain[0] : (node, ctx) => firstDefined(chain, (p) => p(node, ctx))
  }
  for (const [name, chain] of Object.entries(marks)) {
    const pick = (mark: Mark, content: readonly Node[], ctx: PrintContext): MarkPrinter => {
      const p = chain.find((x) => !x.accepts || x.accepts(mark, content, ctx))
      if (!p) throw new MissingPrinterError('mark', name)
      return p
    }
    out.marks[name] = {
      open: (mark, content, ctx) => pick(mark, content, ctx).open(mark, content, ctx),
      close: (mark, content, ctx) => pick(mark, content, ctx).close(mark, content, ctx),
      rawContent: (mark, content, ctx) => pick(mark, content, ctx).rawContent?.(mark, content, ctx) ?? false,
    }
  }
  return out
}

function firstDefined<P, R>(chain: readonly P[], call: (p: P) => R | undefined): R | undefined {
  for (const p of chain) {
    const r = call(p)
    if (r !== undefined) return r
  }
  return undefined
}
