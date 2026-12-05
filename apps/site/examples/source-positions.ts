// #region map
import { LineIndex } from '@lyonbot/markdown-cst'
import { createMarkdown } from '@lyonbot/prosemirror-lossless-markdown'
import { findText } from './find-text.ts'

export const md = createMarkdown()
export const source = '# Title\n\n> Quoted **bold** text\n'

const bound = md.fromMarkdown(source)
const map = md.createSourceMap(bound)

// Document position → source offset. "bold" sits inside `**…**` inside `> `.
const pos = findText(bound.doc, 'bold')
const offset = map.toOffset(pos, 1) // 20: the "b" after "> Quoted **"

// Source offset → document position (round-trips inside text).
map.fromOffset(offset) === pos // true

// Offsets ⇄ 1-based line / column, from the CST package.
const lines = new LineIndex(bound.source)
const where = lines.positionAt(offset) // { line: 3, column: 12 }
lines.offsetAt(where) === offset // true
// #endregion map

// #region bias
// Between "Quoted " and "bold" lie the `**` delimiters: the position there has two
// candidate offsets. Bias -1 (default) picks the end of the earlier text, 1 the start of the later.
const boundary = map.toOffset(pos, -1) // 18: before `**`
const afterSyntax = map.toOffset(pos, 1) // 20: after `**`
// #endregion bias

// #region caret
import { docRangeToSource, sourceRangeToDoc } from '@lyonbot/prosemirror-lossless-markdown/source-map'

// A caret maps with the default bias; a range maps tightly (start after, end before
// syntax at its edges). The playground draws each pane's caret in the other this way.
// Selecting "**bold**" in the source selects "bold" in the editor:
const at = source.indexOf('**bold**')
const selected = sourceRangeToDoc(map, { from: at, to: at + 8 }) // { from: pos, to: pos + 4 }
// …and back: the word maps to the four letters, not the asterisks.
const sourceSelection = docRangeToSource(map, selected) // { from: 20, to: 24 }
// #endregion caret

export { afterSyntax, boundary, bound, map, offset, pos, selected, sourceSelection, where }
