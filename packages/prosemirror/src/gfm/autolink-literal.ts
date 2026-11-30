import type { Link } from 'mdast'
import { gfmAutolinkLiteralFromMarkdown } from 'mdast-util-gfm-autolink-literal'
import { gfmAutolinkLiteral as syntax } from 'micromark-extension-gfm-autolink-literal'
import { Mark, type Node } from 'prosemirror-model'
import { rangeOf } from '../context.ts'
import type { MarkdownExtension, MdastExtension } from '../extension.ts'
import { convertInlineChildren, finishMark } from '../inline.ts'

const EMAIL = /^[A-Za-z0-9._+-]+@[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)+$/

/** The destination GFM gives literal text `text`, or `null` when it does not look like one. */
function literalHref(text: string): string | null {
  if (/[\s<>]/.test(text)) return null
  if (/^www\./i.test(text)) return `http://${text}`
  if (/^https?:\/\//i.test(text)) return text
  if (EMAIL.test(text)) return `mailto:${text}`
  return null
}

/** Whether a link run can be written as literal text: plain text of one mark set whose destination GFM derives from it. */
function printsLiteral(mark: Mark, content: readonly Node[]): boolean {
  if (mark.attrs.kind !== 'literal' || mark.attrs.title !== null) return false
  const first = content[0]
  if (!first || !content.every((n) => n.isText && Mark.sameSet(n.marks, first.marks))) return false
  return literalHref(content.map((n) => n.text).join('')) === mark.attrs.href
}

/**
 * The mdast handlers for literals micromark tokenised, without the transform
 * that also links URL-like text inside decoded text nodes: those links have no
 * source position and no CST, and it would make an escape such as `www\.`
 * unable to keep text plain. Literals are exactly what micromark tokenises.
 */
function literalHandlers(): MdastExtension {
  const { transforms: _, ...handlers } = gfmAutolinkLiteralFromMarkdown()
  return handlers
}

/** Characters starting with which a literal autolink may follow (GFM: line start, whitespace, `*_~(`). */
const BOUNDARY = /^$|[\s*_~(]/u

/**
 * GFM autolink literals (`www.x.y`, `https://…`, emails): a `link` mark whose
 * `kind` hint is `literal`, text being the URL as written. Printed as literal
 * text only while its destination is still the one GFM derives from its text
 * (and the minimal escape style reparses); otherwise as an inline link. Plain
 * text that would become a literal gets an escape (`www\.`, `http\://`, `a\@b`).
 */
export function gfmAutolinkLiteral(): MarkdownExtension {
  return {
    name: 'gfmAutolinkLiteral',
    micromark: [syntax()],
    mdast: [literalHandlers()],
    inlines: {
      link(node, ctx, state, marks) {
        const { from, to } = rangeOf(node)
        const literal = ctx.findCst('literalAutolink', from)
        if (!literal || literal.start !== from) return false
        const link = node as Link
        const mark = ctx.schema.marks.link!.create({ href: link.url, title: null, kind: 'literal', label: null })
        const posFrom = state.pos
        convertInlineChildren(link.children, ctx, state, mark.addToSet(marks), to)
        // No delimiters: the spans are empty at both ends of the text.
        finishMark(state, 'link', posFrom, { from, to: from }, { from: to, to }, to)
        return true
      },
    },
    printers: {
      marks: {
        link: {
          accepts: (mark, content, ctx) => ctx.style.escape === 'minimal' && printsLiteral(mark, content),
          open: () => '',
          close: () => '',
          rawContent: () => true,
        },
      },
    },
    textEscapes: [
      (text, { before, strict, inLink }) => {
        // micromark tokenises no literals inside link text.
        if (inLink) return []
        const out: number[] = []
        const boundary = (i: number) => strict || BOUNDARY.test(i > 0 ? text[i - 1]! : before)
        for (const m of text.matchAll(/www\./gi)) if (boundary(m.index)) out.push(m.index + 3)
        for (const m of text.matchAll(/https?:\/\//gi)) out.push(m.index + m[0].indexOf(':'))
        for (const m of text.matchAll(/[A-Za-z0-9._+-]@[A-Za-z0-9_-]/g)) out.push(m.index + 1)
        return out
      },
    ],
  }
}
