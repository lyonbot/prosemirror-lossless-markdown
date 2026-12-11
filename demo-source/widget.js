import { createMarkdown } from 'prosemirror-lossless-markdown'
import { createBoundCache, markdownConstraints } from 'prosemirror-lossless-markdown/editor'
import { defaultMarkdownParser, defaultMarkdownSerializer } from 'prosemirror-markdown'
import { baseKeymap } from 'prosemirror-commands'
import { history, undo, redo } from 'prosemirror-history'
import { keymap } from 'prosemirror-keymap'
import { EditorState } from 'prosemirror-state'
import { EditorView } from 'prosemirror-view'
import { structuredPatch } from 'diff'

function diffLines(a, b) {
  const p = structuredPatch('notes.md', 'notes.md', a, b, '', '', { context: 1 })
  const out = []; let add = 0, del = 0
  for (const h of p.hunks) {
    out.push({ t: '@', s: `@@ -${h.oldStart},${h.oldLines} +${h.newStart},${h.newLines} @@` })
    for (const l of h.lines) {
      if (l.startsWith('\\')) continue
      const t = l[0] === '+' ? '+' : l[0] === '-' ? '-' : ' '
      if (t === '+') add++; if (t === '-') del++
      out.push({ t, s: l.slice(1) })
    }
  }
  return { lines: out, add, del }
}

window.mountLosslessDemo = function (host, source, onResult) {
  const md = createMarkdown()
  const first = md.fromMarkdown(source)
  const cache = createBoundCache(md, first)
  let timer
  const view = new EditorView(host, {
    state: EditorState.create({ doc: first.doc, plugins: [history(), markdownConstraints(md), keymap({ 'Mod-z': undo, 'Shift-Mod-z': redo, 'Mod-y': redo }), keymap(baseKeymap)] }),
    dispatchTransaction(tr) {
      view.updateState(view.state.apply(tr))
      if (tr.docChanged) { clearTimeout(timer); timer = setTimeout(run, 120) }
    },
  })
  function run() {
    const res = cache.toMarkdown(view.state.doc)
    // What prosemirror-markdown would save for the same content: its serializer reprints the parsed document.
    const pmOut = defaultMarkdownSerializer.serialize(defaultMarkdownParser.parse(res.markdown))
    onResult({ lossless: diffLines(source, res.markdown), pm: diffLines(source, pmOut), faithful: res.faithful, edits: res.edits, markdown: res.markdown, pmMarkdown: pmOut })
  }
  run()
  return { view, run }
}
