import type { Node } from 'prosemirror-model'

/** Document position just before the first occurrence of `needle` inside a text node. */
export function findText(doc: Node, needle: string): number {
  let found = -1
  doc.descendants((node, pos) => {
    if (found >= 0) return false
    const i = node.isText ? node.text!.indexOf(needle) : -1
    if (i >= 0) found = pos + i
    return true
  })
  if (found < 0) throw new Error(`"${needle}" not found`)
  return found
}
