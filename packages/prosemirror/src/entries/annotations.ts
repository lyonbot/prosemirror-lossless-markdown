/**
 * `@lyonbot/prosemirror-lossless-markdown/annotations`: ranges (comments, lint
 * results, review marks) anchored to the document and its Markdown source through
 * edits on either side, and saved as source offsets.
 */
export {
  type Anchor,
  type AnchorsOptions,
  type AnchorsState,
  addAnchor,
  anchorsKey,
  anchorsPlugin,
  getAnchors,
  removeAnchor,
  selectAnchor,
  setAnchors,
  updateAnchor,
} from '../annotations/anchors.ts'
export { type RestoreStatus, type RestoredAnchor, type StoredAnchor, restoreAnchors, serializeAnchors } from '../annotations/persist.ts'
