import type { LinePosition } from '@lyonbot/markdown-cst'

/** Everything the status bar displays. */
export interface StatusInfo {
  /** Which pane owns the real caret. */
  driver: 'source' | 'wysiwyg'
  /** Whether both panes currently show the same `Bound`, i.e. caret mapping is valid. */
  inSync: boolean
  source: { position: LinePosition; offset: number; mapped: boolean } | null
  pm: { from: number; to: number; mapped: boolean } | null
  serialiser: 'unavailable' | 'ok' | 'error' | 'idle'
  faithful: boolean | null
  info: Record<string, unknown>
  roundTrip: 'identical' | 'differs' | 'unavailable' | 'error'
  diagnostics: number
}

function item(label: string, value: string, cls = ''): HTMLElement {
  const el = document.createElement('span')
  el.className = `status-item ${cls}`.trim()
  const l = document.createElement('span')
  l.className = 'status-label'
  l.textContent = label
  const v = document.createElement('span')
  v.className = 'status-value'
  v.textContent = value
  el.append(l, v)
  return el
}

const infoValue = (v: unknown): string => (typeof v === 'string' ? v : (JSON.stringify(v) ?? String(v)))

/** Render `s` into `el`, replacing its content. Unknown serialiser info fields are shown generically as `key value`. */
export function renderStatus(el: HTMLElement, s: StatusInfo): void {
  const items: HTMLElement[] = []
  if (s.source) {
    const { position, offset, mapped } = s.source
    items.push(item('source', `${position.line}:${position.column} · offset ${offset}${mapped ? ' (mapped)' : ''}`, 'status-source'))
  }
  if (s.pm) items.push(item('PM pos', `${s.pm.from === s.pm.to ? s.pm.from : `${s.pm.from}–${s.pm.to}`}${s.pm.mapped ? ' (mapped)' : ''}`, 'status-pm'))
  items.push(item('carets', s.inSync ? `synced, ${s.driver} drives` : 'panes differ (mapping off)', s.inSync ? 'ok' : 'warn'))
  items.push(item('serialiser', s.serialiser, s.serialiser === 'ok' ? 'ok' : s.serialiser === 'idle' ? '' : 'warn'))
  items.push(item('faithful', s.faithful === null ? '–' : String(s.faithful), s.faithful === false ? 'warn' : ''))
  items.push(item('round-trip', s.roundTrip, s.roundTrip === 'identical' ? 'ok' : s.roundTrip === 'differs' || s.roundTrip === 'error' ? 'bad' : ''))
  if (s.diagnostics) items.push(item('diagnostics', String(s.diagnostics)))
  for (const [k, v] of Object.entries(s.info)) items.push(item(k, infoValue(v), 'status-info'))
  el.replaceChildren(...items)
}
