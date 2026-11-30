import fc from 'fast-check'
import type { Node } from 'prosemirror-model'
import { describe, expect, it } from 'vitest'
import { diffHunks } from '../src/patch-inline.ts'
import { schema } from '../src/index.ts'

const para = (text: string): Node => schema.node('paragraph', null, text ? [schema.text(text)] : [])

/** Rebuild the new text from the old one and the hunks. */
function apply(a: string, b: string): string {
  const hunks = diffHunks(para(a), para(b))
  let out = ''
  let i = 0
  for (const h of hunks) {
    expect(h.a0).toBeGreaterThanOrEqual(i)
    out += a.slice(i, h.a0) + b.slice(h.b0, h.b1)
    i = h.a1
  }
  return out + a.slice(i)
}

function lcsLength(a: string, b: string): number {
  const dp = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0))
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) dp[i]![j] = a[i] === b[j] ? dp[i + 1]![j + 1]! + 1 : Math.max(dp[i + 1]![j]!, dp[i]![j + 1]!)
  return dp[0]![0]!
}

describe('diffHunks', () => {
  it('separates distant edits', () => {
    expect(diffHunks(para('abcdefgh'), para('aXbcdefgYh'))).toEqual([
      { a0: 1, a1: 1, b0: 1, b1: 2 },
      { a0: 7, a1: 7, b0: 8, b1: 9 },
    ])
  })

  it('hunks rebuild the new content and keep equal text out of them', () => {
    const text = fc.string({ unit: fc.constantFrom('a', 'b', 'c'), maxLength: 12 })
    fc.assert(
      fc.property(text, text, (a, b) => {
        expect(apply(a, b)).toBe(b)
        const hunks = diffHunks(para(a), para(b))
        const kept = a.length - hunks.reduce((n, h) => n + h.a1 - h.a0, 0)
        // Myers keeps a longest common subsequence.
        expect(kept).toBe(lcsLength(a, b))
      }),
      { numRuns: 2000 },
    )
  })
})
