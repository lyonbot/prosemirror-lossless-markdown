import type { Bound } from '@lyonbot/prosemirror-lossless-markdown'
import { type Anchor, type AnchorsState, type RestoreStatus, type StoredAnchor, addAnchor, anchorsPlugin, getAnchors, restoreAnchors, serializeAnchors } from '@lyonbot/prosemirror-lossless-markdown/annotations'
import { type SourceLocation, createSourceMap, sourceLocator, sourceRangeToDoc } from '@lyonbot/prosemirror-lossless-markdown/source-map'
import { type EditorState, PluginKey, type Transaction } from 'prosemirror-state'
import { markdownKey } from './markdown-state.ts'

// #region plugin
/** What a comment carries besides its range. */
export interface Comment {
  text: string
  /** The document text it was made on; an orphan still shows it. */
  quote: string
}

export const commentsKey = new PluginKey<AnchorsState<Comment>>('comments')

/**
 * Comments as anchors. Insertions at either edge stay outside the comment, so
 * typing right after a commented word does not extend it.
 */
export function comments(initial: readonly Anchor<Comment>[] = []) {
  return anchorsPlugin<Comment>({
    key: commentsKey,
    anchors: initial,
    decorate: (a, selected) => ({ class: selected ? 'uc-anno is-active' : 'uc-anno', 'data-comment': a.id }),
  })
}

let nextId = 1

/** Comment on the document range `[from, to)`; `null` for an empty range. */
export function addComment(state: EditorState, from: number, to: number, text: string, id = `c${nextId++}`): Transaction | null {
  if (from >= to) return null
  return addAnchor<Comment>(state, { id, from, to, data: { text, quote: state.doc.textBetween(from, to, '\n') } }, commentsKey)
}

/** Comment on a selection made in the Markdown source. */
export function addCommentAtSource(state: EditorState, sourceFrom: number, sourceTo: number, text: string, id?: string): Transaction | null {
  const range = sourceRangeToDoc(createSourceMap(markdownKey.getState(state)!.bound), { from: sourceFrom, to: sourceTo })
  return addComment(state, range.from, range.to, text, id)
}
// #endregion plugin

// #region inspect
/** One comment seen from both sides, as the sidebar shows it. */
export interface CommentView {
  anchor: Anchor<Comment>
  /** Current text of the document range. */
  text: string
  /** Source range, line:column and source bytes. */
  source: SourceLocation
  /** Mapping the source range back to the document gives the anchor's range exactly. */
  roundTrip: boolean
}

export function inspectComments(state: EditorState): CommentView[] {
  const { bound } = markdownKey.getState(state)!
  const locate = sourceLocator(bound)
  const map = createSourceMap(bound)
  // In document order, as a sidebar lists them.
  return [...getAnchors(state, commentsKey)].sort((a, b) => a.from - b.from || a.to - b.to).map((anchor) => {
    const source = locate(anchor.orphaned ? { from: anchor.from, to: anchor.from } : anchor)
    const back = sourceRangeToDoc(map, source)
    return {
      anchor,
      text: state.doc.textBetween(anchor.from, anchor.to, '\n'),
      source,
      roundTrip: anchor.orphaned || (back.from === anchor.from && back.to === anchor.to),
    }
  })
}
// #endregion inspect

// #region sidecar
/** The JSON stored next to the Markdown file, e.g. `notes.md.comments.json`. */
export interface Sidecar {
  version: 1
  comments: StoredAnchor<Comment>[]
}

export function toSidecar(state: EditorState): Sidecar {
  return { version: 1, comments: serializeAnchors(getAnchors(state, commentsKey), markdownKey.getState(state)!.bound) }
}

/** Anchors for {@link comments}, from a sidecar and a parse of the file as it is now. */
export function fromSidecar(sidecar: Sidecar, bound: Bound): (Anchor<Comment> & { status: RestoreStatus })[] {
  return restoreAnchors(sidecar.comments, bound)
}
// #endregion sidecar
