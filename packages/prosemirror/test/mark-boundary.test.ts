import type { Node } from 'prosemirror-model'
import { history, undo } from 'prosemirror-history'
import { EditorState, type Plugin, TextSelection, type Transaction } from 'prosemirror-state'
import type { EditorView } from 'prosemirror-view'
import { describe, expect, it } from 'vitest'
import { createMarkdown } from '../src/index.ts'
import { markBoundary, markBoundaryArrow, markBoundaryDelete, markBoundaryKey, skipConstraintsMeta } from '../src/entries/editor.ts'
import { gfm } from '../src/entries/gfm.ts'
import { htmlInlineMark } from '../src/entries/helpers.ts'
import { checkBound, posOf } from './edit-helpers.ts'

const md = createMarkdown({ extensions: [gfm(), htmlInlineMark({ name: 'badge', match: 'x-badge' })] })
const { schema } = md

interface Editor {
  state: EditorState
  src: string
}

function open(src: string, caret: number | ((doc: Node) => number), plugins: Plugin[] = [markBoundary()]): Editor {
  const b = md.fromMarkdown(src)
  const state = EditorState.create({ doc: b.doc, plugins })
  const pos = typeof caret === 'number' ? caret : caret(b.doc)
  return { state: state.apply(state.tr.setSelection(TextSelection.create(state.doc, pos))), src }
}

const run = (e: Editor, f: (tr: Transaction) => Transaction | void) => {
  const tr = e.state.tr
  f(tr)
  e.state = e.state.apply(tr)
}
const moveTo = (e: Editor, pos: number) => run(e, (tr) => tr.setSelection(TextSelection.create(tr.doc, pos)))
/** Arrow key: the plugin's command, else the default one-position move (what the browser does); returns whether the plugin handled it. */
const arrow = (e: Editor, dir: -1 | 1) => {
  if (markBoundaryArrow(dir)(e.state, (tr) => void (e.state = e.state.apply(tr)))) return true
  moveTo(e, e.state.selection.head + dir)
  return false
}
/** Type like ProseMirror's input handling: replace the selection with text carrying the stored or cursor marks. */
const type = (e: Editor, text: string) => run(e, (tr) => tr.insertText(text))
const side = (e: Editor) => markBoundaryKey.getState(e.state)!.side?.side ?? null
const print = (e: Editor) => {
  const res = md.toMarkdown(e.state.doc, md.fromMarkdown(e.src))
  checkBound(res, e.state.doc, { md })
  return res
}

