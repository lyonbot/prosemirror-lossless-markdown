import { createMarkdown } from '@lyonbot/prosemirror-lossless-markdown'
import { gfm } from '@lyonbot/prosemirror-lossless-markdown/gfm'
import { markdownOf } from '../../../../examples/use-cases/markdown-state.ts'
import { reviewOf, reviewPlugin } from '../../../../examples/use-cases/review.ts'
import { mountEditor } from './editor.ts'
import type { SourceMark } from './highlight.ts'

export const md = createMarkdown({ extensions: [gfm()] })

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
}

/**
 * Mount the home-page demo. Editor edits are written into the source pane; the
 * changes since the source was last loaded (or typed) are highlighted there.
 * Typing in the source pane re-parses it and starts a new comparison.
 */
export function createMiniDemo(parent: HTMLElement, source: string, onView: (view: MiniView) => void): { setSource(text: string): void; destroy(): void } {
  const editor = mountEditor(parent, {
    md,
    source,
    plugins: () => [reviewPlugin(md, { rebaseOnSourceEdit: true, decorate: false })],
    onUpdate(state, ms) {
      const { bound, inSync } = markdownOf(state)
      const { base, changes } = reviewOf(state)
      onView({
        source: bound.source,
        marks: changes.map((c) => ({ from: c.at, to: c.at + c.inserted.length, class: c.inserted ? 'sp-changed' : 'sp-deleted' })),
        identical: bound.source === base.source,
        edits: changes.length,
        removed: changes.reduce((n, c) => n + c.removed.length, 0),
        inserted: changes.reduce((n, c) => n + c.inserted.length, 0),
        faithful: inSync,
        ms,
      })
    },
  })
  return { setSource: editor.setSource, destroy: editor.destroy }
}
