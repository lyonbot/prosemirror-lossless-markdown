import type { Code } from 'mdast'
import type { NodeSpec } from 'prosemirror-model'
import type { BlockConverter, BlockPrinter, MarkdownExtension } from '../index.ts'

/** Options of {@link codeBlockNode}. */
export interface CodeBlockNodeOptions {
  /** Node type name, e.g. `mermaid`. */
  name: string
  /** Info-string languages that select the node: one, several, or a predicate. */
  lang: string | readonly string[] | ((lang: string) => boolean)
  /** Spec fields merged over the default (e.g. `toDOM`, `parseDOM`, `group`). */
  spec?: Partial<NodeSpec>
}

/**
 * Fenced code blocks whose info string starts with a matching language become
 * an atom block node of type `name`. Attrs: `code` (the content), `lang` (the
 * language as written), `meta` (the rest of the info string, `''` when absent);
 * hints `fence` and `fenceLength`. Untouched, the source stays byte-identical;
 * an edited node is reprinted as a fenced code block (keeping the fence hints
 * where still valid). Indented code never matches. Built on the public
 * extension API only.
 */
export function codeBlockNode(options: CodeBlockNodeOptions): MarkdownExtension {
  const { name, lang } = options
  const matches = typeof lang === 'function' ? lang : (l: string) => (typeof lang === 'string' ? l === lang : lang.includes(l))
  const first = typeof lang === 'string' ? lang : typeof lang === 'function' ? '' : (lang[0] ?? '')

  const convert: BlockConverter = (node, ctx) => {
    const code = node as Code
    if (!code.lang || !matches(code.lang) || !node.position) return undefined
    const from = node.position.start.offset ?? 0
    let to = node.position.end.offset ?? from
    const fence = ctx.findCst('codeFenced', from, to)
    const sequence = fence && ctx.findCst('codeFencedFenceSequence', fence.start, fence.end)
    if (!sequence) return undefined
    // An unclosed fence runs to the end of the input, line endings included; the atom ends at its last character.
    while (to > from && /\s/.test(ctx.source[to - 1]!)) to--
    const attrs = { code: code.value, lang: code.lang, meta: code.meta ?? '', fence: ctx.source[sequence.start], fenceLength: sequence.end - sequence.start }
    return [{ node: ctx.schema.nodes[name]!.create(attrs), source: { from, to, contentFrom: from, contentTo: to, children: [], inline: null } }]
  }

  const print: BlockPrinter = (node, ctx, env) => {
    const { code, lang: written, meta, fence, fenceLength } = node.attrs as { code: string; lang: string; meta: string; fence: string; fenceLength: number }
    const info = meta ? `${written} ${meta}` : written
    const block = ctx.schema.nodes.code_block!.create({ info, style: 'fenced', fence, fenceLength }, code ? ctx.schema.text(code) : null)
    return ctx.printBlock(block, env)
  }

  return {
    name: `codeBlockNode:${name}`,
    nodes: {
      [name]: {
        group: 'block',
        atom: true,
        selectable: true,
        draggable: true,
        attrs: { code: { default: '' }, lang: { default: first }, meta: { default: '' }, fence: { default: '`' }, fenceLength: { default: 3 } },
        styleAttrs: ['fence', 'fenceLength'],
        toDOM: (node) => ['pre', { 'data-lang': node.attrs.lang as string }, ['code', node.attrs.code as string]],
        parseDOM: [
          {
            tag: 'pre[data-lang]',
            getAttrs: (dom) => {
              const l = (dom as HTMLElement).getAttribute('data-lang') ?? ''
              return matches(l) ? { lang: l, code: (dom as HTMLElement).textContent ?? '' } : false
            },
          },
        ],
        ...options.spec,
      },
    },
    blocks: { code: convert },
    printers: { blocks: { [name]: print } },
  }
}
