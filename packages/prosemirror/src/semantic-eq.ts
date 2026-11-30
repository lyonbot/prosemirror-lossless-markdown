import type { Attrs, Mark, MarkType, Node, NodeType } from 'prosemirror-model'
import { styleAttrs } from './schema.ts'

/**
 * Whether two documents mean the same Markdown, regardless of how it is written.
 *
 * Rules:
 * - Node types, text, and mark sets must match; attrs are compared except the
 *   style hints listed by {@link styleAttrs}. Types that declare no hints —
 *   including types this package has never heard of — compare every attr.
 * - Empty paragraphs (no content) are treated as absent wherever they occur.
 *   Markdown cannot express an empty paragraph, so the parser only emits one
 *   as a placeholder where the schema requires a block (an empty list item,
 *   blockquote or document); an editor may create them freely. Ignoring them
 *   makes `semanticEq(doc, fromMarkdown(toMarkdown(doc)).doc)` attainable.
 * - Nothing else is normalised: other content Markdown cannot express (e.g. a
 *   paragraph starting with a soft break) makes documents unequal.
 */
export function semanticEq(a: Node, b: Node): boolean {
  if (a.type !== b.type) return false
  if (!attrsEq(a.type, a.attrs, b.attrs)) return false
  if (!marksEq(a.marks, b.marks)) return false
  if (a.isText) return a.text === b.text
  const ac = significantChildren(a)
  const bc = significantChildren(b)
  return ac.length === bc.length && ac.every((child, i) => semanticEq(child, bc[i]!))
}

function significantChildren(node: Node): Node[] {
  const out: Node[] = []
  node.forEach((child) => {
    if (!(child.type.name === 'paragraph' && child.childCount === 0)) out.push(child)
  })
  return out
}

function marksEq(a: readonly Mark[], b: readonly Mark[]): boolean {
  return a.length === b.length && a.every((m, i) => markEq(m, b[i]!))
}

/** Whether two marks mean the same, ignoring style hints (as {@link semanticEq} compares marks). */
export function markEq(a: Mark, b: Mark): boolean {
  return a.type === b.type && attrsEq(a.type, a.attrs, b.attrs)
}

function attrsEq(type: NodeType | MarkType, a: Attrs, b: Attrs): boolean {
  const hints = styleAttrs(type)
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (hints.includes(key)) continue
    if (!valueEq(a[key], b[key])) return false
  }
  return true
}

function valueEq(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false
  return JSON.stringify(a) === JSON.stringify(b)
}
