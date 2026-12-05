import { LineIndex, type LinePosition } from '@lyonbot/markdown-cst'
import { type Edit, createMarkdown } from '@lyonbot/prosemirror-lossless-markdown'
import { gfm } from '@lyonbot/prosemirror-lossless-markdown/gfm'
import { TextSelection } from 'prosemirror-state'
import { type DocProblem, applyFix, lintPlugin, problemsOf } from '../../../../examples/use-cases/lint.ts'
import { markdownOf } from '../../../../examples/use-cases/markdown-state.ts'
import { lintSample } from '../../../../examples/use-cases/samples.ts'
import { mountEditor } from './editor.ts'
import type { SourceMark } from './highlight.ts'

const md = createMarkdown({ extensions: [gfm()] })

export interface LintDemoView {
  source: string
  marks: SourceMark[]
  problems: (DocProblem & { start: LinePosition })[]
  /** What the last quick fix wrote to the source. */
  lastFix: { label: string; via: 'doc' | 'source'; edits: readonly Edit[] } | null
}

export interface LintDemo {
  setSource(text: string): void
  /** Select a problem's range in the editor. */
  reveal(index: number): void
  fix(index: number): void
  destroy(): void
}

export function createLintDemo(parent: HTMLElement, onView: (view: LintDemoView) => void): LintDemo {
  let lastFix: LintDemoView['lastFix'] = null
  let fixing: { label: string; via: 'doc' | 'source'; edit: Edit } | null = null
  const editor = mountEditor(parent, {
    md,
    source: lintSample,
    plugins: () => [lintPlugin({ maxLineLength: 80 })],
    onUpdate(state) {
      const { bound, result } = markdownOf(state)
      if (fixing) {
        // A doc fix shows what toMarkdown wrote; a source fix is the edit itself.
        lastFix = { label: fixing.label, via: fixing.via, edits: fixing.via === 'doc' && result ? result.edits : [fixing.edit] }
        fixing = null
      }
      const lines = new LineIndex(bound.source)
      const problems = problemsOf(state).map((p) => ({ ...p, start: lines.positionAt(p.from) }))
      onView({
        source: bound.source,
        marks: problems.map((p) => ({ from: p.from, to: p.to, class: `sp-lint-${p.severity}` })),
        problems,
        lastFix,
      })
    },
  })
  const { view } = editor
  return {
    setSource: editor.setSource,
    reveal(index) {
      const p = problemsOf(view.state)[index]
      if (!p) return
      view.dispatch(view.state.tr.setSelection(TextSelection.between(view.state.doc.resolve(p.range.from), view.state.doc.resolve(p.range.to))).scrollIntoView())
      view.focus()
    },
    fix(index) {
      const p = problemsOf(view.state)[index]
      const tr = p && applyFix(view.state, md, p)
      if (!tr || !p.fix) return
      fixing = { label: p.fix.label, via: p.fix.via, edit: p.fix.edit }
      view.dispatch(tr)
    },
    destroy: editor.destroy,
  }
}
