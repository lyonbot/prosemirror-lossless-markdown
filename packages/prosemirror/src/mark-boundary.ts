import { Mark, type MarkType, type Node, type NodeType, type ResolvedPos } from 'prosemirror-model'
import { type Command, type EditorState, Plugin, PluginKey, type Selection, TextSelection, type Transaction } from 'prosemirror-state'
import { ReplaceStep } from 'prosemirror-transform'
import { Decoration, DecorationSet, type EditorView } from 'prosemirror-view'
import { skipConstraintsMeta } from './constraints.ts'
import { EMPTY_MARK_SPEC, MARK_BOUNDARY_SPEC } from './mark-boundary-spec.ts'

export { EMPTY_MARK_SPEC, MARK_BOUNDARY_SPEC }

/** Options of {@link markBoundary}. */
export interface MarkBoundaryOptions {
  /**
   * Mark types whose edges get a caret side: names, or a predicate. Default:
   * marks whose spec sets {@link MARK_BOUNDARY_SPEC} (`htmlInlineMark`,
   * component and custom-element marks). Links only when listed, e.g.
   * `(type) => type.spec.markBoundary === true || type.name === 'link'`.
   */
  marks?: readonly string[] | ((type: MarkType) => boolean)
}

/** Which side of a mark edge the caret is on: inside the run ending at it, outside both runs, or inside the run starting at it. */
export type MarkBoundarySide = 'left' | 'outside' | 'right'

/** State of {@link markBoundaryKey}. */
export interface MarkBoundaryState {
  /** The caret's side when it sits at an edge of a configured mark; `null` elsewhere. */
  side: { pos: number; side: MarkBoundarySide } | null
  /** An IME composition is running: no decorations, no stored-mark changes (they would cancel it). */
  composing: boolean
}

/** Plugin key of {@link markBoundary}; its state is a {@link MarkBoundaryState}. */
export const markBoundaryKey = new PluginKey<MarkBoundaryState>('markBoundary')


type IsMark = (type: MarkType) => boolean

interface Slot {
  side: MarkBoundarySide
  /** Marks typed text gets on this side. */
  marks: readonly Mark[]
}

interface Run {
  from: number
  to: number
  /** The empty-form node, when the run is one. */
  empty: Node | null
}

interface Boundary {
  pos: number
  /** Available sides, left to right; at least two. */
  slots: Slot[]
  side: MarkBoundarySide
  /** Run of the configured mark(s) ending at `pos` / starting at `pos`. */
  left: Run | null
  right: Run | null
}

/** The mark an empty-form node stands for, with the node's attrs. */
function emptyMarkOf(node: Node | null | undefined): Mark | null {
  const name = node?.type.spec[EMPTY_MARK_SPEC] as string | undefined
  const type = name ? node!.type.schema.marks[name] : undefined
  return type ? type.create(node!.attrs) : null
}

/** The empty-form node type of `type`, if the schema has one. */
function emptyTypeOf(type: MarkType): NodeType | null {
  for (const n of Object.values(type.schema.nodes)) if (n.spec[EMPTY_MARK_SPEC] === type.name) return n
  return null
}

/** Marks of `node`, plus the mark it stands for when it is an empty-form node. */
const marksWithEmpty = (node: Node): readonly Mark[] => emptyMarkOf(node)?.addToSet(node.marks) ?? node.marks

/** Run `[from, to)` of children of `$pos.parent` carrying `mark`, around the child boundary at `$pos` on side `dir`. */
function runAt($pos: ResolvedPos, mark: Mark, dir: -1 | 1): Run {
  const parent = $pos.parent
  const start = $pos.start()
  let i = $pos.index()
  let from = $pos.pos
  let to = $pos.pos
  if (dir < 0) {
    while (i > 0 && mark.isInSet(parent.child(i - 1).marks)) from -= parent.child(--i).nodeSize
  } else {
    while (i < parent.childCount && mark.isInSet(parent.child(i).marks)) to += parent.child(i++).nodeSize
  }
  return { from: Math.max(from, start), to, empty: null }
}

