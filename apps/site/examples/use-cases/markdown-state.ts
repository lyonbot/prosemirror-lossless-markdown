import type { Bound, Edit, Markdown, ToMarkdownResult } from 'prosemirror-lossless-markdown'
import { type BoundCache, type SourceReload, createBoundCache, replaceFromSource, sourceReloadMeta } from 'prosemirror-lossless-markdown/editor'
import { diffText } from 'prosemirror-lossless-markdown/source-map'
import { type EditorState, Plugin, PluginKey, type Transaction } from 'prosemirror-state'

// #region state
/** The Markdown side of an editor state, kept by {@link markdownSource}. */
export interface MarkdownState {
  /** `bound.source` is the current Markdown; while `inSync`, `bound.doc` equals the editor document. */
  bound: Bound
  /** False after an unfaithful serialisation: `bound.doc` is a re-parse of the output, so positions may not line up. */
  inSync: boolean
  /** Who made the last source change: the initial load, an editor edit, or new source text. */
  origin: 'load' | 'doc' | 'source'
  /** The last source change as one text replacement (`null` when the text did not change). */
  change: Edit | null
  /** The serialisation behind the last editor edit, with its `edits`; `null` after a load. */
  result: ToMarkdownResult | null
  cache: BoundCache
}

export const markdownKey = new PluginKey<MarkdownState>('markdownSource')

/**
 * Keep the Markdown of the document in the editor state. Every document change
 * is serialised through a bound cache, so `markdownKey.getState(state).bound`
 * always describes the current text, and plugins after this one can map between
 * document positions and source offsets in their own `apply`.
 */
export function markdownSource(md: Markdown, initial: Bound): Plugin<MarkdownState> {
  return new Plugin<MarkdownState>({
    key: markdownKey,
    state: {
      init: () => ({ bound: initial, inSync: true, origin: 'load', change: null, result: null, cache: createBoundCache(md, initial) }),
      apply(tr, prev) {
        const reload = tr.getMeta(sourceReloadMeta) as SourceReload | undefined
        if (reload) {
          // No clear(): the reload is undoable, and undo returns to documents bound to the old source.
          prev.cache.remember(reload.after)
          return { ...prev, bound: reload.after, inSync: true, origin: 'source', change: reload.edits[0] ?? null, result: null }
        }
        if (!tr.docChanged) return prev
        // Debounce this in a large document: toMarkdown re-parses its output to verify it.
        const result = prev.cache.toMarkdown(tr.doc)
        const change = diffText(prev.bound.source, result.markdown)
        return { ...prev, bound: result.bound, inSync: result.faithful, origin: 'doc', change, result }
      },
    },
  })
}

/** The user typed in the Markdown pane: re-parse `text` and swap it in (see `replaceFromSource`). */
export function loadSource(state: EditorState, md: Markdown, text: string): Transaction {
  return replaceFromSource(state, md, markdownKey.getState(state)!.bound, text).tr
}
// #endregion state

export const markdownOf = (state: EditorState): MarkdownState => markdownKey.getState(state)!
