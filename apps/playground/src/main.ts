import type { Bound } from 'prosemirror-lossless-markdown'
import { removeAnchor, selectAnchor, setAnchors } from 'prosemirror-lossless-markdown/annotations'
import { type SourceReload, createBoundCache, sourceReloadMeta } from 'prosemirror-lossless-markdown/editor'
import { type SourceMap, applyEdits, diffText, docRangeToSource, sourceRangeToDoc } from 'prosemirror-lossless-markdown/source-map'
import { createCommentsPanel } from './comments-panel.ts'
import { type CommentCard, addComment, commentCards, commentMarks, commentsKey, commentsPlugin, loadComments, saveComments } from './comments.ts'
import { lineDiff, renderDiff } from './diff.ts'
import { playgroundOptions } from './options.ts'
import { defaultSampleName, samples } from './samples.ts'
import { createSourcePane } from './source-pane.ts'
import { changesFor } from './source-edits.ts'
import type { EditSummary } from './source-edits.ts'
import { renderStatus, type StatusInfo } from './status.ts'
import { type SyncResult, roundTripCheck, serialise } from './sync.ts'
import { createTableToolbar } from './table-toolbar.ts'
import { createWysiwygPane } from './wysiwyg-pane.ts'
import './style.css'

const { markdown, constraints } = playgroundOptions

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
/** What the last write-back changed in the source pane. */
let lastEdits: EditSummary | null = null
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
  plugins: [...playgroundOptions.plugins, commentsPlugin()],
  constraints,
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

/** Recent bounds: a WYSIWYG doc equal to one of them is paired with that exact source, so undo restores bytes the serialiser could not reproduce. */
const cache = createBoundCache(markdown)
/** Debug switch: when false every write-back goes straight through `toMarkdown`, bypassing the cache. */
let useCache = true

/**
 * Adopt `next` as the shared bound: update the WYSIWYG doc and the round-trip indicator.
 * With `reload` (a source-pane edit), the doc replacement carries `sourceReloadMeta` so comments re-anchor through the text change.
 */
function adopt(next: Bound, reload?: SourceReload): void {
  bound = next
  cache.clear()
  cache.remember(next)
  wysiwyg.setDoc(next.doc, reload ? { meta: { [sourceReloadMeta]: reload } } : {})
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
  const typed = source.takeEdits()
  if (text === bound.source) return
  window.clearTimeout(wysiwygTimer)
  writePending = false
  lastSync = null
  lastEdits = null
  showBanner(null)
  // The pane's own change list keeps separate edits apart (a text diff would merge them and swallow a comment between them).
  const edits = applyEdits(bound.source, typed) === text ? typed : [diffText(bound.source, text)].filter((e) => e !== null)
  // Anchor positions describe the WYSIWYG doc; mapping them through `bound` is only valid when the two agree.
  const before = wysiwyg.getDoc().eq(bound.doc) ? bound : null
  const next = parse(text)
  adopt(next, before ? { before, after: next, edits } : undefined)
  refresh()
}

/**
 * WYSIWYG → source: serialise against the current bound and patch the source pane with the changes `toMarkdown` reports.
 * When the result is not faithful, the best-effort Markdown is still written and the re-parsed document
 * replaces the WYSIWYG content so both panes agree (the edit that could not be expressed is visibly lost).
 * While the WYSIWYG pane has focus the replacement waits ({@link resetUnfaithfulDoc}): the state can be transient
 * (a hard break at the end of a paragraph, before the next word is typed) and replacing the document would destroy it.
 */
function writeBack(): void {
  writePending = false
  if (source.getSource() !== bound.source) return reloadFromSource()
  const doc = wysiwyg.getDoc()
  const res: SyncResult = serialise(() => (useCache ? cache.toMarkdown(doc) : markdown.toMarkdown(doc, bound)))
  lastSync = res
  serialiseMs = res.ms
  showBanner(res)
  if (res.status === 'ok') {
    const { changes, summary } = changesFor(bound.source, res.markdown, res.edits)
    lastEdits = summary
    bound = res.bound
    cache.remember(bound)
    source.patchSource(changes)
    if (!res.faithful && !wysiwyg.hasFocus()) wysiwyg.setDoc(bound.doc, { undoable: true })
    renderDiffNow()
  }
  refresh()
}