/** The mark edge at the caret `sel` with stored marks `stored`, or `null` when the caret is not at an edge of a configured mark. */
function boundaryAt(sel: Selection, stored: readonly Mark[] | null, isMark: IsMark): Boundary | null {
  if (!(sel instanceof TextSelection) || !sel.empty) return null
  const $pos = sel.$head
  if (!$pos.parent.inlineContent || $pos.textOffset) return null
  const before = $pos.nodeBefore
  const after = $pos.nodeAfter
  const bm = before ? marksWithEmpty(before) : Mark.none
  // The empty form is entered only from its right side, so it has one inner caret position.
  const am = after ? after.marks : Mark.none
  const ending = bm.filter((m) => isMark(m.type) && !m.isInSet(am))
  const starting = am.filter((m) => isMark(m.type) && !m.isInSet(bm))
  if (!ending.length && !starting.length) return null
  const edge = [...ending, ...starting]
  const outside: Slot = { side: 'outside', marks: $pos.marks().filter((m) => !edge.some((e) => e.eq(m))) }
  const slots: Slot[] = [...(ending.length ? [{ side: 'left' as const, marks: bm }] : []), outside, ...(starting.length ? [{ side: 'right' as const, marks: am }] : [])]
  const eff = stored ?? $pos.marks()
  const side: MarkBoundarySide = ending.length && ending.every((m) => m.isInSet(eff)) ? 'left' : starting.length && starting.every((m) => m.isInSet(eff)) ? 'right' : 'outside'
  const empty = before && emptyMarkOf(before)
  const left = !ending.length ? null : empty && ending.some((m) => m.eq(empty)) ? { from: $pos.pos - before!.nodeSize, to: $pos.pos, empty: before! } : runAt($pos, ending[0]!, -1)
  const right = starting.length ? runAt($pos, starting[0]!, 1) : null
  return { pos: $pos.pos, slots, side, left, right }
}

const stateBoundary = (state: EditorState, isMark: IsMark) => boundaryAt(state.selection, state.storedMarks, isMark)
const slotOf = (b: Boundary, side: MarkBoundarySide) => b.slots.find((s) => s.side === side) ?? null

/** Length of the character at `text[i]` (2 for a surrogate pair). */
function charLength(text: string, i: number, dir: -1 | 1): number {
  const c = text.charCodeAt(dir > 0 ? i : i - 1)
  const pair = dir > 0 ? c >= 0xd800 && c < 0xdc00 && i + 1 < text.length : c >= 0xdc00 && c < 0xe000 && i - 2 >= 0
  return pair ? 2 : 1
}

/** Set the caret to `pos` with stored marks `marks` (left alone when they equal the position's default). */
function placeCaret(tr: Transaction, pos: number, marks: readonly Mark[] | null): Transaction {
  const sel = TextSelection.create(tr.doc, pos)
  if (!tr.selection.eq(sel)) tr.setSelection(sel)
  if (marks && !Mark.sameSet(marks, sel.$head.marks())) tr.setStoredMarks(marks)
  return tr
}

/**
 * Horizontal caret movement aware of mark edges (`dir`: -1 left, 1 right):
 * at an edge with another side in that direction, switch to it without
 * moving; leaving an edge, step one character; moving right onto an empty
 * form, enter it; moving left out of one, leave it. `false` when none
 * applies (the default movement should run).
 */
export function markBoundaryArrow(dir: -1 | 1, options: MarkBoundaryOptions = {}): Command {
  const isMark = markFilter(options)
  return (state, dispatch) => {
    const sel = state.selection
    if (!(sel instanceof TextSelection) || !sel.empty || !sel.$head.parent.inlineContent) return false
    const b = stateBoundary(state, isMark)
    const $pos = sel.$head
    const tr = state.tr.setMeta(markBoundaryKey, 'arrow')
    if (b) {
      const j = b.slots.findIndex((s) => s.side === b.side) + dir
      if (j >= 0 && j < b.slots.length) {
        dispatch?.(tr.setStoredMarks(b.slots[j]!.marks))
        return true
      }
    }
    if (dir > 0) {
      const after = $pos.nodeAfter
      const empty = emptyMarkOf(after)
      if (after && empty && !$pos.textOffset && isMark(empty.type)) {
        dispatch?.(placeCaret(tr, $pos.pos + 1, empty.addToSet(after.marks)).scrollIntoView())
        return true
      }
      if (!b || !after) return false
      dispatch?.(placeCaret(tr, $pos.pos + (after.isText ? charLength(after.text!, 0, 1) : after.nodeSize), null).scrollIntoView())
      return true
    }
    const before = $pos.nodeBefore
    if (!b || !before) return false
    dispatch?.(placeCaret(tr, $pos.pos - (before.isText ? charLength(before.text!, before.text!.length, -1) : before.nodeSize), null).scrollIntoView())
    return true
  }
}

