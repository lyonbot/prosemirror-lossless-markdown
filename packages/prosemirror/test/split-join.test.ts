import { type Sample, allSamples } from '@lyonbot/markdown-corpus'
import type { Node } from 'prosemirror-model'
import { EditorState } from 'prosemirror-state'
import { describe, expect, it } from 'vitest'
import { type Markdown, commonmarkMarkdown } from '../src/index.ts'
import { checkBound } from './edit-helpers.ts'
import { gfmMarkdown } from './gfm-instance.ts'

const isWord = (ch: string | undefined) => ch !== undefined && /[\p{L}\p{N}]/u.test(ch)

/**
 * One split site per paragraph: the middle of its interior word positions
 * (a letter or digit on both sides, in an unmarked text node), with the split
 * depth an editor's Enter uses (2 for a paragraph directly in a list item).
 */
function sites(doc: Node): { pos: number; depth: number }[] {
  const out: { pos: number; depth: number }[] = []
  doc.descendants((node, pos, parent) => {
    if (!node.isTextblock) return true
    if (node.type.name !== 'paragraph') return false
    const candidates: number[] = []
    node.forEach((child, offset) => {
      if (!child.isText || child.marks.length > 0) return
      for (let i = 1; i < child.text!.length; i++) if (isWord(child.text![i - 1]) && isWord(child.text![i])) candidates.push(pos + 1 + offset + i)
    })
    const at = candidates[Math.floor(candidates.length / 2)]
    if (at !== undefined) out.push({ pos: at, depth: parent?.type.name === 'list_item' ? 2 : 1 })
    return false
  })
  return out
}

/**
 * Splitting a paragraph inside a word and joining it back, each serialised
 * against the previous result, gives back the original source. `skip` lists
 * samples that legitimately differ, with the reason.
 */
function splitJoinSuite(md: Markdown, samples: readonly Sample[], skip: Readonly<Record<string, string>>): void {
  let checked = 0
  it('split then join restores the source', () => {
    for (const sample of samples) {
      if (sample.name in skip) {
        const base = md.fromMarkdown(sample.markdown)
        const differs = sites(base.doc).some(({ pos, depth }) => {
          const first = md.toMarkdown(EditorState.create({ doc: base.doc }).tr.split(pos, depth).doc, base)
          return md.toMarkdown(EditorState.create({ doc: first.bound.doc }).tr.join(pos + depth, depth).doc, first.bound).markdown !== sample.markdown
        })
        expect(differs, `${sample.name} is skipped but restores its source`).toBe(true)
        continue
      }
      const base = md.fromMarkdown(sample.markdown)
      for (const { pos, depth } of sites(base.doc)) {
        const split = EditorState.create({ doc: base.doc }).tr.split(pos, depth)
        const first = md.toMarkdown(split.doc, base)
        expect(first.faithful, `${sample.name}: split at ${pos}`).toBe(true)
        const joined = EditorState.create({ doc: first.bound.doc }).tr.join(pos + depth, depth)
        const second = md.toMarkdown(joined.doc, first.bound)
        expect(second.markdown, `${sample.name}: split at ${pos} -> ${JSON.stringify(first.markdown)}`).toBe(sample.markdown)
        checkBound(second, joined.doc, { md })
        checked++
      }
    }
    expect(checked).toBeGreaterThan(300)
  })
}

const ESCAPED_TAIL = 'the tail needed escaping at its new line start; the join keeps the escape'
const commonSkips: Record<string, string> = {
  'commonmark #266 (List items)': ESCAPED_TAIL,
  'commonmark #347 (Code spans)': ESCAPED_TAIL,
}

describe('split and join', () => {
  describe('commonmark', () => splitJoinSuite(commonmarkMarkdown, allSamples, commonSkips))
  describe('gfm', () => splitJoinSuite(gfmMarkdown, allSamples, commonSkips))
})
