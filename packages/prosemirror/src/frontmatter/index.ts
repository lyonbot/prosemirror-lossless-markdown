import type { Nodes } from 'mdast'
import { frontmatterFromMarkdown } from 'mdast-util-frontmatter'
import { type Matter, type Options as MatterOptions, frontmatter as syntax, toMatters } from 'micromark-extension-frontmatter'
import type { Node } from 'prosemirror-model'
import { atom } from '../blocks.ts'
import { rangeOf } from '../context.ts'
import type { MarkdownExtension } from '../extension.ts'

/**
 * Front matter styles: a preset name, or a custom matter (`type` names the
 * format; `marker` is the fence character repeated three times, or `fence` the
 * complete fence, each a string or `{ open, close }`).
 */
export type FrontmatterFormat = NonNullable<MatterOptions> extends infer O ? (O extends readonly unknown[] ? never : O) : never

/** `---` YAML (Jekyll, Hugo, Astro, Obsidian, …). */
export const yamlFrontmatter: Matter = { type: 'yaml', marker: '-' }
/** `+++` TOML (Hugo). */
export const tomlFrontmatter: Matter = { type: 'toml', marker: '+' }
/** `;;;` JSON (Hugo, Gatsby-style). */
export const jsonFrontmatter: Matter = { type: 'json', marker: ';' }

/** Options of {@link frontmatter}. */
export interface FrontmatterOptions {
  /**
   * The styles to recognise, each at the very start of the document only.
   * Default: YAML (`---`) and TOML (`+++`). Pass `jsonFrontmatter` for `;;;`,
   * or your own matter such as `{ type: 'yaml', fence: { open: '---', close: '...' } }`.
   * Several matters may share a format name; the first one is used to print.
   */
  formats?: readonly (FrontmatterFormat | 'yaml' | 'toml')[]
}

const repeat = (info: string | { open: string; close: string }, marker: boolean): { open: string; close: string } => {
  const pair = typeof info === 'string' ? { open: info, close: info } : info
  return marker ? { open: pair.open.repeat(3), close: pair.close.repeat(3) } : pair
}

/** The opening and closing fence lines of a matter. */
function fences(matter: Matter): { open: string; close: string } {
  return 'fence' in matter && matter.fence !== undefined ? repeat(matter.fence, false) : repeat((matter as { marker: string | { open: string; close: string } }).marker, true)
}

/**
 * Front matter: a metadata block at the very start of the document, between
 * two fence lines. It becomes one `frontmatter` atom block, always the first
 * child of the document (the schema allows it nowhere else: `doc` content
 * becomes `frontmatter? block+`).
 *
 * Attrs: `value`, the text between the fences with `\n` line endings (the
 * single source of truth; `''` for an empty block), and `format`, the matter's
 * `type` (`'yaml'`, `'toml'`, `'json'`, …). The library never interprets
 * `value`: parsing and editing it is up to the host (see `getFrontmatter`).
 * Untouched, the block stays byte-identical, fence line whitespace and line
 * endings included; an edited one is reprinted with the configured fences.
 */
export function frontmatter(options: FrontmatterOptions = {}): MarkdownExtension {
  const matters = toMatters((options.formats ?? ['yaml', 'toml']) as MatterOptions)
  const byType = new Map<string, Matter>()
  for (const m of matters) if (!byType.has(m.type)) byType.set(m.type, m)
  const first = matters[0]!.type

  const blocks: Record<string, (node: Nodes, ctx: Parameters<NonNullable<MarkdownExtension['blocks']>[string]>[1]) => ReturnType<NonNullable<MarkdownExtension['blocks']>[string]>> = {}
  for (const type of byType.keys()) {
    blocks[type] = (node, ctx) => {
      const r = rangeOf(node)
      if (r.from !== 0 || !ctx.schema.nodes.frontmatter) return undefined
      const value = ((node as { value?: string }).value ?? '').replace(/\r\n?/g, '\n')
      const out = [atom(ctx.schema.nodes.frontmatter.create({ value, format: type }), r)]
      // `doc` needs a block after it: an empty paragraph at the end of the source when nothing follows.
      if (ctx.source.slice(r.to).trim() === '') {
        const end = ctx.source.length
        out.push({ node: ctx.schema.nodes.paragraph!.create(), source: { from: end, to: end, contentFrom: end, contentTo: end, children: [], inline: { segments: [], marks: [] } } })
      }
      return out
    }
  }

  return {
    name: 'frontmatter',
    nodes: {
      frontmatter: {
        atom: true,
        selectable: true,
        isolating: true,
        attrs: { value: { default: '' }, format: { default: first } },
        toDOM: (node: Node) => ['pre', { 'data-frontmatter': node.attrs.format as string }, node.attrs.value as string],
        parseDOM: [
          {
            tag: 'pre[data-frontmatter]',
            getAttrs: (dom) => ({ format: (dom as HTMLElement).getAttribute('data-frontmatter') ?? first, value: (dom as HTMLElement).textContent ?? '' }),
          },
        ],
      },
    },
    updateNodes: { doc: (spec) => ({ ...spec, content: 'frontmatter? block+' }) },
    micromark: [syntax(matters)],
    mdast: [frontmatterFromMarkdown(matters)],
    blocks,
    printers: {
      blocks: {
        frontmatter(node) {
          const matter = byType.get(node.attrs.format as string)
          if (!matter) return undefined
          const { open, close } = fences(matter)
          const value = node.attrs.value as string
          return [open, ...(value === '' ? [] : value.split('\n')), close]
        },
      },
    },
  }
}

/** The front matter of a document (its first child when it is a `frontmatter` node): `format` and raw `value`; `null` when there is none. */
export function getFrontmatter(doc: Node): { format: string; value: string } | null {
  const first = doc.firstChild
  return first?.type.name === 'frontmatter' ? { format: first.attrs.format as string, value: first.attrs.value as string } : null
}
