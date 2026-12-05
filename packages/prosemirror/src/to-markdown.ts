import type { Node } from 'prosemirror-model'
import type { Config } from './config.ts'
import { type Bound, parseMarkdown } from './from-markdown.ts'
import type { Edit } from './patch-inline.ts'
import { type BlockKey, type DirtyInfo, type PatchLevel, applyEdits, blockKey, patchDocument } from './patch.ts'
import { definitionLines, isEmptyParagraph } from './print-block.ts'
import { MissingPrinterError, type PrintContext, createPrintContext } from './print-context.ts'
import { rebind } from './rebind.ts'
import { semanticEq } from './semantic-eq.ts'
import { dominantLineEnding } from './syntax.ts'

/**
 * How much of the source had to be regenerated, from least to most:
 * - `none`: nothing changed; the source is returned as is.
 * - `inline`: only the changed spans of text blocks, plus block-level
 *   insertions, deletions and replacements of whole changed blocks.
 * - `textblock`: the whole content of some changed text block was reprinted.
 * - `block`: some changed block was reprinted whole (the smallest enclosing
 *   one that verifies: an item rather than its whole list).
 * - `document`: the whole document was printed canonically (always the case without a base).
 */
export type Escalation = 'none' | 'inline' | 'textblock' | 'block' | 'document'

/** Result of {@link serialise}. A type alias (not an interface) so it stays assignable to index-signature shapes. */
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
  /**
   * The coarsest regeneration verification forced; see {@link Escalation}.
   * Replacing a whole changed block (a heading whose level changed, a table
   * whose columns changed) is part of patching and stays `inline`: read
   * `edits` for how much source was rewritten.
   */
  escalation: Escalation
  /**
   * The replacements turning `base.source` (`''` without a base) into
   * `markdown`, non-overlapping, offsets into the base source: empty when
   * nothing changed, one edit covering everything when the document was
   * printed whole. Each patch edit is trimmed to the bytes that differ
   * (an attribute change inside a tag is just the value). Their extent is
   * the honest measure of how local the output is.
   */
  edits: readonly Edit[]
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
export function serialise(doc: Node, base: Bound | undefined, config: Config): ToMarkdownResult {
  if (base && doc === base.doc) return { markdown: base.source, bound: base, faithful: true, escalation: 'none', edits: [] }
  const parse = (source: string) => parseMarkdown(source, config)
  const ctx = createPrintContext(doc, config.printers, parse, config.textEscapes, { escape: 'minimal', markers: 'hint' })
  if (!base) return finish(doc, printDocument(doc, ctx, '\n'), ctx, 'document', null)
  return patch(doc, base, ctx, config)
}

/** Patch attempts before giving up on locality and printing the whole document. */
const MAX_ATTEMPTS = 16

const ORDER: Escalation[] = ['none', 'inline', 'textblock', 'block', 'document']
const NEXT: Record<PatchLevel, PatchLevel | null> = { inline: 'textblock', textblock: 'block', block: null }

/**
 * Patch `base.source`, verify, and escalate until the output parses back to `doc`:
 *
 * 1. Patch everything as finely as possible.
 * 2. Compare the parse of the output with `doc` child by child (equal prefix
 *    and suffix); the children in between are bad. Where exactly one child of
 *    a patchable container is bad on both sides, descend into it: the bad
 *    range is found in the innermost such container (an item deep in a list).
 * 3. Escalate in that container, in this order of preference: patched bad
 *    blocks one level (inline → whole text block → whole block); else patched
 *    neighbours of the bad range; else reprint the bad blocks themselves
 *    (untouched blocks can break too, e.g. when a definition changes); else
 *    their neighbours (reprinted with them, separators included). When
 *    nothing is left there, the container itself is the bad block one level
 *    up, ending at the top-level blocks.
 * 4. When nothing is left to escalate, print the whole document. If that is
 *    not faithful either, the last patched output is returned (it disturbs the
 *    rest of the source least).
 */
