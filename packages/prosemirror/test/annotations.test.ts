import { history, undo } from 'prosemirror-history'
import { EditorState, type Plugin, TextSelection, type Transaction } from 'prosemirror-state'
import type { DecorationSet } from 'prosemirror-view'
import { describe, expect, it } from 'vitest'
import type { Bound } from '../src/index.ts'
import { addAnchor, anchorsPlugin, getAnchors, removeAnchor, restoreAnchors, selectAnchor, serializeAnchors, setAnchors, updateAnchor } from '../src/entries/annotations.ts'
import { type SourceReload, markdownConstraints, replaceFromSource, sourceReloadMeta } from '../src/entries/editor.ts'
import { findText } from './find-text.ts'
import { gfmMarkdown as md } from './gfm-instance.ts'

/** A minimal editor: state plus the bound of its current document, serialised after every change. */
function editor(source: string, plugins: Plugin[] = []) {
  let bound: Bound = md.fromMarkdown(source)
  let state = EditorState.create({ doc: bound.doc, plugins: [...plugins, history(), markdownConstraints(md)] })
  return {
    get state() {
      return state
    },
    get bound() {
      return bound
    },
    get source() {
      return bound.source
    },
    dispatch(tr: Transaction) {
      const { state: next, transactions } = state.applyTransaction(tr)
      state = next
      const reload = transactions.map((t) => t.getMeta(sourceReloadMeta) as SourceReload | undefined).find(Boolean)
      if (reload) bound = reload.after
      else if (transactions.some((t) => t.docChanged)) bound = md.toMarkdown(state.doc, bound).bound
    },
    /** Type `text` at document position `pos`, or over `[pos, to)`. */
    type(text: string, pos: number, to = pos) {
      this.dispatch(state.tr.insertText(text, pos, to))
    },
    /** Replace the Markdown text the way a source pane does. */
    setSource(text: string) {
      this.dispatch(replaceFromSource(state, md, bound, text).tr)
    },
  }
}

/** The anchors plugin's inline decorations as plain objects. */
function decorationsOf(state: EditorState) {
  const plugin = state.plugins.find((p) => (p as unknown as { key: string }).key.startsWith('anchors$'))!
  const set = plugin.props.decorations!.call(plugin, state) as DecorationSet
  return set.find().map((d) => ({ from: d.from, to: d.to, class: (d as unknown as { type: { attrs: { class: string } } }).type.attrs.class }))
}

