import type { Node } from 'prosemirror-model'
import { EditorState, TextSelection, type Transaction } from 'prosemirror-state'
import { describe, expect, it } from 'vitest'
import { type Bound, type Markdown, commonmarkMarkdown, createMarkdown } from '../src/index.ts'
import { type MarkdownConstraintsOptions, markdownConstraints, skipConstraintsMeta } from '../src/entries/editor.ts'
import { gfm } from '../src/entries/gfm.ts'
import { posOf } from './edit-helpers.ts'

/** An editor on `src` with the plugin; `caret` places the selection (default: document start). */
function editor(src: string, options?: MarkdownConstraintsOptions, md: Markdown = commonmarkMarkdown) {
  const base = md.fromMarkdown(src)
  let state = EditorState.create({ doc: base.doc, plugins: [markdownConstraints(md, options)] })
  let bound: Bound = base
  const api = {
    get state() {
      return state
    },
    /** Dispatch `f`'s transaction, as an editor view would (plugins append their transactions). */
    run(f: (tr: Transaction, state: EditorState) => void) {
      const tr = state.tr
      f(tr, state)
      const res = state.applyTransaction(tr)
      state = res.state
      return res.transactions
    },
    caret(pos: number) {
      api.run((tr) => tr.setSelection(TextSelection.create(tr.doc, pos)))
      return api
    },
    /** Type `text` at the selection. */
    type(text: string) {
      for (const ch of text) api.run((tr) => tr.insertText(ch))
      return api
    },
    /** Enter: split the text block at the selection (`depth` 2 in a list item). */
    enter(depth = 1) {
      api.run((tr) => {
        tr.deleteSelection()
        tr.split(tr.selection.from, depth)
      })
      return api
    },
    /** Shift-Enter: a hard break at the selection. */
    shiftEnter() {
      api.run((tr, s) => tr.replaceSelectionWith(s.schema.nodes.hard_break!.create()).scrollIntoView())
      return api
    },
    /** Serialise the current document against the previous result. */
    save() {
      const res = md.toMarkdown(state.doc, bound)
      if (res.faithful) bound = res.bound
      return res
    },
  }
  return api
}

const textOf = (doc: Node) => doc.textBetween(0, doc.content.size, '|', (n) => (n.type.name === 'hard_break' ? '⏎' : n.type.name === 'soft_break' ? '↵' : ''))

describe('markdownConstraints: whitespace at line edges', () => {
  it('Enter after a space drops the space that would end the first block', () => {
    const e = editor('Three blank lines\n').caret(1 + 'Three '.length).enter()
    expect(textOf(e.state.doc)).toBe('Three|blank lines')
    expect(e.state.selection.from).toBe(posOf(e.state.doc, 'blank'))
    expect(e.save().markdown).toBe('Three\n\nblank lines\n')
  })

  it('Enter before a space drops the space that would start the second block', () => {
    const e = editor('Three blank lines\n').caret(1 + 'Three'.length).enter()
    expect(textOf(e.state.doc)).toBe('Three|blank lines')
    expect(e.state.selection.from).toBe(posOf(e.state.doc, 'blank'))
    expect(e.save().markdown).toBe('Three\n\nblank lines\n')
  })

  it('a space being typed at the end of a block is kept', () => {
    const e = editor('x\n').caret(2).type('hello world')
    expect(textOf(e.state.doc)).toBe('xhello world')
    expect(e.save().markdown).toBe('xhello world\n')
  })

  it('a trailing space survives a join that leaves the caret right after it', () => {
    const e = editor('hello\n\nnext\n')
    e.run((tr, s) => tr.insert(7, s.schema.nodes.paragraph!.create()))
    e.caret(6).type(' ')
    expect(textOf(e.state.doc)).toBe('hello ||next')
    e.run((tr) => tr.delete(7, 9))
    expect(textOf(e.state.doc)).toBe('hello |next')
    expect(e.state.selection.from).toBe(7)
  })

  it('spaces around a new hard break are dropped', () => {
    const f = editor('ab  cd\n').caret(4).shiftEnter()
    expect(textOf(f.state.doc)).toBe('ab⏎cd')
    expect(f.save().markdown).toBe('ab\\\ncd\n')
  })

  it('typing a leading space into a block is the user’s choice and is kept', () => {
    const e = editor('a\n').caret(1).type(' ')
    expect(textOf(e.state.doc)).toBe(' a')
  })

  it('the fix-up is idempotent and appended to the user’s transaction (one history event)', () => {
    const e = editor('Three blank lines\n').caret(1 + 'Three '.length)
    const trs = e.run((tr) => tr.split(tr.selection.from))
    expect(trs).toHaveLength(2)
    expect(trs[1]!.getMeta('appendedTransaction')).toBe(trs[0])
    expect(trs[1]!.getMeta('addToHistory')).not.toBe(false)
    expect(e.run((tr) => tr.insertText('x', posOf(tr.doc, 'blank')))).toHaveLength(1)
  })

  it('a transaction flagged with the skip meta is left alone', () => {
    const e = editor('Three blank lines\n').caret(1 + 'Three '.length)
    const trs = e.run((tr) => tr.split(tr.selection.from).setMeta(skipConstraintsMeta, true))
    expect(trs).toHaveLength(1)
    expect(textOf(e.state.doc)).toBe('Three |blank lines')
  })

  it('can be switched off', () => {
    const e = editor('Three blank lines\n', { edgeWhitespace: false }).caret(1 + 'Three '.length).enter()
    expect(textOf(e.state.doc)).toBe('Three |blank lines')
  })
})

