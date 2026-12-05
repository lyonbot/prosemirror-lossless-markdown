// Browser-only example (needs a DOM). Type-checked by `pnpm --filter @lyonbot/site typecheck`.
// #region mount
import { createMarkdown } from '@lyonbot/prosemirror-lossless-markdown'
import { createBoundCache, markdownConstraints, skipConstraintsMeta } from '@lyonbot/prosemirror-lossless-markdown/editor'
import { gfm } from '@lyonbot/prosemirror-lossless-markdown/gfm'
import { baseKeymap } from 'prosemirror-commands'
import { history, redo, undo } from 'prosemirror-history'
import { keymap } from 'prosemirror-keymap'
import { EditorState } from 'prosemirror-state'
import { EditorView } from 'prosemirror-view'

const md = createMarkdown({ extensions: [gfm()] })

export function mountEditor(parent: HTMLElement, initial: string, onSave: (markdown: string) => void): { view: EditorView; load(text: string): void } {
  const cache = createBoundCache(md, md.fromMarkdown(initial))
  let timer: ReturnType<typeof setTimeout> | undefined

  const view = new EditorView(parent, {
    state: EditorState.create({
      doc: cache.latest!.doc,
      plugins: [history(), markdownConstraints(md), keymap({ 'Mod-z': undo, 'Shift-Mod-z': redo }), keymap(baseKeymap)],
    }),
    dispatchTransaction(tr) {
      view.updateState(view.state.apply(tr))
      if (!tr.docChanged || tr.getMeta(skipConstraintsMeta)) return
      // Serialising re-parses for verification: debounce it while typing.
      clearTimeout(timer)
      timer = setTimeout(() => {
        const res = cache.toMarkdown(view.state.doc)
        if (res.edits.length > 0) onSave(res.markdown)
      }, 300)
    },
  })

  /** Replace the document after the Markdown changed elsewhere (file reload, source pane). */
  function load(text: string): void {
    const next = md.fromMarkdown(text)
    cache.clear()
    cache.remember(next)
    const tr = view.state.tr.replaceWith(0, view.state.doc.content.size, next.doc.content)
    view.dispatch(tr.setMeta(skipConstraintsMeta, true).setMeta('addToHistory', false))
  }

  return { view, load }
}
// #endregion mount
