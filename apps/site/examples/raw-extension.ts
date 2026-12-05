import type { Html } from 'mdast'
// #region extension
import { type BlockConverter, type BlockPrinter, type MarkdownExtension, createMarkdown } from '@lyonbot/prosemirror-lossless-markdown'

const TOC = /^<!--\s*toc\s*-->$/i

/** `<!-- toc -->` on its own becomes a `toc` atom block; the host renders a table of contents there. */
export function tocMarker(): MarkdownExtension {
  // mdast `html` nodes → `toc`. Returning undefined declines: the next converter for
  // `html` is asked (other extensions, then CommonMark's raw `html_block`).
  const convert: BlockConverter = (node, ctx) => {
    if (!TOC.test((node as Html).value) || !node.position) return undefined
    const from = node.position.start.offset!
    const to = node.position.end.offset!
    return [
      {
        node: ctx.schema.nodes.toc!.create(),
        // Where the node came from: an atom has no content or children of its own.
        source: { from, to, contentFrom: from, contentTo: to, children: [], inline: null },
      },
    ]
  }

  // Only called for a new or changed node; untouched nodes keep their bytes.
  const print: BlockPrinter = () => ['<!-- toc -->']

  return {
    name: 'tocMarker',
    nodes: {
      toc: { group: 'block', atom: true, selectable: true, toDOM: () => ['nav', { class: 'toc' }] },
    },
    blocks: { html: convert },
    printers: { blocks: { toc: print } },
  }
}

export const md = createMarkdown({ extensions: [tocMarker()] })
// #endregion extension

// #region use
export const source = '# Guide\n\n<!--   TOC   -->\n\n## Install\n'
const bound = md.fromMarkdown(source)
bound.doc.child(1).type.name // 'toc'

// Untouched: the odd spelling survives.
const kept = md.toMarkdown(md.schema.nodeFromJSON(bound.doc.toJSON()), bound)
kept.markdown === source // true

// A new node is printed by the printer and verified by re-parsing.
const { schema } = md
const fresh = md.toMarkdown(schema.node('doc', null, [schema.node('toc'), schema.node('paragraph', null, [schema.text('Hi')])]))
fresh.markdown // '<!-- toc -->\n\nHi\n'
fresh.faithful // true
// #endregion use

export { bound, fresh, kept }
