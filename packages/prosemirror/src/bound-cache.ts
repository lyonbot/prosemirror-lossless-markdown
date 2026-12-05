import type { Node } from 'prosemirror-model'
import type { Markdown } from './create-markdown.ts'
import type { Bound } from './from-markdown.ts'
import type { ToMarkdownResult } from './to-markdown.ts'

/** Options of {@link createBoundCache}. */
export interface BoundCacheOptions {
  /** Most bounds remembered (at least 1); default 32. */
  size?: number
}

/**
 * Remembers recent bounds so that serialising a document an editor returns to
 * (undo, redo) patches the source it was bound to instead of the latest one.
 *
 * Bounds are kept in recency order. A bound becomes the most recent when it is
 * remembered, matched exactly, or chosen as the base of a patch; beyond `size`
 * the least recently used bound is evicted.
 */
export interface BoundCache {
  /**
   * Serialise `doc` with `md.toMarkdown`, choosing the base among the
   * remembered bounds:
   * - a bound whose doc is `doc` (identity, checked over all bounds first) or
   *   `eq` to it gives its source untouched, escalation `none`, bound to `doc`;
   * - otherwise `doc` is patched against the bound whose doc shares the most
   *   nodes with `doc` by identity (ties: the most recent); with no bounds,
   *   `doc` is printed canonically.
   *
   * Only a faithful result's bound is remembered: an unfaithful result is bound
   * to a re-parse of its output, not to `doc`.
   */
  toMarkdown(doc: Node): ToMarkdownResult
  /**
   * Remember `bound` as the most recent (e.g. the result of `fromMarkdown` or
   * `replaceFromSource` when loading a source). After an undoable reload, keep
   * the other bounds: undoing it returns to documents bound to the old source.
   */
  remember(bound: Bound): void
  /** The most recently used or remembered bound. */
  readonly latest: Bound | undefined
  /**
   * Forget every bound, e.g. when the editor switches to another file with a
   * fresh history. Not after an undoable reload: a document the editor undoes
   * to would then be patched against the new source and printed canonically.
   */
  clear(): void
}

/** Build a {@link BoundCache} for configuration `md`, optionally starting with `initial`. */
export function createBoundCache(md: Markdown, initial?: Bound, options: BoundCacheOptions = {}): BoundCache {
  const size = Math.max(1, options.size ?? 32)
  /** Least recent first. */
  let bounds: Bound[] = []

  const use = (bound: Bound, replaces?: Bound) => {
    bounds = bounds.filter((b) => b !== bound && b !== replaces)
    bounds.push(bound)
    if (bounds.length > size) bounds.splice(0, bounds.length - size)
  }

  if (initial) use(initial)

  return {
    toMarkdown(doc) {
      const same = bounds.find((b) => b.doc === doc)
      if (same) {
        use(same)
        return { markdown: same.source, bound: same, faithful: true, escalation: 'none', edits: [] }
      }
      const equal = bounds.find((b) => b.doc.eq(doc))
      if (equal) {
        const bound = { ...equal, doc }
        use(bound, equal)
        return { markdown: bound.source, bound, faithful: true, escalation: 'none', edits: [] }
      }
      let base: Bound | undefined
      let best = -1
      for (let i = bounds.length - 1; i >= 0; i--) {
        const score = sharedNodes(doc, nodesOf(bounds[i]!.doc))
        if (score > best) [base, best] = [bounds[i], score]
      }
      if (base) use(base)
      const res = md.toMarkdown(doc, base)
      if (res.faithful) use(res.bound)
      return res
    },
    remember: (bound) => use(bound),
    get latest() {
      return bounds[bounds.length - 1]
    },
    clear() {
      bounds = []
    },
  }
}

const nodeSets = new WeakMap<Node, Set<Node>>()
const nodeCounts = new WeakMap<Node, number>()

/** Every node of `doc`, itself included; cached per document. */
function nodesOf(doc: Node): Set<Node> {
  let set = nodeSets.get(doc)
  if (!set) {
    set = new Set([doc])
    doc.descendants((node) => void set!.add(node))
    nodeSets.set(doc, set)
  }
  return set
}

/** Number of nodes in the subtree of `node`, itself included; cached per node. */
function countNodes(node: Node): number {
  let n = nodeCounts.get(node)
  if (n === undefined) {
    n = 1
    node.forEach((child) => (n! += countNodes(child)))
    nodeCounts.set(node, n)
  }
  return n
}

/**
 * Nodes of `node`'s subtree found in `nodes` by identity: a found subtree
 * counts whole and is not descended into, so the walk only visits the changed
 * paths and their direct children.
 */
function sharedNodes(node: Node, nodes: Set<Node>): number {
  if (nodes.has(node)) return countNodes(node)
  let n = 0
  node.forEach((child) => (n += sharedNodes(child, nodes)))
  return n
}
