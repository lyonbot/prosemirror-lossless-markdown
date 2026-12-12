import type { NodeViewConstructor } from 'prosemirror-view'
import { createTextEditor } from '../atom-editor.ts'

/** Top-level `key: value` (YAML) or `key = value` (TOML) lines, for a read-only summary only; nested values, lists and multi-line scalars are ignored. */
export function summarise(format: string, value: string): [string, string][] {
  const line = format === 'toml' ? /^([\w.-]+)\s*=\s*(.*)$/ : format === 'yaml' ? /^([\w.-]+)\s*:\s*(.*)$/ : null
  if (!line) return []
  const out: [string, string][] = []
  for (const text of value.split('\n')) {
    const m = line.exec(text)
    if (m) out.push([m[1]!, m[2]!.trim()])
  }
  return out
}

/**
 * The playground's default front matter editor, deliberately small: the raw text in a textarea (the library
 * keeps `value` verbatim, comments and formatting included), a format switch, and a read-only summary of simple
 * top-level entries. A host that wants a form or table parses `value` itself and writes the text back.
 */
export function frontmatterView(formats: readonly string[]): NodeViewConstructor {
  return (initial, view, getPos) => {
    let node = initial

    const dom = document.createElement('div')
    dom.className = 'atom-view frontmatter-view'
    dom.contentEditable = 'false'

    const head = document.createElement('div')
    head.className = 'atom-head'
    const label = document.createElement('span')
    label.className = 'atom-label'
    label.textContent = 'front matter'
    const format = document.createElement('select')
    format.title = 'Front matter format (changes the fence lines)'
    for (const f of formats) format.append(new Option(f, f))
    const edit = document.createElement('button')
    edit.type = 'button'
    edit.textContent = 'Edit'
    const remove = document.createElement('button')
    remove.type = 'button'
    remove.className = 'frontmatter-remove'
    remove.textContent = 'Remove'
    head.append(label, format, edit, remove)

    const body = document.createElement('div')
    body.className = 'frontmatter-body'
    body.title = 'Click to edit'

    const set = (attrs: Record<string, unknown>) => {
      const pos = getPos()
      if (pos === undefined) return
      view.dispatch(view.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, ...attrs }))
    }
    const editor = createTextEditor({
      onCommit: (value) => value !== node.attrs.value && set({ value }),
      onClose: () => view.focus(),
    })
    const open = () => editor.open(node.attrs.value as string)
    edit.addEventListener('click', open)
    body.addEventListener('click', open)
    format.addEventListener('change', () => set({ format: format.value }))
    remove.addEventListener('click', () => {
      const pos = getPos()
      if (pos !== undefined) view.dispatch(view.state.tr.delete(pos, pos + node.nodeSize))
    })
    dom.append(head, body, editor.dom)

    function render(): void {
      const value = node.attrs.value as string
      format.value = node.attrs.format as string
      const entries = summarise(format.value, value)
      body.replaceChildren()
      if (value.trim() === '') body.textContent = '(empty)'
      else if (entries.length === 0) {
        const pre = document.createElement('pre')
        pre.textContent = value
        body.append(pre)
      } else {
        for (const [key, val] of entries) {
          const k = document.createElement('span')
          k.className = 'frontmatter-key'
          k.textContent = key
          const v = document.createElement('span')
          v.className = 'frontmatter-val'
          v.textContent = val
          body.append(k, v)
        }
      }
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
      stopEvent: (e) => editor.dom.contains(e.target as Node) || e.target === edit || e.target === format || e.target === remove,
      ignoreMutation: () => true,
    }
  }
}
