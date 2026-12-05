import { parse as createParser, postprocess, preprocess } from 'micromark'
import type { Event, Extension } from 'micromark-util-types'
import { type CstDocument, type CstNode, SyntheticType } from './node.ts'

export interface ParseOptions {
  /** micromark syntax extensions (GFM, frontmatter, …). CommonMark only when omitted. */
  extensions?: Extension[]
}

/** Parse Markdown into a lossless concrete syntax tree. */
export function parse(source: string, options: ParseOptions = {}): CstDocument {
  return fromEvents(source, tokenize(source, options))
}

/**
 * The complete micromark event list for `source` (preprocessed, tokenized,
 * postprocessed): what {@link parse} builds its tree from.
 */
export function tokenize(source: string, options: ParseOptions = {}): Event[] {
  return postprocess(
    createParser({ extensions: options.extensions ?? [] })
      .document()
      .write(preprocess()(source, undefined, true)),
  )
}

/**
 * Build the tree from `events`, the result of {@link tokenize} for the same
 * `source`. Reads token types and offsets only and leaves `events` untouched,
 * so the same list can be handed afterwards to a consumer that rewrites it in
 * place (the mdast compiler does), saving a second tokenization.
 */
export function fromEvents(source: string, events: readonly Event[]): CstDocument {
  const root: CstNode = { type: SyntheticType.document, start: 0, end: source.length, children: [] }
  const stack: CstNode[] = [root]

  for (const [kind, token] of events) {
    if (kind === 'enter') {
      const node: CstNode = { type: token.type, start: token.start.offset, end: token.end.offset, children: [] }
      stack[stack.length - 1]!.children.push(node)
      stack.push(node)
    } else {
      stack.pop()
    }
  }

  tile(root)
  const first = root.children[0]
  if (first?.type === SyntheticType.gap && source.charCodeAt(0) === 0xfeff) first.type = SyntheticType.byteOrderMark

  return { source, root }
}

/**
 * Make the children of `node` partition its range exactly, recursively.
 *
 * micromark's token ranges are almost a partition already. The exceptions:
 * - a line ending inside a container reports an end that also covers the
 *   container prefix tokens following it;
 * - a setext heading reports the start of the paragraph it was converted
 *   from, even when definitions were split off the front of that paragraph;
 * - some text belongs to a token without being covered by any child token.
 * Overlaps are resolved in favour of the sibling that comes first in source
 * order for starts, and of the following sibling for ends; uncovered text
 * becomes a `gap` leaf.
 */
function tile(node: CstNode): void {
  const original = node.children
  if (original.length === 0) return

  const tiled: CstNode[] = []
  let cursor = node.start
  for (let i = 0; i < original.length; i++) {
    const child = original[i]!
    const next = original[i + 1]
    child.start = Math.max(child.start, cursor)
    child.end = Math.min(child.end, node.end)
    if (next && next.start > child.start && next.start < child.end) child.end = next.start
    if (child.end <= child.start) continue
    if (child.start > cursor) tiled.push({ type: SyntheticType.gap, start: cursor, end: child.start, children: [] })
    tile(child)
    tiled.push(child)
    cursor = child.end
  }
  if (cursor < node.end) tiled.push({ type: SyntheticType.gap, start: cursor, end: node.end, children: [] })
  node.children = tiled
}
