// React: a Markdown editor component on plain ProseMirror (the route for teams that would otherwise reach for Tiptap).
// Based on the library's editor guide; not run in this draft.
import { useEffect, useRef } from 'react'
import { createMarkdown } from 'prosemirror-lossless-markdown'
import { createBoundCache, markdownConstraints } from 'prosemirror-lossless-markdown/editor'
import { gfm } from 'prosemirror-lossless-markdown/gfm'
import { baseKeymap } from 'prosemirror-commands'
import { history, redo, undo } from 'prosemirror-history'
import { keymap } from 'prosemirror-keymap'
import { EditorState } from 'prosemirror-state'
import { EditorView } from 'prosemirror-view'
import 'prosemirror-view/style/prosemirror.css'

const md = createMarkdown({ extensions: [gfm()] })

export function MarkdownEditor({ initial, onSave }: { initial: string; onSave: (markdown: string) => void }) {
  const host = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const cache = createBoundCache(md, md.fromMarkdown(initial))
    let saved = initial
    let timer: ReturnType<typeof setTimeout> | undefined
    const view = new EditorView(host.current!, {
      state: EditorState.create({
        doc: cache.latest!.doc,
        plugins: [history(), markdownConstraints(md), keymap({ 'Mod-z': undo, 'Shift-Mod-z': redo }), keymap(baseKeymap)],
      }),
      dispatchTransaction(tr) {
        view.updateState(view.state.apply(tr))
        if (!tr.docChanged) return
        clearTimeout(timer) // toMarkdown re-parses to verify, so save after a pause
        timer = setTimeout(() => {
          const res = cache.toMarkdown(view.state.doc)
          if (res.markdown !== saved) onSave((saved = res.markdown))
        }, 300)
      },
    })
    return () => { clearTimeout(timer); view.destroy() }
  }, []) // create the view once; keep the cache next to it, not in React state
  return <div ref={host} className="markdown-editor" />
}
