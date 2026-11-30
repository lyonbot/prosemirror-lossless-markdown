import type { CstNode } from '@lyonbot/markdown-cst'
import type { Code, Definition, Heading, Html, List, ListItem, Nodes, Parent } from 'mdast'
import type { Node } from 'prosemirror-model'
import { type ConvertContext, rangeOf } from './context.ts'
import type { BlockConverter } from './extension.ts'
import { convertInlineChildren } from './inline.ts'
import { type InlineState, createInlineState, fillTo, finishInline, pushSegment } from './segments.ts'
import type { BlockSource, SourceRange } from './source-tree.ts'

/** A converted block: the node and its source description. */
export interface Converted {
  node: Node
  source: BlockSource
}

/** Convert a list of mdast flow nodes in order, each by the first converter that does not decline. */
export function convertBlocks(children: readonly Nodes[], ctx: ConvertContext): Converted[] {
  return children.flatMap((child) => {
    for (const convert of ctx.blockConverters[child.type] ?? []) {
      const out = convert(child, ctx)
      if (out) return out
    }
    return unknownBlock(child, ctx)
  })
}

/**
 * Convert the children of a container, inserting a placeholder empty
 * paragraph at `at` when there are none (the schema requires `block+`).
 */
export function convertContainerContent(children: readonly Nodes[], ctx: ConvertContext, at: number): Converted[] {
  const out = convertBlocks(children, ctx)
  if (out.length > 0) return out
  return [{ node: ctx.schema.nodes.paragraph!.create(), source: { from: at, to: at, contentFrom: at, contentTo: at, children: [], inline: { segments: [], marks: [] } } }]
}

/** A leaf block whose whole source is `r`. */
export function atom(node: Node, r: SourceRange): Converted {
  return { node, source: { ...r, contentFrom: r.from, contentTo: r.to, children: [], inline: null } }
}

/** A container block: `r` is its source, `contentFrom` where its content starts (after its opening marker). */
export function container(ctx: ConvertContext, node: Node, r: SourceRange, contentFrom: number, children: Converted[]): Converted {
  const to = trimEnd(ctx.source, r.to, Math.max(contentFrom, children[children.length - 1]?.source.to ?? contentFrom))
  return { node, source: { from: r.from, to, contentFrom, contentTo: to, children: children.map((c) => c.source), inline: null } }
}

/**
 * mdast ends some blocks after a line ending (an unclosed fence running to the
 * end of the input, and its containers). Block ranges exclude such trailing
 * whitespace, but never shrink below `floor`.
 */
export function trimEnd(source: string, to: number, floor: number): number {
  while (to > floor && ' \t\r\n'.includes(source[to - 1]!)) to--
  return to
}

/** Options of {@link textblock}. */
export interface TextblockOptions {
  /** Characters a backslash escapes inside code spans of this text block (`|` in GFM table cells). */
  codeEscapes?: string
}

/** Build a textblock from mdast phrasing children whose source lies in `content`. */
export function textblock(
  ctx: ConvertContext,
  type: string,
  attrs: Record<string, unknown> | null,
  r: SourceRange,
  children: readonly Nodes[],
  content: SourceRange,
  options: TextblockOptions = {},
): Converted {
  const state = createInlineState(content.from)
  if (options.codeEscapes) state.codeEscapes = options.codeEscapes
  convertInlineChildren(children, ctx, state, [], content.to)
  return finishTextblock(ctx, type, attrs, r, state, content.from)
}

function finishTextblock(ctx: ConvertContext, type: string, attrs: Record<string, unknown> | null, r: SourceRange, state: InlineState, from: number): Converted {
  const { segments, marks, contentFrom, contentTo } = finishInline(ctx.source, state, from)
  const node = ctx.schema.nodes[type]!.create(attrs, state.nodes)
  return { node, source: { from: r.from, to: trimEnd(ctx.source, r.to, contentTo), contentFrom, contentTo, children: [], inline: { segments, marks } } }
}

