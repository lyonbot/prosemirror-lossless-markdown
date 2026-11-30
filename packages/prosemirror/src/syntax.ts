import { normalizeIdentifier } from 'micromark-util-normalize-identifier'
import { decodeCharacterReference } from './char-ref.ts'

/**
 * Small CommonMark syntax predicates and formatters shared by the printers.
 * Each mirrors one rule of the CommonMark spec; none of them looks at more
 * than the string it is given.
 */

/** ASCII punctuation: the characters a backslash can escape. */
export const ASCII_PUNCT = /[!-/:-@[-`{-~]/

/** Unicode punctuation or symbol, as CommonMark's flanking rules define punctuation. */
export const UNICODE_PUNCT = /[\p{P}\p{S}]/u

/** Unicode whitespace for flanking purposes; the empty string stands for a line edge. */
export function isFlankSpace(ch: string): boolean {
  return ch === '' || /\s/u.test(ch)
}

/** Normalised reference label, as link references match definitions. */
export function normalizeLabel(label: string): string {
  return normalizeIdentifier(label).toLowerCase()
}

/** Whether `text` at `i` starts something that decodes as a character reference. */
export function startsCharRef(text: string, i: number): boolean {
  const m = /^&(?:#[0-9]{1,7}|#[xX][0-9a-fA-F]{1,6}|[a-zA-Z][a-zA-Z0-9]{0,31});/.exec(text.slice(i, i + 40))
  return m !== null && decodeCharacterReference(m[0]) !== undefined
}

/** Numeric character reference for a single character. */
export function charRef(ch: string): string {
  return `&#${ch.codePointAt(0)};`
}

/**
 * Escape a string that is decoded with backslash escapes and character
 * references but has no other syntax (link destinations and titles, info
 * strings): backslashes before punctuation and `&` starting a reference, plus
 * every character in `extra`.
 */
export function escapeDecoded(text: string, extra = ''): string {
  let out = ''
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!
    const escape = extra.includes(ch) || (ch === '\\' && (i + 1 === text.length || ASCII_PUNCT.test(text[i + 1]!))) || (ch === '&' && startsCharRef(text, i))
    out += escape ? `\\${ch}` : ch
  }
  return out
}

/** A link or image destination: bare when unambiguous, otherwise `<…>`. */
export function linkDestination(url: string): string {
  if (url === '' || /[\s<>\x00-\x1f\x7f]/.test(url) || !balancedParens(url) || url.startsWith('<')) {
    return `<${escapeDecoded(url, '<>').replace(/\n/g, '%0A')}>`
  }
  return escapeDecoded(url)
}

function balancedParens(url: string): boolean {
  let depth = 0
  for (let i = 0; i < url.length; i++) {
    const ch = url[i]
    if (ch === '\\') i++
    else if (ch === '(') depth++
    else if (ch === ')' && --depth < 0) return false
  }
  return depth === 0
}

/** A link title with its delimiters, or `''` for none. Titles may not contain a blank line. */
export function linkTitle(title: string | null): string {
  if (title === null) return ''
  return ` "${escapeDecoded(title, '"')}"`
}

/** Whether `line` (without prefix) is a thematic break. */
export function isThematicBreak(line: string): boolean {
  return /^ {0,3}(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$/.test(line)
}

/** Length of the longest run of `ch` in `text`. */
export function longestRun(text: string, ch: string): number {
  let best = 0
  let run = 0
  for (const c of text) {
    run = c === ch ? run + 1 : 0
    best = Math.max(best, run)
  }
  return best
}

/** Visual column of `offset` within its line, expanding tabs to multiples of 4. */
export function columnAt(source: string, offset: number): number {
  let start = offset
  while (start > 0 && source[start - 1] !== '\n' && source[start - 1] !== '\r') start--
  let col = 0
  for (let i = start; i < offset; i++) col = source[i] === '\t' ? col + 4 - (col % 4) : col + 1
  return col
}

/** The most frequent line ending of `source`; `\n` when it has none. */
export function dominantLineEnding(source: string): string {
  let crlf = 0
  let lf = 0
  let cr = 0
  for (let i = 0; i < source.length; i++) {
    const c = source[i]
    if (c === '\r') {
      if (source[i + 1] === '\n') {
        crlf++
        i++
      } else cr++
    } else if (c === '\n') lf++
  }
  if (crlf > lf && crlf >= cr) return '\r\n'
  if (cr > lf && cr > crlf) return '\r'
  return '\n'
}
