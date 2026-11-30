import type { CstNode } from './node.ts'

export interface Visitor {
  /** Called before a node's children. Returning `false` skips the children; `leave` is still called. */
  enter?(node: CstNode, parent: CstNode | undefined): void | false
  /** Called after a node's children (or immediately after `enter` when skipped). */
  leave?(node: CstNode, parent: CstNode | undefined): void
}

/** Depth-first walk of `node` and its descendants, in source order. */
export function walk(node: CstNode, visitor: Visitor, parent?: CstNode): void {
  if (visitor.enter?.(node, parent) !== false) {
    for (const child of node.children) walk(child, visitor, node)
  }
  visitor.leave?.(node, parent)
}

/** The childless nodes under `node` (or `node` itself, if it is one), in source order. */
export function* leaves(node: CstNode): Generator<CstNode, void, undefined> {
  if (node.children.length === 0) yield node
  else for (const child of node.children) yield* leaves(child)
}

/**
 * Path from `root` down to the deepest node containing `offset`; empty when
 * `offset` is outside `[root.start, root.end]`.
 *
 * Node ranges are half-open, so an offset on the boundary of two siblings is
 * ambiguous. `bias` resolves it at every level: `1` (default) picks the node
 * that starts at the offset (`start <= offset < end`), `-1` the node that ends
 * there (`start < offset <= end`). Where no child qualifies — e.g. the offset
 * is the end of the root under bias `1` — the path stops at the parent.
 */
export function nodeAt(root: CstNode, offset: number, bias: -1 | 1 = 1): CstNode[] {
  if (offset < root.start || offset > root.end) return []
  const path = [root]
  let node = root
  for (;;) {
    const next = node.children.find((c) => (bias === 1 ? c.start <= offset && offset < c.end : c.start < offset && offset <= c.end))
    if (!next) return path
    path.push(next)
    node = next
  }
}
