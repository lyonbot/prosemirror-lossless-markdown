import { commonmarkBlocks } from './blocks.ts'
import type { MarkdownExtension } from './extension.ts'
import { commonmarkInlines } from './inline.ts'
import { commonmarkPrinters } from './print-block.ts'
import { commonmarkMarks, commonmarkNodes } from './schema.ts'
import { columnAt } from './syntax.ts'

/**
 * CommonMark as an extension: every other extension builds on it, and
 * `createMarkdown` always applies it first.
 */
export const commonmark: MarkdownExtension = {
  name: 'commonmark',
  nodes: commonmarkNodes,
  marks: commonmarkMarks,
  blocks: commonmarkBlocks,
  inlines: commonmarkInlines,
  printers: commonmarkPrinters,
  patching: {
    doc: { container: { prefix: (_node, _src, _source, outer) => outer, leadingBlankLines: Number.POSITIVE_INFINITY } },
    blockquote: { container: { prefix: (_node, _src, _source, outer) => `${outer}> `, leadingBlankLines: Number.POSITIVE_INFINITY } },
    bullet_list: { container: { prefix: (_node, _src, _source, outer) => outer, tight: (node) => node.attrs.tight !== false } },
    ordered_list: { container: { prefix: (_node, _src, _source, outer) => outer, tight: (node) => node.attrs.tight !== false } },
    list_item: {
      container: {
        /**
         * Item indentation: the column of its content on the marker line relative to the outer prefix, at least the
         * marker width plus one. The content column is that of the first character after the marker's whitespace, or
         * of `contentFrom` if earlier (extension syntax such as a task checkbox may come before `contentFrom`).
         */
        prefix(_node, src, source, outer) {
          const found = /^(?:\d{1,9}[.)]|[-+*])/.exec(source.slice(src.from, src.from + 10))?.[0]
          const marker = found ?? '-'
          let at = found ? src.from + found.length : src.contentFrom
          while (at < src.contentFrom && (source[at] === ' ' || source[at] === '\t')) at++
          const rest = source[at]
          const empty = at === src.to || rest === undefined || rest === '\n' || rest === '\r'
          const width = empty ? marker.length + 1 : Math.max(marker.length + 1, columnAt(source, at) - outer.length)
          return outer + ' '.repeat(width)
        },
        tight: (_node, outerTight) => outerTight,
        leadingBlankLines: 1,
      },
    },
  },
}
