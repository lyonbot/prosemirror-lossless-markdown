import type { Node } from 'prosemirror-model'
import { type Bound, type FromMarkdownOptions, fromMarkdown } from './from-markdown.ts'
import { type PatchLevel, applyEdits, patchDocument } from './patch.ts'
import { definitionLines, isEmptyParagraph, mergePrinters } from './print-block.ts'
import { MissingPrinterError, type PrintContext, type Printers, createPrintContext } from './print-context.ts'
import { rebind } from './rebind.ts'
import { semanticEq } from './semantic-eq.ts'
import { dominantLineEnding } from './syntax.ts'

/** Options of {@link toMarkdown}: the parse options the output is verified with, plus printer overrides. */
export interface ToMarkdownOptions extends FromMarkdownOptions {
  /** Handler tables merged over the defaults; see {@link Printers}. */
  printers?: Partial<{ [K in keyof Printers]: Partial<Printers[K]> }>
}

/**
 * How much of the source had to be regenerated, from least to most:
 * - `none`: nothing changed; the source is returned as is.
 * - `inline`: only the changed spans of text blocks, plus block-level
 *   insertions, deletions and replacements of whole changed blocks.
 * - `textblock`: the whole content of some changed text block was reprinted.
 * - `block`: some changed top-level block was reprinted whole.
 * - `document`: the whole document was printed canonically (always the case without a base).
 */
export type Escalation = 'none' | 'inline' | 'textblock' | 'block' | 'document'

/** Result of {@link toMarkdown}. A type alias (not an interface) so it stays assignable to index-signature shapes. */
export type ToMarkdownResult = {
  markdown: string
  /**
   * `markdown` bound to a document. When `faithful`, `bound.doc` is the
   * document passed in (same object) and `bound.tree` maps it onto `markdown`;
   * otherwise it is the parse of `markdown`.
   */
  bound: Bound
  /** Whether parsing `markdown` gives back the document, as {@link semanticEq} compares them. */
  faithful: boolean
  /** The coarsest regeneration that was needed; see {@link Escalation}. */
  escalation: Escalation
}

/**
 * Serialise a document to Markdown.
 *
 * Without `base`, the document is printed canonically, honouring style hints.
 * With `base` (from `fromMarkdown` or a previous call), `base.source` is
 * patched: only the source of what differs between `base.doc` and `doc` is
 * replaced, and `doc === base.doc` returns `base.source` untouched. Every
 * printed output is verified by parsing it again; regions that do not parse
 * back are reprinted at coarser granularity (see {@link Escalation}).
 * Never throws for a schema-valid document whose node and mark types all have
 * printers; a document Markdown cannot express gives `faithful: false`.
 */
export function toMarkdown(doc: Node, base?: Bound, options: ToMarkdownOptions = {}): ToMarkdownResult {
  const parseOptions: FromMarkdownOptions = { ...options, schema: options.schema ?? doc.type.schema }
  if (base && doc === base.doc) return { markdown: base.source, bound: base, faithful: true, escalation: 'none' }
  const printers = mergePrinters(options.printers)
  const ctx = createPrintContext(doc, printers, parseOptions, { escape: 'minimal', markers: 'hint' })
  if (!base) return finish(doc, printDocument(doc, ctx, '\n'), parseOptions, 'document')
  return patch(doc, base, ctx, parseOptions)
}

/** Patch attempts before giving up on locality and printing the whole document. */
const MAX_ATTEMPTS = 12

const ORDER: Escalation[] = ['none', 'inline', 'textblock', 'block', 'document']
const NEXT: Record<PatchLevel, PatchLevel | null> = { inline: 'textblock', textblock: 'block', block: null }

/**
 * Patch `base.source`, verify, and escalate per top-level block until the
 * output parses back to `doc`:
 *
 * 1. Patch everything as finely as possible.
 * 2. Compare the parse of the output with `doc` top-level block by block (equal
 *    prefix and suffix); the blocks in between are bad.
 * 3. Escalate, in this order of preference: patched bad blocks one level
 *    (inline → whole text block → whole top-level block); else patched
 *    neighbours of the bad range; else reprint the bad blocks themselves
 *    (untouched blocks can break too, e.g. when a definition changes); else
 *    their neighbours (reprinted with them, separators included).
 * 4. When nothing is left to escalate, print the whole document. If that is
 *    not faithful either, the last patched output is returned (it disturbs the
 *    rest of the source least).
 */
