import { history, undo } from 'prosemirror-history'
import type { Node } from 'prosemirror-model'
import { EditorState, type Transaction } from 'prosemirror-state'
import { describe, expect, it } from 'vitest'
import { type Bound, commonmarkMarkdown as md, schema } from '../src/index.ts'
import { createBoundCache, replaceFromSource } from '../src/entries/editor.ts'
import { posOf } from './edit-helpers.ts'

/** Apply `f` to a transaction on `doc` and return the edited document (unchanged subtrees shared by identity). */
function change(doc: Node, f: (tr: Transaction) => void): Node {
  const tr = EditorState.create({ doc }).tr
  f(tr)
  return tr.doc
}

const copy = (doc: Node) => schema.nodeFromJSON(doc.toJSON())

const SRC = 'Title\n=====\n\na &copy; *a* and _b_\n\n\n\nSub\n---\n\nlast &amp; para\n'

describe('createBoundCache', () => {
  it('undo after delete-all restores the original bytes (same and equal document)', () => {
    const original = md.fromMarkdown(SRC)
    const cache = createBoundCache(md, original)
    const empty = change(original.doc, (tr) => tr.delete(0, tr.doc.content.size))
    expect(cache.toMarkdown(empty).faithful).toBe(true)
    expect(cache.latest?.doc).toBe(empty)

    const back = cache.toMarkdown(original.doc)
    expect(back.markdown).toBe(SRC)
    expect(back.escalation).toBe('none')
    expect(back.bound.doc).toBe(original.doc)

    cache.toMarkdown(empty)
    const equal = copy(original.doc)
    const res = cache.toMarkdown(equal)
    expect(res.markdown).toBe(SRC)
    expect(res.escalation).toBe('none')
    expect(res.faithful).toBe(true)
    expect(res.bound.doc).toBe(equal)
  })

  it('a sequence of edits undone step by step restores every intermediate source', () => {
    const original = md.fromMarkdown(SRC)
    const cache = createBoundCache(md, original)
    const docs: Node[] = [original.doc]
    const sources: string[] = [SRC]
    const step = (f: (tr: Transaction) => void) => {
      const doc = change(docs[docs.length - 1]!, f)
      const res = cache.toMarkdown(doc)
      expect(res.faithful).toBe(true)
      docs.push(doc)
      sources.push(res.markdown)
    }
    step((tr) => tr.insertText('x', posOf(tr.doc, 'and')))
    step((tr) => {
      const from = posOf(tr.doc, 'Sub') - 1
      tr.delete(from, from + tr.doc.resolve(from + 1).parent.nodeSize)
    })
    step((tr) => tr.insertText('y', posOf(tr.doc, 'para')))
    expect(new Set(sources).size).toBe(4)

    for (let i = docs.length - 2; i >= 0; i--) {
      expect(cache.toMarkdown(docs[i]!).markdown).toBe(sources[i])
      expect(cache.toMarkdown(copy(docs[i]!)).markdown).toBe(sources[i])
    }
    expect(sources[0]).toBe(SRC)
  })

  it('patches against the remembered bound sharing the most of the document', () => {
    const original = md.fromMarkdown(SRC)
    const cache = createBoundCache(md, original)
    // Branch 1: delete the first paragraph; patching branch 2 against it would reprint `&copy;` canonically.
    const deleted = change(original.doc, (tr) => {
      const from = posOf(tr.doc, 'a ©') - 1
      tr.delete(from, from + tr.doc.resolve(from + 1).parent.nodeSize)
    })
    expect(cache.toMarkdown(deleted).markdown).not.toContain('&copy;')
    // Branch 2: from the original, type in the last paragraph.
    const typed = change(original.doc, (tr) => tr.insertText('z', posOf(tr.doc, 'para')))
    const res = cache.toMarkdown(typed)
    expect(res.markdown).toBe(SRC.replace('para', 'zpara'))
    expect(res.escalation).toBe('inline')
  })

  it('ties between bounds sharing nothing go to the most recent', () => {
    const a = md.fromMarkdown('a\r\nb\r\n')
    const b = md.fromMarkdown('c\n')
    const cache = createBoundCache(md, a)
    cache.remember(b)
    const unrelated = md.fromMarkdown('x\n\ny\n').doc
    expect(cache.toMarkdown(unrelated).markdown).toBe('x\n\ny\n')
  })

  it('evicts the least recently used bound beyond `size`; using a bound refreshes it', () => {
    const a = md.fromMarkdown('&copy;\n')
    const b = md.fromMarkdown('# &copy;\n')
    const c = md.fromMarkdown('> &copy;\n')
    const cache = createBoundCache(md, a, { size: 2 })
    cache.remember(b)
    expect(cache.toMarkdown(a.doc).markdown).toBe('&copy;\n') // refreshes a
    cache.remember(c) // evicts b
    expect(cache.latest).toBe(c)
    expect(cache.toMarkdown(a.doc).markdown).toBe('&copy;\n')
    expect(cache.toMarkdown(b.doc).markdown).toBe('# ©\n')

    const fresh = createBoundCache(md, a, { size: 2 })
    fresh.remember(b)
    fresh.remember(c) // evicts a
    expect(fresh.toMarkdown(a.doc).markdown).toBe('©\n')
  })

  it('does not remember unfaithful results', () => {
    const original = md.fromMarkdown('a\n\n* b\n*  c\n')
    const cache = createBoundCache(md, original)
    const doc = change(original.doc, (tr) => tr.insert(1, schema.node('soft_break')))
    const res = cache.toMarkdown(doc)
    expect(res.faithful).toBe(false)
    expect(cache.latest).toBe(original)
  })

  it('remember and clear', () => {
    const cache = createBoundCache(md)
    expect(cache.latest).toBeUndefined()
    const a: Bound = md.fromMarkdown('&copy;\n')
    cache.remember(a)
    expect(cache.latest).toBe(a)
    expect(cache.toMarkdown(copy(a.doc)).markdown).toBe('&copy;\n')
    cache.clear()
    expect(cache.latest).toBeUndefined()
    const res = cache.toMarkdown(a.doc)
    expect(res.markdown).toBe('©\n')
    expect(res.escalation).toBe('document')
    expect(cache.latest).toBe(res.bound)
  })

  it('undoing an undoable reload restores the old bytes when the old bounds are kept', () => {
    const undone = (clear: boolean) => {
      const cache = createBoundCache(md, md.fromMarkdown(SRC))
      let state = EditorState.create({ doc: cache.latest!.doc, plugins: [history()] })
      const { tr, bound } = replaceFromSource(state, md, cache.latest!, '# Other\n')
      state = state.apply(tr)
      if (clear) cache.clear()
      cache.remember(bound)
      undo(state, (t) => void (state = state.apply(t)))
      return cache.toMarkdown(state.doc)
    }
    expect(undone(false)).toMatchObject({ markdown: SRC, escalation: 'none', edits: [] })
    // Cleared: patched against the new source, so the old text is printed canonically.
    expect(undone(true).markdown).not.toBe(SRC)
  })
})
