import { allSamples } from '@lyonbot/markdown-corpus'
import type { DOMOutputSpec, Mark, Node } from 'prosemirror-model'
import { EditorState, NodeSelection, TextSelection, type Transaction } from 'prosemirror-state'
import { describe, expect, it } from 'vitest'
import { type Markdown, createMarkdown } from '../src/index.ts'
import { atomComponent, blockComponent, componentAt, componentAttrs, customElements, markComponent, setComponentAttrs } from '../src/entries/components.ts'
import { markBoundary, markBoundaryArrow } from '../src/entries/editor.ts'
import { gfm } from '../src/entries/gfm.ts'
import { checkBound, posOf } from './edit-helpers.ts'
import { checkMapping, checkSegments, checkTree } from './invariants.ts'
import { corpusSuite } from './suites/corpus-suite.ts'
import { randomEditSuite } from './suites/random-edit-suite.ts'

const badge = markComponent({ name: 'badge', match: 'x-badge', attrs: { tone: 'gray' }, render: ({ tone }) => ({ class: `badge badge-${tone}` }) })
const note = markComponent({ name: 'note', match: 'span.note' })
const mention = atomComponent({ name: 'mention', match: 'x-mention', attrs: { name: '' }, render: ({ name }) => ['span', { class: 'mention' }, `@${name}`] })
const card = blockComponent({ name: 'card', match: 'x-card', attrs: { title: 'untitled' } })

const md = createMarkdown({ extensions: [gfm(), badge, note, mention, card] })
/** The fallback listed first: registered components must still win. */
const mdCE = createMarkdown({ extensions: [gfm(), customElements(), badge, note, mention, card] })
/** And listed last. */
const mdCE2 = createMarkdown({ extensions: [gfm(), badge, note, mention, card, customElements()] })

function parse(m: Markdown, src: string) {
  const b = m.fromMarkdown(src)
  checkTree(b)
  checkSegments(b)
  checkMapping(b)
  return b
}

/** Inline content of the first text block: `[type, text | html | open, ...mark names]`. */
function inline(m: Markdown, src: string): string[][] {
  let block: Node | undefined
  parse(m, src).doc.descendants((n) => {
    if (!block && n.isTextblock) block = n
    return !block
  })
  const out: string[][] = []
  block!.forEach((n) => out.push([n.type.name, n.isText ? n.text! : String(n.attrs.html ?? n.attrs.open ?? n.attrs.value ?? ''), ...n.marks.map((x) => x.type.name)]))
  return out
}

function roundTrip(m: Markdown, src: string) {
  const b = parse(m, src)
  expect(m.toMarkdown(m.schema.nodeFromJSON(b.doc.toJSON()), b).markdown).toBe(src)
  expect(m.toMarkdown(m.schema.nodeFromJSON(b.doc.toJSON())).faithful).toBe(true)
}

/** Run `cmd` on a state over `src` with the caret / selection placed by `select`; returns the edit result. */
function command(m: Markdown, src: string, select: (doc: Node) => TextSelection | NodeSelection, cmd: ReturnType<typeof setComponentAttrs>) {
  const base = m.fromMarkdown(src)
  let state = EditorState.create({ doc: base.doc })
  state = state.apply(state.tr.setSelection(select(state.doc)))
  let applied: Transaction | null = null
  expect(cmd(state, (tr) => void (applied = tr))).toBe(true)
  const next = state.apply(applied!)
  const res = m.toMarkdown(next.doc, base)
  expect(res.faithful).toBe(true)
  checkBound(res, next.doc, { md: m })
  return { res, state: next }
}
const caret = (needle: string, offset = 1) => (doc: Node) => TextSelection.create(doc, posOf(doc, needle) + offset)

function nodePos(doc: Node, type: string): number {
  let at = -1
  doc.descendants((n, pos) => {
    if (at < 0 && n.type.name === type) at = pos
    return at < 0
  })
  if (at < 0) throw new Error(`no ${type}`)
  return at
}