/**
 * Backspace (`dir` -1) / Delete (1) at a mark edge: removes one character
 * (or inline node) on that side, keeping the caret's side. The browser
 * cannot do it there: it would delete the caret widget instead. `false`
 * away from an edge, or at the start / end of the text block.
 */
export function markBoundaryDelete(dir: -1 | 1, options: MarkBoundaryOptions = {}): Command {
  const isMark = markFilter(options)
  return (state, dispatch) => {
    const b = stateBoundary(state, isMark)
    if (!b) return false
    const $pos = state.selection.$head
    const node = dir < 0 ? $pos.nodeBefore : $pos.nodeAfter
    if (!node) return false
    const size = node.isText ? charLength(node.text!, dir < 0 ? node.text!.length : 0, dir) : node.nodeSize
    const [from, to] = dir < 0 ? [$pos.pos - size, $pos.pos] : [$pos.pos, $pos.pos + size]
    dispatch?.(state.tr.delete(from, to).scrollIntoView())
    return true
  }
}

function markFilter(options: MarkBoundaryOptions): IsMark {
  const { marks } = options
  if (typeof marks === 'function') return marks
  if (marks) return (type) => marks.includes(type.name)
  return (type) => type.spec[MARK_BOUNDARY_SPEC] === true
}

/** A run of a configured mark that one replace step removed exactly, positions mapped to the current document. */
interface Emptied {
  mark: Mark
  /** Marks around the run (on all of it), kept on what replaces it. */
  outer: readonly Mark[]
  /** Where the step's inserted content is, `[from, to)`; empty for a deletion. */
  from: number
  to: number
  /** Caret afterwards: inside the empty form, or just before / after it. */
  caret: 'inside' | 'before' | 'after' | null
}

const isExternal = (tr: Transaction) => tr.getMeta(skipConstraintsMeta) || tr.getMeta('history$') || tr.getMeta(markBoundaryKey) === 'maintain'

/**
 * Runs of configured marks that a step of `trs` replaced exactly (from its
 * first character to its last) by content without that mark.
 */
function findEmptied(trs: readonly Transaction[], oldState: EditorState, isMark: IsMark): Emptied[] {
  const out: Emptied[] = []
  const oldSel = oldState.selection
  const oldEff = oldSel.empty ? (oldState.storedMarks ?? oldSel.$head.marks()) : null
  let head = oldSel.head
  for (const t of trs) {
    const skip = isExternal(t)
    t.steps.forEach((step, i) => {
      const map = step.getMap()
      for (const r of out) {
        r.from = map.map(r.from, 1)
        r.to = Math.max(r.from, map.map(r.to, -1))
      }
      const doc = t.docs[i]!
      if (!skip && step instanceof ReplaceStep && step.from < step.to) {
        const $a = doc.resolve(step.from)
        const $b = doc.resolve(step.to)
        const first = $a.parent.inlineContent && $a.sameParent($b) ? $a.parent.childAfter($a.parentOffset).node : null
        for (const mark of first?.marks ?? []) {
          if (!isMark(mark.type)) continue
          let carried = false
          step.slice.content.descendants((n) => {
            if (mark.isInSet(n.marks) || emptyMarkOf(n)?.eq(mark)) carried = true
            return !carried
          })
          if (carried) continue
          if (!coversRun($a, $b, mark)) continue
          let outer = first!.marks.filter((m) => !m.eq(mark))
          doc.nodesBetween(step.from, step.to, (n) => {
            if (n.isInline) outer = outer.filter((m) => m.isInSet(n.marks))
            return true
          })
          const inside = !oldEff || mark.isInSet(oldEff)
          const caret = head === step.from ? (inside ? 'inside' : 'before') : head === step.to ? (inside ? 'inside' : 'after') : oldSel.empty ? null : 'inside'
          out.push({ mark, outer, from: step.from, to: step.from + step.slice.size, caret })
        }
      }
      head = map.map(head, -1)
    })
  }
  return out
}

/** Whether `[$a, $b)` (one inline parent) is exactly a run of `mark`: every child in it has the mark, none touching it outside does. */
function coversRun($a: ResolvedPos, $b: ResolvedPos, mark: Mark): boolean {
  if ($a.textOffset || $b.textOffset) return false
  const parent = $a.parent
  const i = $a.index()
  const j = $b.index()
  if (i > 0 && mark.isInSet(parent.child(i - 1).marks)) return false
  if (j < parent.childCount && mark.isInSet(parent.child(j).marks)) return false
  for (let k = i; k < j; k++) if (!mark.isInSet(parent.child(k).marks)) return false
  return j > i
}

