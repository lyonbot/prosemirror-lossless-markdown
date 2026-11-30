import type { Node } from 'prosemirror-model'
import { EditorState, type Transaction } from 'prosemirror-state'
import { expect } from 'vitest'
import { type Bound, type Markdown, type ToMarkdownResult, commonmarkMarkdown } from '../src/index.ts'
import { checkMapping, checkSegments, checkTree } from './invariants.ts'

/** Position just before the `occurrence`-th match of `needle` in the document's text (searched per text node). */
export function posOf(doc: Node, needle: string, occurrence = 0): number {
  let found = -1
  let seen = 0
  doc.descendants((node, pos) => {
    if (found >= 0) return false
    if (!node.isText) return true
    let i = node.text!.indexOf(needle)
    while (i >= 0) {
      if (seen++ === occurrence) {
        found = pos + i
        return false
      }
      i = node.text!.indexOf(needle, i + 1)
    }
    return true
  })
  if (found < 0) throw new Error(`"${needle}" not found`)
  return found
}

/** Apply `f` to a transaction on `base.doc` and serialise the result against `base`, with configuration `md`. */
export function edit(base: Bound | string, f: (tr: Transaction) => void, md: Markdown = commonmarkMarkdown): { base: Bound; doc: Node; res: ToMarkdownResult } {
  const b = typeof base === 'string' ? md.fromMarkdown(base) : base
  const tr = EditorState.create({ doc: b.doc }).tr
  f(tr)
  const res = md.toMarkdown(tr.doc, b)
  return { base: b, doc: tr.doc, res }
}

/** The result's bound satisfies the SourceTree invariants for the edited document. */
export function checkBound(res: ToMarkdownResult, doc: Node, options: { mapping?: boolean; md?: Markdown } = {}): void {
  const md = options.md ?? commonmarkMarkdown
  if (res.faithful) {
    expect(res.bound.doc).toBe(doc)
    expect(md.semanticEq(md.fromMarkdown(res.markdown).doc, doc)).toBe(true)
  }
  expect(res.bound.source).toBe(res.markdown)
  checkTree(res.bound)
  checkSegments(res.bound)
  if (options.mapping !== false) checkMapping(res.bound)
}
