import { createMarkdown } from '@lyonbot/prosemirror-lossless-markdown'
import { gfm } from '@lyonbot/prosemirror-lossless-markdown/gfm'
import { markdownOf } from '../../../../examples/use-cases/markdown-state.ts'
import { type Heading, headingAt, jumpTo, outline } from '../../../../examples/use-cases/outline.ts'
import { outlineSample } from '../../../../examples/use-cases/samples.ts'
import { mountEditor } from './editor.ts'

const md = createMarkdown({ extensions: [gfm()] })

export interface OutlineDemoView {
  source: string
  headings: Heading[]
  /** Index of the heading whose section holds the editor caret. */
  active: number
  /** Source lines of that heading, highlighted in the source pane. */
  lineClasses: Record<number, string>
}

export function createOutlineDemo(parent: HTMLElement, onView: (view: OutlineDemoView) => void): { setSource(text: string): void; jump(index: number): void; destroy(): void } {
  let headings: Heading[] = []
  let lastBound: unknown = null
  const editor = mountEditor(parent, {
    md,
    source: outlineSample,
    onUpdate(state) {
      const { bound } = markdownOf(state)
      if (bound !== lastBound) headings = outline(bound)
      lastBound = bound
      const current = headingAt(headings, state.selection.from)
      const lineClasses: Record<number, string> = {}
      if (current) for (let l = current.line; l <= current.endLine; l++) lineClasses[l] = 'is-focus'
      onView({ source: bound.source, headings, active: current ? headings.indexOf(current) : -1, lineClasses })
    },
  })
  return {
    setSource: editor.setSource,
    jump(index) {
      const h = headings[index]
      if (!h) return
      editor.view.dispatch(jumpTo(editor.view.state, h))
      editor.view.focus()
    },
    destroy: editor.destroy,
  }
}
