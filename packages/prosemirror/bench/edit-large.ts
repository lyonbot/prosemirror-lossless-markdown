/**
 * Frequent-editing benchmark on large documents: what an editor runs per keystroke.
 *
 * For each configuration (CommonMark, GFM), definition mode and document size,
 * the source is loaded with `fromMarkdown`, then scenarios apply ProseMirror
 * transactions one by one (through an `EditorState` with `markdownConstraints`)
 * and serialise each new document against the previous bound, directly or
 * through `createBoundCache`. Per step it times `state.apply` (constraints'
 * appendTransaction included), `toMarkdown`, and a source-map round trip
 * (`createSourceMap` + `toOffset` + `fromOffset` at the caret); it counts the
 * parses `toMarkdown` runs (via `parse-counter.ts`), split into full-document
 * parses and small local checks.
 *
 * Every step is checked: faithful, the bound is the new doc, the edits turn the
 * previous source into the output, and each scenario's final output re-parses
 * to the final document independently.
 *
 * Run: `pnpm bench` (root) or
 * `node --import ./bench/parse-counter.ts bench/edit-large.ts` in packages/prosemirror.
 * Env: BENCH_SIZES=10000,100000,500000  BENCH_KEYS=12 (steps per scenario)
 *      BENCH_CONFIGS=commonmark,gfm  BENCH_DEFS=shared,unique  BENCH_SCENARIOS=<comma list>
 *      BENCH_FROM_RUNS=3  BENCH_CANONICAL_MAX=100000 (largest size for the no-base print row)
 *      BENCH_JSON=<path> (raw results)
 */
import { readFileSync, writeFileSync } from 'node:fs'
import type { Node } from 'prosemirror-model'
import { EditorState, TextSelection, type Transaction } from 'prosemirror-state'
import { gfm } from '../src/entries/gfm.ts'
import { createBoundCache, markdownConstraints } from '../src/entries/editor.ts'
import { type Bound, type Markdown, type ToMarkdownResult, createMarkdown } from '../src/index.ts'
import { createSourceMap } from '../src/source-map.ts'

const env = (key: string, fallback: string) => process.env[key] ?? fallback
const list = (key: string, fallback: string) => env(key, fallback).split(',').map((s) => s.trim()).filter(Boolean)

const SIZES = list('BENCH_SIZES', '10000,100000,500000').map(Number)
const KEYS = Number(env('BENCH_KEYS', '12'))
const CONFIGS = list('BENCH_CONFIGS', 'commonmark,gfm')
const DEFS = list('BENCH_DEFS', 'shared,unique')
const SCENARIO_FILTER = list('BENCH_SCENARIOS', '')
const FROM_RUNS = Number(env('BENCH_FROM_RUNS', '3'))
const CANONICAL_MAX = Number(env('BENCH_CANONICAL_MAX', '100000'))

// #region documents

const fixture = (name: string) => readFileSync(new URL(`../../corpus/fixtures/${name}`, import.meta.url), 'utf8').replace(/\s+$/, '')

/**
 * Units repeated up to the target size, like the playground's `large.md`
 * (`apps/playground/src/samples.ts`). `unique` gives each repetition's link
 * reference definition its own label, so the document has one definition per
 * repetition instead of one shared label.
 */
function buildDoc(config: string, defs: string, chars: number): string {
  const unit = config === 'gfm' ? [fixture('style-zoo.md'), fixture('gfm-tables.md'), fixture('gfm.md')].join('\n\n') : fixture('style-zoo.md')
  const parts: string[] = []
  let length = 0
  for (let i = 0; length < chars; i++) {
    const text = defs === 'unique' ? unit.replaceAll('[r]', `[r${i}]`).replaceAll('[^note]', `[^note${i}]`) : unit
    parts.push(`${text}\n\n`)
    length += text.length + 2
  }
  return parts.join('')
}

// #endregion

// #region parse counting

interface ParseLog {
  full: number
  local: number
  fullMs: number
  localMs: number
}

let parseLog: ParseLog | null = null
let fullThreshold = Infinity
;(globalThis as { __benchParse?: (len: number, ms: number) => void }).__benchParse = (len, ms) => {
  if (!parseLog) return
  if (len >= fullThreshold) {
    parseLog.full++
    parseLog.fullMs += ms
  } else {
    parseLog.local++
    parseLog.localMs += ms
  }
}