describe('component declarations', () => {
  const src = 'Ping <x-mention name="ada" /> about <x-badge tone="green">open beta</x-badge> and <span class="note">this</span>.\n\n<x-card title="Hi">\nBody\n</x-card>\n'

  it('each kind parses into its type and round-trips byte-identical', () => {
    expect(inline(md, src)).toEqual([
      ['text', 'Ping '],
      ['mention', '<x-mention name="ada" />'],
      ['text', ' about '],
      ['text', 'open beta', 'badge'],
      ['text', ' and '],
      ['text', 'this', 'note'],
      ['text', '.'],
    ])
    expect(md.fromMarkdown(src).doc.child(1).type.name).toBe('card')
    roundTrip(md, src)
    roundTrip(md, '- <x-badge tone=red>a **b**</x-badge> <x-badge></x-badge>\n\n> <x-mention>@x</x-mention>\n')
  })

  it('a selector claims only matching elements; standard tags stay raw', () => {
    expect(inline(md, 'a <span>b</span> <span class="note x">c</span>').map((r) => r[0])).toEqual(['text', 'html_inline', 'text', 'html_inline', 'text', 'text'])
    roundTrip(md, 'a <span>b</span> <span class="note x">c</span>\n')
  })

  it('componentAttrs: declared defaults overridden by the tag, typed by the declaration', () => {
    const doc = md.fromMarkdown('<x-badge>a</x-badge> <x-badge tone="red" extra>b</x-badge> <x-badge></x-badge>').doc
    const marks: Mark[] = []
    doc.descendants((n) => void marks.push(...n.marks))
    const a = componentAttrs(marks[0]!, badge)!
    const tone: string = a.tone
    expect(tone).toBe('gray')
    expect(componentAttrs(marks[1]!)).toEqual({ tone: 'red', extra: '' })
    expect(componentAttrs(doc.child(0).lastChild!, badge)).toEqual({ tone: 'gray' })
    expect(componentAttrs(marks[0]!, mention)).toBeNull()
    expect(componentAttrs(doc.child(0))).toBeNull()
  })

  it('render: attributes or a full spec; the root keeps parseDOM data and data-component', () => {
    const doc = md.fromMarkdown('<x-badge tone="red">a</x-badge> <x-mention name="ada"/>').doc
    const mark = doc.child(0).firstChild!.marks[0]!
    expect(mark.type.spec.toDOM!(mark, true)).toEqual(['span', { 'data-html-mark': 'badge', 'data-open': '<x-badge tone="red">', 'data-component': 'badge', 'data-tag': 'x-badge', class: 'badge badge-red' }, 0])
    const atom = doc.child(0).lastChild!
    expect(atom.type.spec.toDOM!(atom)).toEqual(['span', { 'data-html-node': 'mention', 'data-html': '<x-mention name="ada"/>', 'data-component': 'mention', 'data-tag': 'x-mention', class: 'mention' }, '@ada'] as DOMOutputSpec)
    const block = md.fromMarkdown('<x-card title="T">\nhello &amp; bye\n</x-card>').doc.child(0)
    expect((block.type.spec.toDOM!(block) as unknown as unknown[])[2]).toBe('hello & bye')
  })

  it('new elements are written from the selector, so they parse back as the component', () => {
    const tr = EditorState.create({ doc: md.fromMarkdown('a\n').doc }).tr
    tr.addMark(1, 2, md.schema.marks.note!.create())
    const res = md.toMarkdown(tr.doc)
    expect(res.markdown).toBe('<span class="note">a</span>\n')
    expect(res.faithful).toBe(true)
  })
})

