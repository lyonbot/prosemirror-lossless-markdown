import type { CstNode } from '@lyonbot/markdown-cst'
import type { Image, ImageReference, InlineCode, Link, LinkReference, Nodes, PhrasingContent, Text } from 'mdast'
import type { Mark } from 'prosemirror-model'
import { decodeCharacterReference } from './char-ref.ts'
import { type ConvertContext, rangeOf } from './context.ts'
import type { InlineConverter } from './extension.ts'
import { type InlineState, type Proposal, align, fillTo, pushSegment } from './segments.ts'
import type { SourceRange } from './source-tree.ts'

/** Token types that are container prefixes or indentation: they never produce inline content. */
const PREFIX_TOKENS = new Set(['blockQuotePrefix', 'linePrefix', 'listItemIndent', 'whitespace'])

/** Convert a run of mdast phrasing nodes, filling uncovered source with trivia up to `to`. */
export function convertInlineChildren(children: readonly Nodes[], ctx: ConvertContext, state: InlineState, marks: readonly Mark[], to: number): void {
  for (const child of children) {
    fillTo(state, rangeOf(child).from)
    if (!(ctx.inlineConverters[child.type] ?? []).some((convert) => convert(child, ctx, state, marks) === true)) unknownInline(child, ctx, state, marks)
  }
  fillTo(state, to)
}

