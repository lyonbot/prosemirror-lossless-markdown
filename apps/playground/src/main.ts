import { type Bound, createSourceMap, fromMarkdown } from '@lyonbot/prosemirror-lossless-markdown'
import { docToSource, sourceToDoc } from './caret-sync.ts'
import { lineDiff, renderDiff } from './diff.ts'
import { converterFor } from './offsets.ts'
import { playgroundOptions } from './options.ts'
import { defaultSampleName, samples } from './samples.ts'
import { createSourcePane } from './source-pane.ts'
import { renderStatus, type StatusInfo } from './status.ts'
import { type SyncResult, roundTripCheck, serialise, serialiserAvailable } from './sync.ts'
import { createWysiwygPane } from './wysiwyg-pane.ts'
import './style.css'

const SOURCE_DEBOUNCE_MS = 150
const WYSIWYG_DEBOUNCE_MS = 200

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T

/** The `Bound` both panes are expected to show; replaced on every successful load or write-back. */
let bound: Bound = fromMarkdown('', playgroundOptions.fromMarkdown)
let baseline = ''
let lastSync: SyncResult | null = null
let roundTrip: StatusInfo['roundTrip'] = 'unavailable'
let driver: 'source' | 'wysiwyg' = 'source'
let sourceTimer: number | undefined
let wysiwygTimer: number | undefined

const banner = $('banner')
const diffPanel = $('diff-panel')

const source = createSourcePane({
  parent: $('source'),
  onUpdate({ docChanged, fromUser }) {
    if (source.hasFocus()) driver = 'source'
    if (docChanged && fromUser) {
      window.clearTimeout(sourceTimer)
      sourceTimer = window.setTimeout(reloadFromSource, SOURCE_DEBOUNCE_MS)
      renderDiffNow()
    }
    refresh()
  },
})

const wysiwyg = createWysiwygPane({
  parent: $('wysiwyg'),
  doc: bound.doc,
  nodeViews: playgroundOptions.nodeViews,
  plugins: playgroundOptions.plugins,
  onUpdate({ docChanged, fromUser }) {
    if (wysiwyg.hasFocus()) driver = 'wysiwyg'
    if (docChanged && fromUser) {
      window.clearTimeout(wysiwygTimer)
      wysiwygTimer = window.setTimeout(writeBack, WYSIWYG_DEBOUNCE_MS)
    }
    refresh()
  },
})

/** Adopt `next` as the shared bound: update the WYSIWYG doc and the round-trip indicator. */
function adopt(next: Bound): void {
  bound = next
  wysiwyg.setDoc(next.doc)
  roundTrip = roundTripCheck(next)
}

function reloadFromSource(): void {
  const text = source.getSource()
  if (text === bound.source) return
  window.clearTimeout(wysiwygTimer)
  lastSync = null
  adopt(fromMarkdown(text, playgroundOptions.fromMarkdown))
  refresh()
}

/** WYSIWYG → source: serialise against the current bound and patch the source pane with the minimal change. */
function writeBack(): void {
  const res = serialise(wysiwyg.getDoc(), bound)
  lastSync = res
  showBanner(res)
  if (res.status === 'ok') {
    const change = minimalChange(bound.source, res.markdown)
    bound = res.bound
    if (change) source.patchSource(change)
    renderDiffNow()
  }
  refresh()
}

/** Smallest single replacement turning `a` into `b`, never splitting a CRLF pair. */
function minimalChange(a: string, b: string): { from: number; to: number; insert: string } | null {
  if (a === b) return null
  let start = 0
  const max = Math.min(a.length, b.length)
  while (start < max && a[start] === b[start]) start++
  if (start > 0 && a[start - 1] === '\r' && (a[start] === '\n' || b[start] === '\n')) start--
  let endA = a.length
  let endB = b.length
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--
    endB--
  }
  if (endA < a.length && a[endA] === '\n' && a[endA - 1] === '\r') {
    endA++
    endB++
  }
  return { from: start, to: endA, insert: b.slice(start, endB) }
}

function showBanner(res: SyncResult | null): void {
  banner.hidden = !res || res.status === 'ok'
  if (!res || res.status === 'ok') return
  banner.className = res.status === 'error' ? 'bad' : 'warn'
  banner.textContent =
    res.status === 'unavailable'
      ? 'Serialiser not available yet: the package does not export toMarkdown. WYSIWYG edits are not written to the source.'
      : `toMarkdown threw: ${res.error instanceof Error ? res.error.message : String(res.error)}`
}

function renderDiffNow(): void {
  if (!diffPanel.hidden) renderDiff($('diff'), lineDiff(baseline, source.getSource()))
}

/** Re-derive secondary carets and the status bar from the current state of both panes. */
function refresh(): void {
  const text = source.getSource()
  const inSync = text === bound.source && wysiwyg.getDoc().eq(bound.doc)
  const conv = converterFor(text)
  const status: StatusInfo = {
    driver,
    inSync,
    source: null,
    pm: null,
    serialiser: lastSync?.status ?? (serialiserAvailable ? 'idle' : 'unavailable'),
    faithful: lastSync?.faithful ?? null,
    info: lastSync?.info ?? {},
    roundTrip,
    diagnostics: bound.diagnostics.length,
  }
  const sourceSel = source.selection()
  const pmSel = wysiwyg.selection()

  if (!inSync) {
    source.setSecondary(null)
    wysiwyg.setSecondary(null)
    status.source = { position: conv.lines.positionAt(sourceSel.to), offset: sourceSel.to, mapped: false }
    status.pm = { ...pmSel, mapped: false }
  } else {
    const map = createSourceMap(bound)
    if (driver === 'source') {
      const mapped = sourceToDoc(map, sourceSel)
      source.setSecondary(null)
      wysiwyg.setSecondary(mapped, true)
      status.source = { position: conv.lines.positionAt(sourceSel.to), offset: sourceSel.to, mapped: false }
      status.pm = { ...mapped, mapped: true }
    } else {
      const mapped = docToSource(map, pmSel)
      wysiwyg.setSecondary(null)
      source.setSecondary(mapped, true)
      status.source = { position: conv.lines.positionAt(mapped.to), offset: mapped.to, mapped: true }
      status.pm = { ...pmSel, mapped: false }
    }
  }
  renderStatus($('status'), status)
}

function loadSample(name: string): void {
  const sample = samples.find((s) => s.name === name)
  if (!sample) return
  window.clearTimeout(sourceTimer)
  window.clearTimeout(wysiwygTimer)
  source.setSource(sample.text)
  baseline = sample.text
  lastSync = null
  showBanner(null)
  adopt(fromMarkdown(sample.text, playgroundOptions.fromMarkdown))
  renderDiffNow()
  refresh()
}

const select = $<HTMLSelectElement>('sample')
for (const s of samples) select.append(new Option(s.name, s.name, false, s.name === defaultSampleName))
select.addEventListener('change', () => loadSample(select.value))

$('toggle-diff').addEventListener('click', (e) => {
  diffPanel.hidden = !diffPanel.hidden
  ;(e.currentTarget as HTMLElement).setAttribute('aria-expanded', String(!diffPanel.hidden))
  renderDiffNow()
})
$('reset-baseline').addEventListener('click', () => {
  baseline = source.getSource()
  renderDiffNow()
})

loadSample(samples.some((s) => s.name === defaultSampleName) ? defaultSampleName : (samples[0]?.name ?? ''))

if (import.meta.env.DEV) Object.assign(window, { playground: { source, wysiwyg, get bound() { return bound } } })
