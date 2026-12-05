// #region setup
import { createMarkdown } from '@lyonbot/prosemirror-lossless-markdown'
import { atomComponent, blockComponent, componentAt, componentAttrs, customElements, markComponent, setComponentAttrs } from '@lyonbot/prosemirror-lossless-markdown/components'
import { markBoundary, markBoundaryArrow } from '@lyonbot/prosemirror-lossless-markdown/editor'
import { gfm } from '@lyonbot/prosemirror-lossless-markdown/gfm'
import { codeBlockNode, htmlInlineMark, htmlTagAttributes, setTagAttributes } from '@lyonbot/prosemirror-lossless-markdown/helpers'
import { EditorState, NodeSelection, TextSelection, type Transaction } from 'prosemirror-state'

// <x-badge tone="green">text</x-badge> → mark `badge` over editable text
export const badge = markComponent({
  name: 'badge',
  match: 'x-badge',
  attrs: { tone: 'gray' },
  render: ({ tone }) => ({ class: `badge badge-${tone}` }),
})

// <x-mention name="ada" /> → inline atom `mention`
export const mention = atomComponent({
  name: 'mention',
  match: 'x-mention',
  attrs: { name: '' },
  render: ({ name }) => ['span', { class: 'mention' }, `@${name}`],
})

// <x-callout …> HTML block → block atom `callout`
export const callout = blockComponent({ name: 'callout', match: 'x-callout', attrs: { type: 'note', title: '' } })

export const md = createMarkdown({
  extensions: [
    gfm(),
    // ```mermaid fences → atom block `mermaid` { code, lang, meta }
    codeBlockNode({ name: 'mermaid', lang: 'mermaid' }),
    callout,
    mention,
    badge,
    // Every other <x-…> element: generic mark / empty chip / atom / block by shape
    customElements(),
  ],
})
// #endregion setup
import source from './custom-nodes.md?raw'
import { findNode, findText } from './find-text.ts'

// The sample document, shown on the Custom nodes page.
export { source }

const bound = md.fromMarkdown(source)

// #region read-attrs
// Declared defaults, overridden by what the tag writes. Typed by the declaration.
const calloutNode = bound.doc.nodeAt(findNode(bound.doc, 'callout'))!
componentAttrs(calloutNode, callout) // { type: 'warning', title: 'Heads up' }

const badgeMark = bound.doc.resolve(findText(bound.doc, 'open beta') + 1).marks()[0]!
const { tone } = componentAttrs(badgeMark, badge)! // tone: string → 'green'
// #endregion read-attrs

// #region set-attrs
// With the caret in the badge, change one attribute: only its value is rewritten.
let state = EditorState.create({ doc: bound.doc })
state = state.apply(state.tr.setSelection(TextSelection.create(state.doc, findText(state.doc, 'beta'))))
componentAt(state) // { kind: 'mark', type: 'badge', tag: 'x-badge', attrs: { tone: 'green' }, … }
setComponentAttrs({ tone: 'red' })(state, (tr) => void (state = state.apply(tr)))
const badgeAttrEdit = md.toMarkdown(state.doc, bound) // edits: [{ …, text: 'red' }] over 'green'

// A selected atom or block works the same; `null` removes an attribute.
let atomState = EditorState.create({ doc: bound.doc })
atomState = atomState.apply(atomState.tr.setSelection(NodeSelection.create(atomState.doc, findNode(atomState.doc, 'mention'))))
setComponentAttrs({ name: 'grace' })(atomState, (tr) => void (atomState = atomState.apply(tr)))
const mentionEdit = md.toMarkdown(atomState.doc, bound)
// #endregion set-attrs

// #region typing
// Text inside a badge is ordinary text carrying the `badge` mark.
const tr4 = EditorState.create({ doc: bound.doc }).tr
tr4.insertText('public ', findText(tr4.doc, 'beta'))
const badgeTextEdit = md.toMarkdown(tr4.doc, bound)
// #endregion typing

// #region fallback
// <x-kbd> is not registered: customElements() made it the generic `custom_element` mark.
const kbd = bound.doc.resolve(findText(bound.doc, 'Ctrl') + 1).marks()[0]!
kbd.type.name // 'custom_element'
componentAttrs(kbd) // {} — the attributes the tag writes
// A standard tag nobody registered stays a raw `html_inline` atom.
const span = bound.doc.nodeAt(findText(bound.doc, 'notes') - 1)!
span.type.name // 'html_inline'
// #endregion fallback

// #region code-block
// The fence body is the `code` attr. Setting it rewrites only what changed.
const mermaidPos = findNode(bound.doc, 'mermaid')
const mermaid = bound.doc.nodeAt(mermaidPos)!
mermaid.attrs // { code: 'graph LR\n  A --> B', lang: 'mermaid', meta: '', fence: '`', fenceLength: 3 }

const tr1 = EditorState.create({ doc: bound.doc }).tr
tr1.setNodeAttribute(mermaidPos, 'code', 'graph LR\n  A --> C')
const diagramEdit = md.toMarkdown(tr1.doc, bound)
// #endregion code-block

// #region mark-boundary
// With the markBoundary plugin the caret has a side at a badge edge, and an
// empty <x-badge></x-badge> (node `badge_empty`) can be typed into.
const emptySource = 'Status: <x-badge tone="green"></x-badge>\n'
const emptyBound = md.fromMarkdown(emptySource)
let mbState = EditorState.create({ doc: emptyBound.doc, plugins: [markBoundary()] })
const dispatch = (tr: Transaction) => void (mbState = mbState.apply(tr))
dispatch(mbState.tr.setSelection(TextSelection.create(mbState.doc, 'Status: '.length + 1)))
markBoundaryArrow(1)(mbState, dispatch) // ArrowRight onto the empty badge: the caret is inside it
dispatch(mbState.tr.insertText('done')) // typed text replaces it with marked text
const emptyBadgeEdit = md.toMarkdown(mbState.doc, emptyBound) // one insertion: 'done'
// #endregion mark-boundary

// #region low-level
// The declarations are built on these helpers. Use them directly when you want
// only the conversion (no declared attrs, no render), e.g. a mark for <span class="note">.
const note = htmlInlineMark({ name: 'note', match: 'span.note' })
const lowLevel = createMarkdown({ extensions: [gfm(), note] })
const noteBound = lowLevel.fromMarkdown('See <span class="note" id=n1>notes</span>.\n')
const noteMark = noteBound.doc.resolve(findText(noteBound.doc, 'notes') + 1).marks()[0]!
htmlTagAttributes(noteMark.attrs.open) // { class: 'note', id: 'n1' }
// The `open` attr is the source of truth; setTagAttributes edits it minimally.
const tr6 = EditorState.create({ doc: noteBound.doc }).tr
const from = findText(tr6.doc, 'notes')
tr6.addMark(from, from + 5, noteMark.type.create({ ...noteMark.attrs, open: setTagAttributes(noteMark.attrs.open, { id: 'n2' }) }))
const noteEdit = lowLevel.toMarkdown(tr6.doc, noteBound)
// #endregion low-level

export { badgeAttrEdit, badgeTextEdit, bound, diagramEdit, emptyBadgeEdit, emptySource, kbd, mentionEdit, noteBound, noteEdit, span, tone }
