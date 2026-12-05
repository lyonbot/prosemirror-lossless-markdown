import type { Mark, MarkSpec } from 'prosemirror-model'
import { rangeOf } from '../context.ts'
import type { MarkdownExtension, MarkPrinter } from '../index.ts'
import { convertInlineChildren, finishMark } from '../inline.ts'
import { pushSegment } from '../segments.ts'
import { ELEMENT, type HtmlInlineElement, mergePairsTransform, tagList, tagOf } from './html-inline-pairs.ts'

/** Options of {@link htmlInlineMark}. */
export interface HtmlInlineMarkOptions {
  /** Mark type name, e.g. `badge`. */
  name: string
  /** Tag name(s) of the element, matched case-insensitively. */
  tag: string | readonly string[]
  /** Spec fields merged over the default (e.g. `toDOM`, `parseDOM`, `inclusive`). */
  spec?: Partial<MarkSpec>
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
 *   container prefixes stay trivia. Unmatched, mismatched, mark-crossing and
 *   empty pairs (`<tag></tag>`) stay raw `html_inline` atoms, as do pairs of
 *   the same tags nested inside a merged element (a mark cannot nest in itself).
 * - `inclusive: false`: text typed at either edge of the mark lands outside it.
 * - Emptying: when an edit removes all of the mark's content, both tags are
 *   removed with it.
 * - Adjacent elements with equal attrs are one mark run in ProseMirror; the
 *   source keeps both elements until that run is reprinted, which writes one.
 * - Nesting: other marks may sit inside (`<tag>**a**</tag>`) or around it
 *   (`**<tag>a</tag>**`); patched edits keep the source nesting. A reprint
 *   of content where both cover the same run puts marks declared earlier in
 *   the schema (CommonMark's) outside this one.
 */
export function htmlInlineMark(options: HtmlInlineMarkOptions): MarkdownExtension {
  const { name } = options
  const tags = tagList(options.tag)
  const fallback = tags[0] ?? 'span'

  const printer: MarkPrinter = {
    open: (mark) => String(mark.attrs.open),
    close: (mark) => closeTag(mark, fallback),
  }

  return {
    name: `htmlInlineMark:${name}`,
    marks: {
      [name]: {
        attrs: { open: { default: `<${fallback}>` }, close: { default: null } },
        styleAttrs: ['close'],
        inclusive: false,
        toDOM: (mark) => ['span', { 'data-html-mark': name, 'data-open': mark.attrs.open as string }, 0],
        parseDOM: [{ tag: `span[data-html-mark="${name}"]`, getAttrs: (dom) => ({ open: (dom as HTMLElement).getAttribute('data-open') ?? `<${fallback}>` }) }],
        ...options.spec,
      },
    },
    mdast: [{ transforms: [mergePairsTransform({ tags, name, keepChildren: true, sameLine: false, allowEmpty: false })] }],
    inlines: {
      [ELEMENT](node, ctx, state, marks) {
        const el = node as unknown as HtmlInlineElement
        if (el.name !== name) return false
        const { to } = rangeOf(node)
        const open = { from: el.open.start.offset ?? 0, to: el.open.end.offset ?? 0 }
        const close = { from: el.close.start.offset ?? 0, to: el.close.end.offset ?? 0 }
        const mark = ctx.schema.marks[name]!.create({ open: ctx.source.slice(open.from, open.to), close: ctx.source.slice(close.from, close.to) })
        pushSegment(state, open.to, { kind: 'delimiter' })
        const posFrom = state.pos
        convertInlineChildren(el.children, ctx, state, mark.addToSet(marks), close.from)
        finishMark(state, name, posFrom, open, close, to)
        return true
      },
    },
    printers: { marks: { [name]: printer } },
  }
}

/** The closing tag for `mark`: the `close` hint when it closes the opening tag's element, else `</tag>` spelled as in `open`. */
function closeTag(mark: Mark, fallback: string): string {
  const tag = /^<([A-Za-z][A-Za-z0-9-]*)/.exec(String(mark.attrs.open))?.[1] ?? fallback
  const hint = mark.attrs.close
  if (typeof hint === 'string') {
    const t = tagOf(hint)
    if (t?.kind === 'close' && t.tag === tag.toLowerCase()) return hint
  }
  return `</${tag}>`
}
