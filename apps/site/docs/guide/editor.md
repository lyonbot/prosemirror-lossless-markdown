# Editor integration

The library has no editor of its own. Use any ProseMirror setup with `md.schema` and add two pieces:

- **`markdownConstraints(md)`**: a plugin that keeps the document in shapes Markdown can write.
- **`createBoundCache(md, bound)`**: remembers recent bounds, so serialising after undo restores exact bytes.

## Mounting an EditorView

<<< @/../examples/editor-view.ts#mount

What this does:

- **Debounce.** `toMarkdown` re-parses its output to verify it, so serialise after a pause, not on every keystroke. The playground waits at least 200 ms, or three times the last serialisation time ([`main.ts`](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/apps/playground/src/main.ts)).
- **Save when the text changed.** Compare `res.markdown` with the last saved text. `res.edits` is `[]` whenever the document matches a remembered bound, including after undoing back to the loaded text, which still has to be written.
- **List keys.** `baseKeymap` alone makes Enter add a paragraph inside a list item. `listKeymap` binds `prosemirror-schema-list` commands ([GFM → lists](./gfm#lists-enter-and-tab)).
- **Not faithful.** The re-parse replaces the document on `blur` ([below](#when-the-result-is-not-faithful)).
- **Open another file.** `load()` starts a fresh state, so undo cannot cross files, and only then clears the cache. To reload the *same* file undoably, see [Reloading edited source](#reloading-edited-source).
- **Styles.** `prosemirror-view/style/prosemirror.css` sets `white-space: pre-wrap`, so spaces and breaks show as typed.

## Constraints

<<< @/../examples/editor-integration.ts#state

`markdownConstraints` is an `appendTransaction` plugin. After each change it normalises only the text blocks and lists around the changed ranges. Each rule can be turned off through [`MarkdownConstraintsOptions`](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/packages/prosemirror/src/constraints.ts), and all default to `true`:

| Option | Normalises |
|---|---|
| `edgeWhitespace` | Spaces a structural edit (split, join, block or break insertion) left at a line edge. Plain typing is never touched. |
| `listTightness` | A tight list whose item now needs blank lines becomes loose. A single-item, single-block list is tightened. |
| `lineBreaks` | Breaks that end a text block, or soft breaks that start a line, once the caret leaves. In headings of level 3 or more, breaks become spaces. |
| `tableHeader` | A table whose header row was deleted gets its new first row turned into header cells. |

Its fix-ups join the user's undo step, so one undo reverts both.

::: tip Replacing the document
When you replace the document with a fresh parse (the user edited the Markdown elsewhere), flag the transaction with `tr.setMeta(skipConstraintsMeta, true)`. Otherwise the plugin may "fix" a document that is already exactly what the source says.
:::

<<< @/../examples/editor-integration.ts#replace

## Reloading edited source

When the same file changed (on disk, in a source pane) and the user should be able to undo the reload, use `replaceFromSource(state, md, before, text)` from `…/editor` ([`source-reload.ts`](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/packages/prosemirror/src/source-reload.ts)). `before` is the bound of the current document (`cache.toMarkdown(state.doc).bound`). The transaction is undoable, keeps the selection at its place in the source and carries `skipConstraintsMeta` and `sourceReloadMeta`.

| Change | Transaction | Cache |
|---|---|---|
| Same file, undoable | `replaceFromSource`; wrap in `closeHistory(tr)` (`prosemirror-history`) to keep it apart from the last typing | `cache.remember(bound)` only. **Do not `clear()`**: undoing would patch the old document against the new source and print it canonically (`&mdash;` becomes `—`). |
| Same file, not undoable | `replaceWith` + `skipConstraintsMeta` + `addToHistory: false` (as `loadSource` above) | `clear()`, then `remember(next)` |
| Another file | A fresh `EditorState` (`view.updateState`) | `clear()`, then `remember(next)` |

## Undo restores bytes

Without a cache you would patch against the latest bound. After "select all, delete", that bound shares nothing with the original text, so undoing and saving would print the document canonically. The cache keeps recent bounds and picks the one that shares the most nodes with the current document:

<<< @/../examples/editor-integration.ts#undo

`cache.toMarkdown(doc)`:

- Returns a remembered source untouched when a bound's doc is `doc` itself or `eq` to it.
- Otherwise patches against the bound sharing the most nodes by identity (ties go to the most recent).
- Remembers faithful results automatically. Use `remember(bound)` after loading. `clear()` only when undo cannot return to the old document ([table above](#reloading-edited-source)).
- Keeps 32 bounds by default (`createBoundCache(md, initial, { size })`).

::: warning edits and the cache
`edits` are offsets into the **base the cache chose**, which after an undo can be an older source than the one in your text buffer. Check them before applying: [Recipes → apply edits to a buffer](./recipes#apply-edits-to-a-text-buffer).
:::

## When the result is not faithful

`faithful: false` means the document has no exact Markdown spelling. Typical handling, as in the playground:

1. Still write `res.markdown`. It is the best effort and leaves the rest of the file intact.
2. Show a notice.
3. Once the editor loses focus, replace the document with `res.bound.doc` (what the Markdown parses back to) and `cache.remember(res.bound)`. While the user is typing the state may be temporary, for example a hard break right before the next word. The [mount example](#mounting-an-editorview) does this in a `blur` handler; the playground in `resetUnfaithfulDoc` ([`main.ts`](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/apps/playground/src/main.ts)).

See [Recipes → detect unfaithful output](./recipes#detect-unfaithful-output).

## Frameworks

ProseMirror owns its DOM node. In any framework, create the `EditorView` once when the host element mounts and call `view.destroy()` on unmount. Keep the bound cache next to the view, not in reactive state.

- **Vue:** the live demo on the home page is a Vue SFC that does this in `onMounted` / `onBeforeUnmount` ([`MiniDemo.vue`](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/apps/site/docs/.vitepress/theme/components/MiniDemo.vue), editor setup in [`editor.ts`](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/apps/site/docs/.vitepress/theme/demo/editor.ts)).
- **React:** do the same in a `useEffect` with an empty dependency list and a `ref` to the host `<div>`, returning `() => view.destroy()`. Do not re-create the view on re-render. Push Markdown out through a callback such as `onSave` above.
- **Vanilla:** the playground ([`apps/playground/src`](https://github.com/lyonbot/prosemirror-lossless-markdown/tree/main/apps/playground/src)).
