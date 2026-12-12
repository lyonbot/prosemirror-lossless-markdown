/**
 * Runs the documentation examples in `apps/site/examples/` and asserts what the
 * guides claim about them, so the docs cannot drift from the library.
 */
import { describe, expect, it } from 'vitest'
import * as customNodes from '../examples/custom-nodes.ts'
import * as editor from '../examples/editor-integration.ts'
import * as frontmatter from '../examples/frontmatter.ts'
import * as gfm from '../examples/gfm.ts'
import * as raw from '../examples/raw-extension.ts'
import * as recipes from '../examples/recipes.ts'
import * as positions from '../examples/source-positions.ts'
import * as start from '../examples/getting-started.ts'
import { componentAttrs } from 'prosemirror-lossless-markdown/components'
import { applyEdits } from 'prosemirror-lossless-markdown/source-map'

/** Lines of `after` that differ from `before` (same line count assumed). */
const changedLines = (before: string, after: string) => {
  const a = before.split('\n')
  return after.split('\n').filter((line, i) => line !== a[i])
}

describe('getting started', () => {
  it('an unedited document round-trips byte for byte with no edits', () => {
    expect(start.bound.diagnostics).toEqual([])
    expect(start.restored).not.toBe(start.bound.doc)
    expect(start.unedited.markdown).toBe(start.source)
    expect(start.unedited.edits).toEqual([])
    expect(start.unedited.faithful).toBe(true)
  })

  it('an edit inserts only the typed bytes', () => {
    expect(start.result.faithful).toBe(true)
    expect(start.result.edits).toEqual([{ from: 39, to: 39, text: 'incremental ' }])
    expect(start.result.markdown).toBe(start.source.slice(0, 39) + 'incremental ' + start.source.slice(39))
    expect(start.result.bound.doc).toBe(start.tr.doc)
  })

  it('serialising the same doc against its bound returns the source untouched', () => {
    expect(start.next.escalation).toBe('none')
    expect(start.next.edits).toEqual([])
    expect(start.next.markdown).toBe(start.result.markdown)
  })
})

describe('editor integration', () => {
  it('delete-all then undo restores the exact source through the bound cache', () => {
    expect(editor.afterDelete.markdown).toBe('Rewritten\n')
    expect(editor.afterUndo.markdown).toBe(editor.source)
    expect(editor.afterUndo.edits).toEqual([])
  })

  it('a document loaded with skipConstraintsMeta keeps the loaded bytes', () => {
    expect(editor.afterLoad.markdown).toBe('Changed  *elsewhere*\n')
    expect(editor.afterLoad.edits).toEqual([])
  })
})

describe('gfm', () => {
  it('toggling a task item rewrites one character', () => {
    expect(gfm.toggled.edits).toEqual([{ from: 94, to: 95, text: 'x' }])
    expect(gfm.toggled.markdown).toContain('- [x] write docs')
  })

  it('Enter after a ticked task item adds an unchecked one', () => {
    expect(gfm.splitTask.markdown).toBe('- [x] ship\n- [ ] test\n')
    expect(gfm.splitTask.faithful).toBe(true)
  })

  it('a cell edit leaves the other rows alone', () => {
    expect(gfm.cellEdit.faithful).toBe(true)
    expect(gfm.cellEdit.markdown.split('\n')[2]).toBe('| Tables   | mostly done   |')
    expect(changedLines(gfm.source, gfm.cellEdit.markdown)).toEqual(['| Tables   | mostly done   |'])
  })

  it('the source parses into GFM nodes and round-trips', () => {
    const names = new Set<string>()
    gfm.bound.doc.descendants((n) => {
      names.add(n.type.name)
      for (const m of n.marks) names.add(m.type.name)
    })
    for (const t of ['table', 'table_header', 'footnote_reference', 'footnote_definition', 'strikethrough', 'link']) expect(names).toContain(t)
    expect(gfm.md.toMarkdown(gfm.md.schema.nodeFromJSON(gfm.bound.doc.toJSON()), gfm.bound).markdown).toBe(gfm.source)
  })

  it('a feature subset with htmlBreaks reads <br> as hard_break outside tables', () => {
    const b = gfm.tablesOnly.fromMarkdown('a<br>b\n')
    expect(b.doc.child(0).child(1).type.name).toBe('hard_break')
    expect(b.doc.child(0).child(1).attrs.style).toBe('<br>')
  })
})

describe('source positions', () => {
  it('maps document positions to source offsets and line / column', () => {
    expect(positions.offset).toBe(20)
    expect(positions.map.fromOffset(positions.offset)).toBe(positions.pos)
    expect(positions.where).toEqual({ line: 3, column: 12 })
  })

  it('bias picks the side of syntax between two units', () => {
    expect(positions.boundary).toBe(18)
    expect(positions.afterSyntax).toBe(20)
  })

  it('a source selection of **bold** maps to the text "bold"', () => {
    const { from, to } = positions.selected
    expect(positions.bound.doc.textBetween(from, to)).toBe('bold')
    expect(positions.sourceSelection).toEqual({ from: 20, to: 24 })
  })
})

