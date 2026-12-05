// Browser-only example (needs a DOM). Type-checked by `pnpm --filter @lyonbot/site typecheck`.
// #region mount
import { type Bound, createMarkdown } from 'prosemirror-lossless-markdown'
import { createBoundCache, markdownConstraints, skipConstraintsMeta } from 'prosemirror-lossless-markdown/editor'
import { gfm } from 'prosemirror-lossless-markdown/gfm'
import { baseKeymap } from 'prosemirror-commands'
import { history, redo, undo } from 'prosemirror-history'
import { keymap } from 'prosemirror-keymap'
import { EditorState } from 'prosemirror-state'
import { EditorView } from 'prosemirror-view'
import 'prosemirror-view/style/prosemirror.css' // white-space: pre-wrap, so spaces and breaks show as typed
import { listKeymap } from './gfm.ts' // Enter / Tab in lists (GFM guide)

const md = createMarkdown({ extensions: [gfm()] })

export function mountEditor(parent: HTMLElement, initial: string, onSave: (markdown: string) => void): { view: EditorView; flush(): void; load(text: string): void } {
  const cache = createBoundCache(md, md.fromMarkdown(initial))
  // Compare with the last saved text: `edits` is [] when undo returns to a remembered bound.
  let saved = initial
  let timer: ReturnType<typeof setTimeout> | undefined
  // An unfaithful result's re-parse, shown once the editor loses focus.
  let reparsed: Bound | null = null

  const view = new EditorView(parent, {
    state: EditorState.create({
      doc: cache.latest!.doc,
      plugins: [history(), markdownConstraints(md), keymap({ 'Mod-z': undo, 'Shift-Mod-z': redo }), listKeymap(md), keymap(baseKeymap)],
    }),
    dispatchTransaction(tr) {
      view.updateState(view.state.apply(tr))
      if (!tr.docChanged || tr.getMeta(skipConstraintsMeta)) return
      reparsed = null
      // Serialising re-parses for verification: debounce it while typing.
      clearTimeout(timer)
      timer = setTimeout(flush, 300)
    },
    handleDOMEvents: { blur: () => void showReparsed() },
  })

  function flush(): void {
    clearTimeout(timer)
    const res = cache.toMarkdown(view.state.doc)
    if (res.markdown !== saved) onSave((saved = res.markdown))
    if (res.faithful) return
    reparsed = res.bound
    if (!view.hasFocus()) showReparsed()
  }

  function showReparsed(): void {
    if (!reparsed) return
    cache.remember(reparsed)
    const { content } = reparsed.doc
    reparsed = null
    view.dispatch(view.state.tr.replaceWith(0, view.state.doc.content.size, content).setMeta(skipConstraintsMeta, true))
  }

  /** Open other Markdown (another file): fresh state and history, empty cache. */
  function load(text: string): void {
    clearTimeout(timer)
    const next = md.fromMarkdown(text)
    view.updateState(EditorState.create({ doc: next.doc, plugins: view.state.plugins }))
    cache.clear()
    cache.remember(next)
    saved = text
  }

  return { view, flush, load }
}
// #endregion mount
