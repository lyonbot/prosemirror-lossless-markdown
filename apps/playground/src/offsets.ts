import { LineIndex } from '@lyonbot/markdown-cst'
import type { EditorState } from '@codemirror/state'

/**
 * Converts between CodeMirror document offsets and source string offsets.
 * They differ when the source has multi-character line terminators (CRLF):
 * CodeMirror counts each break as one character. Both sides must split lines
 * identically, which `source-pane.ts` guarantees by configuring the line separator.
 */
export class OffsetConverter {
  readonly lines: LineIndex

  constructor(readonly source: string) {
    this.lines = new LineIndex(source)
  }

  /** Source offset of a CodeMirror offset in `state` (whose text must equal `source`). */
  fromEditor(state: EditorState, offset: number): number {
    const line = state.doc.lineAt(offset)
    return this.lines.offsetAt({ line: line.number, column: offset - line.from + 1 })
  }

  /** CodeMirror offset of a source offset. */
  toEditor(state: EditorState, offset: number): number {
    const { line, column } = this.lines.positionAt(offset)
    const l = state.doc.line(Math.min(line, state.doc.lines))
    return Math.min(l.from + column - 1, l.to)
  }
}

let memo: OffsetConverter | null = null

/** Converter for `source`, memoised on the last string. */
export function converterFor(source: string): OffsetConverter {
  if (memo?.source !== source) memo = new OffsetConverter(source)
  return memo
}
