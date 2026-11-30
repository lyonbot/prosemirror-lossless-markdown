import type { CstNode } from '@lyonbot/markdown-cst'
import type { Image, ImageReference, InlineCode, Link, LinkReference, Nodes, PhrasingContent, Text } from 'mdast'
import type { Mark } from 'prosemirror-model'
import { decodeCharacterReference } from './char-ref.ts'
import { type ConvertContext, rangeOf } from './context.ts'
import { type InlineState, type Proposal, align, fillTo, pushSegment } from './segments.ts'
import type { SourceRange } from './source-tree.ts'

/**
 * Converts one mdast phrasing node. Must leave `state.cursor` at or before the
 * node's end and cover everything it consumed with segments.
 */
export type InlineHandler = (node: Nodes, ctx: ConvertContext, state: InlineState, marks: readonly Mark[]) => void

/** Token types that are container prefixes or indentation: they never produce inline content. */
const PREFIX_TOKENS = new Set(['blockQuotePrefix', 'linePrefix', 'listItemIndent', 'whitespace'])

/** Convert a run of mdast phrasing nodes, filling uncovered source with trivia up to `to`. */
export function convertInlineChildren(children: readonly Nodes[], ctx: ConvertContext, state: InlineState, marks: readonly Mark[], to: number): void {
  for (const child of children) {
    fillTo(state, rangeOf(child).from)
    const handler = ctx.inlineHandlers[child.type] ?? unknownInline
    handler(child, ctx, state, marks)
  }
  fillTo(state, to)
}

/** Proposals for the tokens of a text run; `lineEnding` proposals expect the raw line ending, as mdast keeps it. */
function textProposals(ctx: ConvertContext, from: number, to: number, extraTrivia?: ReadonlySet<string>): Proposal[] {
  return ctx.tokens(from, to).map((t): Proposal => {
    const r = { from: t.start, to: t.end }
    if (t.type === 'characterEscape') return { ...r, kind: 'unit', unit: 'escape', text: ctx.source.slice(t.start + 1, t.end) }
    if (t.type === 'characterReference') {
      const text = decodeCharacterReference(ctx.source.slice(t.start, t.end))
      return text === undefined ? { ...r, kind: 'literal' } : { ...r, kind: 'unit', unit: 'charref', text }
    }
    if (t.type === 'lineEnding') return { ...r, kind: 'unit', unit: 'lineEnding', text: ctx.source.slice(t.start, t.end) }
    if (PREFIX_TOKENS.has(t.type) || extraTrivia?.has(t.type)) return { ...r, kind: 'trivia' }
    return { ...r, kind: 'literal' }
  })
}

/**
 * Emit aligned pieces as content. Line-ending units become `soft_break` nodes
 * when `lineEnding` is `'break'`, or text `lineEnding` otherwise.
 */
function emitAligned(ctx: ConvertContext, state: InlineState, from: number, proposals: Proposal[], expected: string, marks: readonly Mark[], lineEnding: 'break' | string): void {
  if (proposals.length === 0) return
  const { pieces, opaque } = align(ctx.source, proposals, expected)
  if (opaque) {
    const o = pieces[pieces.length - 1]!
    ctx.diagnostics.push({ kind: 'opaqueText', from: o.from, to: o.to })
  }
  const { schema } = ctx
  fillTo(state, from)
  for (const piece of pieces) {
    fillTo(state, piece.from)
    if (piece.kind === 'trivia') pushSegment(state, piece.to, { kind: 'trivia' })
    else if (piece.kind === 'literal') {
      state.nodes.push(schema.text(ctx.source.slice(piece.from, piece.to), marks))
      pushSegment(state, piece.to, { kind: 'literal' })
    } else if (piece.unit === 'lineEnding' && lineEnding === 'break') {
      state.nodes.push(schema.nodes.soft_break!.create(null, null, marks))
      pushSegment(state, piece.to, { kind: 'break' })
    } else {
      const text = piece.unit === 'lineEnding' ? lineEnding : piece.text
      if (text) state.nodes.push(schema.text(text, marks))
      pushSegment(state, piece.to, { kind: 'unit', unit: piece.unit, text })
    }
  }
}

function text(node: Nodes, ctx: ConvertContext, state: InlineState, marks: readonly Mark[]): void {
  const { from, to } = rangeOf(node)
  emitAligned(ctx, state, from, textProposals(ctx, from, to), (node as Text).value, marks, 'break')
}

function inlineCode(node: Nodes, ctx: ConvertContext, state: InlineState, marks: readonly Mark[]): void {
  const { from, to } = rangeOf(node)
  const cst = ctx.findCst('codeText', from)
  if (!cst || cst.children.length < 2) return unknownInline(node, ctx, state, marks)
  const open = range(cst.children[0]!)
  const close = range(cst.children[cst.children.length - 1]!)
  const mark = ctx.schema.marks.code!.create()
  const inner = mark.addToSet(marks)
  pushSegment(state, open.to, { kind: 'delimiter' })
  const posFrom = state.pos
  const proposals = textProposals(ctx, open.to, close.from, new Set(['codeTextPadding']))
  emitAligned(ctx, state, open.to, proposals, (node as InlineCode).value, inner, ' ')
  fillTo(state, close.from)
  finishMark(state, 'code', posFrom, open, close, to)
}