describe('setComponentAttrs', () => {
  it('a mark: only the attribute value changes in the source', () => {
    const src = '> a <x-badge tone="green" id=1>stable **x**</x-badge> b\n'
    const { res } = command(md, src, caret('stable', 2), setComponentAttrs({ tone: 'red' }))
    expect(res.markdown).toBe('> a <x-badge tone="red" id=1>stable **x**</x-badge> b\n')
    expect(res.edits).toEqual([{ from: src.indexOf('green'), to: src.indexOf('green') + 5, text: 'red' }])
  })

  it('adding and removing an attribute are one insertion / deletion inside the tag', () => {
    const src = 'a <x-badge id="1">b</x-badge>\n'
    const add = command(md, src, caret('b', 0), setComponentAttrs({ tone: 'red' })).res
    expect(add.edits).toEqual([{ from: src.indexOf('>'), to: src.indexOf('>'), text: ' tone="red"' }])
    const remove = command(md, src, caret('b', 0), setComponentAttrs({ id: null })).res
    expect(remove.markdown).toBe('a <x-badge>b</x-badge>\n')
    expect(remove.edits).toEqual([{ from: 10, to: 17, text: '' }])
  })

  it('an empty element, with the caret inside it (right after the node)', () => {
    const src = 'Status: <x-badge tone="green"></x-badge>\n'
    const { res } = command(md, src, (doc) => TextSelection.create(doc, nodePos(doc, 'badge_empty') + 1), setComponentAttrs({ tone: 'red' }))
    expect(res.markdown).toBe('Status: <x-badge tone="red"></x-badge>\n')
    expect(res.edits).toEqual([{ from: src.indexOf('green'), to: src.indexOf('green') + 5, text: 'red' }])
  })

  it('a selected atom stays selected; a block changes only the value', () => {
    const src = 'x <x-mention name="ada" id=1 /> y\n\n<x-card title="Hi">\nBody\n</x-card>\n'
    const atom = command(md, src, (doc) => NodeSelection.create(doc, nodePos(doc, 'mention')), setComponentAttrs({ name: 'grace' }))
    expect(atom.res.edits).toEqual([{ from: src.indexOf('ada'), to: src.indexOf('ada') + 3, text: 'grace' }])
    expect(atom.state.selection).toBeInstanceOf(NodeSelection)
    expect((atom.state.selection as NodeSelection).node.type.name).toBe('mention')
    const block = command(md, src, (doc) => NodeSelection.create(doc, nodePos(doc, 'card')), setComponentAttrs({ title: 'Yo' }))
    expect(block.res.edits).toEqual([{ from: src.indexOf('Hi'), to: src.indexOf('Hi') + 2, text: 'Yo' }])
  })

  it('stored marks follow the change (markBoundary inside side)', () => {
    const base = md.fromMarkdown('a <x-badge tone="green">b</x-badge> c\n')
    let state = EditorState.create({ doc: base.doc, plugins: [markBoundary()] })
    const dispatch = (tr: Transaction) => void (state = state.apply(tr))
    dispatch(state.tr.setSelection(TextSelection.create(state.doc, posOf(state.doc, 'b') + 1)))
    markBoundaryArrow(-1)(state, dispatch) // at the end edge: switch to the inside side
    expect(state.storedMarks?.map((m) => m.type.name)).toEqual(['badge'])
    expect(componentAt(state)?.type).toBe('badge')
    setComponentAttrs({ tone: 'red' })(state, dispatch)
    dispatch(state.tr.insertText('X'))
    expect(md.toMarkdown(state.doc, base).markdown).toBe('a <x-badge tone="red">bX</x-badge> c\n')
  })

  it('componentAt reports kind, range, attrs and declarations; false without a component', () => {
    const state = EditorState.create({ doc: md.fromMarkdown('a <x-badge>bc</x-badge> d\n').doc })
    const t = componentAt(state, { pos: posOf(state.doc, 'bc') + 1 })!
    expect([t.kind, t.type, t.tag, t.from, t.to, t.attrs, t.declared, t.generic]).toEqual(['mark', 'badge', 'x-badge', 3, 5, { tone: 'gray' }, { tone: 'gray' }, false])
    expect(componentAt(state, { pos: 1 })).toBeNull()
    expect(componentAt(state, { pos: 4, type: mention })).toBeNull()
    expect(setComponentAttrs({ tone: 'x' }, { pos: 1 })(state)).toBe(false)
  })
})

