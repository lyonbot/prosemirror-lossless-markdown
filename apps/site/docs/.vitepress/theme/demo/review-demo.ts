import { createMarkdown } from '@lyonbot/prosemirror-lossless-markdown'
import { gfm } from '@lyonbot/prosemirror-lossless-markdown/gfm'
import { markdownOf } from '../../../../examples/use-cases/markdown-state.ts'
import { type Change, acceptAll, revert, revertAll, reviewOf, reviewPlugin } from '../../../../examples/use-cases/review.ts'
import { reviewSample } from '../../../../examples/use-cases/samples.ts'
import { mountEditor } from './editor.ts'
import type { SourceMark } from './highlight.ts'

const md = createMarkdown({ extensions: [gfm()] })

export interface ReviewDemoView {
  source: string
  marks: SourceMark[]
  /** Changed lines of the current source get a gutter bar. */
  lineClasses: Record<number, string>
  changes: Change[]
  exact: boolean
}

export interface ReviewDemo {
  setSource(text: string): void
  revert(index: number): void
  revertAll(): void
  acceptAll(): void
  destroy(): void
}

export function createReviewDemo(parent: HTMLElement, onView: (view: ReviewDemoView) => void): ReviewDemo {
  const editor = mountEditor(parent, {
    md,
    source: reviewSample,
    plugins: () => [reviewPlugin(md)],
    onUpdate(state) {
      const { bound } = markdownOf(state)
      const { changes, exact } = reviewOf(state)
      const lineClasses: Record<number, string> = {}
      for (const c of changes) {
        const last = c.line + (c.inserted.match(/\n/g)?.length ?? 0)
        for (let l = c.line; l <= last; l++) lineClasses[l] = 'is-changed'
      }
      onView({
        source: bound.source,
        marks: changes.map((c) => ({ from: c.at, to: c.at + c.inserted.length, class: c.inserted ? 'sp-ins' : 'sp-deleted' })),
        lineClasses,
        changes,
        exact,
      })
    },
  })
  const { view } = editor
  return {
    setSource: editor.setSource,
    revert: (i) => view.dispatch(revert(view.state, md, i)),
    revertAll: () => view.dispatch(revertAll(view.state, md)),
    acceptAll: () => view.dispatch(acceptAll(view.state)),
    destroy: editor.destroy,
  }
}
