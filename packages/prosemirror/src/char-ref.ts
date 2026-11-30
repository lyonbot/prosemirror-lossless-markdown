import { decodeNamedCharacterReference } from 'decode-named-character-reference'

/**
 * Decode a complete character reference as written in the source (`&copy;`,
 * `&#35;`, `&#X22;`). Matches micromark: numeric references to NUL, surrogates,
 * non-characters, control characters (except tab, line feed, form feed and
 * carriage return) or beyond U+10FFFF decode to U+FFFD. Returns `undefined`
 * for anything that is not a valid reference.
 */
export function decodeCharacterReference(raw: string): string | undefined {
  const body = raw.slice(1, -1)
  if (body.startsWith('#')) {
    const hex = body[1] === 'x' || body[1] === 'X'
    const code = Number.parseInt(body.slice(hex ? 2 : 1), hex ? 16 : 10)
    return Number.isNaN(code) ? undefined : fromNumeric(code)
  }
  return decodeNamedCharacterReference(body) || undefined
}

function fromNumeric(code: number): string {
  const invalid =
    code < 9 ||
    code === 11 ||
    (code > 13 && code < 32) ||
    (code > 126 && code < 160) ||
    (code > 0xd7ff && code < 0xe000) ||
    (code > 0xfdcf && code < 0xfdf0) ||
    (code & 0xffff) === 0xffff ||
    (code & 0xffff) === 0xfffe ||
    code > 0x10ffff
  return invalid ? '�' : String.fromCodePoint(code)
}
