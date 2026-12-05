import type { Html } from 'mdast'
import type { NodeSpec } from 'prosemirror-model'
import { RUN_LAST } from '../config.ts'
import { rangeOf } from '../context.ts'
import type { InlineConverter, MarkdownExtension, MdastExtension } from '../index.ts'
import { pushSegment } from '../segments.ts'
import type { HtmlHelperRole } from './html-block-node.ts'
import { HTML_ELEMENT_SPEC, type HtmlElementSpec, claimedInSchema } from './html-element.ts'
import { ELEMENT, type HtmlInlineElement, mergePairsTransform, tagOf } from './html-inline-pairs.ts'
import { htmlTagAttributes } from './tag-attributes.ts'
import { type TagMatch, isCustomElementName, tagMatcher, tagTemplate } from './tag-match.ts'

/** Options of {@link htmlInlineNode}. */
export interface HtmlInlineNodeOptions {
  /** Node type name, e.g. `mention`. */
  name: string
  /** Elements to claim: a selector such as `'x-mention'` or `'span.mention'`, a list, or a predicate over the opening tag. */
  match: TagMatch
  /** Spec fields merged over the default (e.g. `toDOM`, `parseDOM`). */
  spec?: Partial<NodeSpec>
}

/**
 * Inline HTML elements `<tag …/>` and `<tag …>…</tag>` whose opening tag
 * `match`es become an inline atom of type `name` with one attr, `html`: the
 * element's raw source as written, the single source of truth. Printing an
 * edited node writes `html` back; untouched, the source stays byte-identical.
 * Use {@link htmlTagAttributes} to read the opening tag's attributes. Built
 * on the extension API plus two conversion internals of this package
 * (`rangeOf`, `pushSegment`).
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
  return buildHtmlInlineNode(options)
}

/** `paired: false` (the fallback's atom): only self-closing tags. */
export function buildHtmlInlineNode(options: HtmlInlineNodeOptions, internal: HtmlHelperRole & { paired?: boolean } = {}): MarkdownExtension {
  const { name } = options
  const generic = internal.role === 'generic'
  const paired = internal.paired !== false
  const matches = tagMatcher(options.match)
  const { tag: fallback, open } = tagTemplate(options.match, 'span')

  const emit: InlineConverter = (node, ctx, state, marks) => {
    const { from, to } = rangeOf(node)
    state.nodes.push(ctx.schema.nodes[name]!.create({ html: ctx.source.slice(from, to) }, null, marks))
    pushSegment(state, to, { kind: 'atom' })
    return true
  }

  const mdast: MdastExtension = { transforms: [mergePairsTransform({ matches, name, keepChildren: false, sameLine: true, allowEmpty: true, role: internal.role })] }
  if (generic) (mdast as { [RUN_LAST]?: boolean })[RUN_LAST] = true
  const element: HtmlElementSpec = { kind: 'atom', source: 'html', matches, ...(internal.attrs ? { attrs: internal.attrs } : {}), ...(generic ? { generic } : {}) }

  return {
    name: `htmlInlineNode:${name}`,
    nodes: {
      [name]: {
        group: 'inline',
        inline: true,
        atom: true,
        selectable: true,
        attrs: { html: { default: `${open}</${fallback}>` } },
        toDOM: (node) => ['span', { 'data-html-node': name, 'data-html': node.attrs.html as string }, node.attrs.html as string],
        parseDOM: [{ tag: `[data-html-node="${name}"]`, getAttrs: (dom) => ({ html: (dom as HTMLElement).getAttribute('data-html') ?? '' }) }],
        ...options.spec,
        [HTML_ELEMENT_SPEC]: element,
      },
    },
    ...(paired ? { mdast: [mdast] } : {}),
    inlines: {
      html(node, ctx, state, marks) {
        const value = (node as Html).value
        const t = tagOf(value)
        if (t?.kind !== 'self') return false
        const attrs = htmlTagAttributes(value)
        const ok = generic ? isCustomElementName(t.tag) && matches(t.tag, attrs) && !claimedInSchema(ctx.schema, t.tag, attrs) : matches(t.tag, attrs)
        return ok && emit(node, ctx, state, marks)
      },
      ...(paired ? { [ELEMENT]: (node, ctx, state, marks) => (node as unknown as HtmlInlineElement).name === name && emit(node, ctx, state, marks) } : {}),
    } satisfies Record<string, InlineConverter>,
    printers: { inlines: { [name]: (node) => String(node.attrs.html) } },
  }
}
