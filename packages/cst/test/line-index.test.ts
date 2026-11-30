import fc from 'fast-check'
import { parse as createParser, postprocess, preprocess } from 'micromark'
import { describe, expect, it } from 'vitest'
import { allSamples } from '@lyonbot/markdown-corpus'
import { LineIndex } from '../src/index.ts'

describe('LineIndex', () => {
  it('counts lone \\n, \\r\\n and lone \\r as one terminator each', () => {
    const idx = new LineIndex('a\nb\r\nc\rd')
    expect(idx.lineCount).toBe(4)
    expect([1, 2, 3, 4].map((l) => idx.lineRange(l))).toEqual([
      [0, 1],
      [2, 3],
      [5, 6],
      [7, 8],
    ])
  })

  it('has one empty line for an empty source and a trailing empty line after a final terminator', () => {
    expect(new LineIndex('').lineCount).toBe(1)
    const idx = new LineIndex('a\n')
    expect(idx.lineCount).toBe(2)
    expect(idx.lineRange(2)).toEqual([2, 2])
  })

  it('maps offsets to 1-based line and column', () => {
    const idx = new LineIndex('ab\r\ncd\ref')
    expect(idx.positionAt(0)).toEqual({ line: 1, column: 1 })
    expect(idx.positionAt(2)).toEqual({ line: 1, column: 3 })
    expect(idx.positionAt(4)).toEqual({ line: 2, column: 1 })
    expect(idx.positionAt(7)).toEqual({ line: 3, column: 1 })
    expect(idx.positionAt(9)).toEqual({ line: 3, column: 3 })
  })

  it('clamps out-of-range input', () => {
    const idx = new LineIndex('ab\ncd')
    expect(idx.positionAt(-5)).toEqual({ line: 1, column: 1 })
    expect(idx.positionAt(99)).toEqual({ line: 2, column: 3 })
    expect(idx.offsetAt({ line: 0, column: 1 })).toBe(0)
    expect(idx.offsetAt({ line: 9, column: 1 })).toBe(3)
    expect(idx.offsetAt({ line: 1, column: 0 })).toBe(0)
    expect(idx.offsetAt({ line: 1, column: 99 })).toBe(2)
    expect(() => idx.lineRange(3)).toThrow(RangeError)
  })

  it('reports an offset between \\r and \\n as the end of that line', () => {
    const idx = new LineIndex('a\r\nb')
    expect(idx.positionAt(2)).toEqual({ line: 1, column: 2 })
  })

  it('round-trips offset -> position -> offset on arbitrary strings', () => {
    const chars = fc.constantFrom('a', 'b', ' ', '\n', '\r', '\r\n', '😀')
    fc.assert(
      fc.property(fc.array(chars).map((a) => a.join('')), (src) => {
        const idx = new LineIndex(src)
        for (let o = 0; o <= src.length; o++) {
          if (src[o - 1] === '\r' && src[o] === '\n') continue // inside a CRLF
          expect(idx.offsetAt(idx.positionAt(o))).toBe(o)
        }
      }),
    )
  })

  it.each(allSamples)('$name: agrees with micromark token points', ({ markdown }) => {
    const events = postprocess(
      createParser().document().write(preprocess()(markdown, undefined, true)),
    )
    const idx = new LineIndex(markdown)
    for (const [kind, token] of events) {
      if (kind !== 'enter') continue
      for (const p of [token.start, token.end]) {
        expect(idx.positionAt(p.offset), `${token.type} offset ${p.offset}`).toEqual({ line: p.line, column: p.column })
        expect(idx.offsetAt(p), `${token.type} ${p.line}:${p.column}`).toBe(p.offset)
      }
    }
  })
})
