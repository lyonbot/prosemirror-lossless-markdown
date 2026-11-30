import type { CstDocument, CstNode } from './node.ts'
import { leaves } from './traverse.ts'

/** Reproduce the source text of a tree, or of one of its nodes, from its leaves. */
export function print(doc: CstDocument, node: CstNode = doc.root): string {
  let out = ''
  for (const leaf of leaves(node)) out += doc.source.slice(leaf.start, leaf.end)
  return out
}
