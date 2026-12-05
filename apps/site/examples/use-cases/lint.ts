import type { Bound, Edit, Markdown } from '@lyonbot/prosemirror-lossless-markdown'
import { type DocRange, applyEdits, createSourceMap, sourceRangeToDoc } from '@lyonbot/prosemirror-lossless-markdown/source-map'
import { type EditorState, Plugin, PluginKey, type Transaction } from 'prosemirror-state'
import { Decoration, DecorationSet } from 'prosemirror-view'
import { loadSource, markdownKey } from './markdown-state.ts'

// #region rules
/** A problem found in the Markdown text. `from` / `to` are source offsets. */
export interface Problem {
  rule: 'todo' | 'repeated-word' | 'long-line' | 'bare-url'
  severity: 'warning' | 'info'
  message: string
  from: number
  to: number
  /** A source edit that fixes it. `via: 'doc'` applies it as an editor transaction, `'source'` as new source text. */
  fix?: { label: string; edit: Edit; via: 'doc' | 'source' }
}

/**
 * Lint rules over the source text. They see exactly what will be saved:
 * line lengths, URL spelling and other things the document does not show.
 */
export function lint(source: string, { maxLineLength = 80 } = {}): Problem[] {
  const out: Problem[] = []
  for (const m of source.matchAll(/\b(TODO|FIXME)\b/g)) {
    out.push({ rule: 'todo', severity: 'info', message: `${m[1]} left in the text`, from: m.index, to: m.index + m[0].length })
  }
  for (const m of source.matchAll(/\b([A-Za-z]+)[ \t]+\1\b/gi)) {
    const first = m[1]!
    out.push({
      rule: 'repeated-word',
      severity: 'warning',
      message: `"${first}" is repeated`,
      from: m.index,
      to: m.index + m[0].length,
      fix: { label: `Remove the second "${first}"`, edit: { from: m.index + first.length, to: m.index + m[0].length, text: '' }, via: 'doc' },
    })
  }
  for (const m of source.matchAll(/https?:\/\/[^\s<>()[\]]+/g)) {
    const url = m[0].replace(/[.,;:!?]+$/, '')
    const before = source.slice(Math.max(0, m.index - 2), m.index)
    const lineStart = source.lastIndexOf('\n', m.index) + 1
    // Already `<url>`, `[text](url)`, or a `[label]: url` definition.
    if (before.endsWith('<') || before.endsWith('(') || /^ {0,3}\[[^\]]+\]:/.test(source.slice(lineStart, m.index))) continue
    out.push({
      rule: 'bare-url',
      severity: 'warning',
      message: 'Bare URL; wrap it in <…> so every renderer links it',
      from: m.index,
      to: m.index + url.length,
      // The document cannot tell `<url>` from a bare autolink: fix it in the source.
      fix: { label: 'Wrap in <…>', edit: { from: m.index, to: m.index + url.length, text: `<${url}>` }, via: 'source' },
    })
  }
  let start = 0
  for (const line of source.split('\n')) {
    if (line.length > maxLineLength) {
      out.push({ rule: 'long-line', severity: 'info', message: `Line is ${line.length} characters (max ${maxLineLength})`, from: start, to: start + line.length })
    }
    start += line.length + 1
  }
  return out.sort((a, b) => a.from - b.from || a.to - b.to)
}
// #endregion rules

// #region plugin
/** A problem with its document range. */
export interface DocProblem extends Problem {
  range: DocRange
}

interface LintState {
  bound: Bound
  problems: DocProblem[]
  decorations: DecorationSet
}

export const lintKey = new PluginKey<LintState>('lint')

function run(state: EditorState, bound: Bound, maxLineLength: number): LintState {
  const map = createSourceMap(bound)
  const problems = lint(bound.source, { maxLineLength }).map((p) => ({ ...p, range: sourceRangeToDoc(map, p) }))
  // After an unfaithful serialisation the bound does not describe the editor document: list, but do not draw.
  if (!markdownKey.getState(state)!.inSync) return { bound, problems, decorations: DecorationSet.empty }
  const decorations = DecorationSet.create(
    state.doc,
    problems.map((p) => {
      const attrs = { class: `uc-lint uc-lint-${p.severity}`, title: p.message, 'data-rule': p.rule }
      if (p.range.from < p.range.to) return Decoration.inline(p.range.from, p.range.to, attrs)
      // A problem inside syntax only (no document text): show a marker instead.
      return Decoration.widget(p.range.from, () => Object.assign(document.createElement('span'), { className: `uc-lint-dot uc-lint-${p.severity}`, title: p.message }))
    }),
  )
  return { bound, problems, decorations }
}

/**
 * Lint the Markdown every time it changes and underline the results in the
 * editor. Place it after `markdownSource`, whose bound it reads.
 */
export function lintPlugin({ maxLineLength = 80 } = {}): Plugin<LintState> {
  return new Plugin<LintState>({
    key: lintKey,
    state: {
      init: (_, state) => run(state, markdownKey.getState(state)!.bound, maxLineLength),
      apply(_tr, prev, _old, state) {
        const { bound } = markdownKey.getState(state)!
        return bound === prev.bound ? prev : run(state, bound, maxLineLength)
      },
    },
    props: { decorations: (state) => lintKey.getState(state)!.decorations },
  })
}

export const problemsOf = (state: EditorState): DocProblem[] => lintKey.getState(state)!.problems

/** Apply a problem's quick fix. A `doc` fix is an editor transaction; `toMarkdown` then reports the minimal `edits`. */
export function applyFix(state: EditorState, md: Markdown, problem: DocProblem): Transaction | null {
  const { fix } = problem
  if (!fix) return null
  const { bound } = markdownKey.getState(state)!
  if (fix.via === 'source') return loadSource(state, md, applyEdits(bound.source, [fix.edit]))
  const range = sourceRangeToDoc(createSourceMap(bound), fix.edit)
  return fix.edit.text ? state.tr.insertText(fix.edit.text, range.from, range.to) : state.tr.delete(range.from, range.to)
}
// #endregion plugin
