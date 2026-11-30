import type { Command, EditorState } from 'prosemirror-state'
import { addColumnAfter, addRowAfter, deleteColumn, deleteRow, isInTable } from 'prosemirror-tables'
import type { EditorView } from 'prosemirror-view'
import { type Align, currentAlign, setColumnAlign } from './table-editing.ts'

const buttons: Array<{ label: string; title: string; command: Command }> = [
  { label: '+ Row', title: 'Add a row below', command: addRowAfter },
  { label: '- Row', title: 'Delete the row', command: deleteRow },
  { label: '+ Col', title: 'Add a column to the right', command: addColumnAfter },
  { label: '- Col', title: 'Delete the column', command: deleteColumn },
]

/**
 * Fill `parent` with table commands for the caret's table. Returns `update`, to call after every
 * editor state change: it disables buttons whose command does not apply and shows the column alignment.
 */
export function createTableToolbar(parent: HTMLElement, view: EditorView): { update(state: EditorState): void } {
  const refreshers: Array<(state: EditorState) => void> = []
  const run = (command: Command) => {
    command(view.state, view.dispatch, view)
    view.focus()
  }

  for (const { label, title, command } of buttons) {
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = label
    button.title = title
    // Keep the editor selection: focus would move to the button on mousedown.
    button.addEventListener('mousedown', (e) => e.preventDefault())
    button.addEventListener('click', () => run(command))
    parent.append(button)
    refreshers.push((state) => void (button.disabled = !command(state)))
  }

  const select = document.createElement('select')
  select.title = 'Column alignment'
  for (const [value, text] of [['', 'Align: none'], ['left', 'Align: left'], ['center', 'Align: center'], ['right', 'Align: right']] as const) select.append(new Option(text, value))
  select.addEventListener('change', () => run(setColumnAlign((select.value || null) as Align)))
  parent.append(select)
  refreshers.push((state) => {
    select.disabled = !isInTable(state)
    select.value = currentAlign(state) ?? ''
  })

  const update = (state: EditorState) => refreshers.forEach((r) => r(state))
  update(view.state)
  return { update }
}
