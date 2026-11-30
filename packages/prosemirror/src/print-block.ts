import type { Mark, Node } from 'prosemirror-model'
import { fromMarkdown } from './from-markdown.ts'
import type { BlockEnv, BlockPrinter, InlinePrinter, InlineStyle, MarkPrinter, PrintContext, Printers } from './print-context.ts'
import { type InlineOptions, printInline } from './print-inline.ts'
import { semanticEq } from './semantic-eq.ts'
import { escapeDecoded, isThematicBreak, linkDestination, linkTitle, longestRun, normalizeLabel } from './syntax.ts'

/**
 * Blank lines a container can start with, which give leading empty
 * paragraphs a place: any number in the document and blockquotes, one in a
 * list item, none elsewhere.
 */
export function leadingBlankLines(container: Node, empties: number): number {
  const name = container.type.name
  if (name === 'doc' || name === 'blockquote') return empties
  return name === 'list_item' ? Math.min(1, empties) : 0
}

/** Whether a node prints as nothing: an empty paragraph (see `semanticEq`). */
export function isEmptyParagraph(node: Node): boolean {
  return node.type.name === 'paragraph' && node.childCount === 0
}

const isList = (node: Node | null) => node !== null && (node.type.name === 'bullet_list' || node.type.name === 'ordered_list')

/**
 * Blank lines between two printed siblings. Inside tight lists there are
 * none, except where two paragraphs would otherwise merge (which loosens the
 * list: such a document has no tight Markdown form).
 */
export function gapBetween(prev: Node, next: Node, tight: boolean): number {
  if (!tight) return 1
  return prev.type.name === 'paragraph' && next.type.name === 'paragraph' ? 1 : 0
}

/** Siblings surrounding a printed sequence, for gap and marker decisions. */
export interface SequenceContext {
  prev?: Node | null
  prevMarker?: string | null
  next?: Node | null
  nextMarker?: string | null
}

/** A printed run of sibling blocks. */
export interface Sequence {
  lines: string[]
  /**
   * Empty paragraphs before the first printed block and after the last one
   * (they print nothing themselves). When no block is printed, all of them
   * count as `trailing`.
   */
  leading: number
  trailing: number
  /** First and last printed (non-empty-paragraph) blocks. */
  first: Node | null
  last: Node | null
}

/**
 * Print sibling blocks of `parent` separated by blank lines. Each empty
 * paragraph between two printed blocks adds one blank line outside tight
 * lists, so it keeps a place in the source; inside tight lists it prints
 * nothing.
 */
export function printSequence(parent: Node, children: readonly Node[], ctx: PrintContext, tight: boolean, around: SequenceContext = {}): Sequence {
  const lines: string[] = []
  let prev: Node | null = around.prev ?? null
  let prevMarker = around.prevMarker ?? null
  let prevLine: string | null = null
  let first: Node | null = null
  let last: Node | null = null
  let pending = 0
  let leading = 0
  const printable = children.filter((c) => !isEmptyParagraph(c))
  let k = 0
  for (const child of children) {
    if (isEmptyParagraph(child)) {
      pending++
      continue
    }
    const next = printable[k + 1] ?? around.next ?? null
    const gapBefore = prev ? gapBetween(prev, child, tight) : 0
    if (first === null) leading = pending
    else for (let i = 0; i < gapBefore + (tight ? 0 : pending); i++) lines.push('')
    pending = 0
    const env: BlockEnv = {
      parent,
      prev,
      next,
      gapBefore,
      prevMarker: isList(prev) ? prevMarker : null,
      nextMarker: k + 1 < printable.length ? null : (around.nextMarker ?? null),
      prevLine,
    }
    const printed = ctx.printBlock(child, env)
    prevLine = printed[printed.length - 1] ?? null
    lines.push(...printed)
    prevMarker = isList(child) ? listMarkerOf(printed[0] ?? '') : null
    prev = child
    first ??= child
    last = child
    k++
  }
  return { lines, leading, trailing: pending, first, last }
}

/** The marker character of a printed list's first line (`-`, `*`, `+`, `.` or `)`). */
export function listMarkerOf(line: string): string | null {
  return /^\s*(?:\d{1,9}([.)])|([-+*]))/.exec(line)?.slice(1).find((x) => x !== undefined) ?? null
}

/** Lines prefixed by a container prefix; blank lines get the prefix without trailing spaces. */
export function prefixLines(lines: readonly string[], first: string, rest: string): string[] {
  return lines.map((l, i) => {
    const p = i === 0 ? first : rest
    return l === '' ? p.trimEnd() : p + l
  })
}

