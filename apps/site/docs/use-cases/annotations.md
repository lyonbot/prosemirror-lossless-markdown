---
aside: false
---

# Comments and annotations

**Comments should <mark>anchor to source offsets</mark>, so they survive edits made in git or a text editor. A WYSIWYG editor then has to <mark>map every selection to the source and back</mark>.** This one does, so comments stay on their words, save to a JSON sidecar, and the `.md` stays clean.

**Use it for:** review comments on docs-as-code, highlights in a notes app, AI suggestions anchored to a passage, or "assigned to" markers.

<ClientOnly>
  <AnnotationDemo />
</ClientOnly>

**Try this:**

1. Type before, inside and right after a highlighted phrase in the editor. The card's document range and source offsets update, and the source bytes still match.
2. Edit the source pane above a comment, for example by adding a line under the heading. The highlights in both panes move with the text.
3. Select text in either pane and press **Add comment**. A selection made in the source works too.
4. Make part of a commented phrase **bold**. The source bytes now include the `**`, and the round-trip check still passes.
5. Delete a whole commented phrase. The card turns **orphaned** and still shows what it said.
6. Press **Save & reload**, or **Reload after an outside edit**, to restore the comments from the JSON sidecar.

## How it works

A comment is an **anchor**: an id, a document range and its data. The source range is not stored. It is read from the source map whenever it is needed, so it cannot drift from the document.

<<< @/../examples/use-cases/annotations.ts#plugin

The generic part is `anchorsPlugin` from `@lyonbot/prosemirror-lossless-markdown/annotations` ([`annotations/anchors.ts`](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/packages/prosemirror/src/annotations/anchors.ts)). It handles each kind of transaction differently:

| Transaction | Re-anchoring |
|---|---|
| Editor edit | Positions map through `tr.mapping`. The new source range is `docRangeToSource(createSourceMap(bound), range)`. |
| Source edit (carries `sourceReloadMeta`, e.g. from `replaceFromSource` in `./editor`) | The document is replaced as a whole, so positions cannot be mapped. Instead, each range is converted to source offsets through the old bound. The offsets are mapped through the text change, then converted back through the new bound. |
| Anything else | Untouched. |

### Edge behaviour

The same rule applies on both sides, following ProseMirror's `StepMap` conventions:

- **Insert at either edge:** the new text stays **outside**. Typing right after a commented word does not extend the comment. Pass `inclusive: { start, end }` to change this.
- **Type inside:** the range grows.
- **Replace exactly the anchored text:** the anchor moves to the replacement.
- **Delete all of it:** the anchor becomes **orphaned**. It collapses to a point and stays orphaned, even after undo, so a comment is never lost silently. The demo shows the quote it was made on, which is kept in the comment's data.

Source offsets follow the same rules through `mapOffset` / `mapSourceRange`, which take the `Edit`s `toMarkdown` returns or one from `diffText` ([`source-edits.ts`](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/packages/prosemirror/src/source-edits.ts), exported from `./source-map`).

### Document ⇄ source ranges

`docRangeToSource`, `sourceRangeToDoc` and `sourceLocator` (line:column plus the source text) come from `./source-map` ([`source-range.ts`](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/packages/prosemirror/src/source-range.ts)).

- A non-empty range maps **tightly**: syntax at its edges stays outside. Commenting on the word `bold` in `**bold**` gives the four letters, not the asterisks. Syntax *inside* the range (`diffs stay **very** small`) is included.
- Inside text, the two conversions are inverses. The card's ✓ checks this for every comment, after every edit.

## Saving: a JSON sidecar

The comments are saved next to the file as `notes.md.comments.json`. Each one holds **source offsets** and the **quoted bytes**, so the Markdown file never changes.

`serializeAnchors` and `restoreAnchors` (`./annotations`, [`annotations/persist.ts`](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/packages/prosemirror/src/annotations/persist.ts)) do the conversion:

- **Same file:** every quote matches at its offsets (`exact`).
- **File changed elsewhere** (git pull, a text editor): an anchor whose offsets no longer hold its quote moves to the nearest occurrence of the quote (`moved`). If the quote is gone, the comment comes back orphaned.
- To keep anchors exact across outside edits, map the stored offsets through the text change before you restore them. `mapSourceRange(range, diffText(old, new))` does this, using the same edge rules.

<<< @/../examples/use-cases/annotations.ts#sidecar

## Limits

- **Unfaithful edits.** After an edit that Markdown cannot express, `bound.doc` is a re-parse, not the editor document. Source ranges can then be off until the document is replaced. The demo's sidebar shows a "not faithful" badge while this lasts.
- **Concurrent editing.** For collaborative editing, keep the anchors in the shared document model (for example Yjs relative positions). Convert them to source offsets only when you save.

Code: [`annotations.ts`](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/apps/site/examples/use-cases/annotations.ts), library [`annotations/`](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/packages/prosemirror/src/annotations). The [playground](/playground/) has the same comments in a sidebar, on a CodeMirror source pane. Demo wiring: [`annotation-demo.ts`](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/apps/site/docs/.vitepress/theme/demo/annotation-demo.ts).
