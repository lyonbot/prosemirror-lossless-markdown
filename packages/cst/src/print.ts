import type { CstDocument, CstNode } from './node.ts'

/** Reproduce the source text of a tree, or of one of its nodes, from its leaves. */
export function print(doc: CstDocument, node: CstNode = doc.root): string {
  if (node.children.length === 0) return doc.source.slice(node.start, node.end)
  let out = ''
  for (const child of node.children) out += print(doc, child)
  return out
}
