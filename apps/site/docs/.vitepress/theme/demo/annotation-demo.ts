import { createMarkdown } from '@lyonbot/prosemirror-lossless-markdown'
import { gfm } from '@lyonbot/prosemirror-lossless-markdown/gfm'
import { TextSelection } from 'prosemirror-state'
import { type RestoreStatus, removeAnchor, selectAnchor } from '@lyonbot/prosemirror-lossless-markdown/annotations'
import { type CommentView, type Sidecar, addComment, addCommentAtSource, comments, commentsKey, fromSidecar, inspectComments, toSidecar } from '../../../../examples/use-cases/annotations.ts'
import { markdownOf } from '../../../../examples/use-cases/markdown-state.ts'
import { notes, notesSidecar } from '../../../../examples/use-cases/samples.ts'
import { type DemoEditor, mountEditor } from './editor.ts'
import type { SourceMark } from './highlight.ts'

const md = createMarkdown({ extensions: [gfm()] })

export interface AnnotationDemoView {
  source: string
  marks: SourceMark[]
  comments: CommentView[]
  selected: string | null
  /** `notes.md.comments.json` as it would be saved now. */
  sidecar: string
  /** Where "Add comment" would anchor: the selection in the pane focused last. */
  target: { side: 'editor' | 'source'; text: string } | null
  inSync: boolean
  /** How each comment came back on the last reload. */
  restored: Record<string, RestoreStatus>
}

export interface AnnotationDemo {
  setSource(text: string): void
  setSourceSelection(range: { from: number; to: number }): void
  focused(side: 'editor' | 'source'): void
  addComment(text: string): boolean
  remove(id: string): void
  select(id: string | null): void
  /** Select the comment's text in the editor. */
  reveal(id: string): void
  /** Save source + sidecar, then load both again; `outsideEdit` first changes the file as another tool would. */
  reload(outsideEdit: boolean): void
  destroy(): void
}

export function createAnnotationDemo(parent: HTMLElement, onView: (view: AnnotationDemoView) => void): AnnotationDemo {
  let side: 'editor' | 'source' = 'editor'
  let sourceSel = { from: 0, to: 0 }
  let restored: Record<string, RestoreStatus> = {}
  let editor: DemoEditor | undefined

  const emit = (state = editor!.view.state) => {
    const { bound, inSync } = markdownOf(state)
    const views = inspectComments(state)
    const selected = commentsKey.getState(state)!.selected
    const { from, to } = state.selection
    const target =
      side === 'editor' && from < to
        ? { side, text: state.doc.textBetween(from, to, ' ') }
        : side === 'source' && sourceSel.from < sourceSel.to
          ? { side, text: bound.source.slice(sourceSel.from, sourceSel.to) }
          : null
    onView({
      source: bound.source,
      marks: views.map(({ anchor, source }) => ({
        from: source.from,
        to: source.to,
        class: anchor.orphaned ? 'sp-anno-point' : anchor.id === selected ? 'sp-anno is-active' : 'sp-anno',
      })),
      comments: views,
      selected,
      sidecar: JSON.stringify(toSidecar(state), null, 2),
      target,
      inSync,
      restored,
    })
  }

  const mount = (source: string, sidecar: Sidecar) => {
    editor?.destroy()
    editor = mountEditor(parent, {
      md,
      source,
      plugins: (bound) => {
        const anchors = fromSidecar(sidecar, bound)
        restored = Object.fromEntries(anchors.map((a) => [a.id, a.status]))
        return [comments(anchors)]
      },
      onUpdate: (state) => emit(state),
    })
    const { view } = editor
    view.dom.addEventListener('focus', () => {
      side = 'editor'
      emit()
    })
    // Clicking a highlighted comment selects its card.
    view.dom.addEventListener('click', (e) => {
      const id = (e.target as HTMLElement).closest('[data-comment]')?.getAttribute('data-comment')
      if (id) view.dispatch(selectAnchor(view.state, id, commentsKey))
    })
  }
  mount(notes, notesSidecar)
  const ed = () => editor!

  return {
    setSource: (text) => ed().setSource(text),
    setSourceSelection(range) {
      side = 'source'
      sourceSel = range
      emit()
    },
    focused(next) {
      side = next
      emit()
    },
    addComment(text) {
      const { state } = ed().view
      const tr = side === 'source' ? addCommentAtSource(state, sourceSel.from, sourceSel.to, text) : addComment(state, state.selection.from, state.selection.to, text)
      if (!tr) return false
      ed().view.dispatch(tr)
      return true
    },
    remove: (id) => ed().view.dispatch(removeAnchor(ed().view.state, id, commentsKey)),
    select: (id) => ed().view.dispatch(selectAnchor(ed().view.state, id, commentsKey)),
    reveal(id) {
      const { state } = ed().view
      const view = inspectComments(state).find((c) => c.anchor.id === id)
      if (!view) return
      const { from, to } = view.anchor
      ed().view.dispatch(state.tr.setSelection(TextSelection.create(state.doc, from, to)).scrollIntoView())
      ed().view.focus()
    },
    reload(outsideEdit) {
      const state = ed().view.state
      let source = markdownOf(state).bound.source
      const sidecar = JSON.parse(JSON.stringify(toSidecar(state))) as Sidecar
      if (outsideEdit) source = `> Reviewed draft. Edited outside the editor.\n\n${source}`
      sourceSel = { from: 0, to: 0 }
      mount(source, sidecar)
    },
    destroy: () => ed().destroy(),
  }
}