describe('markBoundary: caret side at a mark edge', () => {
  const src = 'a <x-badge>bc</x-badge> d\n'
  const end = (doc: Node) => posOf(doc, 'c') + 1
  const start = (doc: Node) => posOf(doc, 'bc')

  it('arriving at the end from inside is inside; typing extends the badge, and keeps extending it', () => {
    const e = open(src, (doc) => posOf(doc, 'c'))
    expect(side(e)).toBe(null)
    expect(arrow(e, 1)).toBe(false)
    expect(e.state.selection.head).toBe(end(e.state.doc))
    expect(side(e)).toBe('left')
    type(e, 'Z')
    expect(side(e)).toBe('left')
    type(e, 'Y')
    const res = print(e)
    expect(res.markdown).toBe('a <x-badge>bcZY</x-badge> d\n')
    expect(res.edits).toEqual([{ from: 13, to: 13, text: 'ZY' }])
  })

  it('ArrowRight at the end, inside, switches to outside without moving; typed text lands outside', () => {
    const e = open(src, (doc) => posOf(doc, 'c'))
    arrow(e, 1)
    const at = e.state.selection.head
    expect(arrow(e, 1)).toBe(true)
    expect(e.state.selection.head).toBe(at)
    expect(side(e)).toBe('outside')
    type(e, 'Z')
    expect(print(e).markdown).toBe('a <x-badge>bc</x-badge>Z d\n')
  })

  it('arriving at the end from outside is outside; ArrowLeft switches inside, then moves', () => {
    const e = open(src, (doc) => posOf(doc, ' d'))
    moveTo(e, posOf(e.state.doc, ' d') + 1)
    arrow(e, -1)
    expect(e.state.selection.head).toBe(end(e.state.doc))
    expect(side(e)).toBe('outside')
    arrow(e, -1)
    expect(e.state.selection.head).toBe(end(e.state.doc))
    expect(side(e)).toBe('left')
    arrow(e, -1)
    expect(e.state.selection.head).toBe(end(e.state.doc) - 1)
    expect(side(e)).toBe(null)
  })

  it('the start edge: from outside stays outside, ArrowRight enters, typing lands inside', () => {
    const e = open(src, (doc) => posOf(doc, 'bc') - 1)
    arrow(e, 1)
    expect(side(e)).toBe('outside')
    type(e, 'Z')
    expect(side(e)).toBe('outside')
    expect(print(e).markdown).toBe('a Z<x-badge>bc</x-badge> d\n')
    arrow(e, 1)
    expect(side(e)).toBe('right')
    type(e, 'Y')
    expect(print(e).markdown).toBe('a Z<x-badge>Ybc</x-badge> d\n')
  })

  it('arriving at the start from inside is inside', () => {
    const e = open(src, (doc) => posOf(doc, 'c'))
    arrow(e, -1)
    expect(e.state.selection.head).toBe(start(e.state.doc))
    expect(side(e)).toBe('right')
    type(e, 'Z')
    expect(print(e).markdown).toBe('a <x-badge>Zbc</x-badge> d\n')
  })

  it('a caret put at an edge from elsewhere is outside (ProseMirror default)', () => {
    const e = open(src, 0)
    moveTo(e, end(e.state.doc))
    expect(side(e)).toBe('outside')
    expect(e.state.storedMarks).toBe(null)
  })

  it('Backspace at the end keeps the side', () => {
    const e = open(src, (doc) => posOf(doc, 'c'))
    arrow(e, 1)
    run(e, (tr) => tr.delete(tr.selection.head - 1, tr.selection.head))
    expect(side(e)).toBe('left')
    type(e, 'Z')
    expect(print(e).markdown).toBe('a <x-badge>bZ</x-badge> d\n')
  })

  it('between two different badges: inside left, outside, inside right', () => {
    const e = open('<x-badge>a</x-badge><x-badge tone="x">b</x-badge>\n', 1)
    expect(side(e)).toBe('outside')
    arrow(e, 1)
    expect(side(e)).toBe('right')
    arrow(e, 1)
    expect(e.state.selection.head).toBe(2)
    expect(side(e)).toBe('left')
    arrow(e, 1)
    expect(side(e)).toBe('outside')
    arrow(e, 1)
    expect(side(e)).toBe('right')
    expect(e.state.selection.head).toBe(2)
    type(e, 'Z')
    expect(print(e).markdown).toBe('<x-badge>a</x-badge><x-badge tone="x">Zb</x-badge>\n')
  })

  it('leaves surrogate pairs whole when stepping off an edge', () => {
    const e = open('<x-badge>a</x-badge>😀\n', 2)
    expect(side(e)).toBe('left')
    arrow(e, 1)
    arrow(e, 1)
    expect(e.state.selection.head).toBe(4)
  })

  it('Backspace / Delete at an edge delete one character and keep the side, down to the empty element and then the element', () => {
    const e = open('a <x-badge>bc</x-badge> d\n', (doc) => posOf(doc, 'c'))
    arrow(e, 1)
    const del = (dir: -1 | 1) => markBoundaryDelete(dir)(e.state, (tr) => void (e.state = e.state.apply(tr)))
    expect(del(-1)).toBe(true)
    expect(side(e)).toBe('left')
    expect(del(-1)).toBe(true)
    expect(print(e).markdown).toBe('a <x-badge></x-badge> d\n')
    expect(side(e)).toBe('left')
    expect(del(-1)).toBe(true)
    expect(print(e).markdown).toBe('a  d\n')
    expect(del(-1)).toBe(false)
    const f = open('a <x-badge>bc</x-badge>😀 d\n', 0)
    moveTo(f, posOf(f.state.doc, 'c') + 1)
    expect(markBoundaryDelete(1)(f.state, (tr) => void (f.state = f.state.apply(tr)))).toBe(true)
    expect(print(f).markdown).toBe('a <x-badge>bc</x-badge> d\n')
  })

  it('the key handler maps ArrowLeft / ArrowRight without modifiers', () => {
    const e = open(src, (doc) => posOf(doc, 'c'))
    const plugin = e.state.plugins[0]!
    const view = { get state() { return e.state }, dispatch: (tr: Transaction) => void (e.state = e.state.apply(tr)), composing: false } as unknown as EditorView
    const key = (k: string, mods: Partial<KeyboardEvent> = {}) => plugin.props.handleKeyDown!.call(plugin, view, { key: k, ...mods } as KeyboardEvent)
    expect(key('ArrowRight')).toBe(false)
    moveTo(e, e.state.selection.head + 1)
    expect(side(e)).toBe('left')
    expect(key('ArrowRight', { shiftKey: true })).toBe(false)
    expect(key('ArrowRight')).toBe(true)
    expect(side(e)).toBe('outside')
    expect(key('a')).toBe(false)
  })

  it('a composition neither changes stored marks nor loses the side', () => {
    const e = open(src, (doc) => posOf(doc, 'c'))
    arrow(e, 1)
    run(e, (tr) => tr.setMeta(markBoundaryKey, 'compositionstart'))
    expect(markBoundaryKey.getState(e.state)!.composing).toBe(true)
    run(e, (tr) => tr.insertText('ni').setMeta('composition', 1))
    expect(e.state.storedMarks).toBe(null)
    expect(side(e)).toBe('left')
    expect(print(e).markdown).toBe('a <x-badge>bcni</x-badge> d\n')
    run(e, (tr) => tr.setMeta(markBoundaryKey, 'compositionend'))
    expect(markBoundaryKey.getState(e.state)!.composing).toBe(false)
  })

  it('replacing exactly the badge text keeps the badge', () => {
    const e = open(src, 0)
    run(e, (tr) => tr.setSelection(TextSelection.create(tr.doc, start(tr.doc), end(tr.doc))).insertText('beta'))
    const res = print(e)
    expect(res.markdown).toBe('a <x-badge>beta</x-badge> d\n')
    expect(res.edits).toEqual([{ from: 12, to: 13, text: 'eta' }])
  })
})

