/**
 * A node of the concrete syntax tree.
 *
 * Offsets are UTF-16 code unit indices into the parsed source, `end` exclusive.
 * A node without children is a leaf; the leaves of a tree, in order, tile the
 * whole source with no gaps and no overlaps.
 */
export interface CstNode {
  /** micromark token type, or one of the synthetic types in {@link SyntheticType}. */
  type: string
  start: number
  end: number
  children: CstNode[]
}

/** Node types this package adds on top of micromark's token types. */
export const SyntheticType = {
  /** Root of every tree. */
  document: 'document',
  /** Source text micromark attributes to a parent token but to none of its children. */
  gap: 'gap',
  /** A leading U+FEFF, which micromark drops before tokenising. */
  byteOrderMark: 'byteOrderMark',
} as const

export interface CstDocument {
  source: string
  root: CstNode
}
