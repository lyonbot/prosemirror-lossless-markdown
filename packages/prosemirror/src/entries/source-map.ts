/**
 * `@lyonbot/prosemirror-lossless-markdown/source-map`: document positions ⇄ source
 * offsets, the source tree behind them, and offsets mapped through text edits.
 */
export { type Bias, type SourceMap, createSourceMap } from '../source-map.ts'
export type { BlockSource, InlineMap, InlineSegment, MarkSpan, SourceRange, UnitKind } from '../source-tree.ts'
export { type DocRange, type SourceLocation, docRangeToSource, sourceLocator, sourceRangeToDoc } from '../source-range.ts'
export { type Inclusive, type MappedRange, applyEdits, diffText, mapOffset, mapSourceRange } from '../source-edits.ts'
