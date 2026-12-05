import type { Node } from 'prosemirror-model'

/** Document position just before the first occurrence of `needle` inside a text node. Example helper, not part of the library. */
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

/** Position of the first node of type `name`. Example helper, not part of the library. */
export function findNode(doc: Node, name: string): number {
  let found = -1
  doc.descendants((node, pos) => {
    if (found < 0 && node.type.name === name) found = pos
    return found < 0
  })
  if (found < 0) throw new Error(`no ${name} node`)
  return found
}
