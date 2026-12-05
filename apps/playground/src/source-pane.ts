import { defaultKeymap, history, historyKeymap } from '@codemirror/commands'
import { markdown } from '@codemirror/lang-markdown'
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { Annotation, type ChangeSet, EditorState, Facet, type Extension, StateEffect, StateField } from '@codemirror/state'
import { Decoration, type DecorationSet, EditorView, WidgetType, drawSelection, keymap, lineNumbers } from '@codemirror/view'
import { tags } from '@lezer/highlight'
import type { Edit } from '@lyonbot/prosemirror-lossless-markdown'
import { OffsetTable, type SourcePosition, changesToEdits, splitLines } from './offsets.ts'
import type { Range } from './range.ts'

/** Marks transactions the app dispatched itself (loads, WYSIWYG write-back), as opposed to user edits. */
const external = Annotation.define<boolean>()
const setSecondary = StateEffect.define<Range | null>()
/** Drops the write-back highlight; the value is the generation of the highlight to drop, so a newer one survives. */
const clearFlash = StateEffect.define<number>()
/** How long a write-back highlight stays before it is removed. */
const FLASH_MS = 1000
/** Terminators of the line breaks a transaction inserts, in order; absent means "the document's dominant one". */
const insertedTerminators = StateEffect.define<string[]>()

/** The most frequent line terminator of `terminators` (ignoring the final `''`), `\n` when there is none. */
function dominant(terminators: readonly string[]): string {
  const counts = new Map<string, number>()
  for (const t of terminators) if (t) counts.set(t, (counts.get(t) ?? 0) + 1)
  let best = '\n'
  let max = 0
  for (const [t, n] of counts) if (n > max) [best, max] = [t, n]
  return best
}

/** Terminators of the document being loaded; read once by {@link terminatorField}. */
const initialTerminators = Facet.define<string[], string[]>({ combine: (values) => values[0] ?? [''] })

/**
 * The terminator of every line (last entry `''`), kept exact across edits so the
 * pane can reproduce the source string byte for byte. Breaks inserted by a user
 * edit take the dominant terminator; breaks inserted by {@link SourcePane.patchSource} keep their own.
 */
const terminatorField = StateField.define<string[]>({
  create: (state) => state.facet(initialTerminators),
  update(terms, tr) {
    if (!tr.docChanged) return terms
    const given = tr.effects.find((e) => e.is(insertedTerminators))?.value as string[] | undefined
    const fallback = dominant(terms)
    const oldDoc = tr.startState.doc
    const out: string[] = []
    let next = 0
    let g = 0
    tr.changes.iterChanges((fromA, toA, _fromB, _toB, inserted) => {
      const first = oldDoc.lineAt(fromA).number - 1
      const last = oldDoc.lineAt(toA).number - 1
      for (; next < first; next++) out.push(terms[next]!)
      for (let k = 1; k < inserted.lines; k++) out.push(given?.[g++] ?? fallback)
      next = last
    })
    for (; next < terms.length; next++) out.push(terms[next]!)
    return out
  },
})

class SecondaryCaret extends WidgetType {
  toDOM(): HTMLElement {
    const el = document.createElement('span')
    el.className = 'sec-caret'
    return el
  }
  eq(): boolean {
    return true
  }
}

const secondaryField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(value, tr) {
    for (const e of tr.effects) {
      if (!e.is(setSecondary)) continue
      if (!e.value) return Decoration.none
      const { from, to } = e.value
      const ranges = [Decoration.widget({ widget: new SecondaryCaret(), side: 1 }).range(to)]
      if (to > from) ranges.unshift(Decoration.mark({ class: 'sec-range' }).range(from, to))
      return Decoration.set(ranges, true)
    }
    return value.map(tr.changes)
  },
  provide: (f) => EditorView.decorations.from(f),
})

class DeletionMarker extends WidgetType {
  toDOM(): HTMLElement {
    const el = document.createElement('span')
    el.className = 'edit-flash-deletion'
    return el
  }
  eq(): boolean {
    return true
  }
}

