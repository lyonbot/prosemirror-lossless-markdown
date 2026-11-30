/** A 1-based line and column; the column counts UTF-16 code units, like micromark's `Point`. */
export interface LinePosition {
  line: number
  column: number
}

/**
 * Converts between UTF-16 offsets and line/column positions of one source string.
 *
 * Built once in O(n); every lookup is O(log lines). `\n`, `\r\n` and a lone `\r`
 * each count as exactly one line terminator, so a source ending in a terminator
 * has a final empty line, and an empty source has one empty line.
 *
 * All methods clamp instead of throwing (except {@link lineRange} for a missing
 * line): offsets to `[0, source.length]`, lines to `[1, lineCount]`, columns to
 * `[1, lineLength + 1]` — the last being the position just before the terminator.
 * An offset between the `\r` and `\n` of a CRLF is not a position micromark can
 * produce; it is reported as the end of its line, so it does not round-trip.
 */
export class LineIndex {
  readonly #starts: number[] = [0]
  readonly #ends: number[] = []
  readonly #length: number

  constructor(source: string) {
    this.#length = source.length
    for (let i = 0; i < source.length; i++) {
      const c = source.charCodeAt(i)
      if (c !== 10 && c !== 13) continue
      this.#ends.push(i)
      if (c === 13 && source.charCodeAt(i + 1) === 10) i++
      this.#starts.push(i + 1)
    }
    this.#ends.push(source.length)
  }

  /** Number of lines, at least 1. */
  get lineCount(): number {
    return this.#starts.length
  }

  /** `[start, end)` offsets of a 1-based line, excluding its terminator. Throws `RangeError` outside `[1, lineCount]`. */
  lineRange(line: number): [start: number, end: number] {
    if (!Number.isInteger(line) || line < 1 || line > this.lineCount) throw new RangeError(`line ${line} out of range`)
    return [this.#starts[line - 1]!, this.#ends[line - 1]!]
  }

  /** Position of an offset (clamped to `[0, source.length]`). */
  positionAt(offset: number): LinePosition {
    const o = Math.min(Math.max(offset, 0), this.#length)
    let lo = 0
    let hi = this.#starts.length - 1
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1
      if (this.#starts[mid]! <= o) lo = mid
      else hi = mid - 1
    }
    return { line: lo + 1, column: Math.min(o, this.#ends[lo]!) - this.#starts[lo]! + 1 }
  }

  /** Offset of a position, with line and column clamped as described on the class. */
  offsetAt({ line, column }: LinePosition): number {
    const i = Math.min(Math.max(line, 1), this.lineCount) - 1
    const start = this.#starts[i]!
    return Math.min(start + Math.max(column, 1) - 1, this.#ends[i]!)
  }
}
