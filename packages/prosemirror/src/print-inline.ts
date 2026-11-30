import type { Mark, Node } from 'prosemirror-model'
import { MissingPrinterError, type PrintContext } from './print-context.ts'
import { markEq } from './semantic-eq.ts'
import { ASCII_PUNCT, UNICODE_PUNCT, charRef, isFlankSpace, isThematicBreak, normalizeLabel, startsCharRef } from './syntax.ts'

/**
 * Where a run of inline content is printed. A whole text block is printed
 * with every flag at its default; a patch printing a slice of a text block
 * passes the source characters around the slice.
 */
export interface InlineOptions {
  /** Marks already open around the output (closed by surrounding source); never closed here. */
  ambient?: readonly Mark[]
  /** Character before the output; `''` at the start of a line. */
  before?: string
  /** Character after the output; `''` at the end of the block, `'\n'` before a line break. */
  after?: string
  /** Whether the output starts at the start of a line (block start or after a break). Default true. */
  lineStart?: boolean
  /**
   * Whether text at a line start could be read as block syntax (`#`, `>`,
   * list markers, fences, …) and must be escaped. Default true; false where
   * only inline syntax is parsed, as in table cells.
   */
  blockSyntax?: boolean
  /** Whether the output ends at the end of a line (block end or before a break). Default true. */
  lineEnd?: boolean
  /** Whether the output starts on the first line of its block (setext underline look-alikes only matter later). Default true. */
  firstLine?: boolean
  /** Whether the output ends an ATX heading, whose closing `#` sequence must not be imitated. */
  atxEnd?: boolean
  /** Whether the output directly follows an emphasis opener (leading whitespace would stop it opening). */
  leadAfterOpener?: boolean
  /** Whether the output directly precedes an emphasis closer (trailing whitespace would stop it closing). */
  trailBeforeCloser?: boolean
}

type Piece =
  | { k: 'text'; text: string; inLink: boolean }
  | { k: 'raw'; text: string }
  | { k: 'break'; text: string }
  | { k: 'delim'; text: string; occ: Occurrence; open: boolean }

/** One opening of a mark, shared by its open and close delimiter pieces. */
interface Occurrence {
  mark: Mark
  /** Whether `_` delimiters are printed as `*`: a hinted `_` that cannot open or close where it stands. */
  star: boolean
}

/** Marks that can be printed on `node`: code-like marks only apply to text. */
function printableMarks(node: Node): readonly Mark[] {
  return node.isText ? node.marks : node.marks.filter((m) => !m.type.spec.code)
}

/** Schema order of a mark type: earlier types nest outside later ones. */
const rank = (m: Mark) => Object.keys(m.type.schema.marks).indexOf(m.type.name)

const hasMark = (marks: readonly Mark[], m: Mark) => marks.some((x) => markEq(x, m))

/**
 * Print inline nodes as Markdown. Line breaks come out as `\n` (the caller
 * adds line endings and container prefixes). Marks are nested by extent:
 * a mark covering more of what follows opens first; marks printing raw
 * content (code spans, autolinks) are innermost.
 */
export function printInline(nodes: readonly Node[], ctx: PrintContext, opts: InlineOptions = {}): string {
  const pieces = buildPieces(nodes, ctx, opts.ambient ?? [])
  for (let round = 0; round < 4; round++) {
    const { out, delims } = assemble(pieces, ctx, opts)
    const bad = delims.filter((d) => !d.occ.star && d.text.includes('_') && !canDelimit(out, d.from, d.to, d.open, '_'))
    if (bad.length === 0) return out
    for (const d of bad) d.occ.star = true
  }
  return assemble(pieces, ctx, opts).out
}