// #endregion

// #region scenarios

type Step = (state: EditorState) => Transaction

/** Positions of the first text position inside every textblock matching `pred`, in document order. */
function textblocks(doc: Node, pred: (node: Node, parent: Node | null) => boolean): { pos: number; node: Node }[] {
  const out: { pos: number; node: Node }[] = []
  doc.descendants((node, pos, parent) => {
    if (node.isTextblock) {
      if (pred(node, parent) && node.textContent.length >= 8 && node.firstChild?.isText && node.firstChild.text!.length >= 8) out.push({ pos: pos + 1, node })
      return false
    }
    return true
  })
  return out
}

const at = <T>(items: T[], fraction: number): T => {
  if (items.length === 0) throw new Error('no target block')
  return items[Math.min(items.length - 1, Math.floor(fraction * items.length))]!
}

const LETTERS = 'abcdefghijklmnopqrstuvwxyz'

/** Typing `n` letters one by one at the caret. */
function typing(n: number): Step[] {
  return Array.from({ length: n }, (_, k) => (state: EditorState) => state.tr.insertText(LETTERS[k % LETTERS.length]!))
}

interface Scenario {
  name: string
  /** Caret position the steps start from, or null when the document has no target. */
  start(doc: Node): number | null
  steps(doc: Node): Step[]
  gfmOnly?: boolean
}

const topParagraph = (doc: Node) => textblocks(doc, (n, parent) => n.type.name === 'paragraph' && parent === doc)
const typeAt = (name: string, fraction: number): Scenario => ({
  name,
  start: (doc) => at(topParagraph(doc), fraction).pos + 3,
  steps: () => typing(KEYS),
})

const SCENARIOS: Scenario[] = [
  typeAt('type@start', 0),
  typeAt('type@mid', 0.5),
  typeAt('type@end', 0.999),
  {
    // Enter then Backspace inside a word, repeated.
    name: 'split+join@mid',
    start: (doc) => at(topParagraph(doc), 0.5).pos + 3,
    steps: () =>
      Array.from({ length: KEYS }, (_, k) =>
        k % 2 === 0
          ? (state: EditorState) => state.tr.split(state.selection.from)
          : (state: EditorState) => {
              const $from = state.selection.$from
              return state.tr.join($from.before())
            },
      ),
  },
  {
    // Toggle strong on a whole unmarked word (a range ending in a space cannot be written), repeated.
    name: 'mark-toggle@mid',
    start: (doc) => {
      const plainWord = (node: Node) => (node.firstChild!.marks.length ? null : /(?<=^|\s)[A-Za-z]{4,}(?=\s|$)/.exec(node.firstChild!.text!))
      const { pos, node } = at(topParagraph(doc).filter((p) => plainWord(p.node)), 0.5)
      return pos + plainWord(node)!.index
    },
    steps: () =>
      Array.from({ length: KEYS }, (_, k) => (state: EditorState) => {
        const from = state.selection.from
        const $from = state.doc.resolve(from)
        const text = $from.parent.textBetween($from.parentOffset, $from.parent.content.size)
        const to = from + /^[A-Za-z]+/.exec(text)![0].length
        const strong = state.schema.marks.strong!
        return k % 2 === 0 ? state.tr.addMark(from, to, strong.create()) : state.tr.removeMark(from, to, strong)
      }),
  },
  {
    name: 'list-item@mid',
    start: (doc) => at(textblocks(doc, (_n, parent) => parent?.type.name === 'list_item'), 0.5).pos + 3,
    steps: () => typing(KEYS),
  },
  {
    name: 'table-cell@mid',
    gfmOnly: true,
    start: (doc) => {
      const cells = textblocks(doc, (n) => n.type.name === 'table_cell')
      return cells.length ? at(cells, 0.5).pos + 1 : null
    },
    steps: () => typing(KEYS),
  },
]

// #endregion

// #region measurement

interface StepSample {
  apply: number
  toMd: number
  srcmap: number
  full: number
  local: number
  fullParseMs: number
  localParseMs: number
  escalation: string
  editChars: number
}

interface Row {
  config: string
  defs: string
  size: number
  blocks: number
  definitions: number
  fromMs: number
  scenario: string
  mode: 'direct' | 'cache'
  samples: StepSample[]
}

