/**
 * Asserts what the use-case pages (docs/use-cases/) claim about the code in
 * examples/use-cases/. The library helpers they build on (`./annotations`,
 * `./source-map`, `./editor`) are tested in packages/prosemirror/test.
 */
import { createMarkdown } from 'prosemirror-lossless-markdown'
import { markdownConstraints } from 'prosemirror-lossless-markdown/editor'
import { gfm } from 'prosemirror-lossless-markdown/gfm'
import { history, undo } from 'prosemirror-history'
import { EditorState, type Plugin, type Transaction } from 'prosemirror-state'
import { describe, expect, it } from 'vitest'
import { findText } from '../examples/find-text.ts'
import { addComment, addCommentAtSource, comments, fromSidecar, inspectComments, toSidecar } from '../examples/use-cases/annotations.ts'
import { applyFix, lint, lintPlugin, problemsOf } from '../examples/use-cases/lint.ts'
import { loadSource, markdownOf, markdownSource } from '../examples/use-cases/markdown-state.ts'
import { headingAt, jumpTo, outline } from '../examples/use-cases/outline.ts'
import { acceptAll, changesSince, revert, revertAll, reviewOf, reviewPlugin } from '../examples/use-cases/review.ts'
import { lintSample, notes, notesSidecar, outlineSample, reviewSample } from '../examples/use-cases/samples.ts'

const md = createMarkdown({ extensions: [gfm()] })

/** A minimal editor: state plus a dispatch that applies appended transactions like an EditorView. */
function editor(source: string, plugins: Plugin[] = []) {
  const bound = md.fromMarkdown(source)
  let state = EditorState.create({ doc: bound.doc, plugins: [markdownSource(md, bound), ...plugins, history(), markdownConstraints(md)] })
  return {
    get state() {
      return state
    },
    dispatch(tr: Transaction | null) {
      if (tr) state = state.applyTransaction(tr).state
    },
    get source() {
      return markdownOf(state).bound.source
    },
    /** Type `text` at document position `pos`, or over `[pos, to)`. */
    type(text: string, pos: number, to = pos) {
      this.dispatch(state.tr.insertText(text, pos, to))
    },
    /** Replace the Markdown text the way the source pane does. */
    setSource(text: string) {
      this.dispatch(loadSource(state, md, text))
    },
  }
}

describe('markdown state', () => {
  it('undoing a source reload gives back the old bytes', () => {
    const source = 'Title\n=====\n\nA &mdash; B\n\n| a   | b |\n|-----|---|\n| 1   | 2 |\n'
    const e = editor(source)
    e.setSource('# Something else\n')
    expect(e.source).toBe('# Something else\n')
    undo(e.state, (tr) => e.dispatch(tr))
    expect(e.source).toBe(source)
    expect(markdownOf(e.state).result?.edits).toEqual([])
  })
})