function buildPieces(nodes: readonly Node[], ctx: PrintContext, ambient: readonly Mark[]): Piece[] {
  const pieces: Piece[] = []
  const stack: { mark: Mark; occ: Occurrence; content: Node[] }[] = []
  const markPrinter = (m: Mark) => {
    const p = ctx.printers.marks[m.type.name]
    if (!p) throw new MissingPrinterError('mark', m.type.name)
    return p
  }
  const runOf = (from: number, m: Mark) => {
    const run: Node[] = []
    for (let j = from; j < nodes.length && hasMark(printableMarks(nodes[j]!), m); j++) run.push(nodes[j]!)
    return run
  }
  const close = (keep: number) => {
    while (stack.length > keep) {
      const top = stack.pop()!
      pushDelim(pieces, markPrinter(top.mark).close(top.mark, top.content, ctx), top.occ, false)
    }
  }

  let i = 0
  while (i < nodes.length) {
    const node = nodes[i]!
    const marks = printableMarks(node).filter((m) => !hasMark(ambient, m))
    let keep = 0
    while (keep < stack.length && hasMark(marks, stack[keep]!.mark)) keep++
    const opening = marks.filter((m) => !stack.slice(0, keep).some((s) => markEq(s.mark, m)))
    const raw = opening.filter((m) => markPrinter(m).rawContent?.(m, runOf(i, m), ctx))
    close(keep)
    const ordered = opening
      .filter((m) => !raw.includes(m))
      .map((m) => ({ m, extent: runOf(i, m).reduce((n, x) => n + x.nodeSize, 0) }))
      .sort((a, b) => b.extent - a.extent || rank(a.m) - rank(b.m))
    for (const { m } of ordered) {
      const content = runOf(i, m)
      const occ: Occurrence = { mark: m, star: false }
      pushDelim(pieces, markPrinter(m).open(m, content, ctx), occ, true)
      stack.push({ mark: m, occ, content })
    }
    if (raw.length > 0) {
      // Raw runs cover nodes with exactly this mark set, so nothing opens or closes inside them.
      const same = (n: Node) => n.isText && n.marks.length === node.marks.length && n.marks.every((m, k) => markEq(m, node.marks[k]!))
      let j = i
      while (j < nodes.length && same(nodes[j]!)) j++
      const run = nodes.slice(i, j)
      const sorted = [...raw].sort((a, b) => rank(a) - rank(b))
      for (const m of sorted) pieces.push({ k: 'raw', text: markPrinter(m).open(m, run, ctx) })
      pieces.push({ k: 'raw', text: run.map((n) => n.text!.replace(/\r\n|\r|\n/g, ' ')).join('') })
      for (const m of [...sorted].reverse()) pieces.push({ k: 'raw', text: markPrinter(m).close(m, run, ctx) })
      i = j
      continue
    }
    if (node.isText) pieces.push({ k: 'text', text: node.text!, inLink: node.marks.some((m) => m.type.name === 'link') })
    else {
      const text = ctx.printers.inlines[node.type.name]?.(node, ctx)
      if (text === undefined) throw new MissingPrinterError('node', node.type.name)
      pieces.push(text.endsWith('\n') ? { k: 'break', text } : { k: 'raw', text })
    }
    i++
  }
  close(0)
  return pieces
}

/** Emphasis-like delimiters (runs of `*`, `_` or `~`) get flanking checks; anything else is raw syntax. */
function pushDelim(pieces: Piece[], text: string, occ: Occurrence, open: boolean): void {
  if (text === '') return
  if (/^(?:\*+|_+|~+)$/.test(text)) pieces.push({ k: 'delim', text, occ, open })
  else pieces.push({ k: 'raw', text })
}

interface PlacedDelim {
  from: number
  to: number
  open: boolean
  text: string
  occ: Occurrence
}

