import type { NodeViewConstructor } from 'prosemirror-view'
import { createTextEditor } from '../atom-editor.ts'
import { renderMermaid } from '../mermaid-render.ts'

/** Renders the `mermaid` atom as a diagram; click it (or Edit) to change the `code` attr in a textarea. */
export const mermaidView: NodeViewConstructor = (initial, view, getPos) => {
  let node = initial
  let rendered: string | null = null

  const dom = document.createElement('div')
  dom.className = 'atom-view mermaid-view'
  dom.contentEditable = 'false'

  const head = document.createElement('div')
  head.className = 'atom-head'
  const label = document.createElement('span')
  label.className = 'atom-label'
  label.textContent = 'mermaid'
  const edit = document.createElement('button')
  edit.type = 'button'
  edit.textContent = 'Edit'
  head.append(label, edit)

  const figure = document.createElement('div')
  figure.className = 'mermaid-figure'
  figure.title = 'Click to edit'

  const editor = createTextEditor({
    onCommit(code) {
      const pos = getPos()
      if (pos === undefined || code === node.attrs.code) return
      view.dispatch(view.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, code }))
    },
    onClose: () => view.focus(),
  })
  const open = () => editor.open(node.attrs.code as string)
  edit.addEventListener('click', open)
  figure.addEventListener('click', open)
  dom.append(head, figure, editor.dom)

  /** Re-render when the code changed; a stale result from an earlier code is dropped. */
  function render(): void {
    const code = node.attrs.code as string
    if (code === rendered) return
    rendered = code
    void renderMermaid(code).then((result) => {
      if (rendered !== code) return
      figure.classList.toggle('mermaid-error', 'error' in result)
      if ('error' in result) figure.textContent = result.error
      else figure.innerHTML = result.svg
    })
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
