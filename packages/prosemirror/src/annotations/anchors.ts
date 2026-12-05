/**
 * The anchors plugin: ranges of the document with an id and caller data, kept on
 * their content through editor transactions and through source reloads.
 */
import { type EditorState, Plugin, PluginKey, type Transaction } from 'prosemirror-state'
import { Decoration, type DecorationAttrs, DecorationSet } from 'prosemirror-view'
import { type Inclusive, mapSourceRange } from '../source-edits.ts'
import { createSourceMap } from '../source-map.ts'
import { type DocRange, docRangeToSource, sourceRangeToDoc } from '../source-range.ts'
import { type SourceReload, sourceReloadMeta } from '../source-reload.ts'

/** A range of the document with a stable id and caller data. */
export interface Anchor<T = unknown> extends DocRange {
  id: string
  /** The anchored content was deleted; the anchor is kept, collapsed to a point. */
  orphaned: boolean
  data: T
}

/** State of an {@link anchorsPlugin}. */
export interface AnchorsState<T = unknown> {
  anchors: readonly Anchor<T>[]
  /** The id passed to {@link selectAnchor}, e.g. the comment card under the pointer. */
  selected: string | null
  decorations: DecorationSet
}

/** Options of {@link anchorsPlugin}. */
export interface AnchorsOptions<T> {
  /** Plugin key; use one per kind of anchor. Defaults to {@link anchorsKey}. */
  key?: PluginKey<AnchorsState<T>>
  /** Anchors to start with, e.g. from `restoreAnchors`. */
  anchors?: readonly Anchor<T>[]
  /** Edge behaviour for insertions, in both the document and the source. */
  inclusive?: Inclusive
  /** Attributes of the inline decoration of a non-orphaned anchor, or `null` for none. Default: `class="anchor"`. */
  decorate?: (anchor: Anchor<T>, selected: boolean) => DecorationAttrs | null
}

type AnchorsAction<T> = { add?: Anchor<T>[]; remove?: string[]; update?: { id: string; data: T }; set?: readonly Anchor<T>[]; select?: string | null }

/** Default key of {@link anchorsPlugin}. */
export const anchorsKey = new PluginKey<AnchorsState>('anchors')

const keyOf = <T>(key: PluginKey<AnchorsState<T>> | undefined): PluginKey<AnchorsState<T>> => key ?? (anchorsKey as unknown as PluginKey<AnchorsState<T>>)

/**
 * Keep anchors on their content as the document changes.
 * - A normal transaction maps them through `tr.mapping`.
 * - A transaction carrying `sourceReloadMeta` (from `replaceFromSource`, see
 *   `./editor`) maps their source ranges through the text edits and reads the new
 *   document ranges from the re-parsed bound.
 * A non-empty anchor whose content is deleted becomes `orphaned` and stays so.
 * Add, remove and select anchors with the transaction helpers below.
 */
