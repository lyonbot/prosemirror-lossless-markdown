import { defaultKeymap, history, historyKeymap } from '@codemirror/commands'
import { markdown } from '@codemirror/lang-markdown'
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { Annotation, EditorState, Facet, type Extension, StateEffect, StateField } from '@codemirror/state'
import { Decoration, type DecorationSet, EditorView, WidgetType, drawSelection, keymap, lineNumbers } from '@codemirror/view'
import { tags } from '@lezer/highlight'
import { OffsetTable, type SourcePosition, splitLines } from './offsets.ts'
import type { Range } from './range.ts'

/** Marks transactions the app dispatched itself (loads, WYSIWYG write-back), as opposed to user edits. */
const external = Annotation.define<boolean>()
const setSecondary = StateEffect.define<Range | null>()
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

const highlight = HighlightStyle.define([
  { tag: tags.heading, fontWeight: 'bold' },
  { tag: tags.strong, fontWeight: 'bold' },
  { tag: tags.emphasis, fontStyle: 'italic' },
  { tag: tags.monospace, fontFamily: 'ui-monospace, monospace' },
  { tag: [tags.link, tags.url], textDecoration: 'underline' },
  { tag: [tags.processingInstruction, tags.meta, tags.quote], opacity: '0.65' },
])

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
  /** Replace `[from, to)` of the current source with `insert`; not treated as a user edit. */
  patchSource(change: { from: number; to: number; insert: string }): void
  /** Line and column of a source offset. */
  positionAt(offset: number): SourcePosition
  /** Selection in source offsets (anchor/head ordered). */
  selection(): Range
  /** Show a secondary caret/range (source offsets), or hide it with `null`. `reveal` scrolls it into view when off-screen. */
  setSecondary(range: Range | null, reveal?: boolean): void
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
    EditorView.updateListener.of((u) => {
      if (u.docChanged || u.selectionSet || u.focusChanged) {
        onUpdate({ docChanged: u.docChanged, fromUser: u.docChanged && !u.transactions.some((t) => t.annotation(external)) })
      }
    }),
  ]
  const stateFor = (text: string) => {
    const { lines, terminators } = splitLines(text)
    return EditorState.create({ doc: lines.join('\n'), extensions: extensions(terminators) })
  }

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
    },
    patchSource({ from, to, insert }) {
      const t = tableFor(view.state)
      view.dispatch({
        changes: { from: t.toEditor(from), to: t.toEditor(to), insert: splitLines(insert).lines.join('\n') },
        effects: insertedTerminators.of(splitLines(insert).terminators.slice(0, -1)),
        annotations: external.of(true),
      })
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
    hasFocus: () => view.hasFocus,
  }
}