const doc: BlockPrinter = (node, ctx) => {
  const seq = printSequence(node, childrenOf(node), ctx, false)
  // Only empty paragraphs: the first is the document's placeholder, each other one gets a blank line.
  if (seq.first === null) return Array<string>(Math.max(0, seq.trailing - 1)).fill('')
  return [...Array<string>(seq.leading).fill(''), ...seq.lines, ...Array<string>(seq.trailing).fill('')]
}

function childrenOf(node: Node): Node[] {
  const out: Node[] = []
  node.forEach((c) => out.push(c))
  return out
}

const blockquote: BlockPrinter = (node, ctx) => {
  const seq = printSequence(node, childrenOf(node), ctx, false)
  if (seq.first === null) return Array<string>(Math.max(1, seq.trailing)).fill('>')
  return prefixLines([...Array<string>(seq.leading).fill(''), ...seq.lines, ...Array<string>(seq.trailing).fill('')], '> ', '> ')
}

/** A marker unlike the neighbouring lists' markers: adjacent lists with one marker would merge. */
function pickMarker(preferred: string, choices: readonly string[], env: BlockEnv): string {
  const taken = (m: string) => (isList(env.prev) && env.prevMarker === m) || (isList(env.next) && env.nextMarker === m)
  if (!taken(preferred)) return preferred
  return choices.find((m) => !taken(m)) ?? preferred
}

function list(ordered: boolean): BlockPrinter {
  return (node, ctx, env) => {
    const tight = node.attrs.tight !== false
    const hint = String(ordered ? node.attrs.delimiter : node.attrs.marker)
    const marker = ordered ? pickMarker(hint === ')' ? ')' : '.', ['.', ')'], env) : pickMarker('-+*'.includes(hint) && hint ? hint : '-', ['-', '*', '+'], env)
    const start = Number(node.attrs.start ?? 1)
    const lines: string[] = []
    const items = childrenOf(node)
    for (const [i, item] of items.entries()) {
      if (i > 0 && !tight) lines.push('')
      const listMarker = ordered ? `${start + i}${marker}` : marker
      lines.push(...ctx.printBlock(item, { parent: node, prev: items[i - 1] ?? null, next: items[i + 1] ?? null, gapBefore: i > 0 && !tight ? 1 : 0, prevMarker: null, nextMarker: null, listMarker }))
    }
    return lines
  }
}

const listItem: BlockPrinter = (node, ctx, env) => {
  const marker = env.listMarker ?? '-'
  const seq = printSequence(node, childrenOf(node), ctx, env.parent.attrs.tight !== false)
  if (seq.lines.length === 0) return [marker]
  // An item may start with one blank line, which gives a leading empty paragraph its place.
  return prefixLines([...(seq.leading > 0 ? [''] : []), ...seq.lines], `${marker} `, ' '.repeat(marker.length + 1))
}

const paragraph: BlockPrinter = (node, ctx) => {
  if (node.childCount === 0) return []
  return verified(node, ctx, (c) => inlineLines(node, c, {}))
}

/** Print a text block's content as lines; a trailing break (which Markdown cannot express) is dropped. */
function inlineLines(node: Node, ctx: PrintContext, opts: InlineOptions): string[] {
  return printInline(childrenOf(node), ctx, opts).replace(/\n$/, '').split('\n')
}

const BREAKS = new Set(['hard_break', 'soft_break'])

const heading: BlockPrinter = (node, ctx) => {
  const level = Number(node.attrs.level)
  let hasBreak = false
  node.forEach((c) => {
    if (BREAKS.has(c.type.name)) hasBreak = true
  })
  const setext = level <= 2 && node.childCount > 0 && (node.attrs.style === 'setext' || hasBreak)
  return verified(node, ctx, (c) => {
    if (setext) {
      const lines = inlineLines(node, c, {})
      const width = Math.max(3, [...(lines[lines.length - 1] ?? '')].length)
      return [...lines, (level === 1 ? '=' : '-').repeat(width)]
    }
    const hashes = '#'.repeat(level)
    if (node.childCount === 0) return [hashes]
    return [`${hashes} ${printInline(childrenOf(node), c, { atxEnd: true }).replace(/\n/g, ' ')}`]
  })
}

const STYLES: readonly InlineStyle[] = [
  { escape: 'minimal', markers: 'hint' },
  { escape: 'strict', markers: 'hint' },
  { escape: 'strict', markers: 'star' },
]

/**
 * Print a text block with the context's inline style; if a re-parse of the
 * lines (with the document's definitions) does not give the node back, retry
 * with stricter styles. The first style that round-trips wins; if none does,
 * the first attempt is returned (the caller's verification reports it).
 */
export function verified(node: Node, ctx: PrintContext, render: (ctx: PrintContext) => string[]): string[] {
  const start = STYLES.findIndex((s) => s.escape === ctx.style.escape && s.markers === ctx.style.markers)
  let firstAttempt: string[] | null = null
  for (const style of STYLES.slice(Math.max(0, start))) {
    const lines = render(style === ctx.style ? ctx : { ...ctx, style })
    firstAttempt ??= lines
    if (reparsesAs(lines, node, ctx)) return lines
  }
  return firstAttempt!
}

