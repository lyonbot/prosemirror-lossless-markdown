import type { ListItem, Nodes } from 'mdast'
import type { Handle as MdastHandle } from 'mdast-util-from-markdown'
import { gfmTaskListItemFromMarkdown } from 'mdast-util-gfm-task-list-item'
import { gfmTaskListItem as syntax } from 'micromark-extension-gfm-task-list-item'
import { convertListItem } from '../blocks.ts'
import { rangeOf } from '../context.ts'
import type { MarkdownExtension, MdastExtension } from '../extension.ts'
import { listItem } from '../print-block.ts'

const CHECK = /\[([ xX])\]/

/**
 * GFM task list items: `list_item` gets the semantic attr `checked`
 * (`null` for a plain item). The `[ ]` / `[x]` marker is syntax between the
 * list marker and the item's content (`contentFrom` is after it and its
 * following whitespace character), so toggling `checked` patches one
 * character.
 */
export function gfmTaskListItem(): MarkdownExtension {
  return {
    name: 'gfmTaskListItem',
    updateNodes: {
      list_item: (spec) => ({
        ...spec,
        attrs: { ...spec.attrs, checked: { default: null } },
        parseDOM: [{ tag: 'li', getAttrs: (dom) => ({ checked: checkedOf((dom as HTMLElement).getAttribute('data-checked')) }) }],
        toDOM: (node) => ['li', { 'data-checked': node.attrs.checked === null ? null : String(node.attrs.checked) }, 0],
      }),
    },
    micromark: [syntax()],
    mdast: [checkHandlers()],
    blocks: {
      listItem(node, ctx) {
        const item = node as ListItem
        if (typeof item.checked !== 'boolean') return undefined
        const r = rangeOf(item)
        const check = ctx.findCst('taskListCheck', r.from, r.to)
        if (!check) return undefined
        // The whitespace after the check is syntax: mdast strips one character of it from the first paragraph, which
        // leaves the LF of a CRLF in the text; here the whole line ending counts.
        const after = /^(?:\r\n|[ \t\r\n])/.exec(ctx.source.slice(check.end, check.end + 2))?.[0] ?? ''
        const textFrom = check.end + after.length
        // micromark also reads a check at the start of a first paragraph that follows other content (a definition);
        // then it stays inside that paragraph's source, and the item's content starts as usual.
        const atStart = ctx.findCst('listItemPrefix', r.from, r.to)?.end === check.start
        const first = item.children.find((c) => c.type === 'paragraph')
        const children = item.children.map((c): Nodes => {
          if (c !== first || !c.position || rangeOf(c).from >= textFrom) return c
          const [head, ...rest] = c.children
          const trimmed = head?.type === 'text' && after === '\r\n' && head.value.startsWith('\n') ? [{ ...head, value: head.value.slice(1) }, ...rest] : c.children
          return { ...c, children: trimmed, position: { ...c.position, start: { ...c.position.start, offset: textFrom } } }
        })
        return [convertListItem({ ...item, children } as ListItem, ctx, { checked: item.checked }, atStart ? textFrom : undefined)]
      },
    },
    printers: {
      blocks: {
        list_item(node, ctx, env) {
          if (typeof node.attrs.checked !== 'boolean') return undefined
          const lines = listItem(node, ctx, env)!
          const marker = env.listMarker ?? '-'
          const box = node.attrs.checked ? '[x]' : '[ ]'
          const first = lines[0] ?? marker
          lines[0] = first.length > marker.length ? `${marker} ${box} ${first.slice(marker.length + 1)}` : `${marker} ${box}`
          return lines
        },
      },
    },
    patching: {
      list_item: {
        patchAttrs(old, next, src, source) {
          const was = old.attrs.checked as boolean | null
          const now = next.attrs.checked as boolean | null
          const head = source.slice(src.from, src.contentFrom)
          const m = CHECK.exec(head)
          if (typeof was === 'boolean' && !m) return null
          if (typeof was === 'boolean' && typeof now === 'boolean') {
            const at = src.from + m!.index + 1
            return [{ from: at, to: at + 1, text: now ? 'x' : ' ' }]
          }
          if (typeof was === 'boolean') return [{ from: src.from + m!.index, to: src.contentFrom, text: '' }]
          if (typeof now !== 'boolean') return null
          const space = /[ \t]/.test(source[src.contentFrom - 1] ?? '') ? '' : ' '
          return [{ from: src.contentFrom, to: src.contentFrom, text: `${space}[${now ? 'x' : ' '}] ` }]
        },
      },
    },
  }
}

/**
 * The mdast handlers, except that a check micromark tokenises outside a list
 * item (it does after an empty item ended by a lone CR) is ignored instead of
 * failing an assertion; it stays syntax of its paragraph.
 */
function checkHandlers(): MdastExtension {
  const handlers = gfmTaskListItemFromMarkdown()
  const exitCheck: MdastHandle = function (token) {
    const node = this.stack[this.stack.length - 2]
    if (node?.type === 'listItem') node.checked = token.type === 'taskListCheckValueChecked'
  }
  return { ...handlers, exit: { ...handlers.exit, taskListCheckValueChecked: exitCheck, taskListCheckValueUnchecked: exitCheck } }
}

function checkedOf(value: string | null): boolean | null {
  return value === 'true' ? true : value === 'false' ? false : null
}
