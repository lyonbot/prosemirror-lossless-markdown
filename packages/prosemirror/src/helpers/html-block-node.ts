import { decodeNamedCharacterReference } from 'decode-named-character-reference'
import type { Html } from 'mdast'
import type { NodeSpec } from 'prosemirror-model'
import type { BlockConverter, BlockPrinter, MarkdownExtension } from '../index.ts'

/** Options of {@link htmlBlockNode}. */
export interface HtmlBlockNodeOptions {
  /** Node type name, e.g. `custom_block`. */
  name: string
  /** Tag name(s) whose opening tag starts the HTML block, matched case-insensitively. */
  tag: string | readonly string[]
  /** Spec fields merged over the default (e.g. `toDOM`, `parseDOM`, `group`). */
  spec?: Partial<NodeSpec>
}

/** Whether `html` starts with an opening tag `<tag` of one of `tags` (a whole tag name). */
function startsWithTag(html: string, tags: readonly string[]): boolean {
  const m = /^<([A-Za-z][A-Za-z0-9-]*)(?=[\s/>]|$)/.exec(html)
  return m !== null && tags.includes(m[1]!.toLowerCase())
}

/**
 * HTML blocks whose first tag is `<tag …>` become an atom block node of type
 * `name` with one attr, `html`: the block's raw HTML as written (container
 * prefixes removed), the single source of truth. Printing an edited node
 * writes `html` back; untouched, the source stays byte-identical. Use
 * {@link htmlTagAttributes} to read the opening tag's attributes. Built on the
 * public extension API only. Inline HTML has no counterpart: Markdown splits an
 * inline element into separate open tag, content and close tag nodes.
 */
export function htmlBlockNode(options: HtmlBlockNodeOptions): MarkdownExtension {
  const { name } = options
  const tags = (typeof options.tag === 'string' ? [options.tag] : options.tag).map((t) => t.toLowerCase())

  const convert: BlockConverter = (node, ctx) => {
    const html = (node as Html).value
    if (!startsWithTag(html, tags) || !node.position) return undefined
    const from = node.position.start.offset ?? 0
    const to = node.position.end.offset ?? from
    return [{ node: ctx.schema.nodes[name]!.create({ html }), source: { from, to, contentFrom: from, contentTo: to, children: [], inline: null } }]
  }

  const print: BlockPrinter = (node, ctx, env) => ctx.printBlock(ctx.schema.nodes.html_block!.create({ value: node.attrs.html as string }), env)

  return {
    name: `htmlBlockNode:${name}`,
    nodes: {
      [name]: {
        group: 'block',
        atom: true,
        selectable: true,
        draggable: true,
        attrs: { html: { default: `<${tags[0] ?? 'div'}></${tags[0] ?? 'div'}>` } },
        toDOM: (node) => ['div', { 'data-html-node': name, 'data-html': node.attrs.html as string }],
        parseDOM: [{ tag: `div[data-html-node="${name}"]`, getAttrs: (dom) => ({ html: (dom as HTMLElement).getAttribute('data-html') ?? '' }) }],
        ...options.spec,
      },
    },
    blocks: { html: convert },
    printers: { blocks: { [name]: print } },
  }
}

/**
 * Attributes of the opening tag `html` starts with, derived on demand: quoted,
 * unquoted and bare (empty value) attributes; character references in values
 * decoded. `{}` when `html` does not start with a tag. Later duplicates are
 * ignored, as in HTML.
 */
export function htmlTagAttributes(html: string): Record<string, string> {
  const open = /^<[A-Za-z][A-Za-z0-9-]*((?:\s+[^\s"'>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*)\s*\/?>/.exec(html)
  const out: Record<string, string> = {}
  if (!open) return out
  for (const m of open[1]!.matchAll(/([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g)) {
    const key = m[1]!.toLowerCase()
    if (!(key in out)) out[key] = decodeEntities(m[2] ?? m[3] ?? m[4] ?? '')
  }
  return out
}

function decodeEntities(value: string): string {
  return value.replace(/&(#[0-9]{1,7}|#[xX][0-9a-fA-F]{1,6}|[a-zA-Z][a-zA-Z0-9]{0,31});/g, (whole, body: string) => {
    if (body[0] !== '#') return decodeNamedCharacterReference(body) || whole
    const code = Number.parseInt(body.slice(body[1] === 'x' || body[1] === 'X' ? 2 : 1), body[1] === 'x' || body[1] === 'X' ? 16 : 10)
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole
  })
}
