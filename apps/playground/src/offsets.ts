import type { ChangeSet, EditorState } from '@codemirror/state'
import type { Edit } from '@lyonbot/prosemirror-lossless-markdown'

/** A 1-based line and column in the source string (UTF-16 units). */
export interface SourcePosition {
  line: number
  column: number
}

/**
 * Exact mapping between CodeMirror document offsets and source string offsets.
 *
 * CodeMirror counts every line break (`\n`, `\r\n`, lone `\r`) as one character;
 * the source string counts each terminator at its real length. The pane keeps
 * the terminator of every line (`terminators`, last entry `''`), so any mix of
 * endings maps exactly. An offset between the `\r` and `\n` of a CRLF clamps to
 * the end of its line.
 */
export class OffsetTable {
  /** Source offset of the start of each line. */
  readonly #starts: number[] = []

  constructor(
    readonly state: EditorState,
    readonly terminators: readonly string[],
  ) {
    let at = 0
    for (let i = 0; i < state.doc.lines; i++) {
      this.#starts.push(at)
      at += state.doc.line(i + 1).length + (terminators[i]?.length ?? 0)
    }
  }

  /** Source offset of a CodeMirror offset. */
  fromEditor(offset: number): number {
    const line = this.state.doc.lineAt(offset)
    return this.#starts[line.number - 1]! + (offset - line.from)
  }

  /** CodeMirror offset of a source offset (clamped into the document). */
  toEditor(offset: number): number {
    const line = this.#lineOf(offset)
    return line.from + Math.min(Math.max(offset - this.#starts[line.number - 1]!, 0), line.length)
  }

  /** Line and column of a source offset. */
  positionAt(offset: number): SourcePosition {
    const line = this.#lineOf(offset)
    return { line: line.number, column: Math.min(Math.max(offset - this.#starts[line.number - 1]!, 0), line.length) + 1 }
  }

  #lineOf(offset: number) {
    let lo = 0
    let hi = this.#starts.length - 1
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1
      if (this.#starts[mid]! <= offset) lo = mid
      else hi = mid - 1
    }
    return this.state.doc.line(lo + 1)
  }
}

/** Splits `text` at every line terminator the way CodeMirror does (`\r\n`, `\r`, `\n`). */
export function splitLines(text: string): { lines: string[]; terminators: string[] } {
  const lines: string[] = []
  const terminators: string[] = []
  const re = /\r\n|\r|\n/g
  let last = 0
  for (let m = re.exec(text); m; m = re.exec(text)) {
    lines.push(text.slice(last, m.index))
    terminators.push(m[0])
    last = m.index + m[0].length
  }
  lines.push(text.slice(last))
  terminators.push('')
  return { lines, terminators }
}

/**
 * CodeMirror `changes` (from the state `before` maps to the state `after` maps) as
 * {@link Edit}s in source offsets: offsets into the old source, text taken from
 * `afterSource` so inserted line breaks keep their real terminators.
 */
export function changesToEdits(changes: ChangeSet, before: OffsetTable, after: OffsetTable, afterSource: string): Edit[] {
  const edits: Edit[] = []
  changes.iterChanges((fromA, toA, fromB, toB) => {
    edits.push({ from: before.fromEditor(fromA), to: before.fromEditor(toA), text: afterSource.slice(after.fromEditor(fromB), after.fromEditor(toB)) })
  })
  return edits
}
