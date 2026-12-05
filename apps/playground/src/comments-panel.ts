import { type CommentCard, formatCommentsExport } from './comments.ts'

/** Callbacks of {@link createCommentsPanel}. */
export interface CommentsPanelHandlers {
  /** Add a comment with `text` on the current selection of the last active pane. */
  onAdd(text: string): void
  onSelect(id: string): void
  onDelete(id: string): void
}

/** What the panel shows; see {@link CommentsPanel.render}. */
export interface CommentsView {
  cards: readonly CommentCard[]
  selected: string | null
  /** Describes the selection a new comment would cover, or `null` when there is none. */
  target: string | null
}

/** The collapsible comment sidebar. */
export interface CommentsPanel {
  render(view: CommentsView): void
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag)
  node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

const pos = (p: { line: number; column: number }) => `L${p.line}:${p.column}`

/** Build the sidebar inside `parent` (the form stays mounted; only the list re-renders). */
export function createCommentsPanel(parent: HTMLElement, handlers: CommentsPanelHandlers): CommentsPanel {
  const form = el('form', 'comment-form')
  const target = el('div', 'comment-target')
  const input = el('textarea', 'comment-input')
  input.rows = 2
  input.placeholder = 'Comment on the selection…'
  const add = el('button', 'comment-add', 'Add comment')
  add.type = 'submit'
  const copy = el('button', 'comment-copy', 'Copy all')
  copy.type = 'button'
  copy.title = 'Copy every comment as plain text (Comment N (Line #a:c-#b:c) + text)'
  const actions = el('div', 'comment-actions')
  actions.append(copy, add)
  form.append(target, input, actions)
  const list = el('ol', 'comment-list')
  parent.append(form, list)

  let canAdd = false
  let current: readonly CommentCard[] = []
  let copyTimer: ReturnType<typeof setTimeout> | undefined
  copy.addEventListener('click', async () => {
    let label = 'Copied'
    try {
      await navigator.clipboard.writeText(formatCommentsExport(current))
    } catch {
      label = 'Copy failed'
    }
    copy.textContent = label
    clearTimeout(copyTimer)
    copyTimer = setTimeout(() => (copy.textContent = 'Copy all'), 1500)
  })
  form.addEventListener('submit', (e) => {
    e.preventDefault()
    if (!canAdd) return
    handlers.onAdd(input.value.trim() || '(no text)')
    input.value = ''
  })
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) form.requestSubmit()
  })
  list.addEventListener('click', (e) => {
    const t = e.target as HTMLElement
    const card = t.closest<HTMLElement>('[data-comment]')
    if (!card) return
    if (t.closest('.comment-delete')) handlers.onDelete(card.dataset.comment!)
    else handlers.onSelect(card.dataset.comment!)
  })

  let lastKey = ''
  return {
    render({ cards, selected, target: what }) {
      canAdd = what !== null
      current = cards
      copy.disabled = !cards.length
      add.disabled = !canAdd
      target.textContent = what ? `On: ${what}` : 'Select text in either pane to comment on it.'
      const key = JSON.stringify([selected, cards.map((c) => [c.anchor, c.current, c.source])])
      if (key === lastKey) return
      lastKey = key
      list.replaceChildren(
        ...cards.map(({ anchor, current, source }) => {
          const li = el('li', `comment-card${anchor.id === selected ? ' is-active' : ''}${anchor.orphaned ? ' is-orphan' : ''}`)
          li.dataset.comment = anchor.id
          li.tabIndex = 0
          const head = el('div', 'comment-head')
          head.append(el('span', 'comment-id', anchor.id))
          if (anchor.orphaned) head.append(el('span', 'comment-orphan', 'orphaned'))
          const del = el('button', 'comment-delete', '×')
          del.type = 'button'
          del.title = 'Delete comment'
          head.append(del)
          li.append(head, el('div', 'comment-text', anchor.data.text), el('blockquote', 'comment-quote', anchor.data.quote))
          if (!anchor.orphaned && current !== anchor.data.quote) li.append(el('div', 'comment-now', `now: ${current}`))
          const where = el('div', 'comment-where')
          where.append(
            el('span', '', `doc ${anchor.from}–${anchor.to}`),
            el('span', '', source ? `src ${pos(source.start)}–${pos(source.end)} (${source.from}–${source.to})` : 'src: waiting for sync'),
          )
          li.append(where)
          return li
        }),
      )
      if (!cards.length) list.append(el('li', 'comment-empty', 'No comments yet.'))
    },
  }
}