function patch(doc: Node, base: Bound, ctx: PrintContext, config: Config): ToMarkdownResult {
  const eol = dominantLineEnding(base.source)
  const levels = new Map<BlockKey, PatchLevel>()
  let fallback: ToMarkdownResult | null = null
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    let result: ReturnType<typeof patchDocument>
    let markdown: string
    try {
      result = patchDocument(base, doc, ctx, config.patching, eol, levels)
      markdown = applyEdits(base.source, result.edits)
    } catch (error) {
      // A missing printer is the caller's error; anything else falls back to printing the whole document.
      if (error instanceof MissingPrinterError) throw error
      break
    }
    const escalation = [...result.dirty.values()].reduce<Escalation>((a, d) => (ORDER.indexOf(d.level) > ORDER.indexOf(a) ? d.level : a), result.edits.length ? 'inline' : 'none')
    const res = finish(doc, markdown, ctx, escalation, result.edits.map((e) => trimAffixes(e, base.source)))
    if (res.faithful) return res
    fallback = res
    const expressible = (i: number) => isolatedFaithful(doc.child(i), ctx)
    if (!escalate(levels, result.dirty, badPath(doc, res.bound.doc, config), doc, expressible)) break
  }
  const bom = base.source.startsWith('\uFEFF') ? '\uFEFF' : ''
  const full = finish(doc, bom + printDocument(doc, ctx, eol), ctx, 'document', base.source)
  return full.faithful || !fallback ? full : fallback
}

/** Bad children `[lo, hi]` of the container at `path` (indices into the new document). */
interface BadRange {
  path: number[]
  lo: number
  hi: number
}

function significant(node: Node): number[] {
  const out: number[] = []
  node.forEach((c, _o, i) => {
    if (!isEmptyParagraph(c)) out.push(i)
  })
  return out
}

/**
 * The children of `node` between the longest equal prefix and suffix of
 * `node`'s and `parsed`'s children, descending while exactly one child of a
 * patchable container differs on both sides (and the two agree on type and
 * attrs, so the difference lies inside).
 */
function badPath(node: Node, parsed: Node, config: Config, path: number[] = []): BadRange {
  const sig = significant(node)
  const got = significant(parsed).map((i) => parsed.child(i))
  let p = 0
  while (p < sig.length && p < got.length && semanticEq(node.child(sig[p]!), got[p]!)) p++
  let q = 0
  while (q < sig.length - p && q < got.length - p && semanticEq(node.child(sig[sig.length - 1 - q]!), got[got.length - 1 - q]!)) q++
  if (sig.length - p - q === 1 && got.length - p - q === 1) {
    const mine = node.child(sig[p]!)
    const theirs = got[p]!
    const shallow = (n: Node) => n.type.create(n.attrs)
    if (config.patching[mine.type.name]?.container && mine.type === theirs.type && semanticEq(shallow(mine), shallow(theirs))) {
      return badPath(mine, theirs, config, [...path, sig[p]!])
    }
  }
  const lo = p < sig.length ? sig[p]! : node.childCount
  const hi = sig.length - 1 - q >= p ? sig[sig.length - 1 - q]! : lo - 1
  return hi >= lo ? { path, lo, hi } : { path, lo: Math.max(0, lo - 1), hi: Math.min(node.childCount - 1, lo) }
}

/**
 * Whether a top-level block prints faithfully on its own (with the
 * document's definitions). A bad block that does not is inexpressible, and
 * reprinting its neighbours would not help.
 */
function isolatedFaithful(node: Node, ctx: PrintContext): boolean {
  const lines = ctx.printBlock(node, { parent: node.type.schema.topNodeType.create(), prev: null, next: null, gapBefore: 0, prevMarker: null, nextMarker: null })
  const parsed = ctx.parse(`${lines.join('\n')}\n\n${definitionLines(ctx)}`).doc
  const first = parsed.firstChild
  return isEmptyParagraph(node) || (first !== null && semanticEq(first, node))
}