/** Ranges the last {@link SourcePane.patchSource} wrote, shown as fading highlights (a thin marker where text was only deleted). */
const flashField = StateField.define<{ decorations: DecorationSet; generation: number }>({
  create: () => ({ decorations: Decoration.none, generation: 0 }),
  update(value, tr) {
    const ranges: Array<{ from: number; to: number }> = []
    if (tr.annotation(external) && tr.docChanged) tr.changes.iterChangedRanges((_fa, _ta, fromB, toB) => void ranges.push({ from: fromB, to: toB }))
    if (ranges.length) {
      const decorations = ranges.map(({ from, to }) =>
        to > from ? Decoration.mark({ class: 'edit-flash' }).range(from, to) : Decoration.widget({ widget: new DeletionMarker(), side: 1 }).range(from),
      )
      return { decorations: Decoration.set(decorations, true), generation: value.generation + 1 }
    }
    if (tr.effects.some((e) => e.is(clearFlash) && e.value === value.generation)) return { decorations: Decoration.none, generation: value.generation }
    return tr.docChanged ? { ...value, decorations: value.decorations.map(tr.changes) } : value
  },
  provide: (f) => EditorView.decorations.from(f, (v) => v.decorations),
})

/** A highlighted comment range. Offsets are source offsets at the {@link SourcePane} interface, CodeMirror offsets inside the field. */
export interface CommentMark {
  id: string
  from: number
  to: number
  active: boolean
}

const setCommentMarks = StateEffect.define<CommentMark[]>()

/** Comment highlights; replaced by {@link SourcePane.setComments}, mapped through edits in between so they follow typing. */
const commentField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(value, tr) {
    for (const e of tr.effects) {
      if (!e.is(setCommentMarks)) continue
      const ranges = e.value
        .filter((m) => m.to > m.from)
        .map((m) => Decoration.mark({ class: m.active ? 'comment-hl is-active' : 'comment-hl', attributes: { 'data-comment': m.id } }).range(m.from, m.to))
      return Decoration.set(ranges, true)
    }
    return value.map(tr.changes)
  },
  provide: (f) => EditorView.decorations.from(f),
})

const highlight = HighlightStyle.define([
  { tag: tags.heading, fontWeight: 'bold' },
  { tag: tags.strong, fontWeight: 'bold' },
  { tag: tags.emphasis, fontStyle: 'italic' },
  { tag: tags.monospace, fontFamily: 'ui-monospace, monospace' },
  { tag: [tags.link, tags.url], textDecoration: 'underline' },
  { tag: [tags.processingInstruction, tags.meta, tags.quote], opacity: '0.65' },
])

/** A replacement of `[from, to)` of the source with `insert`. */
export interface SourceChange {
  from: number
  to: number
  insert: string
}

/** Options of {@link createSourcePane}. */
export interface SourcePaneOptions {
  parent: HTMLElement
  /** Called after every change of document, selection or focus. `fromUser` is false for edits the app dispatched via {@link SourcePane}. */
  onUpdate(info: { docChanged: boolean; fromUser: boolean }): void
}

/** The CodeMirror 6 source pane. All offsets crossing this interface are offsets into the source string, not CodeMirror offsets. */
export interface SourcePane {
  view: EditorView
  /** Current source text with every line terminator exactly as loaded or patched (any mix of `\n`, `\r\n`, `\r`). */
  getSource(): string
  /** Replace everything with `text` (fresh editor state: clears undo history). */
  setSource(text: string): void
  /**
   * Apply replacements (offsets into the current source, non-overlapping, any order) in one transaction; not treated as a user edit.
   * The written ranges are highlighted for about a second.
   */
  patchSource(changes: readonly SourceChange[]): void
  /** Line and column of a source offset. */
  positionAt(offset: number): SourcePosition
  /** Selection in source offsets (anchor/head ordered). */
  selection(): Range
  /** Show a secondary caret/range (source offsets), or hide it with `null`. `reveal` scrolls it into view when off-screen. */
  setSecondary(range: Range | null, reveal?: boolean): void
  /** Select a source range and scroll it into view, without taking focus. */
  select(range: Range): void
  /** Replace the comment highlights (source offsets). Until the next call they follow edits. */
  setComments(marks: readonly CommentMark[]): void
  /**
   * The user's edits since the last call, {@link setSource} or {@link patchSource}, as {@link Edit}s in
   * offsets of the source at that point; `[]` when there were none. Several edits in different places
   * stay separate, unlike a text diff of the two versions.
   */
  takeEdits(): Edit[]
  hasFocus(): boolean
}