/** Complete a deferred replacement of the WYSIWYG document by the re-parse of an unfaithful write-back. */
function resetUnfaithfulDoc(): void {
  if (writePending || lastSync?.status !== 'ok' || lastSync.faithful) return
  wysiwyg.setDoc(bound.doc, { undoable: true })
  refresh()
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
    banner.textContent = `Markdown cannot express this edit exactly (escalation: ${res.info.escalation}). The best-effort Markdown was written to the source; the WYSIWYG pane is reset to how it parses back when it loses focus.`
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
    edits: lastEdits,
    roundTrip,
    diagnostics: bound.diagnostics.length,
    timings: { parse: parseMs, serialise: serialiseMs },
  }
  const sourceSel = source.selection()
  const pmSel = wysiwyg.selection()
  refreshComments(inSync, sourceSel, pmSel)

  if (!inSync) {
    source.setSecondary(null)
    wysiwyg.setSecondary(null)
    status.source = { position: source.positionAt(sourceSel.to), offset: sourceSel.to, mapped: false }
    status.pm = { ...pmSel, mapped: false }
  } else {
    const map = mapFor(bound)
    if (driver === 'source') {
      const mapped = sourceRangeToDoc(map, sourceSel)
      source.setSecondary(null)
      wysiwyg.setSecondary(mapped, true)
      status.source = { position: source.positionAt(sourceSel.to), offset: sourceSel.to, mapped: false }
      status.pm = { ...mapped, mapped: true }
    } else {
      const mapped = docRangeToSource(map, pmSel)
      wysiwyg.setSecondary(null)
      source.setSecondary(mapped, true)
      status.source = { position: source.positionAt(mapped.to), offset: mapped.to, mapped: true }
      status.pm = { ...pmSel, mapped: false }
    }
  }
  renderStatus($('status'), status)
}

// #region comments
const COMMENTS_STORAGE_KEY = 'lossless-markdown-playground.comments'
const commentsPanelEl = $('comments-panel')
const commentsToggle = $('toggle-comments')
const commentsPanel = createCommentsPanel($('comments'), {
  onAdd(text) {
    const range = commentTarget()
    const tr = range && addComment(wysiwyg.view.state, range, text)
    if (!tr) return
    wysiwyg.view.dispatch(tr)
    refresh()
  },
  onSelect(id) {
    const card = lastCards.find((c) => c.anchor.id === id)
    if (!card) return
    wysiwyg.view.dispatch(selectAnchor(wysiwyg.view.state, id, commentsKey))
    wysiwyg.select(card.anchor)
    if (card.source) source.select(card.source)
    refresh()
  },
  onDelete(id) {
    wysiwyg.view.dispatch(removeAnchor(wysiwyg.view.state, id, commentsKey))
    refresh()
  },
})
let lastCards: CommentCard[] = []
let commentsVisible = false
/** The loaded sample; comments are saved per sample in `localStorage` and restored when it loads again. */
let currentSample = ''
let lastMarksKey = ''

/** Document range a new comment would cover: the selection of the pane last edited or clicked, mapped when it is the source. */
function commentTarget(): { from: number; to: number } | null {
  if (driver === 'wysiwyg') {
    const sel = wysiwyg.selection()
    return sel.from < sel.to ? sel : null
  }
  if (reloadPending) {
    window.clearTimeout(sourceTimer)
    reloadFromSource()
  }
  const sel = source.selection()
  if (sel.from >= sel.to || source.getSource() !== bound.source || !wysiwyg.getDoc().eq(bound.doc)) return null
  const range = sourceRangeToDoc(mapFor(bound), sel)
  return range.from < range.to ? range : null
}