export function anchorsPlugin<T>(options: AnchorsOptions<T> = {}): Plugin<AnchorsState<T>> {
  const key = keyOf(options.key)
  const inclusive = options.inclusive ?? {}
  const decorate = options.decorate ?? (() => ({ class: 'anchor' }))
  const decorations = (doc: EditorState['doc'], anchors: readonly Anchor<T>[], selected: string | null) =>
    DecorationSet.create(
      doc,
      anchors.flatMap((a) => {
        const attrs = !a.orphaned && a.from < a.to ? decorate(a, a.id === selected) : null
        return attrs ? [Decoration.inline(a.from, a.to, attrs, { anchor: a.id })] : []
      }),
    )
  return new Plugin<AnchorsState<T>>({
    key,
    state: {
      init: (_, state) => {
        const anchors = options.anchors ?? []
        return { anchors, selected: null, decorations: decorations(state.doc, anchors, null) }
      },
      apply(tr, prev) {
        const action = tr.getMeta(key) as AnchorsAction<T> | undefined
        let { anchors, selected } = prev
        if (tr.docChanged) {
          const reload = tr.getMeta(sourceReloadMeta) as SourceReload | undefined
          anchors = reload ? remapThroughSource(anchors, reload, inclusive) : anchors.map((a) => remapThroughSteps(a, tr, inclusive))
        }
        if (action?.set) anchors = action.set
        if (action?.remove) anchors = anchors.filter((a) => !action.remove!.includes(a.id))
        if (action?.update) anchors = anchors.map((a) => (a.id === action.update!.id ? { ...a, data: action.update!.data } : a))
        if (action?.add) anchors = [...anchors, ...action.add.map((a) => ({ ...a, orphaned: a.orphaned || a.from >= a.to }))]
        if (action && 'select' in action) selected = action.select ?? null
        if (anchors === prev.anchors && selected === prev.selected) return prev
        return { anchors, selected, decorations: decorations(tr.doc, anchors, selected) }
      },
    },
    props: {
      decorations: (state) => key.getState(state)!.decorations,
    },
  })
}

function remapThroughSteps<T>(a: Anchor<T>, tr: Transaction, inclusive: Inclusive): Anchor<T> {
  const from = tr.mapping.map(a.from, inclusive.start ? -1 : 1)
  const to = Math.max(from, tr.mapping.map(a.to, inclusive.end ? 1 : -1))
  const orphaned = a.orphaned || to === from
  return { ...a, from, to: orphaned ? from : to, orphaned }
}

function remapThroughSource<T>(anchors: readonly Anchor<T>[], { before, after, edits }: SourceReload, inclusive: Inclusive): Anchor<T>[] {
  const was = createSourceMap(before)
  const now = createSourceMap(after)
  return anchors.map((a) => {
    const mapped = mapSourceRange(docRangeToSource(was, a), edits, inclusive)
    const orphaned = a.orphaned || mapped.deleted
    const range = orphaned ? sourceRangeToDoc(now, { from: mapped.from, to: mapped.from }) : sourceRangeToDoc(now, mapped)
    return { ...a, ...range, orphaned }
  })
}

/** The anchors of the plugin with `key` (default {@link anchorsKey}), in insertion order. */
export function getAnchors<T>(state: EditorState, key?: PluginKey<AnchorsState<T>>): readonly Anchor<T>[] {
  return keyOf(key).getState(state)?.anchors ?? []
}

const act = <T>(state: EditorState, action: AnchorsAction<T>, key: PluginKey | undefined) => state.tr.setMeta(key ?? anchorsKey, action)

/** Transaction adding an anchor on `[from, to)`. An empty range is added as orphaned. */
export function addAnchor<T>(state: EditorState, anchor: Omit<Anchor<T>, 'orphaned'> & { orphaned?: boolean }, key?: PluginKey<AnchorsState<T>>): Transaction {
  return act(state, { add: [{ orphaned: false, ...anchor }] }, key)
}

/** Transaction removing the anchor with `id`. */
export function removeAnchor(state: EditorState, id: string, key?: PluginKey): Transaction {
  return act(state, { remove: [id] }, key)
}

/** Transaction replacing the data of the anchor with `id`; its range is unchanged. */
export function updateAnchor<T>(state: EditorState, id: string, data: T, key?: PluginKey<AnchorsState<T>>): Transaction {
  return act(state, { update: { id, data } }, key)
}

/** Transaction replacing all anchors, e.g. after recomputing lint results. */
export function setAnchors<T>(state: EditorState, anchors: readonly Anchor<T>[], key?: PluginKey<AnchorsState<T>>): Transaction {
  return act(state, { set: anchors }, key)
}

/** Transaction marking one anchor as selected (`decorate` receives `selected: true`), or none with `null`. */
export function selectAnchor(state: EditorState, id: string | null, key?: PluginKey): Transaction {
  return act(state, { select: id }, key)
}
