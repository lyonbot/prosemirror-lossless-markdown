/**
 * Plain-data description of where every part of a ProseMirror document came
 * from in its Markdown source. All offsets are UTF-16 code unit indices into
 * `Bound.source`; ranges are half-open `[from, to)`.
 *
 * ```mermaid
 * flowchart TD
 *   B[BlockSource] -->|children, one per doc child| B
 *   B -->|textblocks only| I[InlineMap]
 *   I --> S["segments: tile contentFrom..contentTo"]
 *   I --> M["marks: one MarkSpan per mark occurrence"]
 * ```
 *
 * Everything here is recomputed by `fromMarkdown` for any source, so a
 * serialiser can rebind a saved document by reparsing it.
 */

/** A half-open source range. */
export interface SourceRange {
  from: number
  to: number
}

/**
 * Source of one block node. `tree.children[i]` describes `doc.child(i)`,
 * recursively, for every block node (including atoms and placeholders).
 *
 * Invariants:
 * - `from <= contentFrom <= contentTo <= to`.
 * - Children are ordered, do not overlap, and lie within
 *   `[contentFrom, contentTo]`.
 * - `[from, to)` includes the block's own markers (`# `, fences, the list
 *   marker, `> ` on the first line) and container prefixes of its later lines,
 *   and excludes trivia between it and its siblings (blank lines, the line
 *   ending after its last line).
 */
export interface BlockSource extends SourceRange {
  /**
   * Where the content sits: for textblocks, the range tiled by
   * `inline.segments`; for containers, from after the opening marker to `to`;
   * for atoms, equal to `[from, to)`. A placeholder paragraph (emitted where the
   * source has no block but the schema needs one) has all four offsets equal.
   */
  contentFrom: number
  contentTo: number
  children: BlockSource[]
  /** Present exactly for textblocks. */
  inline: InlineMap | null
}

/** Source map of a textblock's inline content. */
export interface InlineMap {
  /**
   * Contiguous, in source order: `segments[0].from === contentFrom`,
   * `segments[i].to === segments[i + 1].from`, last `.to === contentTo`.
   * `pos` (an offset into the textblock's content, 0 at its start) is
   * non-decreasing, `segments[i].pos + segments[i].size === segments[i + 1].pos`,
   * and the sizes sum to the textblock's `content.size`. Empty when the
   * textblock is empty.
   */
  segments: InlineSegment[]
  /** One entry per contiguous run of a mark, in order of the opening delimiter. */
  marks: MarkSpan[]
}

/** Fields shared by every segment. `size` is the number of document positions it produces. */
interface SegmentBase extends SourceRange {
  pos: number
  size: number
}

/**
 * - `literal`: source characters copied 1:1 into a text node; `size === to - from`.
 * - `unit`: an indivisible piece of source producing `text` (`size === text.length`)
 *   in a text node. See {@link UnitKind}.
 * - `break`: a `soft_break` or `hard_break` node (`size` 1). Covers stripped
 *   trailing whitespace before the line ending, the hard-break marker, the line
 *   ending, and the next line's container prefix and indentation.
 * - `atom`: any other inline leaf node (`image`, `html_inline`, an extension's
 *   atoms, a `hard_break` written as HTML `<br>`, which has no line ending), `size` 1.
 * - `delimiter`: mark syntax producing nothing (`size` 0), referenced by a {@link MarkSpan}.
 * - `trivia`: other source producing nothing (`size` 0): stripped whitespace,
 *   code span padding, constructs with no representable content (`[](u)`).
 */
export type InlineSegment =
  | (SegmentBase & { kind: 'literal' })
  | (SegmentBase & { kind: 'unit'; unit: UnitKind; text: string })
  | (SegmentBase & { kind: 'break' | 'atom' | 'delimiter' | 'trivia' })

/**
 * - `escape`: `\*` → `*`.
 * - `charref`: `&copy;`, `&#35;`, `&#x1F600;` → decoded character(s).
 * - `lineEnding`: a line ending plus the next line's prefix, inside code
 *   (→ `\n`) or a code span (→ ` `).
 * - `tab`: a tab of which indentation consumed only part; the rest becomes spaces.
 * - `opaque`: fallback when source and decoded text could not be aligned;
 *   always reported in `Bound.diagnostics`.
 */
export type UnitKind = 'escape' | 'charref' | 'lineEnding' | 'tab' | 'opaque'

/**
 * One run of a mark. `[posFrom, posTo)` is the covered content (relative to
 * the textblock start, as `pos`); `open` / `close` are the delimiter source:
 * emphasis sequences, code span fences, `[` and `](dest "title")` / `][label]` /
 * `]` of links, `<` and `>` of autolinks. A mark written without delimiters
 * (a GFM literal autolink) has empty `open` / `close` ranges at its edges;
 * literal segments never span such an edge.
 */
export interface MarkSpan {
  /** Mark type name. */
  mark: string
  posFrom: number
  posTo: number
  open: SourceRange
  close: SourceRange
}

/** Something `fromMarkdown` could only convert approximately. */
export type Diagnostic =
  | (SourceRange & { kind: 'unknownNode'; nodeType: string })
  | (SourceRange & { kind: 'opaqueText' })
