import { htmlTagAttributes } from '@lyonbot/prosemirror-lossless-markdown/helpers'
import type { NodeViewConstructor } from 'prosemirror-view'
import { createTextEditor } from '../atom-editor.ts'

/** Text content of `html` as a browser would read it, without running anything (parsed into an inert document). */
function innerText(html: string): string {
  return (new DOMParser().parseFromString(html, 'text/html').body.textContent ?? '').trim()
}

/** Renders the `custom_block` atom as a card: title from the tag's `title` / `id`, the inner text as body, and an editor for the raw `html` attr. */
export const customBlockView: NodeViewConstructor = (initial, view, getPos) => {
  let node = initial

  const dom = document.createElement('div')
  dom.className = 'atom-view custom-card'
  dom.contentEditable = 'false'

  const head = document.createElement('div')
  head.className = 'atom-head'
  const label = document.createElement('span')
  label.className = 'atom-label'
  label.textContent = 'custom block'
  const title = document.createElement('strong')
  title.className = 'custom-title'
  const id = document.createElement('code')
  const edit = document.createElement('button')
  edit.type = 'button'
  edit.textContent = 'Edit HTML'
  head.append(label, title, id, edit)

  const body = document.createElement('div')
  body.className = 'custom-body'

  const editor = createTextEditor({
    onCommit(html) {
      const pos = getPos()
      if (pos === undefined || html === node.attrs.html) return
      view.dispatch(view.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, html }))
    },
    onClose: () => view.focus(),
  })
  edit.addEventListener('click', () => editor.open(node.attrs.html as string))
  dom.append(head, body, editor.dom)

  function render(): void {
    const html = node.attrs.html as string
    const attrs = htmlTagAttributes(html)
    title.textContent = attrs.title || attrs.id || 'untitled'
    id.textContent = attrs.id && attrs.title ? `#${attrs.id}` : ''
    body.textContent = innerText(html)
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
    stopEvent: (e) => editor.dom.contains(e.target as Node) || e.target === edit,
    ignoreMutation: () => true,
  }
}
