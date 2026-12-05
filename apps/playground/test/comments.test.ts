import { EditorState as CMState } from '@codemirror/state'
import { getAnchors } from '@lyonbot/prosemirror-lossless-markdown/annotations'
import { type SourceReload, sourceReloadMeta } from '@lyonbot/prosemirror-lossless-markdown/editor'
import { applyEdits, diffText } from '@lyonbot/prosemirror-lossless-markdown/source-map'
import type { Edit } from '@lyonbot/prosemirror-lossless-markdown'
import { EditorState } from 'prosemirror-state'
import { describe, expect, it } from 'vitest'
import { addComment, commentCards, formatCommentsExport, commentMarks, commentsKey, commentsPlugin, loadComments, saveComments } from '../src/comments.ts'
import { replaceDoc } from '../src/doc-replace.ts'
import { OffsetTable, changesToEdits, splitLines } from '../src/offsets.ts'
import { playgroundOptions } from '../src/options.ts'

const { markdown: md } = playgroundOptions

/** A CodeMirror state over `source` the way the source pane holds it, with its offset table. */
function cm(source: string) {
  const { lines, terminators } = splitLines(source)
  const state = CMState.create({ doc: lines.join('\n') })
  return { state, table: new OffsetTable(state, terminators) }
}

describe('source pane edits → library Edits', () => {
  it('keeps separate edits apart and counts CRLF terminators at their real length', () => {
    const before = 'one\r\ntwo three\r\nfour\r\n'
    const a = cm(before)
    // Two user transactions in different places, composed as the pane does.
    const t1 = a.state.update({ changes: { from: 0, to: 3, insert: 'ONE' } })
    const t2 = t1.state.update({ changes: { from: 14, to: 18, insert: 'FOUR!' } })
    const after = 'ONE\r\ntwo three\r\nFOUR!\r\n'
    const b = new OffsetTable(t2.state, splitLines(after).terminators)
    const edits = changesToEdits(t1.changes.compose(t2.changes), a.table, b, after)
    expect(edits).toEqual([
      { from: 0, to: 3, text: 'ONE' },
      { from: 16, to: 20, text: 'FOUR!' },
    ])
    expect(applyEdits(before, edits)).toBe(after)
  })

  it('an inserted line break takes the terminator the pane recorded for it', () => {
    const before = 'ab\r\ncd\r\n'
    const a = cm(before)
    const t = a.state.update({ changes: { from: 1, insert: '\n' } })
    const after = 'a\r\nb\r\ncd\r\n'
    const edits = changesToEdits(t.changes, a.table, new OffsetTable(t.state, splitLines(after).terminators), after)
    expect(edits).toEqual([{ from: 1, to: 1, text: '\r\n' }])
  })
})

describe('comments through a source reload (the playground path)', () => {
  const setup = (source: string, word: string) => {
    const bound = md.fromMarkdown(source)
    let state = EditorState.create({ doc: bound.doc, plugins: [commentsPlugin()] })
    const at = source.indexOf(word)
    // In this plain paragraph, document position = source offset + 1.
    state = state.apply(addComment(state, { from: at + 1, to: at + 1 + word.length }, 'note')!)
    /** Reload new source the way main.ts does: span replace + `sourceReloadMeta`. */
    const reload = (text: string, edits: readonly Edit[]) => {
      const after = md.fromMarkdown(text)
      const tr = replaceDoc(state.tr, after.doc).setMeta(sourceReloadMeta, { before: bound, after, edits } satisfies SourceReload)
      return { state: state.apply(tr), after }
    }
    return { state, reload }
  }

  it('the pane edit list keeps a comment between two edits; a text diff would orphan it', () => {
    const source = 'one two three four\n'
    const text = 'ONE two three FOUR\n'
    const exact = [{ from: 0, to: 3, text: 'ONE' }, { from: 14, to: 18, text: 'FOUR' }]
    const { reload } = setup(source, 'three')
    const ok = reload(text, exact)
    const [card] = commentCards(ok.state, ok.after)
    expect(card!.anchor.orphaned).toBe(false)
    expect(card!.current).toBe('three')
    expect(card!.source).toMatchObject({ text: 'three', start: { line: 1, column: 9 } })
    expect(commentMarks([card!], card!.anchor.id)).toEqual([{ id: card!.anchor.id, from: 8, to: 13, active: true }])

    const merged = reload(text, [diffText(source, text)!])
    expect(getAnchors(merged.state, commentsKey)[0]!.orphaned).toBe(true)
  })

  it('syntax added around the comment stays outside its source range', () => {
    const source = 'say hello world\n'
    const { reload } = setup(source, 'hello')
    const text = 'say **hello** world\n'
    const next = reload(text, [diffText(source, text)!])
    const [card] = commentCards(next.state, next.after)
    expect(card!.current).toBe('hello')
    expect(card!.source!.text).toBe('hello')
  })

  it('without a bound (panes out of sync) cards have no source location and no highlight', () => {
    const { state } = setup('a b c\n', 'b')
    const cards = commentCards(state, null)
    expect(cards[0]!.source).toBeNull()
    expect(commentMarks(cards, null)).toEqual([])
  })
})

