import { type EditorState, TextSelection, type Transaction } from 'prosemirror-state'
import { skipConstraintsMeta } from './constraints.ts'
import type { Markdown } from './create-markdown.ts'
import type { BoundCache } from './bound-cache.ts'
import type { Bound } from './from-markdown.ts'
import type { Edit } from './patch-inline.ts'
import { diffText, mapOffset } from './source-edits.ts'
import { type Bias, createSourceMap } from './source-map.ts'

/**
 * Transaction meta naming a document replaced by a parse of edited source; its
 * value is a {@link SourceReload}. Set by {@link replaceFromSource}, or by an app
 * that replaces the document itself. Plugins keeping positions (e.g.
 * `anchorsPlugin`) read it to map through the text change, because positions do
 * not survive a whole-document replace.
 */
export const sourceReloadMeta = 'markdown.sourceReload'

/** Value of {@link sourceReloadMeta}. `before` describes the old document, `after.doc` equals the new one. */
export interface SourceReload {
  before: Bound
  after: Bound
  /** The text change `before.source` → `after.source`: offsets into `before.source`, non-overlapping. */
  edits: readonly Edit[]
}

/**
 * Replace the document with a parse of new source `text` (the user edited the
 * Markdown). `before` must be the bound of the current document. The step is
 * undoable, the selection keeps its place in the source, `markdownConstraints`
 * leaves the parsed document alone, and the transaction carries
 * {@link sourceReloadMeta}. `edits` defaults to `diffText(before.source, text)`;
 * pass the exact changes when known (several edits since the last reload).
 * With a {@link BoundCache}, `remember` the returned `bound` without `clear()`,
 * so undoing the reload gives back the old source's bytes.
 */
export function replaceFromSource(state: EditorState, md: Markdown, before: Bound, text: string, edits?: readonly Edit[]): { tr: Transaction; bound: Bound } {
  const after = md.fromMarkdown(text)
  const change = edits ?? [diffText(before.source, text)].filter((e) => e !== null)
  const tr = state.tr.replaceWith(0, state.doc.content.size, after.doc.content)
  const was = createSourceMap(before)
  const now = createSourceMap(after)
  const at = (pos: number, assoc: Bias) => now.fromOffset(mapOffset(was.toOffset(pos), change, assoc))
  const { from, to, empty } = state.selection
  const head = at(from, 1)
  tr.setSelection(TextSelection.between(tr.doc.resolve(head), tr.doc.resolve(empty ? head : Math.max(head, at(to, -1)))))
  tr.setMeta(sourceReloadMeta, { before, after, edits: change } satisfies SourceReload).setMeta(skipConstraintsMeta, true)
  return { tr, bound: after }
}
