import { LineIndex } from '@lyonbot/markdown-cst'
import type { Bound, Markdown } from '@lyonbot/prosemirror-lossless-markdown'
import { applyEdits, createSourceMap, diffText, sourceRangeToDoc } from '@lyonbot/prosemirror-lossless-markdown/source-map'
import { type EditorState, Plugin, PluginKey, type Transaction } from 'prosemirror-state'
import { Decoration, DecorationSet } from 'prosemirror-view'
import { loadSource, markdownKey } from './markdown-state.ts'

// #region changes
/** One change between the reviewed base and the current source. */
export interface Change {
  /** Replaced range of the base source. */
  from: number
  to: number
  removed: string
  inserted: string
  /** Where the inserted text starts in the current source, and its 1-based line there. */
  at: number
  line: number
}

/**
 * Everything that changed between `base` and `current`. `toMarkdown(current.doc, base)`
 * patches the base source with the minimal edits; when its output is the current
 * text (always, unless the user typed something non-canonical in the source pane),
 * those edits are the changes. Otherwise `exact` is false and one text diff is used.
 */
export function changesSince(md: Markdown, base: Bound, current: Bound): { changes: Change[]; exact: boolean } {
  const res = md.toMarkdown(current.doc, base)
  const exact = res.markdown === current.source
  const edits = exact ? res.edits : [diffText(base.source, current.source)].filter((e) => e !== null)
  const lines = new LineIndex(current.source)
  let delta = 0
  const changes = edits.map((e) => {
    const at = e.from + delta
    delta += e.text.length - (e.to - e.from)
    return { from: e.from, to: e.to, removed: base.source.slice(e.from, e.to), inserted: e.text, at, line: lines.positionAt(at).line }
  })
  return { changes, exact }
}

/** The source with one change undone and all others kept. */
export function revertChange(base: Bound, changes: readonly Change[], index: number): string {
  return applyEdits(
    base.source,
    changes.filter((_, i) => i !== index).map((c) => ({ from: c.from, to: c.to, text: c.inserted })),
  )
}
// #endregion changes

// #region plugin
interface ReviewState {
  base: Bound
  bound: Bound
  changes: Change[]
  exact: boolean
  decorations: DecorationSet
}

export const reviewKey = new PluginKey<ReviewState>('review')

/**
 * Track changes since `base` (the loaded file). Place it after `markdownSource`.
 * With `rebaseOnSourceEdit`, new text typed in the source pane becomes the base.
 */
export function reviewPlugin(md: Markdown, { rebaseOnSourceEdit = false, decorate = true } = {}): Plugin<ReviewState> {
  const compute = (state: EditorState, base: Bound, bound: Bound): ReviewState => {
    const { changes, exact } = changesSince(md, base, bound)
    // After an unfaithful serialisation the bound does not describe the editor document: draw nothing.
    const inSync = markdownKey.getState(state)!.inSync
    return { base, bound, changes, exact, decorations: decorate && inSync ? decorations(state, bound, changes) : DecorationSet.empty }
  }
  return new Plugin<ReviewState>({
    key: reviewKey,
    state: {
      init: (_, state) => {
        const { bound } = markdownKey.getState(state)!
        return { base: bound, bound, changes: [], exact: true, decorations: DecorationSet.empty }
      },
      apply(tr, prev, _old, state) {
        const { bound, origin } = markdownKey.getState(state)!
        if (tr.getMeta(reviewKey) === 'accept' || (rebaseOnSourceEdit && origin === 'source' && bound !== prev.bound)) {
          return { base: bound, bound, changes: [], exact: true, decorations: DecorationSet.empty }
        }
        return bound === prev.bound ? prev : compute(state, prev.base, bound)
      },
    },
    props: { decorations: (state) => reviewKey.getState(state)!.decorations },
  })
}

/** Inserted text is highlighted in the editor too, found through the source map; a deletion gets a marker. */
function decorations(state: EditorState, bound: Bound, changes: readonly Change[]): DecorationSet {
  const map = createSourceMap(bound)
  return DecorationSet.create(
    state.doc,
    changes.map((c) => {
      const range = sourceRangeToDoc(map, { from: c.at, to: c.at + c.inserted.length })
      if (range.from < range.to) return Decoration.inline(range.from, range.to, { class: 'uc-ins' })
      return Decoration.widget(range.from, () => Object.assign(document.createElement('span'), { className: 'uc-del', title: c.removed ? `Deleted: ${c.removed}` : 'Changed syntax' }))
    }),
  )
}

export const reviewOf = (state: EditorState): ReviewState => reviewKey.getState(state)!

/** Make the current text the new base: there is nothing left to review. */
export const acceptAll = (state: EditorState): Transaction => state.tr.setMeta(reviewKey, 'accept')

/** Undo one change by loading the source without it. Undoable like any edit. */
export function revert(state: EditorState, md: Markdown, index: number): Transaction {
  const { base, changes } = reviewOf(state)
  return loadSource(state, md, revertChange(base, changes, index))
}

/** Back to the base text. */
export const revertAll = (state: EditorState, md: Markdown): Transaction => loadSource(state, md, reviewOf(state).base.source)
// #endregion plugin