function patch(doc: Node, base: Bound, ctx: PrintContext, parseOptions: FromMarkdownOptions): ToMarkdownResult {
  const eol = dominantLineEnding(base.source)
  const levels = new Map<number, PatchLevel>()
  let fallback: ToMarkdownResult | null = null
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    let result: ReturnType<typeof patchDocument>
    let markdown: string
    try {
      result = patchDocument(base, doc, ctx, eol, levels)
      markdown = applyEdits(base.source, result.edits)
    } catch (error) {
      // A missing printer is the caller's error; anything else falls back to printing the whole document.
      if (error instanceof MissingPrinterError) throw error
      break
    }
    const escalation = [...result.dirty.values()].reduce<Escalation>((a, d) => (ORDER.indexOf(d.level) > ORDER.indexOf(a) ? d.level : a), result.edits.length ? 'inline' : 'none')
    const res = finish(doc, markdown, parseOptions, escalation)
    if (res.faithful) return res
    fallback = res
    const expressible = (i: number) => isolatedFaithful(doc.child(i), ctx, parseOptions)
    if (!escalate(levels, result.dirty, badRange(doc, res.bound.doc), doc.childCount, expressible)) break
  }
  const bom = base.source.startsWith('\uFEFF') ? '\uFEFF' : ''
  const full = finish(doc, bom + printDocument(doc, ctx, eol), parseOptions, 'document')
  return full.faithful || !fallback ? full : fallback
}

/** Indices (in `doc`) of the top-level blocks between the longest equal prefix and suffix of the two documents. */
function badRange(doc: Node, parsed: Node): [number, number] {
  const sig: number[] = []
  doc.forEach((c, _o, i) => {
    if (!isEmptyParagraph(c)) sig.push(i)
  })
  const got: Node[] = []
  parsed.forEach((c) => {
    if (!isEmptyParagraph(c)) got.push(c)
  })
  let p = 0
  while (p < sig.length && p < got.length && semanticEq(doc.child(sig[p]!), got[p]!)) p++
  let q = 0
  while (q < sig.length - p && q < got.length - p && semanticEq(doc.child(sig[sig.length - 1 - q]!), got[got.length - 1 - q]!)) q++
  const lo = p < sig.length ? sig[p]! : doc.childCount
  const hi = sig.length - 1 - q >= p ? sig[sig.length - 1 - q]! : lo - 1
  return hi >= lo ? [lo, hi] : [Math.max(0, lo - 1), Math.min(doc.childCount - 1, lo)]
}

/**
 * Whether a top-level block prints faithfully on its own (with the
 * document's definitions). A bad block that does not is inexpressible, and
 * reprinting its neighbours would not help.
 */
function isolatedFaithful(node: Node, ctx: PrintContext, parseOptions: FromMarkdownOptions): boolean {
  const lines = ctx.printBlock(node, { parent: node.type.schema.topNodeType.create(), prev: null, next: null, gapBefore: 0, prevMarker: null, nextMarker: null })
  const parsed = fromMarkdown(`${lines.join('\n')}\n\n${definitionLines(ctx)}`, parseOptions).doc
  const first = parsed.firstChild
  return isEmptyParagraph(node) || (first !== null && semanticEq(first, node))
}

/** Raise levels for the next attempt (see {@link patch}); false when nothing can be raised. */
function escalate(
  levels: Map<number, PatchLevel>,
  dirty: Map<number, { level: PatchLevel; saturated: boolean }>,
  [lo, hi]: [number, number],
  count: number,
  expressible: (index: number) => boolean,
): boolean {
  const bump = (indices: number[]) => {
    let changed = false
    for (const i of indices) {
      const d = dirty.get(i)
      if (!d || d.saturated) continue
      const next = NEXT[levels.get(i) ?? d.level]
      if (next) {
        levels.set(i, next)
        changed = true
      }
    }
    return changed
  }
  const force = (indices: number[]) => {
    let changed = false
    for (const i of indices) {
      if (i < 0 || i >= count || levels.get(i) === 'block' || dirty.get(i)?.saturated) continue
      levels.set(i, 'block')
      changed = true
    }
    return changed
  }
  const inRange = Array.from({ length: hi - lo + 1 }, (_, k) => lo + k)
  const around = [lo - 1, hi + 1]
  return bump(inRange) || bump(around) || force(inRange) || (inRange.some(expressible) && force(around))
}

/** Canonical print of a whole document with line ending `eol`; ends with `eol` unless empty. */
export function printDocument(doc: Node, ctx: PrintContext, eol: string): string {
  const lines = ctx.printBlock(doc, { parent: doc, prev: null, next: null, gapBefore: 0, prevMarker: null, nextMarker: null })
  return lines.length === 0 ? '' : lines.join(eol) + eol
}

function finish(doc: Node, markdown: string, parseOptions: FromMarkdownOptions, escalation: Escalation): ToMarkdownResult {
  const parsed = fromMarkdown(markdown, parseOptions)
  const faithful = semanticEq(parsed.doc, doc)
  return { markdown, bound: faithful ? rebind(doc, parsed) : parsed, faithful, escalation }
}
