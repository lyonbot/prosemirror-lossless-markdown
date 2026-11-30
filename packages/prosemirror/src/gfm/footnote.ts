import type { FootnoteDefinition, FootnoteReference } from 'mdast'
import { gfmFootnoteFromMarkdown } from 'mdast-util-gfm-footnote'
import { gfmFootnote as syntax } from 'micromark-extension-gfm-footnote'
import type { Node } from 'prosemirror-model'
import { container, convertContainerContent } from '../blocks.ts'
import { rangeOf } from '../context.ts'
import type { MarkdownExtension } from '../extension.ts'
import { childrenOf, prefixLines, printSequence } from '../print-block.ts'
import { pushSegment } from '../segments.ts'
import { normalizeLabel } from '../syntax.ts'

/** The label to write: the hint when it still names the identifier, else the identifier. */
function labelOf(node: Node): string {
  const id = String(node.attrs.identifier ?? '')
  const hint = node.attrs.label
  return typeof hint === 'string' && hint !== '' && normalizeLabel(hint) === normalizeLabel(id) && !/[\s\]]/.test(hint) ? hint : id
}

const footnoteAttrs = { identifier: {}, label: { default: null } }

/**
 * GFM footnotes. `footnote_reference` is an inline atom (`[^label]`);
 * `footnote_definition` a block container (`block+`) whose continuation lines
 * are indented four spaces. `identifier` (normalised label) is semantic,
 * `label` (as written) a hint.
 */
export function gfmFootnote(): MarkdownExtension {
  return {
    name: 'gfmFootnote',
    nodes: {
      footnote_reference: {
        group: 'inline',
        inline: true,
        atom: true,
        attrs: footnoteAttrs,
        styleAttrs: ['label'],
        parseDOM: [{ tag: 'sup[data-footnote]', getAttrs: (dom) => ({ identifier: (dom as HTMLElement).getAttribute('data-footnote') }) }],
        toDOM: (node) => ['sup', { 'data-footnote': node.attrs.identifier as string }, labelOf(node)],
      },
      footnote_definition: {
        group: 'block',
        content: 'block+',
        defining: true,
        attrs: footnoteAttrs,
        styleAttrs: ['label'],
        parseDOM: [{ tag: 'section[data-footnote-definition]', getAttrs: (dom) => ({ identifier: (dom as HTMLElement).getAttribute('data-footnote-definition') }) }],
        toDOM: (node) => ['section', { 'data-footnote-definition': node.attrs.identifier as string }, 0],
      },
    },
    micromark: [syntax()],
    mdast: [gfmFootnoteFromMarkdown()],
    blocks: {
      footnoteDefinition(node, ctx) {
        const def = node as FootnoteDefinition
        const r = rangeOf(node)
        const label = ctx.findCst('gfmFootnoteDefinitionLabel', r.from, r.to)
        if (!label) return undefined
        let contentFrom = label.end + 1
        while (contentFrom < r.to && (ctx.source[contentFrom] === ' ' || ctx.source[contentFrom] === '\t')) contentFrom++
        const first = def.children[0]
        if (first) contentFrom = Math.min(contentFrom, rangeOf(first).from)
        const children = convertContainerContent(def.children, ctx, contentFrom)
        const created = ctx.schema.nodes.footnote_definition!.create({ identifier: def.identifier, label: def.label ?? null }, children.map((c) => c.node))
        return [container(ctx, created, r, contentFrom, children)]
      },
    },
    inlines: {
      footnoteReference(node, ctx, state, marks) {
        const ref = node as FootnoteReference
        state.nodes.push(ctx.schema.nodes.footnote_reference!.create({ identifier: ref.identifier, label: ref.label ?? null }, null, marks))
        pushSegment(state, rangeOf(node).to, { kind: 'atom' })
        return true
      },
    },
    printers: {
      blocks: {
        footnote_definition(node, ctx) {
          const seq = printSequence(node, childrenOf(node), ctx, false)
          const head = `[^${labelOf(node)}]:`
          if (seq.first === null) return [head]
          return prefixLines([...seq.lines, ...Array<string>(seq.trailing).fill('')], `${head} `, '    ')
        },
      },
      inlines: { footnote_reference: (node) => `[^${labelOf(node)}]` },
    },
    patching: {
      footnote_definition: { container: { prefix: (_node, _src, _source, outer) => `${outer}    ` } },
    },
    textEscapes: [
      // `[^` could start a footnote call.
      (text) => [...text.matchAll(/\[\^/g)].map((m) => m.index),
    ],
  }
}
