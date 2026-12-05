import type { Html, Nodes, Parent, Root } from 'mdast'
import type { NodeSpec } from 'prosemirror-model'
import { rangeOf } from '../context.ts'
import type { InlineConverter, MarkdownExtension, MdastExtension } from '../index.ts'
import { pushSegment } from '../segments.ts'

/** Options of {@link htmlInlineNode}. */
export interface HtmlInlineNodeOptions {
  /** Node type name, e.g. `mention`. */
  name: string
  /** Tag name(s) of the element, matched case-insensitively. */
  tag: string | readonly string[]
  /** Spec fields merged over the default (e.g. `toDOM`, `parseDOM`). */
  spec?: Partial<NodeSpec>
}

/** mdast node standing for one paired element `<tag …>…</tag>`; `name` is the node type it converts to. */
interface HtmlInlineElement {
  type: typeof ELEMENT
  name: string
  position: NonNullable<Nodes['position']>
}

const ELEMENT = 'htmlInlineElement'

/** The tag name of an opening (`open`), self-closing (`self`) or closing (`close`) tag that is all of `html`. */
function tagOf(html: string): { kind: 'open' | 'self' | 'close'; tag: string } | null {
  const close = /^<\/([A-Za-z][A-Za-z0-9-]*)\s*>$/.exec(html)
  if (close) return { kind: 'close', tag: close[1]!.toLowerCase() }
  const open = /^<([A-Za-z][A-Za-z0-9-]*)(?=[\s/>])[^]*>$/.exec(html)
  if (!open) return null
  return { kind: /\/>$/.test(html) ? 'self' : 'open', tag: open[1]!.toLowerCase() }
}

/**
 * Replace each `open … close` sibling run of one of `tags` (same tag, nesting
 * of that tag counted, open and close on one source line) by one element node.
 * Children of merged runs are dropped: the converter uses the source.
 */
function mergePairs(parent: Parent, tags: readonly string[], name: string): void {
  const children = parent.children as Nodes[]
  for (let i = 0; i < children.length; i++) {
    const node = children[i]!
    if ('children' in node) mergePairs(node, tags, name)
    if (node.type !== 'html' || !node.position) continue
    const open = tagOf(node.value)
    if (open?.kind !== 'open' || !tags.includes(open.tag)) continue
    let depth = 0
    for (let j = i + 1; j < children.length; j++) {
      const other = children[j]!
      if (other.type !== 'html') continue
      const t = tagOf(other.value)
      if (t?.tag !== open.tag || t.kind === 'self') continue
      if (t.kind === 'open') depth++
      else if (depth > 0) depth--
      else {
        if (other.position && other.position.end.line === node.position.start.line) {
          const merged: HtmlInlineElement = { type: ELEMENT, name, position: { start: node.position.start, end: other.position.end } }
          children.splice(i, j - i + 1, merged as unknown as Nodes)
        }
        break
      }
    }
  }
}

/**
 * Inline HTML elements `<tag …/>` and `<tag …>…</tag>` become an inline atom
 * of type `name` with one attr, `html`: the element's raw source as written,
 * the single source of truth. Printing an edited node writes `html` back;
 * untouched, the source stays byte-identical. Use {@link htmlTagAttributes} to
 * read the opening tag's attributes. Built on the public extension API only.
 *
 * Markdown parses a paired element as separate open tag, content and close
 * tag nodes; an mdast transform merges them when they are siblings (same
 * mark nesting) and lie on one source line, so no container prefix can fall
 * inside. Anything else (an unmatched or mismatched tag, an element spanning
 * lines or crossing a mark boundary, an open tag without `/>` and no close)
 * stays raw `html_inline` atoms. An HTML block starting with the tag is not
 * inline: see {@link htmlBlockNode}.
 */
export function htmlInlineNode(options: HtmlInlineNodeOptions): MarkdownExtension {
  const { name } = options
  const tags = (typeof options.tag === 'string' ? [options.tag] : options.tag).map((t) => t.toLowerCase())

  const emit: InlineConverter = (node, ctx, state, marks) => {
    const { from, to } = rangeOf(node)
    state.nodes.push(ctx.schema.nodes[name]!.create({ html: ctx.source.slice(from, to) }, null, marks))
    pushSegment(state, to, { kind: 'atom' })
    return true
  }

  const mdast: MdastExtension = { transforms: [(tree: Root) => mergePairs(tree, tags, name)] }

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