describe('comment export', () => {
  const twoComments = () => {
    const source = 'alpha\nbeta\n\ngamma\n'
    const bound = md.fromMarkdown(source)
    let state = EditorState.create({ doc: bound.doc, plugins: [commentsPlugin()] })
    // Paragraph 1 spans pos 1..11 ("alpha\nbeta"), paragraph 2 starts after it.
    state = state.apply(addComment(state, { from: 1, to: 6 }, 'first')!)
    state = state.apply(addComment(state, { from: 1, to: state.doc.firstChild!.nodeSize - 1 }, 'multi\nline')!)
    return { state, bound }
  }

  it('numbers comments in document order with their source line:column span, text on the next line', () => {
    const { state, bound } = twoComments()
    const out = formatCommentsExport(commentCards(state, bound))
    expect(out).toMatch(/^Comment 1 \(Line #1:1-#1:6\)\nfirst\n\nComment 2 \(Line #1:1-#2:5\)\nmulti\nline$/)
  })

  it('without a source location the line is unknown; orphans are labelled', () => {
    const { state } = twoComments()
    expect(formatCommentsExport(commentCards(state, null))).toContain('Comment 1 (Line unknown)\nfirst')
  })
})

describe('comments saved per sample', () => {
  const memory = () => {
    const m = new Map<string, string>()
    return { m, storage: { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) } }
  }
  const withComment = (source: string, word: string) => {
    const bound = md.fromMarkdown(source)
    const state = EditorState.create({ doc: bound.doc, plugins: [commentsPlugin()] })
    const from = source.indexOf(word) + 1
    return { bound, state: state.apply(addComment(state, { from, to: from + word.length }, 'note')!) }
  }

  it('saves source offsets once per change and restores them against the same text', () => {
    const { m, storage } = memory()
    const { bound, state } = withComment('one two three\n', 'two')
    expect(saveComments(storage, 'a.md', state, bound)).toBe(true)
    expect(saveComments(storage, 'a.md', state, bound)).toBe(false)
    expect(JSON.parse(m.get('lossless-markdown-playground.comments.a.md')!)[0]).toMatchObject({ from: 4, to: 7, quote: 'two', data: { text: 'note' } })
    const restored = loadComments(storage, 'a.md', bound)
    expect(restored.map((a) => [a.status, bound.doc.textBetween(a.from, a.to)])).toEqual([['exact', 'two']])
    expect(loadComments(storage, 'b.md', bound)).toEqual([])
  })

  it('finds moved text, orphans missing text, and ignores bad data', () => {
    const { storage } = memory()
    const { bound, state } = withComment('one two three\n', 'two')
    saveComments(storage, 'a.md', state, bound)
    const moved = md.fromMarkdown('zero one two three\n')
    expect(loadComments(storage, 'a.md', moved).map((a) => [a.status, moved.doc.textBetween(a.from, a.to)])).toEqual([['moved', 'two']])
    expect(loadComments(storage, 'a.md', md.fromMarkdown('nothing here\n'))[0]!.status).toBe('orphaned')
    storage.setItem('lossless-markdown-playground.comments.bad.md', '{not json')
    expect(loadComments(storage, 'bad.md', bound)).toEqual([])
  })

  it('removing every comment clears the entry; new ids continue after restored ones', () => {
    const { m, storage } = memory()
    const { bound, state } = withComment('one two three\n', 'two')
    saveComments(storage, 'a.md', state, bound)
    const [restored] = loadComments(storage, 'a.md', bound)
    const next = addComment(state, { from: 9, to: 14 }, 'other')!
    const fresh = getAnchors(state.apply(next), commentsKey).at(-1)!
    expect(Number(fresh.id.slice(1))).toBeGreaterThan(Number(restored!.id.slice(1)))
    const empty = EditorState.create({ doc: bound.doc, plugins: [commentsPlugin()] })
    expect(saveComments(storage, 'a.md', empty, bound)).toBe(true)
    expect(m.has('lossless-markdown-playground.comments.a.md')).toBe(false)
  })
})
