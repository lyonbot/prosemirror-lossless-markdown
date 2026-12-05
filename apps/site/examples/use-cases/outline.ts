import { LineIndex } from '@lyonbot/markdown-cst'
import type { Bound } from '@lyonbot/prosemirror-lossless-markdown'
import type { BlockSource } from '@lyonbot/prosemirror-lossless-markdown/source-map'
import type { Node } from 'prosemirror-model'
import { type EditorState, TextSelection, type Transaction } from 'prosemirror-state'

// #region outline
/** A heading of the document, located in both coordinate systems. */
export interface Heading {
  level: number
  text: string
  /** Document position before the heading node; its text spans `pos + 1` to `pos + 1 + text length`. */
  pos: number
  /** Source range of the whole heading, markers and setext underline included. */
  from: number
  to: number
  /** 1-based source lines; a setext heading spans two. */
  line: number
  endLine: number
}

/**
 * Every heading of a bound document, nested ones (in lists, quotes) included.
 * `bound.tree` mirrors the document: child `i` of a node has source `children[i]`,
 * so the walk reads each block's source range without any search.
 */
export function outline(bound: Bound): Heading[] {
  const lines = new LineIndex(bound.source)
  const out: Heading[] = []
  const walk = (node: Node, src: BlockSource, start: number) => {
    let pos = start
    node.forEach((child, _offset, i) => {
      const c = src.children[i]!
      if (child.type.name === 'heading') {
        out.push({
          level: child.attrs.level as number,
          text: child.textContent,
          pos,
          from: c.from,
          to: c.to,
          line: lines.positionAt(c.from).line,
          // `to` is exclusive: a heading ending at a newline ends on the line before.
          endLine: lines.positionAt(Math.max(c.from, c.to - 1)).line,
        })
      } else if (!child.isTextblock && !child.isLeaf) {
        walk(child, c, pos + 1)
      }
      pos += child.nodeSize
    })
  }
  walk(bound.doc, bound.tree, 0)
  return out
}

/** The heading whose section contains document position `pos`, or `null` before the first heading. */
export function headingAt(headings: readonly Heading[], pos: number): Heading | null {
  let found: Heading | null = null
  for (const h of headings) if (h.pos <= pos) found = h
  return found
}

/** Put the caret at the end of a heading's text and scroll it into view. */
export function jumpTo(state: EditorState, heading: Heading): Transaction {
  const end = heading.pos + 1 + state.doc.nodeAt(heading.pos)!.content.size
  return state.tr.setSelection(TextSelection.create(state.doc, end)).scrollIntoView()
}
// #endregion outline