/** Ranges of the final document that the steps of `trs` (and then `tr`) inserted. */
function insertedRanges(trs: readonly Transaction[], tr: Transaction): [number, number][] {
  const maps = [...trs.flatMap((t) => (isExternal(t) ? t.steps.map((s) => ({ map: s.getMap(), count: false })) : t.steps.map((s) => ({ map: s.getMap(), count: true })))), ...tr.mapping.maps.map((map) => ({ map, count: false }))]
  const out: [number, number][] = []
  maps.forEach(({ map, count }, k) => {
    if (!count) return
    map.forEach((_a, _b, newFrom, newTo) => {
      if (newTo <= newFrom) return
      let from = newFrom
      let to = newTo
      for (let l = k + 1; l < maps.length; l++) {
        from = maps[l]!.map.map(from, 1)
        to = maps[l]!.map.map(to, -1)
      }
      if (to > from) out.push([from, to])
    })
  })
  return out
}

/** Keep empty forms: emptied runs leave one, text typed with the mark next to one replaces it, a run replaced whole keeps its mark. */
function maintainEmpty(trs: readonly Transaction[], oldState: EditorState, tr: Transaction, isMark: IsMark): boolean {
  let caret: { pos: number; marks: readonly Mark[] | null; at: number } | null = null
  for (const e of findEmptied(trs, oldState, isMark)) {
    const from = tr.mapping.map(e.from, 1)
    const to = tr.mapping.map(e.to, -1)
    if (to > from) {
      tr.addMark(from, to, e.mark)
      continue
    }
    const type = emptyTypeOf(e.mark.type)
    const $p = tr.doc.resolve(from)
    if (!type || !$p.parent.inlineContent) continue
    const near = [$p.nodeBefore, $p.nodeAfter].some((n) => n && (e.mark.isInSet(n.marks) || emptyMarkOf(n)?.eq(e.mark)))
    if (near || !$p.parent.type.allowsMarkType(e.mark.type)) continue
    const node = type.create(e.mark.attrs, null, e.outer)
    if (!$p.parent.canReplaceWith($p.index(), $p.index(), type)) continue
    tr.insert(from, node)
    const at = tr.mapping.maps.length
    if (e.caret === 'inside') caret = { pos: from + 1, marks: e.mark.addToSet(e.outer), at }
    else if (e.caret === 'after') caret = { pos: from + 1, marks: null, at }
    else if (e.caret === 'before') caret = { pos: from, marks: null, at }
  }
  // Text carrying the mark of an empty form right next to it replaces the empty form.
  const doomed = new Set<number>()
  for (const [from, to] of insertedRanges(trs, tr)) {
    const $from = tr.doc.resolve(from)
    const $to = tr.doc.resolve(to)
    if (!$from.parent.inlineContent || !$from.sameParent($to)) continue
    const carries = (mark: Mark) => {
      let found = false
      tr.doc.nodesBetween(from, to, (n) => {
        if (n.isInline && !emptyMarkOf(n) && mark.isInSet(n.marks)) found = true
        return !found
      })
      return found
    }
    const b = $from.nodeBefore
    const a = $to.nodeAfter
    const mb = emptyMarkOf(b)
    const ma = emptyMarkOf(a)
    if (b && mb && isMark(mb.type) && carries(mb)) doomed.add(from - b.nodeSize)
    if (a && ma && isMark(ma.type) && carries(ma)) doomed.add(to)
  }
  for (const pos of [...doomed].sort((x, y) => y - x)) tr.delete(pos, pos + 1)
  if (caret) placeCaret(tr, tr.mapping.slice(caret.at).map(caret.pos), caret.marks)
  return caret !== null
}

/**
 * Side for a caret that arrived at an edge: the side it came from (inside
 * the run it moved within, outside otherwise); unchanged when the caret
 * stayed put in mapped terms (typing, deleting at the edge).
 */
function chooseSide(b: Boundary, prev: number, kept: MarkBoundarySide | null): MarkBoundarySide {
  if (prev === b.pos && kept && slotOf(b, kept)) return kept
  if (b.left && !b.left.empty && prev >= b.left.from && prev < b.pos) return 'left'
  if (b.right && prev > b.pos && prev <= b.right.to) return 'right'
  return 'outside'
}

