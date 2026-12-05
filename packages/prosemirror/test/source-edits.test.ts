import fc from 'fast-check'
import { StepMap } from 'prosemirror-transform'
import { describe, expect, it } from 'vitest'
import { applyEdits, createSourceMap, diffText, docRangeToSource, mapOffset, mapSourceRange, sourceLocator, sourceRangeToDoc } from '../src/entries/source-map.ts'
import { gfmMarkdown as md } from './gfm-instance.ts'
import { findText } from './find-text.ts'

describe('source-map: text edits', () => {
  it('diffText finds the smallest single replacement and keeps CRLF pairs whole', () => {
    expect(diffText('abc', 'abc')).toBeNull()
    expect(diffText('hello world', 'hello brave world')).toEqual({ from: 6, to: 6, text: 'brave ' })
    expect(diffText('a\r\nb', 'a\nb')).toEqual({ from: 1, to: 3, text: '\n' })
    fc.assert(
      fc.property(fc.string(), fc.string(), (a, b) => {
        const e = diffText(a, b)
        expect(e ? applyEdits(a, [e]) : a).toBe(b)
      }),
    )
  })

  it('applyEdits takes edits in any order', () => {
    expect(applyEdits('abcdef', [{ from: 4, to: 5, text: 'E' }, { from: 0, to: 1, text: 'AA' }])).toBe('AAbcdEf')
  })

  it('mapOffset agrees with ProseMirror StepMap for any edits and assoc', () => {
    const edits = fc
      .array(fc.tuple(fc.nat(30), fc.nat(4), fc.string({ maxLength: 4 })), { maxLength: 4 })
      .map((raw) => {
        // Sorted, non-overlapping, offsets into the old text.
        const out: { from: number; to: number; text: string }[] = []
        let at = 0
        for (const [gap, len, text] of raw) {
          const from = at + gap
          out.push({ from, to: from + len, text })
          at = from + len + 1
        }
        return out
      })
    fc.assert(
      fc.property(edits, fc.nat(160), fc.constantFrom(-1 as const, 1 as const), (es, offset, assoc) => {
        const map = new StepMap(es.flatMap((e) => [e.from, e.to - e.from, e.text.length]))
        expect(mapOffset(offset, es, assoc)).toBe(map.map(offset, assoc))
        // Unsorted input and a single edit give the same result.
        expect(mapOffset(offset, [...es].reverse(), assoc)).toBe(map.map(offset, assoc))
        if (es.length === 1) expect(mapOffset(offset, es[0]!, assoc)).toBe(map.map(offset, assoc))
      }),
    )
    expect(mapOffset(5, null)).toBe(5)
  })

  it('mapSourceRange: edges exclusive by default, inclusive on request, deletion reported', () => {
    const r = { from: 4, to: 8 }
    expect(mapSourceRange(r, { from: 4, to: 4, text: 'xx' })).toEqual({ from: 6, to: 10, deleted: false })
    expect(mapSourceRange(r, { from: 8, to: 8, text: 'xx' })).toEqual({ from: 4, to: 8, deleted: false })
    expect(mapSourceRange(r, { from: 6, to: 6, text: 'xx' })).toEqual({ from: 4, to: 10, deleted: false })
    expect(mapSourceRange(r, { from: 4, to: 4, text: 'xx' }, { start: true, end: true })).toEqual({ from: 4, to: 10, deleted: false })
    expect(mapSourceRange(r, { from: 8, to: 8, text: 'xx' }, { end: true })).toEqual({ from: 4, to: 10, deleted: false })
    expect(mapSourceRange(r, { from: 4, to: 8, text: 'new!!' })).toEqual({ from: 4, to: 9, deleted: false })
    expect(mapSourceRange(r, { from: 2, to: 10, text: '' })).toEqual({ from: 2, to: 2, deleted: true })
    expect(mapSourceRange(r, [{ from: 0, to: 1, text: '' }, { from: 9, to: 9, text: 'zzz' }])).toEqual({ from: 3, to: 7, deleted: false })
  })
})

describe('source-map: ranges', () => {
  const src = '# Title\n\n> Quoted **bold** text\n'
  const bound = md.fromMarkdown(src)
  const map = createSourceMap(bound)

  it('doc and source ranges map tightly and invert each other inside text', () => {
    const p = findText(bound.doc, 'bold')
    const s = docRangeToSource(map, { from: p, to: p + 4 })
    expect(src.slice(s.from, s.to)).toBe('bold')
    expect(sourceRangeToDoc(map, s)).toEqual({ from: p, to: p + 4 })
    // Selecting `**bold**` in the source selects the word.
    const outer = src.indexOf('**bold**')
    expect(sourceRangeToDoc(map, { from: outer, to: outer + 8 })).toEqual({ from: p, to: p + 4 })
    // A range across the delimiters keeps the syntax inside it.
    const q = findText(bound.doc, 'Quoted')
    const r = docRangeToSource(map, { from: q, to: p + 4 })
    expect(src.slice(r.from, r.to)).toBe('Quoted **bold')
    // A caret maps with the default bias (-1): before the `**`.
    expect(docRangeToSource(map, { from: p, to: p })).toEqual({ from: outer, to: outer })
  })

  it('sourceLocator gives 1-based line:column and the source text', () => {
    const p = findText(bound.doc, 'bold')
    expect(sourceLocator(bound)({ from: p, to: p + 4 })).toEqual({ from: 20, to: 24, start: { line: 3, column: 12 }, end: { line: 3, column: 16 }, text: 'bold' })
  })
})
