import type { Sample } from '@lyonbot/markdown-corpus'
import type { Node } from 'prosemirror-model'
import { EditorState } from 'prosemirror-state'
import { afterAll, describe, expect, it } from 'vitest'
import type { Bound, Markdown } from '../../src/index.ts'
import type { BlockSource } from '../../src/entries/source-map.ts'
import { checkBound } from '../edit-helpers.ts'
import { eachBlock } from '../invariants.ts'

/** Document positions inside text blocks chosen for single-character edits. */
interface Site {
  pos: number
  /** Strictly inside a literal segment: the insertion point is unambiguous. */
  interior: boolean
  /**
   * Inside the text of a shortcut or collapsed reference (the text is the
   * label) or an autolink or literal autolink (the text is the destination): the link's syntax
   * must change with its text, so the insertion is not a single character.
   */
  textIsSyntax: boolean
}

/**
 * Per text block: the middle of every literal segment of two or more
 * characters (interior), plus the content start and end (boundaries).
 */
function sites(b: Bound): Site[] {
  const out: Site[] = []
  eachBlock(b.doc, b.tree, 0, (node, src: BlockSource, start) => {
    if (!node.isTextblock || !src.inline) return
    const syntaxLinks = src.inline.marks.filter((m) => {
      const close = b.source.slice(m.close.from, m.close.to)
      // Literal autolinks have no delimiters at all: their text is their destination.
      return m.mark === 'link' && (b.source[m.open.from] === '<' || close === ']' || close === '][]' || m.open.from === m.open.to)
    })
    for (const seg of src.inline.segments) {
      if (seg.kind !== 'literal' || seg.size < 2) continue
      const p = seg.pos + (seg.size >> 1)
      out.push({ pos: start + p, interior: true, textIsSyntax: syntaxLinks.some((m) => m.posFrom < p && p < m.posTo) })
    }
    out.push({ pos: start, interior: false, textIsSyntax: false }, { pos: start + node.content.size, interior: false, textIsSyntax: false })
  })
  return out
}

function insertX(doc: Node, pos: number): Node {
  return EditorState.create({ doc }).tr.insertText('x', pos).doc
}

/** Why an interior site is skip-listed: `inline` when only a code span is reprinted, `textblock` when the whole text block is. */
export interface InteriorEscalation {
  reason: string
  escalation: 'inline' | 'textblock'
}

/**
 * Single-character edit locality and rebinding over every sample with
 * configuration `md`. `interiorEscalations`: interior sites where typing `x`
 * cannot be a one-character insertion, by `sample name @ pos`.
 */
export function localitySuite(md: Markdown, samples: readonly Sample[], interiorEscalations: Record<string, InteriorEscalation>, label: string): void {
  const stats = { interior: 0, textIsSyntax: 0, boundary: 0, boundaryNotSingle: [] as string[], skipped: 0 }

  describe.each(samples)('$name', ({ name, markdown }) => {
    it('typing one character inside a literal inserts exactly that character', () => {
      const b = md.fromMarkdown(markdown)
      const map = md.createSourceMap(b)
      for (const site of sites(b)) {
        const doc = insertX(b.doc, site.pos)
        const res = md.toMarkdown(doc, b)
        const key = `${name} @ ${site.pos}`
        const lo = map.toOffset(site.pos, -1)
        const hi = map.toOffset(site.pos, 1)
        const inserted = [...Array(hi - lo + 1).keys()].map((k) => lo + k).filter((o) => markdown.slice(0, o) + 'x' + markdown.slice(o) === res.markdown)
        if (site.interior) {
          stats.interior++
          expect(res.faithful, key).toBe(true)
          const listed = interiorEscalations[key]
          if (listed) {
            stats.skipped++
            expect(res.escalation, key).toBe(listed.escalation)
            continue
          }
          expect(res.escalation, key).toBe('inline')
          if (site.textIsSyntax) stats.textIsSyntax++
          else expect(res.markdown, key).toBe(markdown.slice(0, lo) + 'x' + markdown.slice(lo))
          continue
        }
        stats.boundary++
        expect(res.faithful, `${key}: ${JSON.stringify(res.markdown)}`).toBe(true)
        if (res.escalation !== 'inline' || inserted.length === 0) stats.boundaryNotSingle.push(`${key} ${res.escalation} ${JSON.stringify(res.markdown)}`)
      }
    })

    it('rebinding: a second edit against the result equals both edits against the original', () => {
      const b = md.fromMarkdown(markdown)
      const all = sites(b).filter((s) => s.interior)
      if (all.length === 0) return
      const first = all[0]!
      const last = all[all.length - 1]!
      const tr = EditorState.create({ doc: b.doc }).tr.insertText('x', first.pos)
      const doc1 = tr.doc
      const res1 = md.toMarkdown(doc1, b)
      checkBound(res1, doc1, { md })
      tr.insertText('y', tr.mapping.map(last.pos))
      const doc2 = tr.doc
      const res2 = md.toMarkdown(doc2, res1.bound)
      checkBound(res2, doc2, { md })
      expect(res2.faithful).toBe(true)
      const both = md.toMarkdown(doc2, b)
      // Escalated outputs depend on which source was patched; fine-grained ones must agree.
      if (res1.escalation === 'inline' && res2.escalation === 'inline' && both.escalation === 'inline') expect(res2.markdown).toBe(both.markdown)
      const noop = md.toMarkdown(doc1, res1.bound)
      expect(noop.markdown).toBe(res1.markdown)
      expect(noop.escalation).toBe('none')
    })
  })

  afterAll(() => {
    console.info(
      `single-character locality (${label}): ${stats.interior} interior sites (${stats.skipped} skip-listed, ${stats.textIsSyntax} inside reference/autolink text), ` +
        `${stats.boundary} boundary sites (${stats.boundaryNotSingle.length} not a one-character insertion)`,
    )
    if (process.env.LOCALITY_VERBOSE) for (const line of stats.boundaryNotSingle) console.info(`  ${line}`)
  })

  describe('interior skip-list', () => {
    it('names only sites that exist', () => {
      const names = new Set(samples.map((s) => s.name))
      for (const key of Object.keys(interiorEscalations)) expect(names.has(key.replace(/ @ \d+$/, ''))).toBe(true)
    })
  })
}