describe('markdownConstraints: list tightness', () => {
  it('joining two items of a tight list into one item with two paragraphs loosens the list', () => {
    const e = editor('* seco\n* nd\n')
    const cut = posOf(e.state.doc, 'nd') - 2
    e.caret(cut + 2).run((tr) => tr.join(cut))
    const list = e.state.doc.child(0)
    expect(list.attrs.tight).toBe(false)
    expect(list.childCount).toBe(1)
    const res = e.save()
    expect(res.faithful).toBe(true)
    expect(res.markdown).toBe('* seco\n\n  nd\n')
  })

  it('a loose list is not tightened while it can be written loose', () => {
    const e = editor('- a\n\n- b\n\n- c\n')
    e.run((tr) => tr.delete(posOf(tr.doc, 'b') - 2, posOf(tr.doc, 'b') + 3))
    expect(textOf(e.state.doc)).toBe('a|c')
    expect(e.state.doc.child(0).attrs.tight).toBe(false)
  })

  it('a loose list left with one item of one block, which Markdown cannot write loose, becomes tight', () => {
    const e = editor('* seco\n* nd\n')
    const cut = posOf(e.state.doc, 'nd') - 2
    e.caret(cut + 2).run((tr) => tr.join(cut))
    e.run((tr) => tr.join(posOf(tr.doc, 'nd') - 1))
    expect(textOf(e.state.doc)).toBe('second')
    expect(e.state.doc.child(0).attrs.tight).toBe(true)
    expect(e.save().markdown).toBe('* second\n')
  })

  it('can be switched off', () => {
    const e = editor('* seco\n* nd\n', { listTightness: false })
    e.run((tr) => tr.join(posOf(tr.doc, 'nd') - 2))
    expect(e.state.doc.child(0).attrs.tight).toBe(true)
  })
})

