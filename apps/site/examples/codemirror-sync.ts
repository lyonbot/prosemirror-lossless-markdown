// Browser-only example (needs a DOM). Type-checked by `pnpm --filter @lyonbot/site typecheck`.
// The playground's full version: apps/playground/src/main.ts and source-edits.ts.
// #region sync
import type { EditorView as CodeMirror } from '@codemirror/view'
import type { Bound, Markdown, ToMarkdownResult } from '@lyonbot/prosemirror-lossless-markdown'
import { docRangeToSource } from '@lyonbot/prosemirror-lossless-markdown/source-map'
import type { EditorView } from 'prosemirror-view'
import { changesFor } from './recipes.ts'

/** Write a WYSIWYG result into a CodeMirror pane as minimal changes, so its undo history and scroll survive. */
export function writeToSourcePane(cm: CodeMirror, res: ToMarkdownResult): void {
  const current = cm.state.doc.toString()
  const changes = changesFor(current, res).map((e) => ({ from: e.from, to: e.to, insert: e.text }))
  // CodeMirror applies all changes against the old document, like `edits`.
  cm.dispatch({ changes })
}

/** Put the CodeMirror selection where the ProseMirror selection is. `bound` must describe `pm.state.doc`. */
export function mirrorCaret(md: Markdown, bound: Bound, pm: EditorView, cm: CodeMirror): void {
  if (bound.doc !== pm.state.doc && !bound.doc.eq(pm.state.doc)) return // not in sync yet
  const { from, to } = docRangeToSource(md.createSourceMap(bound), pm.state.selection)
  cm.dispatch({ selection: { anchor: from, head: to }, scrollIntoView: true })
}
// #endregion sync