describe('use case: annotations', () => {
  const setup = () => {
    const bound = md.fromMarkdown(notes)
    const e = editor(notes, [comments(fromSidecar(notesSidecar, bound))])
    const views = () => inspectComments(e.state)
    return { e, views }
  }

  it('the sidecar restores both comments exactly', () => {
    const { views } = setup()
    expect(views().map((v) => [v.text, v.source.text, v.roundTrip])).toEqual([
      ['new parser', 'new parser', true],
      ['diffs stay small', 'diffs stay small', true],
    ])
    expect(views()[0]!.source.start).toEqual({ line: 3, column: 5 })
  })

  it('after edits on both sides the source slice still equals the commented text', () => {
    const { e, views } = setup()
    const v = () => views().map((x) => ({ text: x.text, slice: x.source.text, roundTrip: x.roundTrip, orphaned: x.anchor.orphaned }))
    // Editor: type before, inside and right after the first comment.
    const p = findText(e.state.doc, 'new parser')
    e.type('shiny ', p)
    e.type(' CST', findText(e.state.doc, 'parser') + 6)
    e.type('fast ', findText(e.state.doc, 'parser'))
    // Source: insert a line above, edit inside the second comment.
    e.setSource(e.source.replace('# Release notes\n', '# Release notes\n\nIntro *line*.\n'))
    e.setSource(e.source.replace('stay small', 'stay very small'))
    // Editor again: bold part of the second comment (syntax lands inside the source range).
    const q = findText(e.state.doc, 'very small')
    e.dispatch(e.state.tr.addMark(q, q + 4, md.schema.marks.strong!.create()))
    expect(v()).toEqual([
      { text: 'new fast parser', slice: 'new fast parser', roundTrip: true, orphaned: false },
      { text: 'diffs stay very small', slice: 'diffs stay **very** small', roundTrip: true, orphaned: false },
    ])
    for (const x of views()) expect(e.source.slice(x.source.from, x.source.to)).toBe(x.source.text)
    expect(e.source).toContain('The shiny new fast parser CST keeps')
  })

  it('deleting the commented text orphans the comment instead of dropping it', () => {
    const { e, views } = setup()
    e.setSource(e.source.replace('new parser ', ''))
    const [first] = views()
    expect(first!.anchor.orphaned).toBe(true)
    expect(first!.anchor.data.quote).toBe('new parser')
    expect(first!.source.from).toBe(first!.source.to)
  })

  it('comments can start from a source selection, and the sidecar round-trips through JSON', () => {
    const { e, views } = setup()
    const from = e.source.indexOf('**every byte**')
    e.dispatch(addCommentAtSource(e.state, from, from + 14, 'Prove it', 'c-bytes'))
    expect(views()[1]).toMatchObject({ text: 'every byte', source: { text: 'every byte' } })
    e.type('X', findText(e.state.doc, 'Release'))
    const saved = JSON.parse(JSON.stringify(toSidecar(e.state)))
    const reloaded = md.fromMarkdown(e.source)
    const restored = fromSidecar(saved, reloaded)
    expect(restored.map((a) => a.status)).toEqual(['exact', 'exact', 'exact'])
    expect(restored.map((a) => reloaded.doc.textBetween(a.from, a.to))).toEqual(['new parser', 'diffs stay small', 'every byte'])
  })

  it('addComment refuses an empty range', () => {
    const { e } = setup()
    expect(addComment(e.state, 3, 3, 'x')).toBeNull()
  })
})

describe('use case: lint', () => {
  it('rules report source ranges', () => {
    const problems = lint(lintSample)
    expect(problems.map((p) => [p.rule, lintSample.slice(p.from, p.to)])).toEqual([
      ['repeated-word', 'the the'],
      ['todo', 'TODO'],
      ['long-line', expect.stringMatching(/^Read more/)],
      ['bare-url', 'https://lyonbot.github.io/prosemirror-lossless-markdown/'],
      ['long-line', expect.stringMatching(/^This sentence/)],
    ])
  })

  it('problems map to document ranges and follow editor edits', () => {
    const e = editor(lintSample, [lintPlugin()])
    const repeated = () => problemsOf(e.state).find((p) => p.rule === 'repeated-word')
    expect(e.state.doc.textBetween(repeated()!.range.from, repeated()!.range.to)).toBe('the the')
    e.type('a a ', findText(e.state.doc, 'explain'))
    expect(problemsOf(e.state).filter((p) => p.rule === 'repeated-word').map((p) => e.state.doc.textBetween(p.range.from, p.range.to))).toEqual(['the the', 'a a'])
  })

  it('a document quick fix yields one minimal edit; a source fix rewrites the source', () => {
    const e = editor(lintSample, [lintPlugin()])
    const before = e.source
    e.dispatch(applyFix(e.state, md, problemsOf(e.state).find((p) => p.rule === 'repeated-word')!))
    // One deletion of four characters inside "the the", nothing else rewritten.
    const [edit, ...rest] = markdownOf(e.state).result!.edits
    expect(rest).toEqual([])
    expect(edit!.to - edit!.from).toBe(4)
    expect(edit!.text).toBe('')
    expect(before.slice(edit!.from - 3, edit!.to + 3)).toMatch(/^.{3}(the | the).{3}$/)
    expect(e.source).toBe(before.replace('the the', 'the'))
    e.dispatch(applyFix(e.state, md, problemsOf(e.state).find((p) => p.rule === 'bare-url')!))
    expect(e.source).toContain('at <https://lyonbot.github.io/prosemirror-lossless-markdown/> or')
    expect(problemsOf(e.state).map((p) => p.rule)).toEqual(['todo', 'long-line', 'long-line'])
  })
})

