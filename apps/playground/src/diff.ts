/** One line of a line diff; `text` keeps its line terminator. */
export interface DiffLine {
  kind: 'same' | 'add' | 'del'
  text: string
}

const LINE = /[^\r\n]*(?:\r\n|\r|\n)|[^\r\n]+$/g

/** Split keeping terminators, so a CRLF → LF change shows up as a changed line. */
export function splitLines(s: string): string[] {
  return s.match(LINE) ?? []
}

/** LCS table cells above which the middle is reported as one wholesale replacement. */
const MAX_CELLS = 4_000_000

/**
 * Line diff of `a` → `b` (common prefix and suffix trimmed, LCS on the middle).
 * Lines are compared including their terminators.
 */
export function lineDiff(a: string, b: string): DiffLine[] {
  const x = splitLines(a)
  const y = splitLines(b)
  let start = 0
  while (start < x.length && start < y.length && x[start] === y[start]) start++
  let endX = x.length
  let endY = y.length
  while (endX > start && endY > start && x[endX - 1] === y[endY - 1]) {
    endX--
    endY--
  }
  const out: DiffLine[] = x.slice(0, start).map((text) => ({ kind: 'same', text }))
  out.push(...diffMiddle(x.slice(start, endX), y.slice(start, endY)))
  out.push(...x.slice(endX).map((text): DiffLine => ({ kind: 'same', text })))
  return out
}

function diffMiddle(x: string[], y: string[]): DiffLine[] {
  const n = x.length
  const m = y.length
  if (n * m > MAX_CELLS) return [...x.map((text): DiffLine => ({ kind: 'del', text })), ...y.map((text): DiffLine => ({ kind: 'add', text }))]
  const w = m + 1
  const t = new Uint32Array((n + 1) * w)
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      t[i * w + j] = x[i] === y[j] ? t[(i + 1) * w + j + 1]! + 1 : Math.max(t[(i + 1) * w + j]!, t[i * w + j + 1]!)
    }
  }
  const out: DiffLine[] = []
  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (x[i] === y[j]) {
      out.push({ kind: 'same', text: x[i]! })
      i++
      j++
    } else if (t[(i + 1) * w + j]! >= t[i * w + j + 1]!) out.push({ kind: 'del', text: x[i++]! })
    else out.push({ kind: 'add', text: y[j++]! })
  }
  while (i < n) out.push({ kind: 'del', text: x[i++]! })
  while (j < m) out.push({ kind: 'add', text: y[j++]! })
  return out
}

/** Render a diff into `el`, collapsing unchanged runs longer than `2 * context` lines. */
export function renderDiff(el: HTMLElement, lines: readonly DiffLine[], context = 2): void {
  el.replaceChildren()
  const count = (kind: DiffLine['kind']) => lines.filter((l) => l.kind === kind).length
  const changed = count('add') + count('del')
  const summary = document.createElement('div')
  summary.className = 'diff-summary'
  summary.textContent = changed === 0 ? 'No changes.' : `${count('same')} unchanged, ${count('del')} removed, ${count('add')} added lines`
  el.append(summary)

  const keep = new Array<boolean>(lines.length).fill(false)
  lines.forEach((l, i) => {
    if (l.kind === 'same') return
    for (let k = Math.max(0, i - context); k <= Math.min(lines.length - 1, i + context); k++) keep[k] = true
  })
  const pre = document.createElement('pre')
  pre.className = 'diff-lines'
  let skipped = 0
  const flush = () => {
    if (!skipped) return
    const gap = document.createElement('div')
    gap.className = 'diff-gap'
    gap.textContent = `… ${skipped} unchanged lines`
    pre.append(gap)
    skipped = 0
  }
  lines.forEach((l, i) => {
    if (!keep[i]) {
      skipped++
      return
    }
    flush()
    const row = document.createElement('div')
    row.className = `diff-${l.kind}`
    row.textContent = `${l.kind === 'add' ? '+' : l.kind === 'del' ? '-' : ' '} ${visible(l.text)}`
    pre.append(row)
  })
  flush()
  el.append(pre)
}

/** Make terminators visible: `\r` as ␍, trailing `\n` dropped (each row is one line). */
function visible(text: string): string {
  return text.replace(/\n$/, '').replace(/\r/g, '␍')
}