const median = (xs: number[]) => quantile(xs, 0.5)
function quantile(xs: number[], q: number): number {
  if (xs.length === 0) return NaN
  const s = [...xs].sort((a, b) => a - b)
  return s[Math.min(s.length - 1, Math.floor(q * s.length))]!
}

function assert(cond: unknown, message: string): asserts cond {
  if (!cond) throw new Error(`benchmark check failed: ${message}`)
}

function applyEdits(source: string, edits: ToMarkdownResult['edits']): string {
  let out = ''
  let cursor = 0
  for (const e of edits) {
    out += source.slice(cursor, e.from) + e.text
    cursor = e.to
  }
  return out + source.slice(cursor)
}

function runScenario(md: Markdown, initial: Bound, scenario: Scenario, mode: 'direct' | 'cache'): StepSample[] | null {
  const startPos = scenario.start(initial.doc)
  if (startPos === null) return null
  let state = EditorState.create({ doc: initial.doc, plugins: [markdownConstraints(md)] })
  state = state.apply(state.tr.setSelection(TextSelection.create(state.doc, startPos)))
  // Moving the caret does not change the doc, so the initial bound still applies.
  let bound = initial
  const cache = mode === 'cache' ? createBoundCache(md, initial) : null
  const samples: StepSample[] = []
  for (const step of scenario.steps(state.doc)) {
    const tr = step(state)
    let t = performance.now()
    state = state.apply(tr)
    const apply = performance.now() - t

    parseLog = { full: 0, local: 0, fullMs: 0, localMs: 0 }
    t = performance.now()
    const res = cache ? cache.toMarkdown(state.doc) : md.toMarkdown(state.doc, bound)
    const toMd = performance.now() - t
    const log = parseLog
    parseLog = null

    t = performance.now()
    const map = createSourceMap(res.bound)
    const offset = map.toOffset(state.selection.head)
    const back = map.fromOffset(offset)
    const srcmap = performance.now() - t

    assert(res.faithful, `${scenario.name}: unfaithful output (escalation ${res.escalation})`)
    assert(res.bound.doc === state.doc, `${scenario.name}: bound is not the new doc`)
    // The cache may patch (or return) a bound other than the previous one, so its edits are relative to that base.
    if (!cache) assert(applyEdits(bound.source, res.edits) === res.markdown, `${scenario.name}: edits do not reproduce the output`)
    else assert(md.semanticEq(md.fromMarkdown(res.markdown).doc, state.doc), `${scenario.name}: cached output does not re-parse to the document`)
    assert(back === state.selection.head, `${scenario.name}: source map round trip ${state.selection.head} → ${offset} → ${back}`)
    const editChars = res.edits.reduce((n, e) => n + (e.to - e.from) + e.text.length, 0)
    samples.push({ apply, toMd, srcmap, full: log.full, local: log.local, fullParseMs: log.fullMs, localParseMs: log.localMs, escalation: res.escalation, editChars })
    bound = res.bound
  }
  // Independent check of the final output: parsing it gives the edited document back.
  assert(md.semanticEq(md.fromMarkdown(bound.source).doc, state.doc), `${scenario.name}: final output does not re-parse to the document`)
  return samples
}

/**
 * `toMarkdown(doc)` without a base (what a host does for a doc rebuilt from
 * JSON, and the last escalation step): every text block runs a local re-parse
 * check that appends all link definitions.
 */
function canonicalPrint(md: Markdown, initial: Bound): StepSample[] {
  parseLog = { full: 0, local: 0, fullMs: 0, localMs: 0 }
  const t = performance.now()
  const res = md.toMarkdown(initial.doc)
  const toMd = performance.now() - t
  const log = parseLog
  parseLog = null
  assert(res.faithful, 'canonical print is faithful')
  return [{ apply: 0, toMd, srcmap: 0, full: log.full, local: log.local, fullParseMs: log.fullMs, localParseMs: log.localMs, escalation: res.escalation, editChars: res.markdown.length }]
}

const configs: Record<string, () => Markdown> = {
  commonmark: () => createMarkdown(),
  gfm: () => createMarkdown({ extensions: [gfm()] }),
}