/** Proposals for the tokens of a text run; `lineEnding` proposals expect the raw line ending, as mdast keeps it. */
export function textProposals(ctx: ConvertContext, from: number, to: number, extraTrivia?: ReadonlySet<string>): Proposal[] {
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
export function emitAligned(ctx: ConvertContext, state: InlineState, from: number, proposals: Proposal[], expected: string, marks: readonly Mark[], lineEnding: 'break' | string): void {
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

function text(node: Nodes, ctx: ConvertContext, state: InlineState, marks: readonly Mark[]): boolean {
  const { from, to } = rangeOf(node)
  emitAligned(ctx, state, from, textProposals(ctx, from, to), (node as Text).value, marks, 'break')
  return true
}

function inlineCode(node: Nodes, ctx: ConvertContext, state: InlineState, marks: readonly Mark[]): boolean {
  const { from, to } = rangeOf(node)
  const cst = ctx.findCst('codeText', from)
  if (!cst || cst.children.length < 2) return unknownInline(node, ctx, state, marks)
  const open = range(cst.children[0]!)
  const close = range(cst.children[cst.children.length - 1]!)
  const mark = ctx.schema.marks.code!.create()
  const inner = mark.addToSet(marks)
  pushSegment(state, open.to, { kind: 'delimiter' })
  const posFrom = state.pos
  let proposals = textProposals(ctx, open.to, close.from, new Set(['codeTextPadding']))
  if (state.codeEscapes) proposals = splitCodeEscapes(ctx.source, proposals, state.codeEscapes)
  emitAligned(ctx, state, open.to, proposals, (node as InlineCode).value, inner, ' ')
  fillTo(state, close.from)
  finishMark(state, 'code', posFrom, open, close, to)
  return true
}

/**
 * Turn `\c` (for `c` in `escapes`) inside literal code proposals into escape
 * units. Scanning left to right, `\\` stays two literal characters, as the
 * GFM table cell splitter pairs them.
 */
function splitCodeEscapes(source: string, proposals: readonly Proposal[], escapes: string): Proposal[] {
  const out: Proposal[] = []
  for (const p of proposals) {
    if (p.kind !== 'literal') {
      out.push(p)
      continue
    }
    let start = p.from
    for (let o = p.from; o < p.to - 1; o++) {
      if (source[o] !== '\\') continue
      const next = source[o + 1]!
      if (escapes.includes(next)) {
        if (o > start) out.push({ from: start, to: o, kind: 'literal' })
        out.push({ from: o, to: o + 2, kind: 'unit', unit: 'escape', text: next })
        start = o + 2
      }
      o++
    }
    if (start < p.to) out.push({ from: start, to: p.to, kind: 'literal' })
  }
  return out
}

/** Record a mark span and its closing delimiter; a mark around no content leaves only trivia. */
export function finishMark(state: InlineState, mark: string, posFrom: number, open: SourceRange, close: SourceRange, to: number): void {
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

export function range(node: CstNode): SourceRange {
  return { from: node.start, to: node.end }
}

/**
 * Converter for a mark written as delimiter runs around phrasing content
 * (emphasis, strong, strikethrough): `cstType` is the CST node whose first and
 * last children are the delimiters; `attrs` derives the mark attrs from the
 * opening delimiter's text. Declines when no such CST node starts at the node.
 */
export function delimitedMark(cstType: string, markName: string, attrs: (open: string) => Record<string, unknown>): InlineConverter {
  return (node, ctx, state, marks) => {
    const { from, to } = rangeOf(node)
    const cst = ctx.findCst(cstType, from)
    if (!cst || cst.start !== from || cst.children.length < 2) return false
    const open = range(cst.children[0]!)
    const close = range(cst.children[cst.children.length - 1]!)
    const mark = ctx.schema.marks[markName]!.create(attrs(ctx.source.slice(open.from, open.to)))
    pushSegment(state, open.to, { kind: 'delimiter' })
    const posFrom = state.pos
    convertInlineChildren((node as { children: PhrasingContent[] }).children, ctx, state, mark.addToSet(marks), close.from)
    finishMark(state, markName, posFrom, open, close, to)
    return true
  }
}

/** Link attrs shared by links and images: destination, title and how the source refers to them. */
function reference(node: Link | LinkReference | Image | ImageReference, ctx: ConvertContext): { url: string; title: string | null; kind: string; label: string | null } {
  if (node.type === 'link' || node.type === 'image') return { url: node.url, title: node.title ?? null, kind: 'inline', label: null }
  const def = ctx.definitions.get(node.identifier)
  return { url: def?.url ?? '', title: def?.title ?? null, kind: node.referenceType, label: node.label ?? null }
}

function link(node: Nodes, ctx: ConvertContext, state: InlineState, marks: readonly Mark[]): boolean {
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
  return true
}

function image(node: Nodes, ctx: ConvertContext, state: InlineState, marks: readonly Mark[]): boolean {
  const ref = reference(node as Image | ImageReference, ctx)
  const alt = (node as Image).alt ?? ''
  state.nodes.push(ctx.schema.nodes.image!.create({ src: ref.url, alt, title: ref.title, kind: ref.kind, label: ref.label }, null, marks))
  pushSegment(state, rangeOf(node).to, { kind: 'atom' })
  return true
}

function html(node: Nodes, ctx: ConvertContext, state: InlineState, marks: readonly Mark[]): boolean {
  state.nodes.push(ctx.schema.nodes.html_inline!.create({ value: (node as { value: string }).value }, null, marks))
  pushSegment(state, rangeOf(node).to, { kind: 'atom' })
  return true
}

function hardBreak(node: Nodes, ctx: ConvertContext, state: InlineState, marks: readonly Mark[]): boolean {
  const { from, to } = rangeOf(node)
  const style = ctx.source[from] === '\\' ? 'backslash' : 'spaces'
  state.nodes.push(ctx.schema.nodes.hard_break!.create({ style }, null, marks))
  pushSegment(state, to, { kind: 'break' })
  return true
}

/** Any phrasing node no converter accepts: an `html_inline` atom holding its exact source. */
export function unknownInline(node: Nodes, ctx: ConvertContext, state: InlineState, marks: readonly Mark[]): true {
  const { from, to } = rangeOf(node)
  ctx.diagnostics.push({ kind: 'unknownNode', nodeType: node.type, from, to })
  fillTo(state, from)
  state.nodes.push(ctx.schema.nodes.html_inline!.create({ value: ctx.source.slice(from, to) }, null, marks))
  pushSegment(state, to, { kind: 'atom' })
  return true
}

const marker = (open: string) => ({ marker: open[0] })

/** Phrasing converters for CommonMark, by mdast node type. */
export const commonmarkInlines: Record<string, InlineConverter> = {
  text,
  inlineCode,
  emphasis: delimitedMark('emphasis', 'em', marker),
  strong: delimitedMark('strong', 'strong', marker),
  link,
  linkReference: link,
  image,
  imageReference: image,
  html,
  break: hardBreak,
}
