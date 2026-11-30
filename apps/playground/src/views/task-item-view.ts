import type { Node } from 'prosemirror-model'
import type { NodeViewConstructor } from 'prosemirror-view'

/** `list_item` view: items whose `checked` attr is not null get a checkbox that toggles it; plain items render as before. */
export const taskItemView: NodeViewConstructor = (initial, view, getPos) => {
  let node = initial
  let box: HTMLInputElement | null = null

  const dom = document.createElement('li')
  const contentDOM = document.createElement('div')
  contentDOM.className = 'li-content'
  dom.append(contentDOM)

  function sync(n: Node): void {
    const checked = n.attrs.checked as boolean | null
    dom.classList.toggle('task', checked !== null)
    if (checked === null) {
      box?.remove()
      box = null
      return
    }
    if (!box) {
      box = document.createElement('input')
      box.type = 'checkbox'
      box.contentEditable = 'false'
      // `change` rather than `click`: cancelling a click would make the browser revert the box after the doc update.
      box.addEventListener('change', () => {
        const pos = getPos()
        if (pos === undefined || !box) return
        view.dispatch(view.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, checked: box.checked }))
      })
      dom.prepend(box)
    }
    box.checked = checked
  }
  sync(node)

  return {
    dom,
    contentDOM,
    update(next) {
      if (next.type !== node.type) return false
      node = next
      sync(next)
      return true
    },
    stopEvent: (e) => e.target === box,
  }
}
