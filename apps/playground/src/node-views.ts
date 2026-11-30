import type { Node } from 'prosemirror-model'
import type { NodeViewConstructor } from 'prosemirror-view'

function chip(tag: 'div' | 'span', className: string, label: string, text: string): HTMLElement {
  const el = document.createElement(tag)
  el.className = `raw-chip ${className}`
  el.contentEditable = 'false'
  const tagEl = document.createElement('span')
  tagEl.className = 'raw-chip-label'
  tagEl.textContent = label
  const body = document.createElement('code')
  body.textContent = text
  el.append(tagEl, body)
  return el
}

function definitionText(node: Node): string {
  const { label, identifier, url, title } = node.attrs as Record<string, string | null>
  return `[${label || identifier}]: ${url}${title ? ` "${title}"` : ''}`
}

/**
 * Muted chips for nodes that have no visible rendering of their own, so they can
 * be seen, selected and deleted. User-registered views override these by node name.
 */
export const defaultNodeViews: Record<string, NodeViewConstructor> = {
  definition: (node) => ({ dom: chip('div', 'raw-definition', 'definition', definitionText(node)) }),
  html_block: (node) => ({ dom: chip('div', 'raw-html-block', 'html', node.attrs.value as string) }),
  html_inline: (node) => ({ dom: chip('span', 'raw-html-inline', 'html', node.attrs.value as string) }),
}