const definitionSources = new WeakMap<PrintContext['definitions'], string>()

/** The document's definitions as Markdown lines, for parsing a block out of context. */
export function definitionLines(ctx: PrintContext): string {
  let defs = definitionSources.get(ctx.definitions)
  if (defs === undefined) {
    defs = [...ctx.definitions].map(([id, d]) => `[${id}]: ${linkDestination(d.url)}${linkTitle(d.title)}`).join('\n')
    definitionSources.set(ctx.definitions, defs)
  }
  return defs
}

function reparsesAs(lines: readonly string[], node: Node, ctx: PrintContext): boolean {
  const defs = definitionLines(ctx)
  const doc = fromMarkdown(`${lines.join('\n')}\n\n${defs}\n`, ctx.parseOptions).doc
  const blocks: Node[] = []
  doc.forEach((c) => {
    if (c.type.name !== 'definition') blocks.push(c)
  })
  return blocks.length === 1 && semanticEq(blocks[0]!, node)
}

const codeBlock: BlockPrinter = (node, _ctx, env) => {
  const text = node.textContent
  const info = String(node.attrs.info ?? '')
  const lines = text === '' ? [] : text.split('\n')
  const blank = (l: string | undefined) => l === undefined || /^[ \t]*$/.test(l)
  const indentable =
    node.attrs.style === 'indented' &&
    info === '' &&
    lines.length > 0 &&
    !blank(lines[0]) &&
    !blank(lines[lines.length - 1]) &&
    !isList(env.prev) &&
    !(env.prev?.type.name === 'code_block' && (env.prevLine != null ? env.prevLine.startsWith('    ') : env.prev.attrs.style === 'indented')) &&
    !(env.next?.type.name === 'code_block' && env.next.attrs.style === 'indented') &&
    !(env.prev !== null && env.gapBefore === 0)
  if (indentable) return lines.map((l) => (l === '' ? '' : `    ${l}`))
  let fence = node.attrs.fence === '~' || info.includes('`') ? '~' : '`'
  if (fence === '`' && info.includes('`')) fence = '~'
  const inner = Math.max(0, ...lines.map((l) => (new RegExp(`^ {0,3}(\\${fence}+)`).exec(l)?.[1]!.length ?? 0)))
  const size = Math.max(3, Number(node.attrs.fenceLength) || 3, inner + 1)
  const marker = fence.repeat(size)
  return [`${marker}${escapeDecoded(info)}`, ...lines, marker]
}

const horizontalRule: BlockPrinter = (node, _ctx, env) => {
  const markup = String(node.attrs.markup ?? '').trim()
  const valid = isThematicBreak(markup) ? markup : '---'
  // Without a blank line, a dash rule under a paragraph would underline it as a setext heading.
  if (valid.startsWith('-') && env.prev?.type.name === 'paragraph' && env.gapBefore === 0) return ['***']
  return [valid]
}

/** A value ending in a line ending (an unclosed block running to the end of the input) only reproduces at the end of the document. */
const htmlBlock: BlockPrinter = (node) => String(node.attrs.value ?? '').replace(/(?:\r\n|\r|\n)$/, '').split(/\r\n|\r|\n/)

const definition: BlockPrinter = (node) => {
  const id = String(node.attrs.identifier ?? '')
  const hint = String(node.attrs.label ?? '')
  const label = hint !== '' && normalizeLabel(hint) === normalizeLabel(id) ? hint : id
  return [`[${label}]: ${linkDestination(String(node.attrs.url ?? ''))}${linkTitle((node.attrs.title as string | null) ?? null)}`]
}

const hardBreak: InlinePrinter = (node) => (node.attrs.style === 'spaces' ? '  \n' : '\\\n')
const softBreak: InlinePrinter = () => '\n'
const htmlInline: InlinePrinter = (node) => String(node.attrs.value ?? '')

/** The definition a reference hint resolves to, if it resolves to exactly this destination and title. */
function resolves(label: unknown, href: unknown, title: unknown, ctx: PrintContext): boolean {
  if (typeof label !== 'string' || label === '') return false
  const def = ctx.definitions.get(normalizeLabel(label))
  return def !== undefined && def.url === href && def.title === (title ?? null)
}