describe('markBoundary: empty elements', () => {
  const src = 'a <x-badge tone="g"></x-badge> d\n'

  it('ArrowRight onto the empty node enters it; typed text replaces it with marked text in one insertion', () => {
    const e = open(src, 3)
    expect(e.state.doc.firstChild!.child(1).type.name).toBe('badge_empty')
    arrow(e, 1)
    expect(e.state.selection.head).toBe(4)
    expect(side(e)).toBe('left')
    type(e, 'x')
    expect(e.state.doc.firstChild!.child(1).type.name).toBe('text')
    expect(side(e)).toBe('left')
    type(e, 'y')
    const res = print(e)
    expect(res.markdown).toBe('a <x-badge tone="g">xy</x-badge> d\n')
    expect(res.edits).toEqual([{ from: 20, to: 20, text: 'xy' }])
  })

  it('after the empty node: outside first, ArrowLeft enters, ArrowLeft again leaves to its left', () => {
    const e = open(src, 5)
    arrow(e, -1)
    expect(e.state.selection.head).toBe(4)
    expect(side(e)).toBe('outside')
    arrow(e, -1)
    expect(side(e)).toBe('left')
    expect(e.state.selection.head).toBe(4)
    arrow(e, -1)
    expect(e.state.selection.head).toBe(3)
    expect(side(e)).toBe(null)
  })

  it('typing outside next to it leaves it alone', () => {
    const e = open(src, 4)
    type(e, 'Z')
    expect(print(e).markdown).toBe('a <x-badge tone="g"></x-badge>Z d\n')
  })

  it('deleting all of the badge text leaves the empty element, caret inside; one more Backspace removes it', () => {
    const e = open('a <x-badge>bc</x-badge> d\n', (doc) => posOf(doc, 'c'))
    arrow(e, 1)
    run(e, (tr) => tr.delete(tr.selection.head - 1, tr.selection.head))
    run(e, (tr) => tr.delete(tr.selection.head - 1, tr.selection.head))
    expect(e.state.doc.firstChild!.child(1).type.name).toBe('badge_empty')
    expect(side(e)).toBe('left')
    let res = print(e)
    expect(res.markdown).toBe('a <x-badge></x-badge> d\n')
    expect(res.edits).toEqual([{ from: 11, to: 13, text: '' }])
    type(e, 'Q')
    expect(print(e).markdown).toBe('a <x-badge>Q</x-badge> d\n')
    run(e, (tr) => tr.delete(tr.selection.head - 1, tr.selection.head))
    run(e, (tr) => tr.delete(tr.selection.head - 1, tr.selection.head))
    res = print(e)
    expect(res.markdown).toBe('a  d\n')
  })

  it('deleting a selection that is exactly the badge text leaves it; a wider one removes the tags', () => {
    const e = open('a <x-badge>bc</x-badge> d\n', 0)
    run(e, (tr) => tr.setSelection(TextSelection.create(tr.doc, 3, 5)))
    run(e, (tr) => tr.deleteSelection())
    expect(print(e).markdown).toBe('a <x-badge></x-badge> d\n')
    expect(side(e)).toBe('left')
    const f = open('a <x-badge>bc</x-badge> d\n', 0)
    run(f, (tr) => tr.setSelection(TextSelection.create(tr.doc, 2, 5)))
    run(f, (tr) => tr.deleteSelection())
    expect(print(f).markdown).toBe('a d\n')
  })

  it('deleting the last character from outside leaves the caret outside', () => {
    const e = open('a <x-badge>b</x-badge> d\n', 0)
    moveTo(e, 5)
    arrow(e, -1)
    expect(side(e)).toBe('outside')
    run(e, (tr) => tr.delete(3, 4))
    expect(e.state.selection.head).toBe(4)
    expect(side(e)).toBe('outside')
    type(e, 'Z')
    expect(print(e).markdown).toBe('a <x-badge></x-badge>Z d\n')
  })

  it('undo reverts typing into the empty element and the replacement together', () => {
    const e = open(src, 3, [history(), markBoundary()])
    arrow(e, 1)
    type(e, 'x')
    expect(print(e).markdown).toBe('a <x-badge tone="g">x</x-badge> d\n')
    undo(e.state, (tr) => void (e.state = e.state.apply(tr)))
    expect(print(e).markdown).toBe(src)
    expect(e.state.doc.firstChild!.childCount).toBe(3)
  })

  it('undo after emptying restores the text; no extra empty node appears', () => {
    const e = open('a <x-badge>b</x-badge> d\n', 4, [history(), markBoundary()])
    run(e, (tr) => tr.delete(3, 4))
    expect(print(e).markdown).toBe('a <x-badge></x-badge> d\n')
    undo(e.state, (tr) => void (e.state = e.state.apply(tr)))
    expect(print(e).markdown).toBe('a <x-badge>b</x-badge> d\n')
  })

  it('transactions flagged with skipConstraintsMeta are left alone', () => {
    const e = open('a <x-badge>b</x-badge> d\n', 0)
    run(e, (tr) => tr.delete(3, 4).setMeta(skipConstraintsMeta, true))
    expect(print(e).markdown).toBe('a  d\n')
  })

  it('without the plugin, emptying still removes both tags', () => {
    const e = open('a <x-badge>b</x-badge> d\n', 0, [])
    run(e, (tr) => tr.delete(3, 4))
    expect(print(e).markdown).toBe('a  d\n')
    expect(schema.marks.badge!.spec.inclusive).toBe(false)
  })
})
