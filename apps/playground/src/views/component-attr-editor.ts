import { type ComponentTarget, componentAt, setComponentAttrs } from '@lyonbot/prosemirror-lossless-markdown/components'
import { htmlTagAttributes } from '@lyonbot/prosemirror-lossless-markdown/helpers'
import { Plugin } from 'prosemirror-state'
import type { EditorView } from 'prosemirror-view'

/** Attribute names in display order: declared ones first (with their defaults as placeholders), then the others the tag writes. */
function fieldNames(t: ComponentTarget): string[] {
  return [...new Set([...Object.keys(t.declared), ...Object.keys(t.attrs)])]
}

/** Whether the tag itself writes `name` (a declared attribute may only have its default). */
const written = (t: ComponentTarget, name: string) => name in htmlTagAttributes(t.source)

/**
 * A small bar under the component element at the selection (a mark run the caret is in or at, an
 * entered empty chip, a selected atom or block): one field per declared or written attribute and a
 * row to add one. A change runs `setComponentAttrs`, which rewrites only that attribute's bytes in
 * the opening tag. Works for every component and for the custom-element fallback.
 */
export function componentAttrEditor(): Plugin {
  return new Plugin({
    view(view: EditorView) {
      const dom = document.createElement('div')
      dom.className = 'component-popover'
      dom.hidden = true
      document.body.append(dom)
      dom.addEventListener('mousedown', (e) => {
        if (!(e.target instanceof HTMLInputElement)) e.preventDefault()
      })

      let target: ComponentTarget | null = null

      const apply = (changes: Record<string, string | null>) => {
        if (!target) return
        setComponentAttrs(changes, { type: target.type })(view.state, view.dispatch)
      }

      const field = (name: string, value: string, placeholder: string, removable: boolean): HTMLElement => {
        const row = document.createElement('label')
        row.className = 'component-field'
        const key = document.createElement('span')
        key.textContent = name
        const input = document.createElement('input')
        input.value = value
        input.placeholder = placeholder
        input.dataset.attr = name
        input.size = Math.max(4, Math.min(16, value.length + 1))
        input.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            input.dispatchEvent(new Event('change'))
          } else if (e.key === 'Escape') view.focus()
        })
        input.addEventListener('change', () => {
          if (input.value !== value) apply({ [name]: input.value })
        })
        row.append(key, input)
        if (removable) {
          const remove = document.createElement('button')
          remove.type = 'button'
          remove.textContent = '×'
          remove.title = `Remove ${name}`
          remove.addEventListener('click', () => apply({ [name]: null }))
          row.append(remove)
        }
        return row
      }

      const render = () => {
        const t = target!
        const focused = (document.activeElement as HTMLElement | null)?.dataset?.attr
        const head = document.createElement('code')
        head.className = 'component-tag'
        head.textContent = `<${t.tag}>`
        head.title = t.generic ? 'unregistered custom element (customElements fallback)' : `component ${t.type}`
        const fields = fieldNames(t).map((n) => field(n, written(t, n) ? (t.attrs[n] ?? '') : '', t.declared[n] ?? '', written(t, n)))
        const add = document.createElement('input')
        add.className = 'component-add'
        add.placeholder = '+ name=value'
        add.dataset.attr = '+'
        add.addEventListener('keydown', (e) => {
          if (e.key !== 'Enter') return
          e.preventDefault()
          const m = /^\s*([A-Za-z_:][\w.:-]*)\s*(?:=\s*(.*))?$/.exec(add.value)
          if (m) apply({ [m[1]!]: (m[2] ?? '').replace(/^(["'])(.*)\1$/, '$2') })
        })
        dom.replaceChildren(head, ...fields, add)
        if (focused) dom.querySelector<HTMLInputElement>(`input[data-attr="${CSS.escape(focused)}"]`)?.focus()
      }

      const place = () => {
        if (!target) return
        const r = view.coordsAtPos(target.from)
        dom.style.left = `${Math.max(4, Math.min(r.left, window.innerWidth - dom.offsetWidth - 8))}px`
        dom.style.top = `${r.bottom + 4}px`
      }

      let blurTimer: ReturnType<typeof setTimeout> | undefined
      const update = () => {
        const inside = dom.contains(document.activeElement)
        if (!view.hasFocus() && !inside) {
          // Focus may be on its way into the bar (blur fires, and the editor may update, before the field gets focus).
          clearTimeout(blurTimer)
          blurTimer = setTimeout(() => {
            if (view.hasFocus() || dom.contains(document.activeElement)) return
            target = null
            dom.hidden = true
          }, 0)
          return
        }
        const next = componentAt(view.state)
        if (!next && inside && target) return // keep the bar while its own field has focus
        const changed = JSON.stringify(next && [next.type, next.from, next.source]) !== JSON.stringify(target && [target.type, target.from, target.source])
        target = next
        dom.hidden = !target
        if (!target) return
        if (changed) render()
        place()
      }
      const onBlur = () => update()
      view.dom.addEventListener('blur', onBlur)
      view.dom.addEventListener('focus', update)
      dom.addEventListener('focusout', onBlur)
      window.addEventListener('scroll', place, true)
      update()
      return {
        update,
        destroy() {
          clearTimeout(blurTimer)
          view.dom.removeEventListener('blur', onBlur)
          view.dom.removeEventListener('focus', update)
          window.removeEventListener('scroll', place, true)
          dom.remove()
        },
      }
    },
  })
}
