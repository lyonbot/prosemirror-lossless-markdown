import type { Bound } from '@lyonbot/prosemirror-lossless-markdown'
import {
  type Anchor,
  type AnchorsState,
  type RestoredAnchor,
  type StoredAnchor,
  addAnchor,
  anchorsPlugin,
  getAnchors,
  restoreAnchors,
  serializeAnchors,
} from '@lyonbot/prosemirror-lossless-markdown/annotations'
import { type DocRange, type SourceLocation, sourceLocator } from '@lyonbot/prosemirror-lossless-markdown/source-map'
import { type EditorState, type Plugin, PluginKey, type Transaction } from 'prosemirror-state'
import type { CommentMark } from './source-pane.ts'

/** What a comment carries besides its range. */
export interface Comment {
  text: string
  /** The document text it was made on; an orphan still shows it. */
  quote: string
}

export const commentsKey = new PluginKey<AnchorsState<Comment>>('comments')

/** Comments as anchors (`./annotations`): insertions at either edge stay outside, a deleted range becomes an orphan. */
export function commentsPlugin(): Plugin<AnchorsState<Comment>> {
  return anchorsPlugin<Comment>({
    key: commentsKey,
    decorate: (a, selected) => ({ class: selected ? 'comment-hl is-active' : 'comment-hl', 'data-comment': a.id }),
  })
}

let nextId = 1

/** Transaction adding a comment on the document range; `null` for an empty range. */
export function addComment(state: EditorState, range: DocRange, text: string, id = `c${nextId++}`): Transaction | null {
  if (range.from >= range.to) return null
  return addAnchor<Comment>(state, { id, from: range.from, to: range.to, data: { text, quote: state.doc.textBetween(range.from, range.to, '\n') } }, commentsKey)
}

/** One comment as the sidebar shows it. */
export interface CommentCard {
  anchor: Anchor<Comment>
  /** Current document text of the range (empty for an orphan). */
  current: string
  /** Where the range sits in the source; `null` while the panes are not in sync. */
  source: SourceLocation | null
}

/** The comments of `state` in document order. Pass `bound` only when it describes `state.doc`. */
export function commentCards(state: EditorState, bound: Bound | null): CommentCard[] {
  const locate = bound && sourceLocator(bound)
  return [...getAnchors(state, commentsKey)]
    .sort((a, b) => a.from - b.from || a.to - b.to)
    .map((anchor) => ({
      anchor,
      current: anchor.orphaned ? '' : state.doc.textBetween(anchor.from, anchor.to, '\n'),
      source: locate ? locate(anchor.orphaned ? { from: anchor.from, to: anchor.from } : anchor) : null,
    }))
}

/** Source span of a card as `Line #3:5-#5:12` (1-based line:column, end exclusive like the sidebar's `src`); `null` while the panes are not in sync. */
function lineLabel({ source }: CommentCard): string | null {
  if (!source) return null
  const { start, end } = source
  return `Line #${start.line}:${start.column}-#${end.line}:${end.column}`
}

/** Plain-text export: per comment a `Comment N (Line #a:c-#b:c)` header followed by its text, blank-line separated. */
export function formatCommentsExport(cards: readonly CommentCard[]): string {
  return cards
    .map((card, i) => {
      const where = card.anchor.orphaned ? 'orphaned' : (lineLabel(card) ?? 'Line unknown')
      return `Comment ${i + 1} (${where})\n${card.anchor.data.text}`
    })
    .join('\n\n')
}

/** Source-pane highlights of `cards` (skipping orphans and cards without a source location). */
export function commentMarks(cards: readonly CommentCard[], selected: string | null): CommentMark[] {
  return cards.flatMap(({ anchor, source }) =>
    source && !anchor.orphaned && source.to > source.from ? [{ id: anchor.id, from: source.from, to: source.to, active: anchor.id === selected }] : [],
  )
}

/** The part of `Storage` comment persistence uses (`localStorage`, or a stub in tests). */
export type CommentStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

const storageKey = (sample: string) => `lossless-markdown-playground.comments.${sample}`

/**
 * Save the comments of `state` for `sample` as source offsets (`serializeAnchors`).
 * `bound` must describe `state.doc`. Returns whether anything was written (unchanged comments are not).
 */
export function saveComments(storage: CommentStorage, sample: string, state: EditorState, bound: Bound): boolean {
  const anchors = getAnchors(state, commentsKey)
  const key = storageKey(sample)
  const value = anchors.length ? JSON.stringify(serializeAnchors(anchors, bound)) : null
  if (value === storage.getItem(key)) return false
  if (value === null) storage.removeItem(key)
  else storage.setItem(key, value)
  return true
}

/**
 * The comments saved for `sample`, anchored in `bound` (`restoreAnchors`: exact, moved to the quoted
 * text, or orphaned). Later ids continue after the restored ones. `[]` for nothing or unreadable data.
 */
export function loadComments(storage: CommentStorage, sample: string, bound: Bound): RestoredAnchor<Comment>[] {
  let stored: StoredAnchor<Comment>[]
  try {
    stored = JSON.parse(storage.getItem(storageKey(sample)) ?? '[]') as StoredAnchor<Comment>[]
    if (!Array.isArray(stored)) return []
  } catch {
    return []
  }
  const restored = restoreAnchors(stored, bound)
  for (const a of restored) {
    const n = /^c(\d+)$/.exec(a.id)
    if (n) nextId = Math.max(nextId, Number(n[1]) + 1)
  }
  return restored
}