function assemble(pieces: readonly Piece[], ctx: PrintContext, opts: InlineOptions): { out: string; delims: PlacedDelim[] } {
  let out = ''
  const delims: PlacedDelim[] = []
  const strict = ctx.style.escape === 'strict'
  const lastChar = () => (out === '' ? (opts.before ?? '') : out[out.length - 1]!)
  let lineStart = opts.lineStart ?? true
  let firstLine = opts.firstLine ?? true
  for (const [idx, piece] of pieces.entries()) {
    const next = pieces[idx + 1]
    const nextChar = next ? pieceText(next, ctx)[0] ?? '' : (opts.after ?? '')
    const atLineEnd = next ? next.k === 'break' : (opts.lineEnd ?? true)
    if (piece.k === 'text') {
      const prev = pieces[idx - 1]
      const afterOpener = prev ? prev.k === 'delim' && prev.open : opts.leadAfterOpener === true
      const beforeCloser = next ? next.k === 'delim' && !next.open : opts.trailBeforeCloser === true
      const guard = prev?.k === 'raw' && prev.text.endsWith(']')
      out += escapeText(piece.text, {
        prev: lastChar(),
        next: nextChar,
        lineStart,
        blockSyntax: opts.blockSyntax !== false,
        lineEnd: atLineEnd,
        firstLine,
        strict,
        defs: ctx,
        encodeLead: afterOpener,
        encodeTrail: beforeCloser,
        guard,
        atxEnd: opts.atxEnd === true && !next,
        inLink: piece.inLink,
      })
    } else if (piece.k === 'delim') {
      const text = pieceText(piece, ctx)
      delims.push({ from: out.length, to: out.length + text.length, open: piece.open, text, occ: piece.occ })
      out += text
    } else out += pieceText(piece, ctx)
    if (piece.k === 'break') {
      lineStart = true
      firstLine = false
    } else if (pieceText(piece, ctx) !== '') lineStart = false
  }
  return { out, delims }
}

function pieceText(piece: Piece, ctx: PrintContext): string {
  if (piece.k !== 'delim') return piece.text
  return piece.occ.star || ctx.style.markers === 'star' ? piece.text.replace(/_/g, '*') : piece.text
}

/** Whether the delimiter run around `[from, to)` of `out` can open (or close) emphasis with `ch`. */
function canDelimit(out: string, from: number, to: number, open: boolean, ch: string): boolean {
  let a = from
  let b = to
  while (a > 0 && out[a - 1] === ch) a--
  while (b < out.length && out[b] === ch) b++
  const before = out[a - 1] ?? ''
  const after = out[b] ?? ''
  const left = !isFlankSpace(after) && (!UNICODE_PUNCT.test(after) || isFlankSpace(before) || UNICODE_PUNCT.test(before))
  const right = !isFlankSpace(before) && (!UNICODE_PUNCT.test(before) || isFlankSpace(after) || UNICODE_PUNCT.test(after))
  if (ch === '*') return open ? left : right
  return open ? left && (!right || UNICODE_PUNCT.test(before)) : right && (!left || UNICODE_PUNCT.test(after))
}

interface EscapeContext {
  prev: string
  next: string
  lineStart: boolean
  blockSyntax: boolean
  lineEnd: boolean
  firstLine: boolean
  strict: boolean
  defs: PrintContext
  /** Encode leading whitespace (the text follows an emphasis opener). */
  encodeLead: boolean
  /** Encode trailing whitespace (the text precedes an emphasis closer). */
  encodeTrail: boolean
  /** The text follows `]`: a leading `(` or `[` would extend the link before it. */
  guard: boolean
  atxEnd: boolean
  /** Inside link text, where brackets would have to balance. */
  inLink: boolean
}

const isSpaceOrEdge = (ch: string) => ch === '' || ch === '\n' || /\s/u.test(ch)
const isAlnum = (ch: string) => /[\p{L}\p{N}]/u.test(ch)

/**
 * Escape plain text so that it reparses as itself. Characters are escaped
 * only where they could start syntax in this position (see the cases below);
 * in strict mode every character that can start inline syntax is escaped.
 */
