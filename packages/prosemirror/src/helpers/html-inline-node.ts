import type { Html } from 'mdast'
import type { NodeSpec } from 'prosemirror-model'
import { rangeOf } from '../context.ts'
import type { InlineConverter, MarkdownExtension, MdastExtension } from '../index.ts'
import { pushSegment } from '../segments.ts'
import { ELEMENT, type HtmlInlineElement, mergePairsTransform, tagList, tagOf } from './html-inline-pairs.ts'

/** Options of {@link htmlInlineNode}. */
export interface HtmlInlineNodeOptions {
  /** Node type name, e.g. `mention`. */
  name: string
  /** Tag name(s) of the element, matched case-insensitively. */
  tag: string | readonly string[]
  /** Spec fields merged over the default (e.g. `toDOM`, `parseDOM`). */
  spec?: Partial<NodeSpec>
}

/**
 * Inline HTML elements `<tag …/>` and `<tag …>…</tag>` become an inline atom
 * of type `name` with one attr, `html`: the element's raw source as written,
 * the single source of truth. Printing an edited node writes `html` back;
 * untouched, the source stays byte-identical. Use {@link htmlTagAttributes} to
 * read the opening tag's attributes. Built on the extension API plus two
 * conversion internals of this package (`rangeOf`, `pushSegment`).
 *
 * Markdown parses a paired element as separate open tag, content and close
 * tag nodes; an mdast transform merges them when they are siblings (same
 * mark nesting) and lie on one source line, so no container prefix can fall
 * inside. Anything else (an unmatched or mismatched tag, an element spanning
 * lines or crossing a mark boundary, an open tag without `/>` and no close)
 * stays raw `html_inline` atoms. An HTML block starting with the tag is not
 * inline: see {@link htmlBlockNode}; for an element whose content stays
 * editable text, see {@link htmlInlineMark}.
 */
export function htmlInlineNode(options: HtmlInlineNodeOptions): MarkdownExtension {
  const { name } = options
  const tags = tagList(options.tag)

  const emit: InlineConverter = (node, ctx, state, marks) => {
    const { from, to } = rangeOf(node)
    state.nodes.push(ctx.schema.nodes[name]!.create({ html: ctx.source.slice(from, to) }, null, marks))
    pushSegment(state, to, { kind: 'atom' })
    return true
  }

  const mdast: MdastExtension = { transforms: [mergePairsTransform({ tags, name, keepChildren: false, sameLine: true, allowEmpty: true })] }

  return {
    name: `htmlInlineNode:${name}`,
    nodes: {
      [name]: {
        group: 'inline',
        inline: true,
        atom: true,
        selectable: true,
        attrs: { html: { default: `<${tags[0] ?? 'span'}></${tags[0] ?? 'span'}>` } },
        toDOM: (node) => ['span', { 'data-html-node': name, 'data-html': node.attrs.html as string }, node.attrs.html as string],
        parseDOM: [{ tag: `span[data-html-node="${name}"]`, getAttrs: (dom) => ({ html: (dom as HTMLElement).getAttribute('data-html') ?? '' }) }],
        ...options.spec,
      },
    },
    mdast: [mdast],
    inlines: {
      html(node, ctx, state, marks) {
        const t = tagOf((node as Html).value)
        return t?.kind === 'self' && tags.includes(t.tag) && emit(node, ctx, state, marks)
      },
      [ELEMENT]: (node, ctx, state, marks) => (node as unknown as HtmlInlineElement).name === name && emit(node, ctx, state, marks),
    },
    printers: { inlines: { [name]: (node) => String(node.attrs.html) } },
  }
}
