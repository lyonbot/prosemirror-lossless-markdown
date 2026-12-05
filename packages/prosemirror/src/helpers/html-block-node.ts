import type { Html } from 'mdast'
import type { NodeSpec } from 'prosemirror-model'
import type { BlockConverter, BlockPrinter, MarkdownExtension } from '../index.ts'
import { HTML_ELEMENT_SPEC, type HtmlElementSpec, claimedInSchema, registerInTree } from './html-element.ts'
import { htmlTagAttributes, htmlTagName } from './tag-attributes.ts'
import { type TagMatch, isCustomElementName, tagMatcher, tagTemplate } from './tag-match.ts'

/** Options of {@link htmlBlockNode}. */
export interface HtmlBlockNodeOptions {
  /** Node type name, e.g. `custom_block`. */
  name: string
  /** Elements whose opening tag starts the HTML block: a selector such as `'x-card'` or `'div.note'`, a list, or a predicate. */
  match: TagMatch
  /** Spec fields merged over the default (e.g. `toDOM`, `parseDOM`, `group`). */
  spec?: Partial<NodeSpec>
}

/** Internal variants: declared attribute defaults (components), or the custom-element fallback. */
export interface HtmlHelperRole {
  role?: 'registered' | 'generic' | undefined
  attrs?: Readonly<Record<string, string>>
}

/**
 * HTML blocks whose first tag `match`es become an atom block node of type
 * `name` with one attr, `html`: the block's raw HTML as written (container
 * prefixes removed), the single source of truth. Printing an edited node
 * writes `html` back; untouched, the source stays byte-identical. Use
 * {@link htmlTagAttributes} to read the opening tag's attributes. Built on the
 * public extension API, plus a spec field ({@link HTML_ELEMENT_SPEC}) the
 * custom-element fallback and `componentAttrs` read. Inline elements: see
 * {@link htmlInlineNode}.
 */
export function htmlBlockNode(options: HtmlBlockNodeOptions): MarkdownExtension {
  return buildHtmlBlockNode(options)
}

export function buildHtmlBlockNode(options: HtmlBlockNodeOptions, internal: HtmlHelperRole = {}): MarkdownExtension {
  const { name } = options
  const generic = internal.role === 'generic'
  const matches = tagMatcher(options.match)
  const { tag: fallback, open } = tagTemplate(options.match, 'div')

  const convert: BlockConverter = (node, ctx) => {
    const html = (node as Html).value
    const tag = htmlTagName(html)
    if (!tag || !node.position) return undefined
    const attrs = htmlTagAttributes(html)
    if (generic ? !isCustomElementName(tag) || !matches(tag, attrs) || claimedInSchema(ctx.schema, tag, attrs) : !matches(tag, attrs)) return undefined
    const from = node.position.start.offset ?? 0
    const to = node.position.end.offset ?? from
    return [{ node: ctx.schema.nodes[name]!.create({ html }), source: { from, to, contentFrom: from, contentTo: to, children: [], inline: null } }]
  }

  const print: BlockPrinter = (node, ctx, env) => ctx.printBlock(ctx.schema.nodes.html_block!.create({ value: node.attrs.html as string }), env)
  const element: HtmlElementSpec = { kind: 'block', source: 'html', matches, ...(internal.attrs ? { attrs: internal.attrs } : {}), ...(generic ? { generic } : {}) }

  return {
    name: `htmlBlockNode:${name}`,
    nodes: {
      [name]: {
        group: 'block',
        atom: true,
        selectable: true,
        draggable: true,
        attrs: { html: { default: `${open}</${fallback}>` } },
        toDOM: (node) => ['div', { 'data-html-node': name, 'data-html': node.attrs.html as string }],
        parseDOM: [{ tag: `[data-html-node="${name}"]`, getAttrs: (dom) => ({ html: (dom as HTMLElement).getAttribute('data-html') ?? '' }) }],
        ...options.spec,
        [HTML_ELEMENT_SPEC]: element,
      },
    },
    // Lets the inline custom-element fallback skip the tag too.
    ...(generic ? {} : { mdast: [{ transforms: [(tree) => registerInTree(tree, matches)] }] }),
    blocks: { html: convert },
    printers: { blocks: { [name]: print } },
  }
}