describe('customElements fallback', () => {
  it('paired → mark over editable text, self-closing → atom, empty pair → empty chip', () => {
    expect(inline(mdCE, 'Press <x-kbd>Ctrl</x-kbd>, <x-icon name="star" /> and <x-slot a=1></x-slot>.')).toEqual([
      ['text', 'Press '],
      ['text', 'Ctrl', 'custom_element'],
      ['text', ', '],
      ['custom_element_atom', '<x-icon name="star" />'],
      ['text', ' and '],
      ['custom_element_empty', '<x-slot a=1>'],
      ['text', '.'],
    ])
    roundTrip(mdCE, 'Press <x-kbd>Ctrl</x-kbd>, <x-icon name="star" /> and <x-slot a=1></x-slot>.\n')
  })

  it('an HTML block starting with a custom element → block atom', () => {
    const doc = parse(mdCE, '<x-panel kind="a">\ntext\n</x-panel>\n\n<div>\nraw\n</div>\n').doc
    expect([doc.child(0).type.name, doc.child(1).type.name]).toEqual(['custom_element_block', 'html_block'])
    const noBlocks = createMarkdown({ extensions: [customElements({ block: false })] })
    expect(noBlocks.fromMarkdown('<x-panel>\nt\n</x-panel>\n').doc.child(0).type.name).toBe('html_block')
  })

  it('standard tags stay raw', () => {
    expect(inline(mdCE, 'a <span>b</span> <abbr title="t">c</abbr> <img src="x" />').filter((r) => r[0] !== 'text').map((r) => r[0])).toEqual(['html_inline', 'html_inline', 'html_inline', 'html_inline', 'html_inline'])
  })

  it('registered components win, whichever comes first in the list', () => {
    for (const m of [mdCE, mdCE2]) {
      expect(inline(m, '<x-badge tone="red">a</x-badge> <x-mention name="x" />').map((r) => r[0] + (r[2] ? `/${r[2]}` : ''))).toEqual(['text/badge', 'text', 'mention'])
      // A registered tag its component declines (an atom pair across lines, a self-closing mark tag, a block tag inline) stays raw.
      expect(inline(m, '<x-mention>a\nb</x-mention>').map((r) => r[0])).toEqual(['html_inline', 'text', 'soft_break', 'text', 'html_inline'])
      expect(inline(m, 'a <x-badge /> <x-card>t</x-card>').filter((r) => r[0] !== 'text').map((r) => r[0])).toEqual(['html_inline', 'html_inline', 'html_inline'])
      // Nested inside a registered mark, the fallback still applies.
      expect(inline(m, '<x-badge>a <x-kbd>k</x-kbd></x-badge>').map((r) => [r[0], r[1], ...r.slice(2).sort()])).toEqual([
        ['text', 'a ', 'badge'],
        ['text', 'k', 'badge', 'custom_element'],
      ])
      roundTrip(m, '<x-badge>a <x-kbd>k</x-kbd></x-badge> <x-mention>a\nb</x-mention>\n')
    }
  })

  it('a fallback pair inside a fallback mark stays raw', () => {
    expect(inline(mdCE, '<x-a>p <x-b>q</x-b></x-a>').map((r) => r[0] + (r[2] ? `/${r[2]}` : ''))).toEqual(['text/custom_element', 'html_inline/custom_element', 'text/custom_element', 'html_inline/custom_element'])
  })

  it('typing inside keeps the tags; attribute changes are minimal; generic attrs are what the tag writes', () => {
    const src = 'Press <x-kbd os="mac">Ctrl</x-kbd> now\n'
    const typed = command(mdCE, src, caret('Ctrl', 2), (state, dispatch) => (dispatch?.(state.tr.insertText('-')), true)).res
    expect(typed.markdown).toBe('Press <x-kbd os="mac">Ct-rl</x-kbd> now\n')
    expect(typed.edits).toEqual([{ from: src.indexOf('rl<'), to: src.indexOf('rl<'), text: '-' }])
    const { res, state } = command(mdCE, src, caret('Ctrl', 2), setComponentAttrs({ os: 'win' }))
    expect(res.edits).toEqual([{ from: src.indexOf('mac'), to: src.indexOf('mac') + 3, text: 'win' }])
    const t = componentAt(state)!
    expect([t.type, t.tag, t.generic, t.attrs, t.declared]).toEqual(['custom_element', 'x-kbd', true, { os: 'win' }, {}])
    expect((t.mark!.type.spec.toDOM!(t.mark!, true) as [string, Record<string, string>])[1]).toMatchObject({ class: 'md-custom-element', 'data-tag': 'x-kbd' })
  })
})

describe('markBoundary default', () => {
  const mdLinks = createMarkdown({ extensions: [gfm(), badge, customElements()] })
  const at = (src: string, needle: string, offset: number) => {
    const doc = mdLinks.fromMarkdown(src).doc
    const state = EditorState.create({ doc, plugins: [markBoundary()] })
    return state.apply(state.tr.setSelection(TextSelection.create(doc, posOf(doc, needle) + offset)))
  }

  it('component and custom-element marks get a caret side; links do not unless listed', () => {
    expect(markBoundaryArrow(1)(at('a <x-badge>bc</x-badge> d\n', 'bc', 2))).toBe(true)
    expect(markBoundaryArrow(1)(at('a <x-kbd>bc</x-kbd> d\n', 'bc', 2))).toBe(true)
    expect(markBoundaryArrow(1)(at('a [bc](u) d\n', 'bc', 2))).toBe(false)
    expect(markBoundaryArrow(1, { marks: (t) => t.spec.markBoundary === true || t.name === 'link' })(at('a [bc](u) d\n', 'bc', 2))).toBe(true)
  })
})

describe('corpus with the fallback', () => corpusSuite(mdCE2, allSamples, {}))

describe('random edits with components and the fallback', () =>
  randomEditSuite(mdCE2, allSamples.filter((s) => s.name.startsWith('fixture')), {}, 'components', { constraints: true }))