describe('use case: outline', () => {
  it('lists every heading with its level and source lines', () => {
    const h = outline(md.fromMarkdown(outlineSample))
    expect(h.map((x) => [x.level, x.text, x.line, x.endLine])).toEqual([
      [1, 'Lossless Markdown', 1, 2],
      [2, 'Why', 4, 4],
      [2, 'How it works', 8, 8],
      [3, 'Parsing', 10, 10],
      [3, 'Patching', 14, 14],
      [3, 'Quoted heading', 18, 18],
      [2, 'Next steps', 22, 22],
    ])
    expect(outlineSample.slice(h[1]!.from, h[1]!.to)).toBe('## Why')
  })

  it('updates after an edit and jumps to a heading', () => {
    const e = editor(outlineSample)
    e.type('Big ', findText(e.state.doc, 'Why'))
    const h = outline(markdownOf(e.state).bound)
    expect(h[1]!.text).toBe('Big Why')
    e.dispatch(jumpTo(e.state, h[3]!))
    expect(headingAt(h, e.state.selection.from)?.text).toBe('Parsing')
    expect(headingAt(outline(md.fromMarkdown('Intro\n\n# A\n')), 0)).toBeNull()
  })
})

describe('use case: change review', () => {
  const setup = () => editor(reviewSample, [reviewPlugin(md)])

  it('lists the minimal edits since load, located in the current source', () => {
    const e = setup()
    e.type('final ', findText(e.state.doc, 'docs site'))
    e.dispatch(e.state.tr.delete(findText(e.state.doc, ' unless'), findText(e.state.doc, ' unless') + ' unless someone objects'.length))
    const { changes, exact } = reviewOf(e.state)
    expect(exact).toBe(true)
    expect(changes.map((c) => [c.removed, c.inserted, c.line])).toEqual([
      ['', 'final ', 3],
      [' unless someone objects', '', 6],
    ])
    for (const c of changes) expect(e.source.slice(c.at, c.at + c.inserted.length)).toBe(c.inserted)
  })

  it('reverts one change, keeps the other, and accepts or reverts all', () => {
    const e = setup()
    e.type('final ', findText(e.state.doc, 'docs site'))
    e.type('Tuesday', findText(e.state.doc, 'Friday'), findText(e.state.doc, 'Friday') + 6)
    expect(reviewOf(e.state).changes).toHaveLength(2)
    e.dispatch(revert(e.state, md, 0))
    expect(e.source).toBe(reviewSample.replace('Friday', 'Tuesday'))
    // Edits are minimal: "Friday" → "Tuesday" shares the trailing "day".
    expect(reviewOf(e.state).changes.map((c) => [c.removed, c.inserted])).toEqual([['Fri', 'Tues']])
    e.dispatch(revertAll(e.state, md))
    expect(e.source).toBe(reviewSample)
    e.type('!', findText(e.state.doc, 'final') + 5)
    e.dispatch(acceptAll(e.state))
    expect(reviewOf(e.state).changes).toEqual([])
    expect(reviewOf(e.state).base.source).toBe(e.source)
  })

  it('source-pane edits are reviewed too', () => {
    const e = setup()
    e.setSource(reviewSample.replace('Review the', 'Rerun the'))
    expect(changesSince(md, reviewOf(e.state).base, markdownOf(e.state).bound).changes.map((c) => [c.removed, c.inserted])).toEqual([['view', 'run']])
  })

  it('with rebaseOnSourceEdit (the home-page demo), source edits start a new base', () => {
    const e = editor(reviewSample, [reviewPlugin(md, { rebaseOnSourceEdit: true })])
    e.type('X', 1)
    expect(reviewOf(e.state).changes).toHaveLength(1)
    e.setSource(e.source + '\nMore.\n')
    expect(reviewOf(e.state).changes).toEqual([])
  })
})
