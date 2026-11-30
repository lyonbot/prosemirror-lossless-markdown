import type { Html } from 'mdast'
import { rangeOf } from '../context.ts'
import type { MarkdownExtension } from '../extension.ts'
import { pushSegment } from '../segments.ts'

/** `<br>`, `<br/>`, `<br />` in any case. */
export const BR = /^<br\s*\/?>$/i

/**
 * Inline `<br>` (any spelling) is a `hard_break` whose `style` hint is the
 * spelling, wherever it occurs: that is what it means when rendered, and it
 * is the only line break a GFM table cell can hold. Its segment is an `atom`
 * (it has no line ending). A `hard_break` with such a style prints back as
 * the spelling.
 */
export function htmlBreaks(): MarkdownExtension {
  return {
    name: 'htmlBreaks',
    inlines: {
      html(node, ctx, state, marks) {
        const value = (node as Html).value
        if (!BR.test(value)) return false
        state.nodes.push(ctx.schema.nodes.hard_break!.create({ style: value }, null, marks))
        pushSegment(state, rangeOf(node).to, { kind: 'atom' })
        return true
      },
    },
    printers: {
      inlines: {
        hard_break: (node) => (BR.test(String(node.attrs.style)) ? String(node.attrs.style) : undefined),
      },
    },
  }
}