function countDefinitions(doc: Node): { definitions: number; unique: number } {
  const ids = new Set<string>()
  let n = 0
  doc.descendants((node) => {
    if (node.type.name === 'definition') {
      n++
      ids.add(String(node.attrs.identifier).toLowerCase())
      return false
    }
    return !node.isTextblock
  })
  return { definitions: n, unique: ids.size }
}

function main(): void {
  const rows: Row[] = []
  // Warm up the JIT on a small document so the first measured size is not penalised.
  {
    const md = configs.gfm!()
    const b = md.fromMarkdown(buildDoc('gfm', 'shared', 20_000))
    for (const s of SCENARIOS) runScenario(md, b, s, 'direct')
  }

  for (const configName of CONFIGS) {
    const md = configs[configName]!()
    for (const defs of DEFS) {
      for (const size of SIZES) {
        const source = buildDoc(configName, defs, size)
        const froms: number[] = []
        let initial!: Bound
        for (let r = 0; r < FROM_RUNS; r++) {
          const t = performance.now()
          initial = md.fromMarkdown(source)
          froms.push(performance.now() - t)
        }
        assert(initial.source === source, 'fromMarkdown keeps the source')
        assert(md.toMarkdown(initial.doc, initial).markdown === source, 'no-edit round trip')
        fullThreshold = source.length / 2
        const { unique } = countDefinitions(initial.doc)
        const base = { config: configName, defs, size: source.length, blocks: initial.doc.childCount, definitions: unique, fromMs: median(froms) }
        if (size <= CANONICAL_MAX && (!SCENARIO_FILTER.length || SCENARIO_FILTER.includes('canonical'))) {
          const samples = canonicalPrint(md, initial)
          const row: Row = { ...base, scenario: 'canonical', mode: 'direct', samples }
          rows.push(row)
          printRow(row, rows.length === 1)
        }
        for (const scenario of SCENARIOS) {
          if (SCENARIO_FILTER.length && !SCENARIO_FILTER.includes(scenario.name)) continue
          if (scenario.gfmOnly && configName !== 'gfm') continue
          const modes: ('direct' | 'cache')[] = scenario.name === 'type@mid' || scenario.name === 'split+join@mid' ? ['direct', 'cache'] : ['direct']
          for (const mode of modes) {
            const samples = runScenario(md, initial, scenario, mode)
            if (!samples) continue
            const row: Row = { ...base, scenario: scenario.name, mode, samples }
            rows.push(row)
            printRow(row, rows.length === 1)
          }
        }
      }
    }
  }
  const json = process.env.BENCH_JSON
  if (json) writeFileSync(json, JSON.stringify(rows, null, 2))
}

const COLUMNS = ['config', 'defs', 'chars', 'blocks', 'defs#', 'fromMd ms', 'scenario', 'mode', 'n', 'toMd med', 'toMd p95', 'parse ms/step', 'full/step', 'local/step', 'apply med', 'srcmap med', 'escalation', 'edit chars']

function printRow(row: Row, header: boolean): void {
  const s = row.samples
  const avg = (f: (x: StepSample) => number) => s.reduce((n, x) => n + f(x), 0) / s.length
  const esc = new Map<string, number>()
  for (const x of s) esc.set(x.escalation, (esc.get(x.escalation) ?? 0) + 1)
  const cells = [
    row.config,
    row.defs,
    String(row.size),
    String(row.blocks),
    String(row.definitions),
    row.fromMs.toFixed(0),
    row.scenario,
    row.mode,
    String(s.length),
    median(s.map((x) => x.toMd)).toFixed(1),
    quantile(s.map((x) => x.toMd), 0.95).toFixed(1),
    avg((x) => x.fullParseMs + x.localParseMs).toFixed(1),
    avg((x) => x.full).toFixed(2),
    avg((x) => x.local).toFixed(1),
    median(s.map((x) => x.apply)).toFixed(2),
    median(s.map((x) => x.srcmap)).toFixed(3),
    [...esc].map(([k, v]) => `${k}:${v}`).join(' '),
    median(s.map((x) => x.editChars)).toFixed(0),
  ]
  if (header) {
    console.log(`| ${COLUMNS.join(' | ')} |`)
    console.log(`|${COLUMNS.map(() => '---').join('|')}|`)
  }
  console.log(`| ${cells.join(' | ')} |`)
}

main()