/** Whether DOM node `target` lies in an element rendering only content of `run` (below the text block's DOM). */
function inRunDOM(view: EditorView, target: EventTarget | null, run: Run, block: globalThis.Node | null): boolean {
  for (let el = target instanceof Element ? target : null; el && el !== view.dom && el !== block; el = el.parentElement) {
    try {
      const from = view.posAtDOM(el, 0)
      const to = view.posAtDOM(el, el.childNodes.length)
      if (to > from && from >= run.from && to <= run.to) return true
    } catch {
      // Not inside the document's DOM (a widget, a node view's chrome).
    }
  }
  return false
}

/**
 * An editor plugin giving the caret a side at the edges of non-inclusive
 * marks (links, {@link htmlInlineMark} marks), the way `prosemirror-codemark`
 * does for code: at the end of a run the caret can be inside it (typed text
 * extends the mark) or outside (typed text is plain), and likewise at its
 * start. The side is kept as the state's stored marks, so typing, IME
 * composition (ProseMirror wraps the composition in the stored marks) and
 * undo work as for any stored mark.
 *
 * - ArrowLeft / ArrowRight at an edge first switch side without moving
 *   (inside → outside → inside of the next run), then move
 *   ({@link markBoundaryArrow}); Backspace / Delete there remove one
 *   character and keep the side ({@link markBoundaryDelete}).
 * - A caret arriving at an edge is on the side it came from: moving or
 *   typing within the run keeps it inside, arriving from outside keeps it
 *   outside. A click is inside when it hit the mark's element.
 * - Empty forms (a node type whose spec has `emptyMark: <mark name>`, such
 *   as `htmlInlineMark`'s `${name}_empty`): the caret right after one can be
 *   inside it (ArrowRight onto it, ArrowLeft from outside after it, or a
 *   click on it); text typed there gets the mark and replaces the node. A
 *   step deleting a run's text exactly (from its first to its last
 *   character) leaves the empty form in its place, caret inside; deleting
 *   it then removes the element. A step replacing exactly a run's text keeps
 *   the mark on the new text. These fix-ups join the user's undo event and
 *   skip transactions flagged with `skipConstraintsMeta` and undo / redo.
 *
 * Display: while the caret is at an edge, the editor gets the attribute
 * `data-mark-boundary="inside" | "outside"` and a widget
 * `<span class="mark-boundary-caret">` sits on the chosen side (inside the
 * mark's element when inside); an entered empty form gets the class
 * `mark-boundary-empty-inside`. Style them, and hide the native caret, e.g.
 * `.ProseMirror[data-mark-boundary] { caret-color: transparent }`.
 * Nothing is drawn while an IME composition runs. Right-to-left text is not
 * special-cased.
 */
