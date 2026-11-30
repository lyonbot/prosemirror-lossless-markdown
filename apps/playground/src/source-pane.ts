import { defaultKeymap, history, historyKeymap } from '@codemirror/commands'
import { markdown } from '@codemirror/lang-markdown'
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { Annotation, EditorState, type Extension, StateEffect, StateField } from '@codemirror/state'
import { Decoration, type DecorationSet, EditorView, WidgetType, drawSelection, keymap, lineNumbers } from '@codemirror/view'
import { tags } from '@lezer/highlight'
import { converterFor } from './offsets.ts'
import type { Range } from './range.ts'

/** Marks transactions the app dispatched itself (loads, WYSIWYG write-back), as opposed to user edits. */
const external = Annotation.define<boolean>()
const setSecondary = StateEffect.define<Range | null>()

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
  /** Current source text, with the pane's own line terminators (CRLF preserved). */
  getSource(): string
  /** Replace everything with `text` (fresh editor state: clears undo history, sets the line separator to match `text`). */
  setSource(text: string): void
  /** Replace `[from, to)` of the current source with `insert`; not treated as a user edit. */
  patchSource(change: { from: number; to: number; insert: string }): void
  /** Selection in source offsets (anchor/head ordered). */
  selection(): Range
  /** Show a secondary caret/range (source offsets), or hide it with `null`. `reveal` scrolls it into view when off-screen. */
  setSecondary(range: Range | null, reveal?: boolean): void
  hasFocus(): boolean
}

/** Create the CodeMirror source pane inside `options.parent`. */
export function createSourcePane({ parent, onUpdate }: SourcePaneOptions): SourcePane {
  const extensions = (lineSep: string | undefined): Extension[] => [
    lineNumbers(),
    history(),
    drawSelection(),
    keymap.of([...defaultKeymap, ...historyKeymap]),
    markdown(),
    syntaxHighlighting(highlight),
    EditorView.lineWrapping,
    ...(lineSep ? [EditorState.lineSeparator.of(lineSep)] : []),
    secondaryField,
    EditorView.updateListener.of((u) => {
      if (u.docChanged || u.selectionSet || u.focusChanged) {
        onUpdate({ docChanged: u.docChanged, fromUser: u.docChanged && !u.transactions.some((t) => t.annotation(external)) })
      }
    }),
  ]

  const view = new EditorView({ state: EditorState.create({ doc: '', extensions: extensions(undefined) }), parent })

  return {
    view,
    getSource: () => view.state.sliceDoc(),
    setSource(text) {
      view.setState(EditorState.create({ doc: text, extensions: extensions(text.includes('\r\n') ? '\r\n' : undefined) }))
    },
    patchSource({ from, to, insert }) {
      const conv = converterFor(view.state.sliceDoc())
      view.dispatch({
        changes: { from: conv.toEditor(view.state, from), to: conv.toEditor(view.state, to), insert },
        annotations: external.of(true),
      })
    },
    selection() {
      const conv = converterFor(view.state.sliceDoc())
      const { from, to } = view.state.selection.main
      return { from: conv.fromEditor(view.state, from), to: conv.fromEditor(view.state, to) }
    },
    setSecondary(range, reveal = false) {
      const conv = converterFor(view.state.sliceDoc())
      const mapped = range && { from: conv.toEditor(view.state, range.from), to: conv.toEditor(view.state, range.to) }
      view.dispatch({
        effects: [setSecondary.of(mapped), ...(mapped && reveal ? [EditorView.scrollIntoView(mapped.to, { y: 'nearest', yMargin: 24 })] : [])],
      })
    },
    hasFocus: () => view.hasFocus,
  }
}
