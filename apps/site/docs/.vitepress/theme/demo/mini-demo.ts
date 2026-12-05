import { type Bound, createMarkdown } from '@lyonbot/prosemirror-lossless-markdown'
import { atomComponent } from '@lyonbot/prosemirror-lossless-markdown/components'
import { gfm } from '@lyonbot/prosemirror-lossless-markdown/gfm'
import { type SourceMap, type SourceRange, docRangeToSource, sourceRangeToDoc } from '@lyonbot/prosemirror-lossless-markdown/source-map'
import type { EditorState } from 'prosemirror-state'
import { markdownOf } from '../../../../examples/use-cases/markdown-state.ts'
import { reviewOf, reviewPlugin } from '../../../../examples/use-cases/review.ts'
import { type DemoEditor, mountEditor } from './editor.ts'
import { ghostCaretPlugin, revealGhost, setGhost } from './ghost-caret.ts'
import type { SourceMark } from './highlight.ts'

/** `<x-mention user="lyonbot" />` → an inline atom: GitHub avatar plus `@user`. */
export const mention = atomComponent({
  name: 'mention',
  match: 'x-mention',
  attrs: { user: '' },
  render: ({ user }) => [
    'span',
    { class: 'md-mention' },
    ['img', { src: `https://github.com/${encodeURIComponent(user)}.png?size=40`, alt: '', width: '16', height: '16' }],
    `@${user}`,
  ],
})

export const md = createMarkdown({ extensions: [gfm(), mention] })

/** What the home-page demo shows for the current state. */
export interface MiniView {
  source: string
  /** Bytes rewritten since the source was last loaded or typed, as highlights for the source pane. */
  marks: SourceMark[]
  identical: boolean
  edits: number
  removed: number
  inserted: number
  faithful: boolean
  ms: number
  /** The editor selection mapped into the source, drawn as a ghost in the source pane; `null` unless the editor drives. */
  ghost: SourceRange | null
  /** 1-based line and column of the source caret (the real one, or the ghost); `null` when positions do not line up. */
  caret: { line: number; column: number } | null
}

/** What the demo reads from the source pane (`SourcePane.vue`'s exposed API). */
export interface SourcePaneHandle {
  value(): string
  selection(): SourceRange
}

export interface MiniDemo {
  setSource(text: string): void
  /** The user focused, clicked or moved the caret in the source pane: it becomes the pane the other one mirrors. */
  sourceActive(): void
  destroy(): void
}

/**
 * Mount the home-page demo. Editor edits are written into the source pane; the
 * changes since the source was last loaded (or typed) are highlighted there.
 * Typing in the source pane re-parses it and starts a new comparison.
 *
 * The pane the user last interacted with (the driver) is mirrored in the other
 * one as a ghost caret / range. Ghosts are decorations only; the other pane's
 * real selection and focus are never touched.
 */
export function createMiniDemo(parent: HTMLElement, source: string, onView: (view: MiniView) => void, sourcePane: () => SourcePaneHandle | undefined): MiniDemo {
  let driver: 'source' | 'editor' | null = null
  let memo: { bound: Bound; map: SourceMap } | null = null
  const mapFor = (bound: Bound): SourceMap => {
    if (memo?.bound !== bound) memo = { bound, map: md.createSourceMap(bound) }
    return memo.map
  }

  function refresh(state: EditorState, ms: number): void {
    const { bound, inSync } = markdownOf(state)
    const { base, changes } = reviewOf(state)
    let ghost: SourceRange | null = null
    let editorGhost: SourceRange | null = null
    let caretAt: number | null = null
    // Positions only line up while the editor document is the bound's document.
    if (inSync && driver === 'editor') {
      const { from, to } = state.selection
      ghost = docRangeToSource(mapFor(bound), { from, to })
      caretAt = ghost.to
    } else if (inSync && driver === 'source') {
      // The textarea can briefly hold other text (Reset writes it on the next render).
      const pane = sourcePane()
      if (pane && pane.value() === bound.source) {
        const sel = pane.selection()
        editorGhost = sourceRangeToDoc(mapFor(bound), sel)
        caretAt = sel.to
      }
    }
    const lineStart = caretAt === null ? 0 : bound.source.lastIndexOf('\n', caretAt - 1) + 1
    onView({
      source: bound.source,
      marks: changes.map((c) => ({ from: c.at, to: c.at + c.inserted.length, class: c.inserted ? 'sp-changed' : 'sp-deleted' })),
      identical: bound.source === base.source,
      edits: changes.length,
      removed: changes.reduce((n, c) => n + c.removed.length, 0),
      inserted: changes.reduce((n, c) => n + c.inserted.length, 0),
      faithful: inSync,
      ms,
      ghost,
      caret: caretAt === null ? null : { line: bound.source.slice(0, caretAt).split('\n').length, column: caretAt - lineStart + 1 },
    })
    if (!editor) return
    ghosting = true
    try {
      if (setGhost(editor.view, editorGhost) && editorGhost) revealGhost(editor.view, parent)
    } finally {
      ghosting = false
    }
  }

  // Unset during the first update, which runs inside mountEditor.
  let editor: DemoEditor | undefined
  // Ghost-only transactions keep the timing of the last real one.
  let ghosting = false
  let lastMs = 0
  editor = mountEditor(parent, {
    md,
    source,
    plugins: () => [reviewPlugin(md, { rebaseOnSourceEdit: true, decorate: false }), ghostCaretPlugin()],
    onUpdate(state, ms) {
      if (!ghosting) lastMs = ms
      refresh(state, lastMs)
    },
  })
  const view = editor.view

  const editorActive = () => {
    if (driver === 'editor') return
    driver = 'editor'
    refresh(view.state, lastMs)
  }
  view.dom.addEventListener('pointerdown', editorActive)
  view.dom.addEventListener('focusin', editorActive)

  return {
    setSource: editor.setSource,
    sourceActive() {
      driver = 'source'
      refresh(view.state, lastMs)
    },
    destroy() {
      view.dom.removeEventListener('pointerdown', editorActive)
      view.dom.removeEventListener('focusin', editorActive)
      editor?.destroy()
    },
  }
}
