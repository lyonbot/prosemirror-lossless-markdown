import type { Attrs, DOMOutputSpec, MarkSpec, Node, NodeSpec } from 'prosemirror-model'
import { rangeOf } from '../context.ts'
import type { MarkdownExtension, MarkPrinter } from '../index.ts'
import { convertInlineChildren, finishMark } from '../inline.ts'
import { pushSegment } from '../segments.ts'
import { RUN_LAST } from '../config.ts'
import { EMPTY_MARK_SPEC, MARK_BOUNDARY_SPEC } from '../mark-boundary-spec.ts'
import type { HtmlHelperRole } from './html-block-node.ts'
import { HTML_ELEMENT_SPEC, type HtmlElementSpec } from './html-element.ts'
import { ELEMENT, type HtmlInlineElement, mergePairsTransform, tagOf } from './html-inline-pairs.ts'
import { type TagMatch, tagMatcher, tagTemplate } from './tag-match.ts'

/** Options of {@link htmlInlineMark}. */
export interface HtmlInlineMarkOptions {
  /** Mark type name, e.g. `badge`. */
  name: string
  /** Elements to claim: a selector such as `'x-badge'` or `'span.badge'`, a list, or a predicate over the opening tag. */
  match: TagMatch
  /** Spec fields merged over the default (e.g. `toDOM`, `parseDOM`, `inclusive`, `markBoundary`). */
  spec?: Partial<MarkSpec>
  /**
   * The node type standing for an empty element `<tag …></tag>`, which a
   * mark cannot represent (it needs text to sit on). Default: a node named
   * `${name}_empty`; `false` leaves empty pairs as raw `html_inline` atoms.
   */
  empty?: false | { name?: string; spec?: Partial<NodeSpec> }
}

/**
 * Inline HTML elements `<tag …>…</tag>` become a mark of type `name` over
 * their content, which stays ordinary editable inline content (text, other
 * marks, atoms). Attrs: `open`, the opening tag's source as written, the
 * single source of truth (read its attributes with {@link htmlTagAttributes});
 * `close`, a style hint keeping the closing tag's spelling (`</X-Badge >`).
 * Changing `open` rewrites only the opening tag; text typed inside is escaped
 * like any other text (`<` before a letter, `*`, …). Uses the conversion
 * internals of this package (`convertInlineChildren`, `finishMark`).
 *
 * Behaviour:
 * - Merging: the same mdast transform as {@link htmlInlineNode}, keeping the
 *   content. Each tag must lie on one source line, but the content may span
 *   lines (in a blockquote or list item too): it is converted as usual, so
 *   container prefixes stay trivia. Unmatched, mismatched and mark-crossing
 *   pairs stay raw `html_inline` atoms, as do pairs of the same tags nested
 *   inside a merged element (a mark cannot nest in itself).
 * - Empty pairs `<tag …></tag>` become an inline atom of the `empty` node type
 *   (`${name}_empty`), with the mark's attrs and `emptyMark: name` in its spec;
 *   it prints `open` + the closing tag, and by default renders as the mark's
 *   `toDOM` with nothing inside. The {@link markBoundary} plugin lets the
 *   caret enter it: typed text replaces it with marked text (a one-insertion
 *   source edit), and deleting all of a mark's text leaves it behind.
 * - `inclusive: false`: without {@link markBoundary}, text typed at either
 *   edge of the mark lands outside it; with it, the caret chooses the side.
 * - Emptying: in a plain transform, an edit removing all of the mark's
 *   content removes both tags with it (with {@link markBoundary}, the empty
 *   node keeps them).
 * - Adjacent elements with equal attrs are one mark run in ProseMirror; the
 *   source keeps both elements until that run is reprinted, which writes one.
 * - Nesting: other marks may sit inside (`<tag>**a**</tag>`) or around it
 *   (`**<tag>a</tag>**`); patched edits keep the source nesting. A reprint
 *   of content where both cover the same run puts marks declared earlier in
 *   the schema (CommonMark's) outside this one.
 */
export function htmlInlineMark(options: HtmlInlineMarkOptions): MarkdownExtension {
  return buildHtmlInlineMark(options)
}

