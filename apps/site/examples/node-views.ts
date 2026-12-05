// Browser-only examples (need a DOM). Type-checked by `pnpm --filter @lyonbot/site typecheck`.
// The playground has full versions: apps/playground/src/views/.
import { type ComponentRender, componentAttrs, markComponent } from '@lyonbot/prosemirror-lossless-markdown/components'
import type { NodeViewConstructor } from 'prosemirror-view'

// #region mermaid
/**
 * A `codeBlockNode` atom rendered as a diagram, with a textarea to edit `code`.
 * `render` is your diagram renderer (e.g. mermaid.render), returning SVG markup.
 */
export function diagramView(render: (code: string) => Promise<string>): NodeViewConstructor {
  return (node, view, getPos) => {
    const dom = document.createElement('figure')
    dom.contentEditable = 'false'
    const figure = document.createElement('div')
    const editor = document.createElement('textarea')
    editor.hidden = true
    dom.append(figure, editor)

    let code = ''
    const show = (next: string) => {
      if (next === code) return
      code = next
      void render(next).then((svg) => {
        if (code === next) figure.innerHTML = svg
      })
    }
    show(node.attrs.code as string)

    figure.addEventListener('click', () => {
      editor.value = code
      editor.hidden = false
      editor.focus()
    })
    editor.addEventListener('blur', () => {
      editor.hidden = true
      const pos = getPos()
      // One attr change: toMarkdown reprints only this fenced block.
      if (pos !== undefined && editor.value !== code) view.dispatch(view.state.tr.setNodeAttribute(pos, 'code', editor.value))
    })

    return {
      dom,
      update(next) {
        if (next.type !== node.type) return false
        show(next.attrs.code as string)
        return true
      },
      // Let the textarea handle its own keys and clicks.
      stopEvent: (e) => e.target === editor,
      ignoreMutation: () => true,
    }
  }
}
// #endregion mermaid

// #region callout
/** A `blockComponent` atom rendered as a card; attributes come from the raw HTML. */
export const calloutView: NodeViewConstructor = (node) => {
  const dom = document.createElement('aside')
  dom.contentEditable = 'false'
  const render = (n: typeof node) => {
    const html = n.attrs.html as string
    const { type = 'note', title = '' } = componentAttrs(n) ?? {}
    dom.className = `callout callout-${type}`
    // Read the text without running the HTML: parse it into an inert document.
    const body = new DOMParser().parseFromString(html, 'text/html').body.textContent?.trim() ?? ''
    dom.replaceChildren(Object.assign(document.createElement('strong'), { textContent: title }), Object.assign(document.createElement('p'), { textContent: body }))
  }
  render(node)
  return {
    dom,
    update(next) {
      if (next.type !== node.type) return false
      render(next)
      return true
    },
    ignoreMutation: () => true,
  }
}
// #endregion callout

// #region mention
/** An `atomComponent` rendered as a chip by a node view (a `render` option is often enough). */
export const mentionView: NodeViewConstructor = (node) => {
  const dom = document.createElement('span')
  dom.className = 'mention'
  dom.contentEditable = 'false'
  dom.textContent = `@${componentAttrs(node)?.name || '?'}`
  // No update(): ProseMirror recreates the view when the node changes.
  return { dom, ignoreMutation: () => true }
}
// #endregion mention

// #region badge
/** `render` for a `markComponent`: DOM attributes from the declared attrs; the content stays editable. */
export const badgeRender: ComponentRender<{ tone: string }> = ({ tone }) => ({ class: `badge badge-${tone}` })
// Or a full spec, with the 0 hole: ({ tone }) => ['mark', { class: tone }, 0]
export const badge = markComponent({ name: 'badge', match: 'x-badge', attrs: { tone: 'gray' }, render: badgeRender })
// #endregion badge
