import { htmlTagAttributes } from '@lyonbot/prosemirror-lossless-markdown'
import type { Mark, MarkSpec, MarkType, Node } from 'prosemirror-model'
import { type EditorState, Plugin } from 'prosemirror-state'
import type { EditorView } from 'prosemirror-view'
import { createTextEditor } from '../atom-editor.ts'

/** `toDOM` for an `htmlInlineMark` badge: an inline chip coloured by the opening tag's `tone` attr. */
export const badgeMarkDOM: NonNullable<MarkSpec['toDOM']> = (mark) => {
  const open = String(mark.attrs.open)
  const tone = htmlTagAttributes(open).tone
  return ['span', { class: 'inline-badge-mark', 'data-open': open, title: open, ...(tone ? { 'data-tone': tone } : {}) }, 0]
}

/** The run `[from, to)` of `type` around the caret (text right after it first, then right before it), with its mark. */
function markAround(state: EditorState, type: MarkType): { from: number; to: number; mark: Mark } | null {
  const { $from, empty } = state.selection
  if (!empty || !$from.parent.inlineContent) return null
  const parent = $from.parent
  const start = $from.start()
  const offsets: [number, Node][] = []
  parent.forEach((child, offset) => offsets.push([offset, child]))
  const at = $from.parentOffset
  const hit = offsets.find(([o, n]) => o <= at && at < o + n.nodeSize && type.isInSet(n.marks)) ?? offsets.find(([o, n]) => o + n.nodeSize === at && type.isInSet(n.marks))
  if (!hit) return null
  const mark = type.isInSet(hit[1].marks)!
  let i = offsets.indexOf(hit)
  let j = i
  while (i > 0 && mark.isInSet(offsets[i - 1]![1].marks)) i--
  while (j + 1 < offsets.length && mark.isInSet(offsets[j + 1]![1].marks)) j++
  const [lastOffset, last] = offsets[j]!
  return { from: start + offsets[i]![0], to: start + lastOffset + last.nodeSize, mark }
}

/**
 * While the caret is inside a run of mark `name` (an `htmlInlineMark`), shows
 * a small button under it naming the opening tag; clicking it edits the raw
 * `open` attr in the shared text editor. The `close` hint is kept.
 */
export function htmlMarkEditor(name: string): Plugin {
  return new Plugin({
    view(view: EditorView) {
      const type = view.state.schema.marks[name]!
      const dom = document.createElement('div')
      dom.className = 'html-mark-popover'
      dom.hidden = true
      const button = document.createElement('button')
      button.type = 'button'
      type Run = { from: number; to: number; mark: Mark }
      let current: Run | null = null
      let editing: Run | null = null
      const editor = createTextEditor({
        onCommit(open) {
          if (!editing || open === editing.mark.attrs.open) return
          const { from, to, mark } = editing
          view.dispatch(view.state.tr.addMark(from, to, type.create({ ...mark.attrs, open })))
        },
        onClose: () => view.focus(),
      })
      dom.append(button, editor.dom)
      document.body.append(dom)
      button.addEventListener('mousedown', (e) => e.preventDefault())
      button.addEventListener('click', () => {
        editing = current
        if (editing) editor.open(String(editing.mark.attrs.open))
      })

      const place = () => {
        if (!current) return
        const r = view.coordsAtPos(current.from)
        dom.style.left = `${r.left}px`
        dom.style.top = `${r.bottom + 4}px`
      }
      const update = () => {
        if (editor.isOpen()) return
        current = view.hasFocus() || dom.contains(document.activeElement) ? markAround(view.state, type) : null
        dom.hidden = !current
        if (!current) return
        button.textContent = `${String(current.mark.attrs.open)} ✎`
        place()
      }
      const onBlur = () => setTimeout(update, 0)
      view.dom.addEventListener('blur', onBlur)
      view.dom.addEventListener('focus', update)
      window.addEventListener('scroll', place, true)
      update()
      return {
        update,
        destroy() {
          view.dom.removeEventListener('blur', onBlur)
          view.dom.removeEventListener('focus', update)
          window.removeEventListener('scroll', place, true)
          dom.remove()
        },
      }
    },
  })
}
