import type { Bound, SourceMap } from '@lyonbot/prosemirror-lossless-markdown'
import { docToSource, sourceToDoc } from './caret-sync.ts'
import { lineDiff, renderDiff } from './diff.ts'
import { playgroundOptions } from './options.ts'
import { defaultSampleName, samples } from './samples.ts'
import { createSourcePane } from './source-pane.ts'
import { renderStatus, type StatusInfo } from './status.ts'
import { type SyncResult, roundTripCheck, serialise } from './sync.ts'
import { createTableToolbar } from './table-toolbar.ts'
import { createWysiwygPane } from './wysiwyg-pane.ts'
import './style.css'

const { markdown } = playgroundOptions

const SOURCE_DEBOUNCE_MS = 150
const WYSIWYG_DEBOUNCE_MS = 200
/** Quiet period before the round-trip indicator is recomputed. */
const ROUND_TRIP_DELAY_MS = 400
/** Quiet period is at least this many times the last conversion time, so big documents are not re-converted on every pause. */
const DEBOUNCE_COST_FACTOR = 3

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T

/** The `Bound` both panes are expected to show; replaced on every successful load or write-back. */
let bound: Bound = markdown.fromMarkdown('')
let baseline = ''
let lastSync: SyncResult | null = null
let roundTrip: StatusInfo['roundTrip'] = 'pending'
let roundTripTimer: number | undefined
let parseMs: number | null = null
let serialiseMs: number | null = null
let driver: 'source' | 'wysiwyg' = 'source'
let sourceTimer: number | undefined
/** A source edit is waiting for its debounced reload. */
let reloadPending = false
let wysiwygTimer: number | undefined
/** A WYSIWYG edit is waiting for its debounced write-back. */
let writePending = false

const banner = $('banner')
const diffPanel = $('diff-panel')

const source = createSourcePane({
  parent: $('source'),
  onUpdate({ docChanged, fromUser }) {
    if (source.hasFocus()) driver = 'source'
    if (docChanged && fromUser) {
      window.clearTimeout(sourceTimer)
      reloadPending = true
      sourceTimer = window.setTimeout(reloadFromSource, debounce(SOURCE_DEBOUNCE_MS, parseMs))
      renderDiffNow()
    }
    refresh()
  },
})

const wysiwyg = createWysiwygPane({
  parent: $('wysiwyg'),
  schema: markdown.schema,
  doc: bound.doc,
  nodeViews: playgroundOptions.nodeViews,
  plugins: playgroundOptions.plugins,
  onUpdate({ docChanged, fromUser }) {
    if (wysiwyg.hasFocus()) driver = 'wysiwyg'
    tableToolbar.update(wysiwyg.view.state)
    if (docChanged && fromUser) {
      window.clearTimeout(wysiwygTimer)
      writePending = true
      wysiwygTimer = window.setTimeout(writeBack, debounce(WYSIWYG_DEBOUNCE_MS, serialiseMs))
    }
    refresh()
  },
})

const tableToolbar = createTableToolbar($('table-tools'), wysiwyg.view)

const debounce = (base: number, lastMs: number | null): number => Math.max(base, DEBOUNCE_COST_FACTOR * (lastMs ?? 0))

let memoMap: { bound: Bound; map: SourceMap } | null = null

/** Source map of `b`, memoised so selection changes do not rebuild it. */
function mapFor(b: Bound): SourceMap {
  if (memoMap?.bound !== b) memoMap = { bound: b, map: markdown.createSourceMap(b) }
  return memoMap.map
}

/** `fromMarkdown` with the duration recorded for the status bar. */
function parse(text: string): Bound {
  const t0 = performance.now()
  const next = markdown.fromMarkdown(text)
  parseMs = performance.now() - t0
  return next
}

/** How many earlier bounds are remembered for exact undo. */
const RECENT_LIMIT = 20
/** Earlier `Bound`s, newest first. A WYSIWYG doc equal to one of them is paired with that exact source, so undo restores bytes the serialiser could not reproduce. */
let recent: Bound[] = []
/** Debug switch: when false every write-back goes through `toMarkdown`. */
let reuseRecent = true

function remember(b: Bound): void {
  recent = [b, ...recent.filter((r) => r !== b)].slice(0, RECENT_LIMIT)
}

/** Adopt `next` as the shared bound: update the WYSIWYG doc and the round-trip indicator. */
function adopt(next: Bound): void {
  bound = next
  recent = []
  remember(next)
  wysiwyg.setDoc(next.doc)
  scheduleRoundTrip()
}

/** The round-trip check re-parses and re-serialises the whole source, so it runs only after a quiet period (on the then-current `bound`) and never delays the edit that triggered it. */
function scheduleRoundTrip(): void {
  window.clearTimeout(roundTripTimer)
  roundTrip = 'pending'
  roundTripTimer = window.setTimeout(() => {
    roundTrip = roundTripCheck(markdown, bound)
    refresh()
  }, ROUND_TRIP_DELAY_MS)
}