export function escapeText(text: string, c: EscapeContext): string {
  const clean = text
  const escapeAt = new Set<number>()
  const encodeAt = new Set<number>()
  const len = clean.length

  if (c.lineStart && c.blockSyntax) lineStartEscapes(clean, c, escapeAt, encodeAt)
  if ((c.lineStart || c.encodeLead) && /[ \t]/.test(clean[0] ?? '')) encodeAt.add(0)
  if ((c.lineEnd || c.encodeTrail) && /[ \t]/.test(clean[len - 1] ?? '')) encodeAt.add(len - 1)
  if (c.guard && /[([]/.test(clean[0] ?? '')) escapeAt.add(0)
  if (c.atxEnd) {
    const m = /(^|[ \t])(#+)$/.exec(clean)
    if (m) escapeAt.add(len - m[2]!.length)
  }

  for (let i = 0; i < len; i++) {
    const ch = clean[i]!
    const prev = i > 0 ? clean[i - 1]! : c.prev
    const next = i + 1 < len ? clean[i + 1]! : c.next
    let esc = false
    switch (ch) {
      case '\\':
        esc = c.strict || ASCII_PUNCT.test(next) || next === '\n' || (i + 1 === len && c.lineEnd && next !== '')
        break
      case '*':
        esc = c.strict || !(isSpaceOrEdge(prev) && isSpaceOrEdge(next))
        break
      case '_':
        esc = c.strict || !((isAlnum(prev) && isAlnum(next)) || (isSpaceOrEdge(prev) && isSpaceOrEdge(next)))
        break
      case '`':
        esc = true
        break
      case '<':
        esc = c.strict || /[a-zA-Z/!?]/.test(next)
        break
      case '&':
        esc = startsCharRef(clean, i)
        break
      case '[':
        esc = c.strict || c.inLink || startsReference(clean, i, c.defs)
        break
      case ']':
        esc = c.strict || c.inLink || next === '(' || next === '[' || next === ':'
        break
      case '!':
        esc = next === '['
        break
    }
    if (esc) escapeAt.add(i)
  }
  for (const escaper of c.defs.textEscapes) for (const i of escaper(clean, { before: c.prev, after: c.next, inLink: c.inLink, strict: c.strict })) escapeAt.add(i)

  let out = ''
  for (let i = 0; i < len; i++) {
    const ch = clean[i]!
    if (encodeAt.has(i) || ch === '\n' || ch === '\r') out += charRef(ch)
    else out += escapeAt.has(i) ? `\\${ch}` : ch
  }
  return out
}

/** Whether `[` at `i` starts `[label]` naming a definition, which would become a shortcut reference. */
function startsReference(text: string, i: number, ctx: PrintContext): boolean {
  const close = text.indexOf(']', i + 1)
  if (close < 0) return false
  const inner = text.slice(i + 1, close)
  return inner.trim() !== '' && !inner.includes('[') && ctx.definitions.has(normalizeLabel(inner))
}

/** Escapes for block syntax at the start of a line: the text is the start of its line. */
function lineStartEscapes(text: string, c: EscapeContext, escapeAt: Set<number>, encodeAt: Set<number>): void {
  const line = c.lineEnd ? text : text + (c.next === '\n' ? '' : c.next)
  const wholeLine = c.lineEnd
  if (/^#{1,6}(?:[ \t]|$)/.test(line)) escapeAt.add(0)
  else if (/^[>]/.test(line)) escapeAt.add(0)
  else if (/^[-+*](?:[ \t]|$)/.test(line)) escapeAt.add(0)
  else if (/^(?:`{3,}|~{3,})/.test(line)) escapeAt.add(0)
  else if (wholeLine && (isThematicBreak(text) || (!c.firstLine && /^(?:=+|-+)[ \t]*$/.test(text)))) escapeAt.add(0)
  const ordered = /^(\d{1,9})([.)])(?:[ \t]|$)/.exec(line)
  if (ordered) escapeAt.add(ordered[1]!.length)
  if (/^[ \t]/.test(text)) encodeAt.add(0)
}