describe('markdownConstraints: line breaks Markdown cannot write', () => {
  it('a trailing hard break stays while the caret is in its block, and goes when the selection leaves', () => {
    const e = editor('tail\n\nnext\n').caret(5).shiftEnter()
    expect(textOf(e.state.doc)).toBe('tail⏎|next')
    e.type('x')
    expect(textOf(e.state.doc)).toBe('tail⏎x|next')
    expect(e.save().markdown).toBe('tail\\\nx\n\nnext\n')
    const f = editor('tail\n\nnext\n').caret(5).shiftEnter()
    f.caret(posOf(f.state.doc, 'next') + 2)
    expect(textOf(f.state.doc)).toBe('tail|next')
    expect(f.save().markdown).toBe('tail\n\nnext\n')
  })

  it('Enter right after a trailing hard break removes it from the block left behind', () => {
    const e = editor('tail\n').caret(5).shiftEnter().enter()
    expect(textOf(e.state.doc)).toBe('tail|')
    expect(e.save().faithful).toBe(true)
  })

  it('a hard break as the only content goes when the selection leaves', () => {
    const e = editor('a\n\nb\n').caret(4)
    e.run((tr, s) => tr.replaceWith(4, 5, s.schema.nodes.hard_break!.create()))
    e.caret(1)
    expect(textOf(e.state.doc)).toBe('a|')
  })

  it('a soft break starting a line (left by a deletion) goes when the selection leaves', () => {
    const e = editor('a\nb\n\nc\n').caret(4)
    e.run((tr) => tr.delete(1, 2))
    expect(textOf(e.state.doc)).toBe('↵b|c')
    e.caret(posOf(e.state.doc, 'c'))
    expect(textOf(e.state.doc)).toBe('b|c')
  })

  it('breaks in a heading of level 3 or more become spaces', () => {
    const e = editor('### ab\n').caret(2).shiftEnter()
    expect(textOf(e.state.doc)).toBe('a b')
    expect(e.save().markdown).toBe('### a b\n')
  })

  it('a break at the edge of a mark keeps only the marks on both sides of it', () => {
    const e = editor('**ab**\n').caret(3).shiftEnter()
    expect(e.state.doc.child(0).child(1).marks.map((m) => m.type.name)).toEqual(['strong'])
    const f = editor('**ab**c\n').caret(3).shiftEnter()
    expect(f.state.doc.child(0).child(1).type.name).toBe('hard_break')
    expect(f.state.doc.child(0).child(1).marks).toEqual([])
    expect(f.save().markdown).toBe('**ab**\\\nc\n')
    const g = editor('a\n').caret(1)
    g.run((tr, s) => tr.insert(1, s.schema.nodes.hard_break!.create(null, null, [s.schema.marks.strong!.create()])))
    expect(g.state.doc.child(0).child(0).marks).toEqual([])
    const h = editor('**a**\n').caret(1).shiftEnter()
    expect(h.state.doc.child(0).child(0).marks.map((m) => m.type.name)).toEqual(['strong'])
  })

  it('can be switched off', () => {
    const e = editor('tail\n\nnext\n', { lineBreaks: false }).caret(5).shiftEnter().caret(8)
    expect(textOf(e.state.doc)).toBe('tail⏎|next')
  })
})

describe('markdownConstraints: tables', () => {
  const md = createMarkdown({ extensions: [gfm()] })

  it('deleting the header row makes the next row the header', () => {
    const e = editor('| a |\n| - |\n| b |\n| c |\n', {}, md)
    e.run((tr) => {
      const row = tr.doc.child(0).child(0)
      tr.delete(1, 1 + row.nodeSize)
    })
    const first = e.state.doc.child(0).child(0)
    expect(first.child(0).type.name).toBe('table_header')
    const res = e.save()
    expect(res.faithful).toBe(true)
    expect(res.markdown).toBe('| b |\n| - |\n| c |\n')
  })

  it('can be switched off', () => {
    const e = editor('| a |\n| - |\n| b |\n', { tableHeader: false }, md)
    e.run((tr) => tr.delete(1, 1 + tr.doc.child(0).child(0).nodeSize))
    expect(e.state.doc.child(0).child(0).child(0).type.name).toBe('table_cell')
  })
})

describe('markdownConstraints: UTF-16 surrogate pairs', () => {
  it('Enter after a space following an emoji drops the trailing space at the exact UTF-16 offset', () => {
    const e = editor('🎉 Three blank lines\n').caret(1 + '🎉 Three '.length).enter()
    expect(textOf(e.state.doc)).toBe('🎉 Three|blank lines')
    expect(e.state.selection.from).toBe(posOf(e.state.doc, 'blank'))
    expect(e.save().markdown).toBe('🎉 Three\n\nblank lines\n')
  })

  it('leaving a paragraph with an emoji and a trailing hard break removes only the break', () => {
    const e = editor('🎉 a\n\nnext\n').caret(1 + '🎉 a'.length).shiftEnter()
    expect(textOf(e.state.doc)).toBe('🎉 a⏎|next')
    e.caret(posOf(e.state.doc, 'next'))
    expect(textOf(e.state.doc)).toBe('🎉 a|next')
    const res = e.save()
    expect(res.faithful).toBe(true)
    expect(res.markdown).toBe('🎉 a\n\nnext\n')
  })
})
