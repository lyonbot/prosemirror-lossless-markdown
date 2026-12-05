/** Name of the node spec field marking a node type as the empty form of a mark (its value: the mark name); see `markBoundary`. */
export const EMPTY_MARK_SPEC = 'emptyMark'

/**
 * Name of the mark spec field opting a mark type into `markBoundary`'s
 * default (value `true`). `htmlInlineMark`, and so every component and
 * custom-element mark, sets it; links do not.
 */
export const MARK_BOUNDARY_SPEC = 'markBoundary'