function paragraph(node: Nodes, ctx: ConvertContext): Converted[] {
  const r = rangeOf(node)
  return [textblock(ctx, 'paragraph', null, r, (node as Parent).children, r)]
}

function heading(node: Nodes, ctx: ConvertContext): Converted[] {
  const r = rangeOf(node)
  const level = (node as Heading).depth
  const atx = ctx.findCst('atxHeading', r.from)
  if (atx) {
    const text = atx.children.find((c) => c.type === 'atxHeadingText')
    const at = atx.children[0]!.end
    const content = text ? { from: text.start, to: text.end } : { from: at, to: at }
    return [textblock(ctx, 'heading', { level, style: 'atx' }, r, (node as Parent).children, content)]
  }
  const setext = ctx.findCstEndingAt('setextHeading', r.to)
  const text = setext?.children.find((c) => c.type === 'setextHeadingText')
  if (!setext || !text) return unknownBlock(node, ctx)
  const range = { from: setext.start, to: r.to }
  return [textblock(ctx, 'heading', { level, style: 'setext' }, range, (node as Parent).children, { from: text.start, to: text.end })]
}

function blockquote(node: Nodes, ctx: ConvertContext): Converted[] {
  const r = rangeOf(node)
  const prefix = ctx.findCst('blockQuotePrefix', r.from, r.to)
  const contentFrom = Math.min(prefix?.end ?? r.from, r.to)
  const children = convertContainerContent((node as Parent).children, ctx, contentFrom)
  return [container(ctx, ctx.schema.nodes.blockquote!.create(null, children.map((c) => c.node)), r, contentFrom, children)]
}

function list(node: Nodes, ctx: ConvertContext): Converted[] {
  const r = rangeOf(node)
  const l = node as List
  const items = l.children.flatMap((item, i) => {
    const next = l.children[i + 1]
    return convertBlocks([clipEnd(item, next ? rangeOf(next).from : Number.POSITIVE_INFINITY)], ctx)
  })
  const tight = isTight(ctx.source, items.map((c) => c.source))
  const firstMarker = ctx.findCst('listItemMarker', r.from, r.to)
  const marker = firstMarker ? ctx.source.slice(firstMarker.start, firstMarker.end) : ''
  const node2 = l.ordered
    ? ctx.schema.nodes.ordered_list!.create({ start: l.start ?? 1, tight, delimiter: marker.slice(-1) || '.' }, items.map((c) => c.node))
    : ctx.schema.nodes.bullet_list!.create({ tight, marker: marker || '-' }, items.map((c) => c.node))
  return [container(ctx, node2, r, r.from, items)]
}

/**
 * CommonMark looseness: a list is loose when two adjacent items, or two
 * adjacent blocks directly inside one item, are separated by a blank line.
 * Blank lines after the last item do not count. Computed from the source
 * rather than mdast's `spread`, which (like micromark's HTML output) also
 * counts a blank line ending a list inside a blockquote.
 */
function isTight(source: string, items: readonly BlockSource[]): boolean {
  const blankBetween = (a: BlockSource, b: BlockSource) => (source.slice(a.to, b.from).match(/\r\n|\r|\n/g) ?? []).length >= 2
  const separated = (blocks: readonly BlockSource[]) => blocks.some((b, i) => i > 0 && blankBetween(blocks[i - 1]!, b))
  return !separated(items) && !items.some((item) => separated(item.children.filter((c) => c.from !== c.to)))
}

/** A copy of `node` ending no later than `limit` (but not before its start): mdast may end a list item past the next one's start. */
function clipEnd<T extends Nodes>(node: T, limit: number): T {
  const { from, to } = rangeOf(node)
  if (!node.position || to <= Math.max(limit, from)) return node
  return { ...node, position: { ...node.position, end: { ...node.position.end, offset: Math.max(limit, from) } } }
}