function reloadFromSource(): void {
  reloadPending = false
  const text = source.getSource()
  if (text === bound.source) return
  window.clearTimeout(wysiwygTimer)
  writePending = false
  lastSync = null
  showBanner(null)
  adopt(parse(text))
  refresh()
}

/**
 * WYSIWYG → source: serialise against the current bound and patch the source pane with the minimal change.
 * When the result is not faithful, the best-effort Markdown is still written and the re-parsed document
 * replaces the WYSIWYG content so both panes agree (the edit that could not be expressed is visibly lost).
 */
function writeBack(): void {
  writePending = false
  if (source.getSource() !== bound.source) return reloadFromSource()
  const doc = wysiwyg.getDoc()
  const earlier = reuseRecent ? recent.find((r) => r !== bound && r.doc.eq(doc)) : undefined
  const res: SyncResult = earlier
    ? { status: 'ok', markdown: earlier.source, bound: earlier, faithful: true, info: { escalation: 'none' }, ms: 0 }
    : serialise(markdown, doc, bound)
  lastSync = res
  serialiseMs = res.ms
  showBanner(res)
  if (res.status === 'ok') {
    const change = minimalChange(bound.source, res.markdown)
    bound = res.bound
    remember(bound)
    if (change) source.patchSource(change)
    if (!res.faithful) wysiwyg.setDoc(bound.doc, { undoable: true })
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
  const problem = res && (res.status === 'error' || !res.faithful)
  banner.hidden = !problem
  if (!res || !problem) return
  if (res.status === 'error') {
    banner.className = 'bad'
    banner.textContent = `toMarkdown threw: ${res.error instanceof Error ? res.error.message : String(res.error)}. The source was not updated.`
  } else {
    banner.className = 'warn'
    banner.textContent = `Markdown cannot express this edit exactly (escalation: ${res.info.escalation}). The best-effort Markdown was written to the source and the WYSIWYG pane now shows how it parses back.`
  }
}

function renderDiffNow(): void {
  if (!diffPanel.hidden) renderDiff($('diff'), lineDiff(baseline, source.getSource()))
}

/** Re-derive secondary carets and the status bar from the current state of both panes. */
function refresh(): void {
  const text = source.getSource()
  const inSync = text === bound.source && wysiwyg.getDoc().eq(bound.doc)
  const status: StatusInfo = {
    driver,
    inSync,
    source: null,
    pm: null,
    serialiser: writePending ? 'pending' : (lastSync?.status ?? 'idle'),
    faithful: lastSync?.faithful ?? null,
    info: lastSync?.info ?? {},
    roundTrip,
    diagnostics: bound.diagnostics.length,
    timings: { parse: parseMs, serialise: serialiseMs },
  }
  const sourceSel = source.selection()
  const pmSel = wysiwyg.selection()

  if (!inSync) {
    source.setSecondary(null)
    wysiwyg.setSecondary(null)
    status.source = { position: source.positionAt(sourceSel.to), offset: sourceSel.to, mapped: false }
    status.pm = { ...pmSel, mapped: false }
  } else {
    const map = mapFor(bound)
    if (driver === 'source') {
      const mapped = sourceToDoc(map, sourceSel)
      source.setSecondary(null)
      wysiwyg.setSecondary(mapped, true)
      status.source = { position: source.positionAt(sourceSel.to), offset: sourceSel.to, mapped: false }
      status.pm = { ...mapped, mapped: true }
    } else {
      const mapped = docToSource(map, pmSel)
      wysiwyg.setSecondary(null)
      source.setSecondary(mapped, true)
      status.source = { position: source.positionAt(mapped.to), offset: mapped.to, mapped: true }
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
  reloadPending = false
  writePending = false
  source.setSource(sample.text)
  baseline = sample.text
  lastSync = null
  showBanner(null)
  adopt(parse(sample.text))
  renderDiffNow()
  refresh()
}

/**
 * Moving focus to the other pane first completes the pending conversion of the pane being left,
 * so an edit is never discarded by the other pane's reload and both panes edit the same source.
 */
$('source').addEventListener('focusin', () => {
  if (!writePending) return
  window.clearTimeout(wysiwygTimer)
  writeBack()
})
$('wysiwyg').addEventListener('focusin', () => {
  if (!reloadPending) return
  window.clearTimeout(sourceTimer)
  reloadFromSource()
})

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

if (import.meta.env.DEV) Object.assign(window, { playground: { source, wysiwyg, get bound() { return bound }, setReuseRecent: (on: boolean) => void (reuseRecent = on) } })
