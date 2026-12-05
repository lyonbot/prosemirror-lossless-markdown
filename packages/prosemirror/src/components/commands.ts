import type { Mark, Node } from 'prosemirror-model'
import { type Command, type EditorState, NodeSelection } from 'prosemirror-state'
import { type HtmlElementSpec, htmlElementSpec } from '../helpers/html-element.ts'
import { htmlTagName, setTagAttributes } from '../helpers/tag-attributes.ts'
import { type Component, type ComponentAttrs, componentAttrs } from './components.ts'

/** A component element found in the document by {@link componentAt}. */
export interface ComponentTarget {
  /** `mark`: a run of text; `empty`: an empty mark element; `atom` / `block`: a node. */
  kind: HtmlElementSpec['kind']
  /** The mark or node type name. */
  type: string
  /** Tag name, lower case. */
  tag: string
  /** Document range: the mark's run, or the node. */
  from: number
  to: number
  /** The element source attr's value (`open` for marks and empty nodes, `html` otherwise). */
  source: string
  /** {@link componentAttrs}: declared defaults overridden by what the tag writes. */
  attrs: ComponentAttrs
  /** Declared attributes with defaults (`{}` for undeclared HTML helper types). */
  declared: Readonly<ComponentAttrs>
  /** Whether it is a custom-element fallback type. */
  generic: boolean
  mark: Mark | null
  node: Node | null
}

/** Options of {@link componentAt} and {@link setComponentAttrs}. */
export interface ComponentLookup {
  /** Document position to look at; default: the selection (a selected node, else around the head). */
  pos?: number
  /** Only this component, or this mark / node type name. */
  type?: string | Component
}

function typeFilter(type: ComponentLookup['type']): (name: string) => boolean {
  if (type === undefined) return () => true
  if (typeof type === 'string') return (n) => n === type
  return (n) => n === type.type || n === type.emptyType
}

function nodeTarget(node: Node, pos: number, ok: (name: string) => boolean): ComponentTarget | null {
  const spec = htmlElementSpec(node.type)
  if (!spec || !ok(node.type.name)) return null
  const source = String(node.attrs[spec.source] ?? '')
  return { kind: spec.kind, type: node.type.name, tag: htmlTagName(source) ?? '', from: pos, to: pos + node.nodeSize, source, attrs: componentAttrs(node)!, declared: spec.attrs ?? {}, generic: spec.generic === true, mark: null, node }
}

/**
 * The component element at `pos` (default: the selection). Looks, in order,
 * at a selected node; component marks the caret carries as stored marks
 * (`markBoundary`'s side); a component mark on the text right after, then
 * right before the position (the whole run carrying it); an empty or atom
 * component node right before (a caret inside an entered empty element sits
 * there), then right after. `null` when none matches.
 */
export function componentAt(state: EditorState, lookup: ComponentLookup = {}): ComponentTarget | null {
  const ok = typeFilter(lookup.type)
  const sel = state.selection
  if (lookup.pos === undefined && sel instanceof NodeSelection) {
    const hit = nodeTarget(sel.node, sel.from, ok)
    if (hit) return hit
  }
  const $pos = state.doc.resolve(lookup.pos ?? sel.head)
  const parent = $pos.parent
  if (!parent.inlineContent) {
    const after = $pos.nodeAfter
    return after ? nodeTarget(after, $pos.pos, ok) : null
  }
  const start = $pos.start()
  const offsets: number[] = []
  let o = 0
  parent.forEach((child) => {
    offsets.push(o)
    o += child.nodeSize
  })
  const index = $pos.index()
  const inside = $pos.textOffset > 0
  const afterIndex = index < parent.childCount ? index : -1
  const beforeIndex = inside ? index : index - 1

  const isElementMark = (m: Mark) => htmlElementSpec(m.type)?.kind === 'mark' && ok(m.type.name)
  const runOf = (i: number, mark: Mark): ComponentTarget => {
    let a = i
    let b = i
    while (a > 0 && mark.isInSet(parent.child(a - 1).marks)) a--
    while (b + 1 < parent.childCount && mark.isInSet(parent.child(b + 1).marks)) b++
    const spec = htmlElementSpec(mark.type)!
    const source = String(mark.attrs.open ?? '')
    return {
      kind: 'mark',
      type: mark.type.name,
      tag: htmlTagName(source) ?? '',
      from: start + offsets[a]!,
      to: start + offsets[b]! + parent.child(b).nodeSize,
      source,
      attrs: componentAttrs(mark)!,
      declared: spec.attrs ?? {},
      generic: spec.generic === true,
      mark,
      node: null,
    }
  }
  const markIn = (i: number, prefer?: readonly Mark[] | null): ComponentTarget | null => {
    if (i < 0 || i >= parent.childCount) return null
    const marks = parent.child(i).marks.filter(isElementMark)
    const m = (prefer && marks.find((x) => x.isInSet(prefer))) ?? (prefer ? undefined : marks[0])
    return m ? runOf(i, m) : null
  }

  const stored = state.storedMarks
  if (lookup.pos === undefined && stored?.some(isElementMark)) {
    const hit = markIn(afterIndex, stored) ?? markIn(beforeIndex, stored)
    if (hit) return hit
  }
  const fromMarks = markIn(afterIndex) ?? markIn(beforeIndex)
  if (fromMarks) return fromMarks
  if (!inside && beforeIndex >= 0) {
    const hit = nodeTarget(parent.child(beforeIndex), start + offsets[beforeIndex]!, ok)
    if (hit) return hit
  }
  if (!inside && afterIndex >= 0) return nodeTarget(parent.child(afterIndex), start + offsets[afterIndex]!, ok)
  return null
}

/**
 * Command changing attributes of the component element at the selection (or
 * `lookup.pos`): a string sets an attribute, `null` removes it. Only the
 * opening tag's source is rewritten, by `setTagAttributes` (other attributes,
 * order and quoting kept), so `toMarkdown` writes just the changed bytes.
 * A selected node stays selected and stored marks follow the change. `false`
 * when no component is there.
 */
export function setComponentAttrs(changes: Readonly<Record<string, string | null | undefined>>, lookup: ComponentLookup = {}): Command {
  return (state, dispatch) => {
    const t = componentAt(state, lookup)
    if (!t) return false
    const next = setTagAttributes(t.source, changes)
    if (!dispatch || next === t.source) return true
    const tr = state.tr
    if (t.mark) {
      tr.addMark(t.from, t.to, t.mark.type.create({ ...t.mark.attrs, open: next }))
    } else {
      const node = t.node!
      const spec = htmlElementSpec(node.type)!
      tr.setNodeMarkup(t.from, undefined, { ...node.attrs, [spec.source]: next }, node.marks)
      if (state.selection instanceof NodeSelection && state.selection.from === t.from) tr.setSelection(NodeSelection.create(tr.doc, t.from))
    }
    if (state.storedMarks) {
      tr.setStoredMarks(state.storedMarks.map((m) => (htmlElementSpec(m.type)?.source === 'open' && m.attrs.open === t.source ? m.type.create({ ...m.attrs, open: next }) : m)))
    }
    dispatch(tr.scrollIntoView())
    return true
  }
}