export function markBoundary(options: MarkBoundaryOptions = {}): Plugin<MarkBoundaryState> {
  const isMark = markFilter(options)
  const left = markBoundaryArrow(-1, options)
  const right = markBoundaryArrow(1, options)
  const backspace = markBoundaryDelete(-1, options)
  const del = markBoundaryDelete(1, options)
  const sideOf = (state: EditorState): MarkBoundaryState['side'] => {
    const b = stateBoundary(state, isMark)
    return b && { pos: b.pos, side: b.side }
  }

  return new Plugin<MarkBoundaryState>({
    key: markBoundaryKey,
    state: {
      init: (_config, state) => ({ side: sideOf(state), composing: false }),
      apply(tr, value, _old, state) {
        const meta = tr.getMeta(markBoundaryKey) as unknown
        const composing = meta === 'compositionstart' ? true : meta === 'compositionend' ? false : value.composing
        // During a composition the caret's side cannot be read back from stored marks (they would end it): carry it along.
        if (composing && value.side) return { composing, side: { pos: tr.mapping.map(value.side.pos, 1), side: value.side.side } }
        return { composing, side: sideOf(state) }
      },
    },

    appendTransaction(trs, oldState, newState) {
      if (markBoundaryKey.getState(newState)!.composing || trs.some((t) => t.getMeta('composition') !== undefined)) return null
      const tr = newState.tr
      const placed = trs.some((t) => t.docChanged) && maintainEmpty(trs, oldState, tr, isMark)
      if (!placed && !tr.storedMarksSet && (tr.docChanged || !newState.storedMarks)) {
        const b = boundaryAt(tr.selection, null, isMark)
        if (b) {
          let prev = oldState.selection.head
          for (const t of trs) prev = t.mapping.map(prev, -1)
          prev = tr.mapping.map(prev, -1)
          const kept = markBoundaryKey.getState(oldState)!.side
          const side = chooseSide(b, prev, kept && kept.pos === oldState.selection.head ? kept.side : null)
          const slot = slotOf(b, side)!
          if (!Mark.sameSet(slot.marks, tr.selection.$head.marks())) tr.setStoredMarks(slot.marks)
        }
      }
      return tr.docChanged || tr.storedMarksSet || tr.selectionSet ? tr.setMeta(markBoundaryKey, 'maintain') : null
    },

    props: {
      handleKeyDown(view, event) {
        if (view.composing || event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) return false
        if (event.key === 'ArrowLeft') return left(view.state, view.dispatch)
        if (event.key === 'ArrowRight') return right(view.state, view.dispatch)
        if (event.key === 'Backspace') return backspace(view.state, view.dispatch)
        if (event.key === 'Delete') return del(view.state, view.dispatch)
        return false
      },

      handleClickOn(view, _pos, node, nodePos, event, direct) {
        const mark = direct ? emptyMarkOf(node) : null
        if (!mark || !isMark(mark.type) || event.shiftKey) return false
        view.dispatch(placeCaret(view.state.tr, nodePos + node.nodeSize, mark.addToSet(node.marks)).setMeta(markBoundaryKey, 'click'))
        return true
      },

      handleClick(view, pos, event) {
        if (event.shiftKey) return false
        const $pos = view.state.doc.resolve(pos)
        const b = boundaryAt(TextSelection.create(view.state.doc, pos), null, isMark)
        if (!b) return false
        const block = $pos.depth > 0 ? view.nodeDOM($pos.before()) : null
        const side: MarkBoundarySide = b.left && !b.left.empty && inRunDOM(view, event.target, b.left, block) ? 'left' : b.right && inRunDOM(view, event.target, b.right, block) ? 'right' : 'outside'
        view.dispatch(placeCaret(view.state.tr, pos, slotOf(b, side)!.marks).setMeta(markBoundaryKey, 'click'))
        return true
      },

      handleDOMEvents: {
        compositionstart(view) {
          if (!markBoundaryKey.getState(view.state)!.composing) view.dispatch(view.state.tr.setMeta(markBoundaryKey, 'compositionstart'))
          return false
        },
        compositionend(view) {
          // ProseMirror reads the composed text shortly after `compositionend`; restore the side once it has.
          const finish = () => {
            if (view.isDestroyed) return
            if (view.composing) return void setTimeout(finish, 20)
            const state = view.state
            const kept = markBoundaryKey.getState(state)!.side
            const tr = state.tr.setMeta(markBoundaryKey, 'compositionend')
            const b = stateBoundary(state, isMark)
            if (b && kept && kept.pos === b.pos && kept.side !== b.side) tr.setStoredMarks(slotOf(b, kept.side)?.marks ?? null)
            view.dispatch(tr)
          }
          setTimeout(finish, 50)
          return false
        },
      },

      attributes(state): Record<string, string> {
        const { side, composing } = markBoundaryKey.getState(state)!
        return side && !composing ? { 'data-mark-boundary': side.side === 'outside' ? 'outside' : 'inside' } : {}
      },

      decorations(state) {
        const { composing } = markBoundaryKey.getState(state)!
        const b = composing ? null : stateBoundary(state, isMark)
        if (!b) return null
        if (b.side === 'left' && b.left?.empty) return DecorationSet.create(state.doc, [Decoration.node(b.left.from, b.left.to, { class: 'mark-boundary-empty-inside' })])
        const slot = slotOf(b, b.side)!
        const side = b.side === 'left' ? -1 : b.side === 'right' ? 1 : b.left ? 1 : -1
        const inside = b.side !== 'outside'
        const widget = Decoration.widget(
          b.pos,
          () => {
            const el = document.createElement('span')
            el.className = 'mark-boundary-caret'
            el.setAttribute('data-side', inside ? 'inside' : 'outside')
            el.setAttribute('aria-hidden', 'true')
            return el
          },
          { side, marks: slot.marks, key: `mark-boundary-${b.side}`, ignoreSelection: true },
        )
        return DecorationSet.create(state.doc, [widget])
      },
    },
  })
}
