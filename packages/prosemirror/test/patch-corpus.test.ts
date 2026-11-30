import { allSamples } from '@lyonbot/markdown-corpus'
import type { Node } from 'prosemirror-model'
import { EditorState } from 'prosemirror-state'
import { afterAll, describe, expect, it } from 'vitest'
import { type BlockSource, type Bound, createSourceMap, fromMarkdown, toMarkdown } from '../src/index.ts'
import { checkBound } from './edit-helpers.ts'
import { eachBlock } from './invariants.ts'

/** Document positions inside text blocks chosen for single-character edits. */
interface Site {
  pos: number
  /** Strictly inside a literal segment: the insertion point is unambiguous. */
  interior: boolean
  /**
   * Inside the text of a shortcut or collapsed reference (the text is the
   * label) or an autolink (the text is the destination): the link's syntax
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
      return m.mark === 'link' && (b.source[m.open.from] === '<' || close === ']' || close === '][]')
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

const ACTIVATES = 'the letter makes literal `*`/`_` characters around it emphasis delimiters'
const SPLITS_RUN = 'the letter splits a backtick run inside a code span, so the span needs a different fence'

/**
 * Interior sites where typing `x` cannot be a one-character insertion, by
 * `sample name @ pos`, with the reason. Unless listed in {@link INLINE_REPRINTS}
 * (the code span alone is reprinted), the change in how surrounding literal
 * text parses makes the whole text block be reprinted (escalation `textblock`).
 */
const INLINE_REPRINTS: Record<string, string> = {
  'commonmark #330 (Code spans) @ 2': SPLITS_RUN,
  'commonmark #331 (Code spans) @ 3': SPLITS_RUN,
  'commonmark #334 (Code spans) @ 4': 'the letter makes an all-space code span lose its padding',
  'commonmark #340 (Code spans) @ 6': SPLITS_RUN,
}

const INTERIOR_ESCALATIONS: Record<string, string> = {
  ...INLINE_REPRINTS,
  'commonmark #46 (Thematic breaks) @ 5': ACTIVATES,
  'commonmark #46 (Thematic breaks) @ 8': ACTIVATES,
  'commonmark #49 (Thematic breaks) @ 6': ACTIVATES,
  'commonmark #384 (Emphasis and strong emphasis) @ 2': ACTIVATES,
  'commonmark #392 (Emphasis and strong emphasis) @ 5': ACTIVATES,
  'commonmark #412 (Emphasis and strong emphasis) @ 5': ACTIVATES,
  'commonmark #445 (Emphasis and strong emphasis) @ 2': ACTIVATES,
  'commonmark #447 (Emphasis and strong emphasis) @ 5': ACTIVATES,
  'commonmark #457 (Emphasis and strong emphasis) @ 2': ACTIVATES,
  'commonmark #459 (Emphasis and strong emphasis) @ 5': ACTIVATES,
  'commonmark #476 (Emphasis and strong emphasis) @ 2': ACTIVATES,
  'commonmark #477 (Emphasis and strong emphasis) @ 2': ACTIVATES,
  'commonmark #480 (Emphasis and strong emphasis) @ 2': ACTIVATES,
  'commonmark #494 (Links) @ 5': 'the letter completes the destination `(x<b)`, turning literal text into a link',
  'commonmark #494 (Links) @ 14': 'the letter completes the destination `(x<b)`, turning literal text into a link',
  'commonmark #607 (Autolinks) @ 2': 'the letter turns literal `<>` into the inline HTML tag `<x>`',
}

const stats = { interior: 0, textIsSyntax: 0, boundary: 0, boundaryNotSingle: [] as string[], skipped: 0 }

describe.each(allSamples)('$name', ({ name, markdown }) => {
  it('typing one character inside a literal inserts exactly that character', () => {
    const b = fromMarkdown(markdown)
    const map = createSourceMap(b)
    for (const site of sites(b)) {
      const doc = insertX(b.doc, site.pos)
      const res = toMarkdown(doc, b)
      const key = `${name} @ ${site.pos}`
      const lo = map.toOffset(site.pos, -1)
      const hi = map.toOffset(site.pos, 1)
      const inserted = [...Array(hi - lo + 1).keys()].map((k) => lo + k).filter((o) => markdown.slice(0, o) + 'x' + markdown.slice(o) === res.markdown)
      if (site.interior) {
        stats.interior++
        expect(res.faithful, key).toBe(true)
        if (key in INTERIOR_ESCALATIONS) {
          stats.skipped++
          expect(res.escalation, key).toBe(key in INLINE_REPRINTS ? 'inline' : 'textblock')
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
    const b = fromMarkdown(markdown)
    const all = sites(b).filter((s) => s.interior)
    if (all.length === 0) return
    const first = all[0]!
    const last = all[all.length - 1]!
    const tr = EditorState.create({ doc: b.doc }).tr.insertText('x', first.pos)
    const doc1 = tr.doc
    const res1 = toMarkdown(doc1, b)
    checkBound(res1, doc1)
    tr.insertText('y', tr.mapping.map(last.pos))
    const doc2 = tr.doc
    const res2 = toMarkdown(doc2, res1.bound)
    checkBound(res2, doc2)
    expect(res2.faithful).toBe(true)
    const both = toMarkdown(doc2, b)
    // Escalated outputs depend on which source was patched; fine-grained ones must agree.
    if (res1.escalation === 'inline' && res2.escalation === 'inline' && both.escalation === 'inline') expect(res2.markdown).toBe(both.markdown)
    const noop = toMarkdown(doc1, res1.bound)
    expect(noop.markdown).toBe(res1.markdown)
    expect(noop.escalation).toBe('none')
  })
})

afterAll(() => {
  console.info(
    `single-character locality: ${stats.interior} interior sites (${stats.skipped} skip-listed, ${stats.textIsSyntax} inside reference/autolink text), ` +
      `${stats.boundary} boundary sites (${stats.boundaryNotSingle.length} not a one-character insertion)`,
  )
  if (process.env.LOCALITY_VERBOSE) for (const line of stats.boundaryNotSingle) console.info(`  ${line}`)
})

describe('interior skip-list', () => {
  it('names only sites that exist', () => {
    const names = new Set(allSamples.map((s) => s.name))
    for (const key of Object.keys(INTERIOR_ESCALATIONS)) expect(names.has(key.replace(/ @ \d+$/, ''))).toBe(true)
  })
})