/** Text safe to use verbatim as a collapsed or shortcut reference label. */
const plainLabel = (text: string) => !/[\\[\]*_`<>&!\n]/.test(text) && text.trim() !== ''

const image: InlinePrinter = (node, ctx) => {
  const { src, alt, title, kind, label } = node.attrs as { src: string; alt: string; title: string | null; kind: string; label: string | null }
  const altText = String(alt ?? '')
  const printedAlt = escapeDecoded(altText.replace(/\n/g, ' '), '[]*_`<!')
  if (kind !== 'inline' && resolves(label, src, title, ctx)) {
    if ((kind === 'collapsed' || kind === 'shortcut') && plainLabel(altText) && normalizeLabel(altText) === normalizeLabel(label!)) {
      return kind === 'collapsed' ? `![${altText}][]` : `![${altText}]`
    }
    return `![${printedAlt}][${label}]`
  }
  return `![${printedAlt}](${linkDestination(String(src ?? ''))}${linkTitle(title ?? null)})`
}

const AUTOLINK_URI = /^[a-zA-Z][a-zA-Z0-9+.-]{1,31}:[^\x00-\x20<>]*$/
const AUTOLINK_EMAIL = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/

function textOf(content: readonly Node[]): string | null {
  if (!content.every((n) => n.isText)) return null
  return content.map((n) => n.text).join('')
}

function isAutolink(mark: Mark, content: readonly Node[]): boolean {
  if (mark.attrs.kind !== 'autolink' || mark.attrs.title !== null) return false
  const first = content[0]
  if (!first || !content.every((n) => n.isText && n.marks.length === first.marks.length && n.marks.every((m, i) => m.eq(first.marks[i]!)))) return false
  const text = textOf(content)
  if (text === null) return false
  const href = String(mark.attrs.href)
  return (href === text && AUTOLINK_URI.test(text)) || (href === `mailto:${text}` && AUTOLINK_EMAIL.test(text))
}

/** How a link closes: reference forms when their definition resolves to this link, inline otherwise. */
function linkClose(mark: Mark, content: readonly Node[], ctx: PrintContext): string {
  const { href, title, kind, label } = mark.attrs as { href: string; title: string | null; kind: string; label: string | null }
  if (kind !== 'inline' && kind !== 'autolink' && resolves(label, href, title, ctx)) {
    const text = textOf(content)
    const plain = text !== null && plainLabel(text) && normalizeLabel(text) === normalizeLabel(label!)
    if (kind === 'collapsed' && plain) return '][]'
    if (kind === 'shortcut' && plain) return ']'
    return `][${label}]`
  }
  return `](${linkDestination(String(href ?? ''))}${linkTitle(title ?? null)})`
}

const link: MarkPrinter = {
  open: (mark, content) => (isAutolink(mark, content) ? '<' : '['),
  close: (mark, content, ctx) => (isAutolink(mark, content) ? '>' : linkClose(mark, content, ctx)),
  rawContent: (mark, content) => isAutolink(mark, content),
}

function emphasis(size: number): MarkPrinter {
  const delim = (mark: Mark) => (mark.attrs.marker === '_' ? '_' : '*').repeat(size)
  return { open: delim, close: delim }
}

/** Code span fence: the shortest backtick run absent from the content; padded where the content would otherwise be trimmed or merge with the fence. */
function codeFence(content: readonly Node[]): { fence: string; pad: string } {
  const text = content.map((n) => n.text ?? '').join('').replace(/\r\n|\r|\n/g, ' ')
  const runs = new Set((text.match(/`+/g) ?? []).map((r) => r.length))
  let size = 1
  while (runs.has(size)) size++
  const pad = text.startsWith('`') || text.endsWith('`') || (text.startsWith(' ') && text.endsWith(' ') && text.trim() !== '') ? ' ' : ''
  return { fence: '`'.repeat(size), pad }
}

const code: MarkPrinter = {
  open: (_mark, content) => {
    const { fence, pad } = codeFence(content)
    return fence + pad
  },
  close: (_mark, content) => {
    const { fence, pad } = codeFence(content)
    return pad + fence
  },
  rawContent: () => true,
}

/** Printers for the default schema. */
export const defaultPrinters: Printers = {
  blocks: {
    doc,
    paragraph,
    heading,
    blockquote,
    bullet_list: list(false),
    ordered_list: list(true),
    list_item: listItem,
    code_block: codeBlock,
    horizontal_rule: horizontalRule,
    html_block: htmlBlock,
    definition,
  },
  inlines: { hard_break: hardBreak, soft_break: softBreak, image, html_inline: htmlInline },
  marks: { em: emphasis(1), strong: emphasis(2), code, link },
}

/** Merge handler tables over the defaults (an explicit `undefined` removes a default). */
export function mergePrinters(extra: Partial<{ [K in keyof Printers]: Partial<Printers[K]> }> = {}): Printers {
  return {
    blocks: { ...defaultPrinters.blocks, ...extra.blocks },
    inlines: { ...defaultPrinters.inlines, ...extra.inlines },
    marks: { ...defaultPrinters.marks, ...extra.marks },
  }
}