/** Record a mark span and its closing delimiter; a mark around no content leaves only trivia. */
function finishMark(state: InlineState, mark: string, posFrom: number, open: SourceRange, close: SourceRange, to: number): void {
  if (state.pos === posFrom) {
    const openSeg = state.segments.find((s) => s.from === open.from && s.kind === 'delimiter')
    if (openSeg) openSeg.kind = 'trivia'
    fillTo(state, to)
    return
  }
  pushSegment(state, close.to, { kind: 'delimiter' })
  fillTo(state, to)
  state.marks.push({ mark, posFrom, posTo: state.pos, open, close })
}

function range(node: CstNode): SourceRange {
  return { from: node.start, to: node.end }
}

function attention(type: 'emphasis' | 'strong', markName: 'em' | 'strong'): InlineHandler {
  return (node, ctx, state, marks) => {
    const { from, to } = rangeOf(node)
    const cst = ctx.findCst(type, from)
    if (!cst || cst.children.length < 2) return unknownInline(node, ctx, state, marks)
    const open = range(cst.children[0]!)
    const close = range(cst.children[cst.children.length - 1]!)
    const mark = ctx.schema.marks[markName]!.create({ marker: ctx.source[from] })
    pushSegment(state, open.to, { kind: 'delimiter' })
    const posFrom = state.pos
    convertInlineChildren((node as { children: PhrasingContent[] }).children, ctx, state, mark.addToSet(marks), close.from)
    finishMark(state, markName, posFrom, open, close, to)
  }
}

/** Link attrs shared by links and images: destination, title and how the source refers to them. */
function reference(node: Link | LinkReference | Image | ImageReference, ctx: ConvertContext): { url: string; title: string | null; kind: string; label: string | null } {
  if (node.type === 'link' || node.type === 'image') return { url: node.url, title: node.title ?? null, kind: 'inline', label: null }
  const def = ctx.definitions.get(node.identifier)
  return { url: def?.url ?? '', title: def?.title ?? null, kind: node.referenceType, label: node.label ?? null }
}

function link(node: Nodes, ctx: ConvertContext, state: InlineState, marks: readonly Mark[]): void {
  const { from, to } = rangeOf(node)
  const ref = reference(node as Link | LinkReference, ctx)
  const autolink = ctx.findCst('autolink', from)
  let open: SourceRange
  let close: SourceRange
  if (autolink && node.type === 'link') {
    open = range(autolink.children[0]!)
    close = range(autolink.children[autolink.children.length - 1]!)
    ref.kind = 'autolink'
  } else {
    const label = ctx.findCst('label', from)
    if (!label || label.children.length < 2) return unknownInline(node, ctx, state, marks)
    open = range(label.children[0]!)
    close = { from: label.children[label.children.length - 1]!.start, to }
  }
  const mark = ctx.schema.marks.link!.create({ href: ref.url, title: ref.title, kind: ref.kind, label: ref.label })
  pushSegment(state, open.to, { kind: 'delimiter' })
  const posFrom = state.pos
  convertInlineChildren((node as Link).children, ctx, state, mark.addToSet(marks), close.from)
  finishMark(state, 'link', posFrom, open, close, to)
}

function image(node: Nodes, ctx: ConvertContext, state: InlineState, marks: readonly Mark[]): void {
  const ref = reference(node as Image | ImageReference, ctx)
  const alt = (node as Image).alt ?? ''
  state.nodes.push(ctx.schema.nodes.image!.create({ src: ref.url, alt, title: ref.title, kind: ref.kind, label: ref.label }, null, marks))
  pushSegment(state, rangeOf(node).to, { kind: 'atom' })
}

function html(node: Nodes, ctx: ConvertContext, state: InlineState, marks: readonly Mark[]): void {
  state.nodes.push(ctx.schema.nodes.html_inline!.create({ value: (node as { value: string }).value }, null, marks))
  pushSegment(state, rangeOf(node).to, { kind: 'atom' })
}

function hardBreak(node: Nodes, ctx: ConvertContext, state: InlineState, marks: readonly Mark[]): void {
  const { from, to } = rangeOf(node)
  const style = ctx.source[from] === '\\' ? 'backslash' : 'spaces'
  state.nodes.push(ctx.schema.nodes.hard_break!.create({ style }, null, marks))
  pushSegment(state, to, { kind: 'break' })
}

/** Any phrasing node without a handler: an `html_inline` atom holding its exact source. */
function unknownInline(node: Nodes, ctx: ConvertContext, state: InlineState, marks: readonly Mark[]): void {
  const { from, to } = rangeOf(node)
  ctx.diagnostics.push({ kind: 'unknownNode', nodeType: node.type, from, to })
  fillTo(state, from)
  state.nodes.push(ctx.schema.nodes.html_inline!.create({ value: ctx.source.slice(from, to) }, null, marks))
  pushSegment(state, to, { kind: 'atom' })
}

/** Phrasing converters for CommonMark, by mdast node type. */
export const inlineHandlers: Partial<Record<string, InlineHandler>> = {
  text,
  inlineCode,
  emphasis: attention('emphasis', 'em'),
  strong: attention('strong', 'strong'),
  link,
  linkReference: link,
  image,
  imageReference: image,
  html,
  break: hardBreak,
}
