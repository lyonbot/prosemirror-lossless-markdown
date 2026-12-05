import { decodeNamedCharacterReference } from 'decode-named-character-reference'

/** Opening tag at the start of a string: `[1]` tag name, `[2]` attribute list, `[3]` whitespace and `/` before `>`. */
const OPEN_TAG = /^<([A-Za-z][A-Za-z0-9-]*)((?:\s+[^\s"'>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*)(\s*\/?)>/
const ATTR = /(\s+)([^\s"'>/=]+)(?:(\s*=\s*)(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g
/** Attribute names CommonMark accepts in raw HTML. */
const ATTR_NAME = /^[A-Za-z_:][A-Za-z0-9_.:-]*$/

/** The lower-case tag name of the opening tag `html` starts with (`<name` followed by whitespace, `/`, `>` or the end), or `null`. */
export function htmlTagName(html: string): string | null {
  return /^<([A-Za-z][A-Za-z0-9-]*)(?=[\s/>]|$)/.exec(html)?.[1]!.toLowerCase() ?? null
}

/**
 * Attributes of the opening tag `html` starts with, derived on demand: quoted,
 * unquoted and bare (empty value) attributes; character references in values
 * decoded. `{}` when `html` does not start with a tag. Later duplicates are
 * ignored, as in HTML.
 */
export function htmlTagAttributes(html: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const a of scanAttributes(html)?.attrs ?? []) if (!(a.key in out)) out[a.key] = decodeEntities(a.value ?? '')
  return out
}

interface ScannedAttr {
  key: string
  /** Offsets in the scanned string: the attribute with its leading whitespace, and its raw value (without quotes; `null` for a bare attribute). */
  from: number
  to: number
  valueFrom: number
  valueTo: number
  quote: '"' | "'" | '' | null
  value: string | null
}

function scanAttributes(html: string): { attrs: ScannedAttr[]; end: number } | null {
  const open = OPEN_TAG.exec(html)
  if (!open) return null
  const base = 1 + open[1]!.length
  const attrs: ScannedAttr[] = []
  for (const m of open[2]!.matchAll(ATTR)) {
    const from = base + m.index
    const to = from + m[0].length
    const raw = m[4] ?? m[5] ?? m[6] ?? null
    const quote = m[4] !== undefined ? '"' : m[5] !== undefined ? "'" : m[6] !== undefined ? '' : null
    const valueTo = raw === null ? to : quote ? to - 1 : to
    attrs.push({ key: m[2]!.toLowerCase(), from, to, valueFrom: raw === null ? to : valueTo - raw.length, valueTo, quote, value: raw })
  }
  return { attrs, end: base + open[2]!.length }
}

/** Unquoted HTML attribute values may not be empty or contain these. */
const UNQUOTED_SAFE = /^[^\s"'=<>`]+$/

function encodeValue(value: string, quote: '"' | "'"): string {
  const enc = value.replace(/&/g, '&amp;').replace(/\r\n?|\n/g, '&#10;')
  return quote === '"' ? enc.replace(/"/g, '&quot;') : enc.replace(/'/g, '&#39;')
}

/**
 * `html` with attributes of its opening tag changed: a string sets the value,
 * `null` removes the attribute. Everything else is kept as written: the
 * order, other attributes, the spelling of the name and the quote style
 * (switching only when a value cannot be written in it; a bare attribute set
 * to `''` stays bare). New attributes are appended after the last one, as
 * `name="value"`. Values are written so {@link htmlTagAttributes} reads them
 * back exactly. Returns `html` unchanged when it does not start with an
 * opening tag; throws on an attribute name raw HTML cannot contain.
 */
export function setTagAttributes(html: string, changes: Readonly<Record<string, string | null | undefined>>): string {
  const scanned = scanAttributes(html)
  if (!scanned) return html
  const edits: { from: number; to: number; text: string }[] = []
  for (const [name, value] of Object.entries(changes)) {
    if (value === undefined) continue
    if (!ATTR_NAME.test(name)) throw new SyntaxError(`Invalid attribute name: ${JSON.stringify(name)}`)
    const key = name.toLowerCase()
    const hits = scanned.attrs.filter((a) => a.key === key)
    if (value === null) {
      for (const a of hits) edits.push({ from: a.from, to: a.to, text: '' })
      continue
    }
    const a = hits[0]
    if (!a) {
      edits.push({ from: scanned.end, to: scanned.end, text: ` ${name}="${encodeValue(value, '"')}"` })
      continue
    }
    if (decodeEntities(a.value ?? '') === value) continue
    if (a.value === null) edits.push({ from: a.to, to: a.to, text: `="${encodeValue(value, '"')}"` })
    else if (a.quote === '') {
      if (UNQUOTED_SAFE.test(value) && !value.includes('&')) edits.push({ from: a.valueFrom, to: a.valueTo, text: value })
      else edits.push({ from: a.valueFrom, to: a.valueTo, text: `"${encodeValue(value, '"')}"` })
    } else {
      const q = a.quote!
      const keep = !value.includes(q) || value.includes(q === '"' ? "'" : '"')
      if (keep) edits.push({ from: a.valueFrom, to: a.valueTo, text: encodeValue(value, q) })
      else {
        const other = q === '"' ? "'" : '"'
        edits.push({ from: a.valueFrom - 1, to: a.valueTo + 1, text: `${other}${encodeValue(value, other)}${other}` })
      }
    }
  }
  edits.sort((x, y) => y.from - x.from)
  let out = html
  for (const e of edits) out = out.slice(0, e.from) + e.text + out.slice(e.to)
  return out
}

export function decodeEntities(value: string): string {
  return value.replace(/&(#[0-9]{1,7}|#[xX][0-9a-fA-F]{1,6}|[a-zA-Z][a-zA-Z0-9]{0,31});/g, (whole, body: string) => {
    if (body[0] !== '#') return decodeNamedCharacterReference(body) || whole
    const code = Number.parseInt(body.slice(body[1] === 'x' || body[1] === 'X' ? 2 : 1), body[1] === 'x' || body[1] === 'X' ? 16 : 10)
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole
  })
}