/** Raise levels for the next attempt (see {@link patch}); false when nothing can be raised. */
function escalate(levels: Map<BlockKey, PatchLevel>, dirty: Map<BlockKey, DirtyInfo>, bad: BadRange, doc: Node, expressible: (index: number) => boolean): boolean {
  let { path, lo, hi } = bad
  for (;;) {
    let container = doc
    for (const i of path) container = container.child(i)
    const count = container.childCount
    const at = path
    const bump = (indices: number[]) => {
      let changed = false
      for (const i of indices) {
        const key = blockKey(at, i)
        const d = dirty.get(key)
        if (!d || d.saturated) continue
        const next = NEXT[levels.get(key) ?? d.level]
        if (next) {
          levels.set(key, next)
          changed = true
        }
      }
      return changed
    }
    const force = (indices: number[]) => {
      let changed = false
      for (const i of indices) {
        const key = blockKey(at, i)
        if (i < 0 || i >= count || levels.get(key) === 'block' || dirty.get(key)?.saturated) continue
        levels.set(key, 'block')
        changed = true
      }
      return changed
    }
    const inRange = Array.from({ length: hi - lo + 1 }, (_, k) => lo + k)
    const around = [lo - 1, hi + 1]
    // Reprinting the neighbours of an inexpressible top-level block cannot help.
    const neighbours = path.length > 0 || inRange.some(expressible)
    if (bump(inRange) || bump(around) || force(inRange) || (neighbours && force(around))) return true
    if (path.length === 0) return false
    lo = hi = path[path.length - 1]!
    path = path.slice(0, -1)
  }
}

/** Canonical print of a whole document with line ending `eol`; ends with `eol` unless empty. */
export function printDocument(doc: Node, ctx: PrintContext, eol: string): string {
  const lines = ctx.printBlock(doc, { parent: doc, prev: null, next: null, gapBefore: 0, prevMarker: null, nextMarker: null })
  return lines.length === 0 ? '' : lines.join(eol) + eol
}

/** `edits`: the patch's edits, or the base source `markdown` replaces whole (`null`: there was none). */
function finish(doc: Node, markdown: string, ctx: PrintContext, escalation: Escalation, edits: readonly Edit[] | string | null): ToMarkdownResult {
  const parsed = ctx.parse(markdown)
  const faithful = semanticEq(parsed.doc, doc)
  const replaced = Array.isArray(edits) ? sortedEdits(edits) : [{ from: 0, to: typeof edits === 'string' ? edits.length : 0, text: markdown }]
  return { markdown, bound: faithful ? rebind(doc, parsed) : parsed, faithful, escalation, edits: replaced }
}

/**
 * `edit` without the bytes its replacement text shares with the replaced
 * source at either end, so an attribute change inside a tag or atom touches
 * only that value. Never splits a surrogate pair or a CRLF.
 */
function trimAffixes(edit: Edit, source: string): Edit {
  const old = source.slice(edit.from, edit.to)
  const text = edit.text
  if (!old || !text) return edit
  const max = Math.min(old.length, text.length)
  let p = 0
  while (p < max && old.charCodeAt(p) === text.charCodeAt(p)) p++
  while (p > 0 && splits(old, p)) p--
  let s = 0
  while (s < max - p && old.charCodeAt(old.length - 1 - s) === text.charCodeAt(text.length - 1 - s)) s++
  while (s > 0 && (splits(old, old.length - s) || splits(text, text.length - s))) s--
  if (p === 0 && s === 0) return edit
  return { from: edit.from + p, to: edit.to - s, text: text.slice(p, text.length - s) }
}

/** Whether offset `i` falls inside a surrogate pair or a CRLF of `s`. */
function splits(s: string, i: number): boolean {
  if (i <= 0 || i >= s.length) return false
  const a = s.charCodeAt(i - 1)
  const b = s.charCodeAt(i)
  return (a >= 0xd800 && a < 0xdc00 && b >= 0xdc00 && b < 0xe000) || (a === 13 && b === 10)
}

/** Edits in application order (by position, ties in creation order), empty ones dropped. */
function sortedEdits(edits: readonly Edit[]): Edit[] {
  return edits
    .map((e, i) => ({ e, i }))
    .filter(({ e }) => e.from !== e.to || e.text !== '')
    .sort((a, b) => a.e.from - b.e.from || a.i - b.i)
    .map(({ e }) => e)
}