describe('custom nodes', () => {
  const src = customNodes.source
  const only = (res: { edits: readonly { from: number; to: number; text: string }[]; faithful: boolean }, from: string, to: string, base = src) => {
    expect(res.faithful).toBe(true)
    expect(res.edits).toHaveLength(1)
    const e = res.edits[0]!
    expect(base.slice(e.from, e.to)).toBe(from)
    expect(e.text).toBe(to)
  }

  it('parses each declaration into its node or mark, and round-trips', () => {
    const names: string[] = []
    customNodes.bound.doc.descendants((n) => void names.push(n.type.name, ...n.marks.map((m) => m.type.name)))
    for (const t of ['mermaid', 'callout', 'mention', 'badge', 'custom_element', 'html_inline']) expect(names).toContain(t)
    expect(customNodes.md.toMarkdown(customNodes.md.schema.nodeFromJSON(customNodes.bound.doc.toJSON()), customNodes.bound).markdown).toBe(src)
  })

  it('componentAttrs: declared defaults overridden by the tag', () => {
    expect(componentAttrs(customNodes.bound.doc.child(2), customNodes.callout)).toEqual({ type: 'warning', title: 'Heads up' })
    expect(customNodes.tone).toBe('green')
  })

  it('setComponentAttrs rewrites only the attribute value', () => {
    only(customNodes.badgeAttrEdit, 'green', 'red')
    only(customNodes.mentionEdit, 'ada', 'grace')
  })

  it('text inside a badge is editable', () => {
    expect(customNodes.badgeTextEdit.edits).toEqual([{ from: src.indexOf('beta'), to: src.indexOf('beta'), text: 'public ' }])
  })

  it('customElements: unregistered <x-kbd> is the generic mark; a standard span stays raw', () => {
    expect(customNodes.kbd.type.name).toBe('custom_element')
    expect(componentAttrs(customNodes.kbd)).toEqual({})
    expect(customNodes.span.type.name).toBe('html_inline')
    expect(customNodes.span.attrs.value).toBe('<span class="note">')
  })

  it('codeBlockNode: attrs, and a code change rewrites only what changed', () => {
    const node = customNodes.bound.doc.child(1)
    expect(node.attrs).toEqual({ code: 'graph LR\n  A --> B', lang: 'mermaid', meta: '', fence: '`', fenceLength: 3 })
    only(customNodes.diagramEdit, 'B', 'C')
  })

  it('markBoundary: typing into an empty badge is one insertion between the tags', () => {
    const res = customNodes.emptyBadgeEdit
    expect(res.markdown).toBe('Status: <x-badge tone="green">done</x-badge>\n')
    const at = customNodes.emptySource.indexOf('</x-badge>')
    expect(res.edits).toEqual([{ from: at, to: at, text: 'done' }])
  })

  it('low-level htmlInlineMark with a selector, and setTagAttributes', () => {
    expect(customNodes.noteEdit.markdown).toBe('See <span class="note" id=n2>notes</span>.\n')
    only(customNodes.noteEdit, '1', '2', customNodes.noteBound.source)
  })
})

describe('raw extension', () => {
  it('converts, keeps untouched bytes, prints new nodes', () => {
    expect(raw.bound.doc.child(1).type.name).toBe('toc')
    expect(raw.kept.markdown).toBe(raw.source)
    expect(raw.fresh.markdown).toBe('<!-- toc -->\n\nHi\n')
    expect(raw.fresh.faithful).toBe(true)
  })
})

describe('recipes', () => {
  it('saveIfChanged does not write an unchanged document', () => {
    expect(recipes.saved).toBe(0)
  })

  it('applyEdits reproduces toMarkdown output on the base source', () => {
    expect(recipes.buffer).toBe('# Notes\n\n- one\n- two!\n')
  })

  it('changesFor falls back to a minimal text diff when edits target an older source', () => {
    const bang = recipes.buffer.indexOf('!')
    expect(recipes.undoChanges).toEqual([{ from: bang, to: bang + 1, text: '' }])
    expect(applyEdits(recipes.buffer, recipes.undoChanges)).toBe('# Notes\n\n- one\n- two\n')
  })

  it('a trailing hard break is reported unfaithful, with the re-parse in bound.doc', () => {
    expect(recipes.unfaithful.faithful).toBe(false)
    expect(recipes.unfaithful.bound.doc.textContent).toBe('Hello\\')
  })

  it('unknown HTML stays raw atoms', () => {
    expect(recipes.html.doc.child(0).type.name).toBe('html_block')
    expect(recipes.html.doc.child(0).attrs.value).toBe('<div align="center">\n  <img src="logo.svg">\n</div>')
    expect(recipes.html.doc.child(1).child(1).attrs.value).toBe('<kbd>')
    const tr = recipes.md.toMarkdown(recipes.html.doc, recipes.html)
    expect(tr.markdown).toBe(recipes.html.source)
  })
})

describe('front matter', () => {
  it('is read as raw text, format and value', () => {
    expect(frontmatter.meta).toEqual({ format: 'yaml', value: 'title:   "Hello"   # kept as typed\ntags: [a,   b]' })
  })

  it('changing the value rewrites the block only, with canonical fences', () => {
    expect(frontmatter.edited.markdown).toBe('---\ntitle:   "Hi"   # kept as typed\ntags: [a,   b]\n---\n\n# Body\n')
    expect(frontmatter.edited.faithful).toBe(true)
  })

  it('editing the body keeps the block byte for byte', () => {
    expect(frontmatter.bodyEdit.markdown).toBe(frontmatter.source.replace('# Body', '# Changed'))
  })
})
