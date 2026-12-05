---
aside: false
---

# Change review

**Diffs are taken on the file text, so a WYSIWYG editor has to <mark>map each edit back onto the document</mark> to show it.** This one does, and since untouched bytes are never rewritten, the diff has no reformatting noise.

**Use it for:** a "review changes" step before saving, suggestion mode, commit previews in a docs CMS, or checking an AI rewrite before you accept it.

<ClientOnly>
  <ReviewDemo />
</ClientOnly>

**Try this:** change a word or delete a list item, then undo everything and watch the list empty again. Inserted text is highlighted in both panes, and changed lines get a bar in the source gutter. **Revert** undoes one change and keeps the others. **Accept all** makes the current text the new base.

## Changes are `edits`

<<< @/../examples/use-cases/review.ts#changes

- Edits are **minimal**. Changing "Friday" to "Tuesday" is reported as `Fri` → `Tues`, because the two words share `day`.
- **Revert one change** applies all the other edits to the base source and loads the result. The step is undoable.
- If you type something non-canonical in the source pane, `toMarkdown` would write different bytes than the pane holds. In that case `exact` is false and the review falls back to one text diff, so the list never lies about the file.

<<< @/../examples/use-cases/review.ts#plugin

Code: [`review.ts`](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/apps/site/examples/use-cases/review.ts). Demo wiring: [`review-demo.ts`](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/apps/site/docs/.vitepress/theme/demo/review-demo.ts). The home-page demo uses the same plugin with `rebaseOnSourceEdit: true`.
