/**
 * `@lyonbot/prosemirror-lossless-markdown/editor`: ProseMirror editor integration
 * (constraints plugin, bound cache, mark-boundary caret, loading edited source).
 * The only entry besides `./annotations` that depends on prosemirror-view.
 */
export { type MarkdownConstraintsOptions, markdownConstraints, skipConstraintsMeta } from '../constraints.ts'
export { type BoundCache, type BoundCacheOptions, createBoundCache } from '../bound-cache.ts'
export { EMPTY_MARK_SPEC, MARK_BOUNDARY_SPEC, type MarkBoundaryOptions, type MarkBoundarySide, type MarkBoundaryState, markBoundary, markBoundaryArrow, markBoundaryDelete, markBoundaryKey } from '../mark-boundary.ts'
export { type SourceReload, replaceFromSource, sourceReloadMeta } from '../source-reload.ts'
