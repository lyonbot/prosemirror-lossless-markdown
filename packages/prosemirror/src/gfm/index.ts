import type { MarkdownExtension } from '../extension.ts'
import { gfmAutolinkLiteral } from './autolink-literal.ts'
import { gfmFootnote } from './footnote.ts'
import { gfmStrikethrough } from './strikethrough.ts'
import { gfmTable } from './table.ts'
import { gfmTaskListItem } from './task-list-item.ts'

export { htmlBreaks } from './html-break.ts'
export { gfmAutolinkLiteral, gfmFootnote, gfmStrikethrough, gfmTable, gfmTaskListItem }

/** GitHub Flavored Markdown: tables (with `<br>` line breaks), task list items, strikethrough, autolink literals, footnotes. */
export function gfm(): MarkdownExtension[] {
  return [...gfmTable(), gfmTaskListItem(), gfmStrikethrough(), gfmAutolinkLiteral(), gfmFootnote()]
}