export function buildHtmlInlineMark(options: HtmlInlineMarkOptions, internal: HtmlHelperRole = {}): MarkdownExtension {
  const { name } = options
  const generic = internal.role === 'generic'
  const matches = tagMatcher(options.match)
  const { tag: fallback, open: template } = tagTemplate(options.match, 'span')
  const element = (kind: 'mark' | 'empty'): HtmlElementSpec => ({ kind, source: 'open', matches, ...(internal.attrs ? { attrs: internal.attrs } : {}), ...(generic ? { generic } : {}) })
  const empty = options.empty === false ? null : (options.empty ?? {})
  const emptyName = empty ? (empty.name ?? `${name}_empty`) : null

  const printer: MarkPrinter = {
    open: (mark) => String(mark.attrs.open),
    close: (mark) => closeTag(mark.attrs, fallback),
  }
  const attrs = { open: { default: template }, close: { default: null } }

  const emptyNode: Record<string, NodeSpec> = emptyName
    ? {
        [emptyName]: {
          group: 'inline',
          inline: true,
          atom: true,
          selectable: true,
          attrs,
          styleAttrs: ['close'],
          [EMPTY_MARK_SPEC]: name,
          toDOM: (node) => emptyDOM(node, name),
          parseDOM: [
            {
              tag: `[data-html-mark="${name}"]:empty`,
              priority: 60,
              getAttrs: (dom) => ({ open: (dom as HTMLElement).getAttribute('data-open') ?? template }),
            },
          ],
          ...empty?.spec,
          [HTML_ELEMENT_SPEC]: element('empty'),
        },
      }
    : {}

  return {
    name: `htmlInlineMark:${name}`,
    nodes: emptyNode,
    marks: {
      [name]: {
        attrs,
        styleAttrs: ['close'],
        inclusive: false,
        [MARK_BOUNDARY_SPEC]: true,
        toDOM: (mark) => ['span', { 'data-html-mark': name, 'data-open': mark.attrs.open as string }, 0],
        parseDOM: [{ tag: `[data-html-mark="${name}"]`, getAttrs: (dom) => ({ open: (dom as HTMLElement).getAttribute('data-open') ?? template }) }],
        ...options.spec,
        [HTML_ELEMENT_SPEC]: element('mark'),
      },
    },
    mdast: [
      {
        transforms: [mergePairsTransform({ matches, name, keepChildren: true, sameLine: false, allowEmpty: emptyName !== null, role: internal.role })],
        ...(generic ? { [RUN_LAST]: true } : {}),
      },
    ],
    inlines: {
      [ELEMENT](node, ctx, state, marks) {
        const el = node as unknown as HtmlInlineElement
        if (el.name !== name) return false
        const { to } = rangeOf(node)
        const open = { from: el.open.start.offset ?? 0, to: el.open.end.offset ?? 0 }
        const close = { from: el.close.start.offset ?? 0, to: el.close.end.offset ?? 0 }
        const tagAttrs = { open: ctx.source.slice(open.from, open.to), close: ctx.source.slice(close.from, close.to) }
        if (el.children.length === 0) {
          // Only merged when `emptyName` is set (`allowEmpty`).
          state.nodes.push(ctx.schema.nodes[emptyName!]!.create(tagAttrs, null, marks))
          pushSegment(state, to, { kind: 'atom' })
          return true
        }
        const mark = ctx.schema.marks[name]!.create(tagAttrs)
        pushSegment(state, open.to, { kind: 'delimiter' })
        const posFrom = state.pos
        convertInlineChildren(el.children, ctx, state, mark.addToSet(marks), close.from)
        finishMark(state, name, posFrom, open, close, to)
        return true
      },
    },
    printers: {
      marks: { [name]: printer },
      ...(emptyName ? { inlines: { [emptyName]: (node: Node) => String(node.attrs.open) + closeTag(node.attrs, fallback) } } : {}),
    },
  }
}

/** DOM of an empty element: the mark's `toDOM` output for the node's attrs, with its content hole removed. */
function emptyDOM(node: Node, markName: string): DOMOutputSpec {
  const type = node.type.schema.marks[markName]!
  const spec = type.spec.toDOM?.(type.create(node.attrs), true) ?? ['span']
  const strip = (s: DOMOutputSpec): DOMOutputSpec => {
    if (!Array.isArray(s)) return s
    return s.filter((c: unknown) => c !== 0).map((c: unknown, i: number) => (i > 0 && Array.isArray(c) ? strip(c as unknown as DOMOutputSpec) : c)) as unknown as DOMOutputSpec
  }
  if (Array.isArray(spec)) return strip(spec)
  if (typeof spec === 'object' && spec && 'dom' in spec) return { dom: spec.dom }
  return spec
}

/** The closing tag for a mark's (or empty node's) attrs: the `close` hint when it closes the opening tag's element, else `</tag>` spelled as in `open`. */
function closeTag(attrs: Attrs, fallback: string): string {
  const tag = /^<([A-Za-z][A-Za-z0-9-]*)/.exec(String(attrs.open))?.[1] ?? fallback
  const hint = attrs.close
  if (typeof hint === 'string') {
    const t = tagOf(hint)
    if (t?.kind === 'close' && t.tag === tag.toLowerCase()) return hint
  }
  return `</${tag}>`
}