function listItem(node: Nodes, ctx: ConvertContext): Converted[] {
  return [convertListItem(node as ListItem, ctx)]
}

/**
 * Convert a list item. Its content starts at `contentFrom` (default: after
 * the marker and its whitespace); `attrs` are the `list_item` attrs.
 */
export function convertListItem(item: ListItem, ctx: ConvertContext, attrs: Record<string, unknown> | null = null, contentFrom?: number): Converted {
  const r = rangeOf(item)
  const prefix = ctx.findCst('listItemPrefix', r.from, r.to)
  const start = Math.min(contentFrom ?? prefix?.end ?? r.from, r.to)
  const children = convertContainerContent(item.children, ctx, start)
  return container(ctx, ctx.schema.nodes.list_item!.create(attrs, children.map((c) => c.node)), r, start, children)
}

function code(node: Nodes, ctx: ConvertContext): Converted[] {
  const r = rangeOf(node)
  const c = node as Code
  const info = c.lang ? (c.meta ? `${c.lang} ${c.meta}` : c.lang) : ''
  const fenced = ctx.findCst('codeFenced', r.from, r.to)
  const cst = fenced ?? ctx.findCst('codeIndented', r.from, r.to)
  if (!cst) return unknownBlock(node, ctx)
  const sequence = fenced && ctx.findCst('codeFencedFenceSequence', fenced.start, fenced.end)
  const attrs = sequence
    ? { info, style: 'fenced', fence: ctx.source[sequence.start], fenceLength: sequence.end - sequence.start }
    : { info, style: 'indented' }

  const lines = codeLines(ctx, cst, fenced !== undefined)
  const fenceEnd = fenced?.children[0]?.end ?? r.from
  const state = createInlineState(c.value === '' ? fenceEnd : (lines[0]?.from ?? fenceEnd))
  if (c.value !== '') mapCodeLines(ctx, state, lines, c.value)
  return [finishTextblock(ctx, 'code_block', attrs, r, state, state.cursor)]
}

/** A source line of code: from after its line ending's predecessor to before the next; `eol` is the raw line ending before it. */
interface CodeLine extends SourceRange {
  eol: string
  /** Whether micromark saw code content (`codeFlowValue`) on the line. */
  hasValue: boolean
}

/**
 * Source lines that may hold code content (container prefixes included),
 * excluding fence lines. Lines past the end of the value (trailing blank lines
 * of an unclosed fence) are included; {@link mapCodeLines} stops before them.
 */
function codeLines(ctx: ConvertContext, cst: CstNode, fenced: boolean): CodeLine[] {
  const lines: (CodeLine & { fence: boolean })[] = [{ from: cst.start, to: cst.start, eol: '', hasValue: false, fence: false }]
  for (const t of ctx.tokens(cst.start, cst.end)) {
    const line = lines[lines.length - 1]!
    if (t.type === 'lineEnding') lines.push({ from: t.end, to: t.end, eol: ctx.source.slice(t.start, t.end), hasValue: false, fence: false })
    else {
      line.to = t.end
      if (t.type.startsWith('codeFencedFence')) line.fence = true
      if (t.type === 'codeFlowValue') line.hasValue = true
    }
  }
  if (!fenced) return lines
  const content = lines.slice(1)
  if (content.length > 0 && content[content.length - 1]!.fence) content.pop()
  // mdast strips one leading line ending from fenced code with /^(\r?\n|\r)/, which also swallows the LF
  // ending a valueless first line when the fence line ends in a lone CR; that line is then not content.
  if (content[0]?.eol === '\r' && !content[0].hasValue && content[1]?.eol === '\n') content.shift()
  return content
}

/**
 * Walk `value` line by line alongside the source lines. mdast joins code lines
 * with their raw line endings, so the value is split by the source's own line
 * endings (a lone CR followed by a blank line and an LF must not read as one
 * CRLF); in the document every line ending is `\n`.
 */