/** Create the CodeMirror source pane inside `options.parent`. */
export function createSourcePane({ parent, onUpdate }: SourcePaneOptions): SourcePane {
  const extensions = (terminators: string[]): Extension[] => [
    lineNumbers(),
    history(),
    drawSelection(),
    keymap.of([...defaultKeymap, ...historyKeymap]),
    markdown(),
    syntaxHighlighting(highlight),
    EditorView.lineWrapping,
    initialTerminators.of(terminators),
    terminatorField,
    secondaryField,
    flashField,
    commentField,
    EditorView.updateListener.of((u) => {
      if (u.docChanged) {
        const fromApp = u.transactions.some((t) => t.annotation(external))
        pending = fromApp ? null : { start: pending?.start ?? u.startState, changes: pending ? pending.changes.compose(u.changes) : u.changes }
      }
      if (u.docChanged || u.selectionSet || u.focusChanged) {
        onUpdate({ docChanged: u.docChanged, fromUser: u.docChanged && !u.transactions.some((t) => t.annotation(external)) })
      }
    }),
  ]
  const stateFor = (text: string) => {
    const { lines, terminators } = splitLines(text)
    return EditorState.create({ doc: lines.join('\n'), extensions: extensions(terminators) })
  }

  /** User changes since the source last matched what the app knows (see {@link SourcePane.takeEdits}). */
  let pending: { start: EditorState; changes: ChangeSet } | null = null
  const view = new EditorView({ state: stateFor(''), parent })

  const terminatorsOf = (state: EditorState): string[] => state.field(terminatorField)
  let table: OffsetTable | null = null
  const tableFor = (state: EditorState): OffsetTable => {
    if (table?.state.doc !== state.doc || table.terminators !== terminatorsOf(state)) table = new OffsetTable(state, terminatorsOf(state))
    return table
  }
  let text: { doc: unknown; terms: unknown; value: string } | null = null
  const sourceOf = (state: EditorState): string => {
    const terms = terminatorsOf(state)
    if (text?.doc === state.doc && text.terms === terms) return text.value
    let value = ''
    for (let i = 1; i <= state.doc.lines; i++) value += state.doc.line(i).text + terms[i - 1]
    text = { doc: state.doc, terms, value }
    return value
  }

  return {
    view,
    getSource: () => sourceOf(view.state),
    setSource(next) {
      view.setState(stateFor(next))
      pending = null
    },
    patchSource(changes) {
      if (!changes.length) return
      const t = tableFor(view.state)
      const sorted = [...changes].sort((a, b) => a.from - b.from)
      view.dispatch({
        changes: sorted.map(({ from, to, insert }) => ({ from: t.toEditor(from), to: t.toEditor(to), insert: splitLines(insert).lines.join('\n') })),
        effects: insertedTerminators.of(sorted.flatMap(({ insert }) => splitLines(insert).terminators.slice(0, -1))),
        annotations: external.of(true),
      })
      const { generation } = view.state.field(flashField)
      window.setTimeout(() => view.dispatch({ effects: clearFlash.of(generation) }), FLASH_MS)
    },
    positionAt: (offset) => tableFor(view.state).positionAt(offset),
    selection() {
      const t = tableFor(view.state)
      const { from, to } = view.state.selection.main
      return { from: t.fromEditor(from), to: t.fromEditor(to) }
    },
    setSecondary(range, reveal = false) {
      const t = tableFor(view.state)
      const mapped = range && { from: t.toEditor(range.from), to: t.toEditor(range.to) }
      view.dispatch({
        effects: [setSecondary.of(mapped), ...(mapped && reveal ? [EditorView.scrollIntoView(mapped.to, { y: 'nearest', yMargin: 24 })] : [])],
      })
    },
    select(range) {
      const t = tableFor(view.state)
      const anchor = t.toEditor(range.from)
      const head = t.toEditor(range.to)
      view.dispatch({ selection: { anchor, head }, effects: EditorView.scrollIntoView(anchor, { y: 'center' }) })
    },
    setComments(marks) {
      const t = tableFor(view.state)
      view.dispatch({ effects: setCommentMarks.of(marks.map((m) => ({ ...m, from: t.toEditor(m.from), to: t.toEditor(m.to) }))) })
    },
    takeEdits() {
      if (!pending) return []
      const { start, changes } = pending
      pending = null
      return changesToEdits(changes, new OffsetTable(start, terminatorsOf(start)), tableFor(view.state), sourceOf(view.state))
    },
    hasFocus: () => view.hasFocus,
  }
}
