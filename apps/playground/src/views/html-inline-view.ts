import { htmlTagAttributes } from '@lyonbot/prosemirror-lossless-markdown'
import type { NodeViewConstructor } from 'prosemirror-view'
import { createTextEditor } from '../atom-editor.ts'

/** Text content of `html` as a browser would read it, without running anything (parsed into an inert document). */
function innerText(html: string): string {
  return (new DOMParser().parseFromString(html, 'text/html').body.textContent ?? '').trim()
}

/** Chip text of an `htmlInlineNode` atom: `@name` for mentions, the inner text (or `label` attr) for badges. */
const chipText = {
  mention: (html: string) => {
    const attrs = htmlTagAttributes(html)
    return `@${attrs.name || innerText(html) || attrs.id || '?'}`
  },
  badge: (html: string) => innerText(html) || htmlTagAttributes(html).label || 'badge',
}

/**
 * Renders an `htmlInlineNode` atom as a chip; the tag's `tone` attr
 * colours it. Double-click opens a popover editor for the raw `html` attr.
 */
export function htmlInlineView(kind: keyof typeof chipText): NodeViewConstructor {
  return (initial, view, getPos) => {
    let node = initial

    const dom = document.createElement('span')
    dom.className = `inline-chip inline-${kind}`
    dom.contentEditable = 'false'
    const text = document.createElement('span')
    dom.append(text)

    const editor = createTextEditor({
      onCommit(html) {
        const pos = getPos()
        if (pos === undefined || html === node.attrs.html) return
        view.dispatch(view.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, html }))
      },
      onClose: () => view.focus(),
    })
    editor.dom.classList.add('inline-chip-editor')
    dom.append(editor.dom)
    dom.addEventListener('dblclick', (e) => {
      if (editor.dom.contains(e.target as Node)) return
      e.preventDefault()
      editor.open(node.attrs.html as string)
    })

    function render(): void {
      const html = node.attrs.html as string
      text.textContent = chipText[kind](html)
      dom.title = `${html}\n(double-click to edit)`
      const tone = htmlTagAttributes(html).tone
      if (tone) dom.dataset.tone = tone
      else delete dom.dataset.tone
    }
    render()

    return {
      dom,
      update(next) {
        if (next.type !== node.type) return false
        node = next
        render()
        return true
      },
      stopEvent: (e) => editor.dom.contains(e.target as Node),
      ignoreMutation: () => true,
    }
  }
}
