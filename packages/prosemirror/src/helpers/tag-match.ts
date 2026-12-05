/**
 * Which HTML elements a helper or component claims: a selector string, a
 * list of them (any may match), or a predicate over the opening tag.
 *
 * Selectors are a small CSS subset: an optional tag name, then any number of
 * `.class`, `[attr]` and `[attr=value]` (value bare, `'…'` or `"…"`); a comma
 * separates alternatives. Examples: `'x-badge'`, `'span.badge'`,
 * `'span[data-kind=badge]'`, `'[data-kind]'`, `'x-a, x-b'`. Tag and attribute
 * names compare case-insensitively, classes and values exactly.
 */
export type TagMatch = string | readonly string[] | TagMatcher

/** Predicate form of {@link TagMatch}: `tag` lower case, `attrs` as {@link htmlTagAttributes} reads them. */
export type TagMatcher = (tag: string, attrs: Readonly<Record<string, string>>) => boolean

/** One compound selector: every part must hold. */
interface Compound {
  tag: string | null
  classes: string[]
  attrs: { name: string; value: string | null }[]
}

const NAME = /[A-Za-z_:][A-Za-z0-9_.:-]*/y
const TAG = /[A-Za-z][A-Za-z0-9-]*|\*/y
const CLASS = /[^\s.[\],#>~+:]+/y

function parseCompound(text: string): Compound {
  const out: Compound = { tag: null, classes: [], attrs: [] }
  let i = 0
  const read = (re: RegExp): string | null => {
    re.lastIndex = i
    const m = re.exec(text)
    if (!m) return null
    i = re.lastIndex
    return m[0]
  }
  const tag = read(TAG)
  if (tag && tag !== '*') out.tag = tag.toLowerCase()
  while (i < text.length) {
    const c = text[i++]
    if (c === '.') {
      const cls = read(CLASS)
      if (!cls) break
      out.classes.push(cls)
    } else if (c === '[') {
      const name = read(NAME)
      if (!name) break
      let value: string | null = null
      if (text[i] === '=') {
        i++
        const q = text[i]
        if (q === '"' || q === "'") {
          const end = text.indexOf(q, i + 1)
          if (end < 0) break
          value = text.slice(i + 1, end)
          i = end + 1
        } else {
          const end = text.indexOf(']', i)
          if (end < 0) break
          value = text.slice(i, end).trim()
          i = end
        }
      }
      if (text[i++] !== ']') break
      out.attrs.push({ name: name.toLowerCase(), value })
    } else {
      i = -1
      break
    }
  }
  if (i !== text.length || (!tag && !out.classes.length && !out.attrs.length)) throw new SyntaxError(`Unsupported tag selector: ${JSON.stringify(text)}`)
  return out
}

/** Split on commas outside brackets and quotes. */
function splitList(text: string): string[] {
  const out: string[] = []
  let depth = 0
  let quote = ''
  let start = 0
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!
    if (quote) {
      if (c === quote) quote = ''
    } else if (c === '"' || c === "'") quote = c
    else if (c === '[') depth++
    else if (c === ']') depth--
    else if (c === ',' && depth === 0) {
      out.push(text.slice(start, i))
      start = i + 1
    }
  }
  out.push(text.slice(start))
  return out.map((s) => s.trim())
}

function compounds(match: string | readonly string[]): Compound[] {
  return (typeof match === 'string' ? [match] : match).flatMap(splitList).map(parseCompound)
}

function matchesCompound(c: Compound, tag: string, attrs: Readonly<Record<string, string>>): boolean {
  if (c.tag !== null && c.tag !== tag) return false
  if (c.classes.length) {
    const have = (attrs.class ?? '').split(/\s+/)
    if (!c.classes.every((k) => have.includes(k))) return false
  }
  return c.attrs.every((a) => a.name in attrs && (a.value === null || attrs[a.name] === a.value))
}

/** A predicate for `match`; throws a `SyntaxError` on a selector outside the supported subset. */
export function tagMatcher(match: TagMatch): TagMatcher {
  if (typeof match === 'function') return match
  const list = compounds(match)
  return (tag, attrs) => list.some((c) => matchesCompound(c, tag, attrs))
}

/**
 * An opening tag that `match` accepts, for newly created elements: the first
 * selector's tag (or `fallback`), classes and attributes. A predicate gives
 * `<fallback>`, which it may reject; such types need their own default.
 */
export function tagTemplate(match: TagMatch, fallback: string): { tag: string; open: string } {
  if (typeof match === 'function') return { tag: fallback, open: `<${fallback}>` }
  const c = compounds(match)[0]!
  const tag = c.tag ?? fallback
  const parts = [tag]
  if (c.classes.length) parts.push(`class="${c.classes.join(' ')}"`)
  for (const a of c.attrs) if (a.name !== 'class') parts.push(a.value === null ? a.name : `${a.name}="${a.value.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}"`)
  return { tag, open: `<${parts.join(' ')}>` }
}

/** Whether `tag` is a custom-element name: it contains a hyphen (`x-badge`). Such names never collide with standard HTML. */
export const isCustomElementName = (tag: string): boolean => tag.includes('-')