describe('annotations: anchorsPlugin', () => {
  const setup = () => {
    const e = editor('Hello brave new world\n', [anchorsPlugin<string>({ decorate: (_, sel) => ({ class: sel ? 'a sel' : 'a' }) })])
    const p = findText(e.state.doc, 'brave')
    e.dispatch(addAnchor(e.state, { id: 'x', from: p, to: p + 5, data: 'note' }))
    return { e, p, anchor: () => getAnchors<string>(e.state)[0]! }
  }

  it('maps through edits: edges stay outside, inside grows, exact replacement keeps it', () => {
    const { e, p, anchor } = setup()
    e.type('very ', p) // at the start edge
    expect(e.state.doc.textBetween(anchor().from, anchor().to)).toBe('brave')
    e.type('!', anchor().to) // at the end edge
    expect(e.state.doc.textBetween(anchor().from, anchor().to)).toBe('brave')
    e.type('-ish', anchor().from + 3) // inside
    expect(e.state.doc.textBetween(anchor().from, anchor().to)).toBe('bra-ishve')
    e.type('bold', anchor().from, anchor().to) // replace exactly
    expect(e.state.doc.textBetween(anchor().from, anchor().to)).toBe('bold')
    expect(e.source).toBe('Hello very bold! new world\n')
  })

  it('inclusive edges absorb insertions at the edges', () => {
    const e = editor('Hello brave new world\n', [anchorsPlugin<null>({ inclusive: { start: true, end: true } })])
    const p = findText(e.state.doc, 'brave')
    e.dispatch(addAnchor(e.state, { id: 'x', from: p, to: p + 5, data: null }))
    e.type('<', p)
    e.type('>', p + 6)
    const a = getAnchors(e.state)[0]!
    expect(e.state.doc.textBetween(a.from, a.to)).toBe('<brave>')
  })

  it('a deleted range becomes an orphan and stays one; an empty range is added as an orphan', () => {
    const { e, p, anchor } = setup()
    e.dispatch(e.state.tr.delete(p - 1, p + 6))
    expect(anchor()).toMatchObject({ orphaned: true, from: p - 1, to: p - 1 })
    undo(e.state, e.dispatch.bind(e))
    expect(anchor().orphaned).toBe(true)
    e.dispatch(addAnchor(e.state, { id: 'empty', from: 2, to: 2, data: '' }))
    expect(getAnchors(e.state)[1]!.orphaned).toBe(true)
  })

  it('decorates, selects, updates, removes and replaces anchors', () => {
    const { e, p } = setup()
    expect(decorationsOf(e.state)).toEqual([{ from: p, to: p + 5, class: 'a' }])
    e.dispatch(selectAnchor(e.state, 'x'))
    expect(decorationsOf(e.state)).toEqual([{ from: p, to: p + 5, class: 'a sel' }])
    e.dispatch(updateAnchor(e.state, 'x', 'edited'))
    expect(getAnchors<string>(e.state)[0]!.data).toBe('edited')
    e.dispatch(setAnchors<string>(e.state, [{ id: 'y', from: 1, to: 3, orphaned: false, data: '' }]))
    expect(getAnchors(e.state).map((a) => a.id)).toEqual(['y'])
    e.dispatch(removeAnchor(e.state, 'y'))
    expect(getAnchors(e.state)).toEqual([])
  })

  it('replaceFromSource re-anchors through the text change and keeps the selection in place', () => {
    const { e, anchor } = setup()
    const before = e.bound
    // Caret after "world".
    const caret = findText(e.state.doc, 'world') + 5
    e.dispatch(e.state.tr.setSelection(TextSelection.create(e.state.doc, caret)))
    const { tr, bound } = replaceFromSource(e.state, md, before, '**Hi**, brave new world\n')
    expect(tr.getMeta(sourceReloadMeta)).toMatchObject({ before, after: bound, edits: [{ from: 0, to: 5, text: '**Hi**,' }] })
    e.dispatch(tr)
    expect(e.state.doc.eq(bound.doc)).toBe(true)
    expect(e.state.doc.textBetween(anchor().from, anchor().to)).toBe('brave')
    expect(e.state.selection.from).toBe(findText(e.state.doc, 'world') + 5)
    // Deleting the anchored text in the source orphans it.
    e.setSource('**Hi**, new world\n')
    expect(anchor().orphaned).toBe(true)
  })

  it('replaceFromSource with explicit edits keeps an anchor between two changes', () => {
    const e = editor('one two three four\n', [anchorsPlugin<null>()])
    const p = findText(e.state.doc, 'three')
    e.dispatch(addAnchor(e.state, { id: 'x', from: p, to: p + 5, data: null }))
    const text = 'ONE two three FOUR\n'
    const edits = [{ from: 0, to: 3, text: 'ONE' }, { from: 14, to: 18, text: 'FOUR' }]
    e.dispatch(replaceFromSource(e.state, md, e.bound, text, edits).tr)
    const a = getAnchors(e.state)[0]!
    expect(a.orphaned).toBe(false)
    expect(e.state.doc.textBetween(a.from, a.to)).toBe('three')
  })
})

describe('annotations: persistence', () => {
  it('serialises anchors as source offsets and restores them exactly, moved, or orphaned', () => {
    const e = editor('Hello **brave** new world\n', [anchorsPlugin<string>()])
    const p = findText(e.state.doc, 'brave')
    e.dispatch(addAnchor(e.state, { id: 'x', from: p, to: p + 5, data: 'note' }))
    const stored = serializeAnchors(getAnchors<string>(e.state), e.bound)
    expect(stored).toEqual([{ id: 'x', from: 8, to: 13, quote: 'brave', data: 'note' }])
    const json = JSON.parse(JSON.stringify(stored)) as typeof stored
    const same = md.fromMarkdown(e.source)
    expect(restoreAnchors(json, same)).toEqual([{ id: 'x', from: p, to: p + 5, orphaned: false, data: 'note', status: 'exact' }])
    // The file was edited elsewhere: the quote moved.
    const moved = md.fromMarkdown('Well, hello brave new world\n')
    const [m] = restoreAnchors(json, moved)
    expect(m!.status).toBe('moved')
    expect(moved.doc.textBetween(m!.from, m!.to)).toBe('brave')
    // The quote is gone.
    expect(restoreAnchors(json, md.fromMarkdown('Hello world\n'))[0]).toMatchObject({ status: 'orphaned', orphaned: true })
  })
})
