/** Options of {@link createTextEditor}. */
export interface TextEditorOptions {
  /** Called with the edited text when the user commits (Save button or Mod-Enter). */
  onCommit(value: string): void
  /** Called after the editor closes, whether committed or cancelled. */
  onClose(): void
}

/** A small textarea with Save / Cancel, used by atom node views to edit one attribute. Hidden until {@link TextEditor.open}. */
export interface TextEditor {
  dom: HTMLElement
  open(value: string): void
  close(): void
  isOpen(): boolean
}

/** Create the editor widget; Escape cancels, Mod-Enter commits. */
export function createTextEditor({ onCommit, onClose }: TextEditorOptions): TextEditor {
  const dom = document.createElement('div')
  dom.className = 'atom-editor'
  dom.hidden = true
  const area = document.createElement('textarea')
  area.spellcheck = false
  const save = document.createElement('button')
  save.type = 'button'
  save.textContent = 'Save'
  const cancel = document.createElement('button')
  cancel.type = 'button'
  cancel.textContent = 'Cancel'
  const actions = document.createElement('div')
  actions.className = 'atom-editor-actions'
  actions.append(save, cancel)
  dom.append(area, actions)

  const close = () => {
    dom.hidden = true
    onClose()
  }
  const commit = () => {
    const value = area.value
    close()
    onCommit(value)
  }
  save.addEventListener('click', commit)
  cancel.addEventListener('click', close)
  area.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') close()
    else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) commit()
    else return
    e.preventDefault()
  })

  return {
    dom,
    open(value) {
      area.value = value
      area.rows = Math.max(3, value.split('\n').length + 1)
      dom.hidden = false
      area.focus()
    },
    close() {
      if (!dom.hidden) close()
    },
    isOpen: () => !dom.hidden,
  }
}