function setCommentsVisible(on: boolean): void {
  commentsVisible = on
  commentsPanelEl.hidden = !on
  $('panes').classList.toggle('with-comments', on)
  $('app').classList.toggle('comments-off', !on)
  commentsToggle.setAttribute('aria-expanded', String(on))
  localStorage.setItem(COMMENTS_STORAGE_KEY, on ? '1' : '0')
  lastMarksKey = ''
  refresh()
}
commentsToggle.addEventListener('click', () => setCommentsVisible(!commentsVisible))

/** Re-render the sidebar and the source-pane highlights. Source locations are only computed while both panes agree; otherwise the highlights keep following the edits. */
function refreshComments(inSync: boolean, sourceSel: { from: number; to: number }, pmSel: { from: number; to: number }): void {
  const visible = commentsVisible
  const state = wysiwyg.view.state
  const selected = commentsKey.getState(state)?.selected ?? null
  lastCards = commentCards(state, inSync ? bound : null)
  // Offsets are only meaningful while the document and `bound` agree.
  if (inSync && currentSample) saveComments(localStorage, currentSample, state, bound)
  if (visible) {
    const sel = driver === 'source' ? sourceSel : pmSel
    const where = driver === 'source' ? `source ${sel.from}–${sel.to}` : `document ${sel.from}–${sel.to}`
    commentsPanel.render({ cards: lastCards, selected, target: sel.from < sel.to ? where : null })
  }
  if (!inSync && visible) return
  const marks = visible ? commentMarks(lastCards, selected) : []
  const key = JSON.stringify(marks)
  if (key === lastMarksKey) return
  lastMarksKey = key
  source.setComments(marks)
}
// #endregion comments

function loadSample(name: string): void {
  const sample = samples.find((s) => s.name === name)
  if (!sample) return
  window.clearTimeout(sourceTimer)
  window.clearTimeout(wysiwygTimer)
  reloadPending = false
  writePending = false
  source.setSource(sample.text)
  baseline = sample.text
  currentSample = ''
  wysiwyg.view.dispatch(setAnchors(wysiwyg.view.state, [], commentsKey))
  lastSync = null
  lastEdits = null
  showBanner(null)
  adopt(parse(sample.text))
  wysiwyg.view.dispatch(setAnchors(wysiwyg.view.state, loadComments(localStorage, sample.name, bound), commentsKey))
  currentSample = sample.name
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
$('wysiwyg').addEventListener('focusout', (e) => {
  if (!$('wysiwyg').contains((e as FocusEvent).relatedTarget as Node | null)) resetUnfaithfulDoc()
})
$('wysiwyg').addEventListener('focusin', () => {
  if (!reloadPending) return
  window.clearTimeout(sourceTimer)
  reloadFromSource()
})

const select = $<HTMLSelectElement>('sample')
for (const s of samples) select.append(new Option(s.name, s.name, false, s.name === defaultSampleName))
select.addEventListener('change', () => loadSample(select.value))

const breaksToggle = $<HTMLInputElement>('show-breaks')
breaksToggle.addEventListener('change', () => {
  $('wysiwyg').classList.toggle('show-soft-breaks', breaksToggle.checked)
})

const constraintsToggle = $<HTMLInputElement>('constraints')
constraintsToggle.addEventListener('change', () => {
  wysiwyg.setConstraints(constraintsToggle.checked ? constraints : null)
  wysiwyg.view.focus()
})

$('add-frontmatter').addEventListener('click', () => {
  const { state } = wysiwyg.view
  if (state.doc.firstChild?.type.name === 'frontmatter') return
  const node = markdown.schema.nodes.frontmatter!.create({ value: 'title: Untitled', format: 'yaml' })
  wysiwyg.view.dispatch(state.tr.insert(0, node).scrollIntoView())
  wysiwyg.view.focus()
})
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
setCommentsVisible(localStorage.getItem(COMMENTS_STORAGE_KEY) === '1')

if (import.meta.env.DEV) Object.assign(window, { playground: { source, wysiwyg, get bound() { return bound }, setUseCache: (on: boolean) => void (useCache = on), cache } })