function mapCodeLines(ctx: ConvertContext, state: InlineState, lines: readonly CodeLine[], value: string): void {
  let k = 0
  for (const [i, line] of lines.entries()) {
    if (i > 0) {
      if (!value.startsWith(line.eol, k)) break
      k += line.eol.length
      state.nodes.push(ctx.schema.text('\n'))
      pushSegment(state, line.from, { kind: 'unit', unit: 'lineEnding', text: '\n' })
    }
    const text = /^[^\r\n]*/.exec(value.slice(k))![0]
    k += text.length
    alignCodeLine(ctx, state, line, text)
  }
  if (k < value.length) {
    const rest = value.slice(k).replace(/\r\n|\r|\n/g, '\n')
    const to = lines[lines.length - 1]?.to ?? state.cursor
    ctx.diagnostics.push({ kind: 'opaqueText', from: state.cursor, to })
    state.nodes.push(ctx.schema.text(rest))
    pushSegment(state, Math.max(to, state.cursor), { kind: 'unit', unit: 'opaque', text: rest })
  }
}

/**
 * Map one code line: the longest common suffix of source and value is literal;
 * leftover source before it is indentation or container prefix (trivia), except
 * where a partially consumed tab produced leading spaces (a `tab` unit).
 */
function alignCodeLine(ctx: ConvertContext, state: InlineState, line: SourceRange, text: string): void {
  const src = ctx.source.slice(line.from, line.to)
  let k = 0
  while (k < text.length && k < src.length && src[src.length - 1 - k] === text[text.length - 1 - k]) k++
  const literalFrom = line.to - k
  const rest = text.slice(0, text.length - k)
  if (rest === '') fillTo(state, literalFrom)
  else {
    const tab = ctx.source.lastIndexOf('\t', literalFrom - 1)
    if (tab >= line.from && /^ +$/.test(rest)) {
      fillTo(state, tab)
      state.nodes.push(ctx.schema.text(rest))
      pushSegment(state, literalFrom, { kind: 'unit', unit: 'tab', text: rest })
    } else {
      ctx.diagnostics.push({ kind: 'opaqueText', from: line.from, to: literalFrom })
      fillTo(state, line.from)
      state.nodes.push(ctx.schema.text(rest))
      pushSegment(state, literalFrom, { kind: 'unit', unit: 'opaque', text: rest })
    }
  }
  if (k > 0) {
    state.nodes.push(ctx.schema.text(text.slice(text.length - k)))
    pushSegment(state, line.to, { kind: 'literal' })
  }
}

function thematicBreak(node: Nodes, ctx: ConvertContext): Converted[] {
  const r = rangeOf(node)
  return [atom(ctx.schema.nodes.horizontal_rule!.create({ markup: ctx.source.slice(r.from, r.to) }), r)]
}

function html(node: Nodes, ctx: ConvertContext): Converted[] {
  return [atom(ctx.schema.nodes.html_block!.create({ value: (node as Html).value }), rangeOf(node))]
}

function definition(node: Nodes, ctx: ConvertContext): Converted[] {
  const d = node as Definition
  return [atom(ctx.schema.nodes.definition!.create({ identifier: d.identifier, label: d.label ?? d.identifier, url: d.url, title: d.title ?? null }), rangeOf(node))]
}

/** Any flow node no converter accepts: an `html_block` atom holding its exact source. */
export function unknownBlock(node: Nodes, ctx: ConvertContext): Converted[] {
  const r = rangeOf(node)
  ctx.diagnostics.push({ kind: 'unknownNode', nodeType: node.type, from: r.from, to: r.to })
  return [atom(ctx.schema.nodes.html_block!.create({ value: ctx.source.slice(r.from, r.to) }), r)]
}

/** Flow converters for CommonMark, by mdast node type. */
export const commonmarkBlocks: Record<string, BlockConverter> = {
  paragraph,
  heading,
  blockquote,
  list,
  listItem,
  code,
  thematicBreak,
  html,
  definition,
}
