---
aside: false
---

# Lint diagnostics

Some problems only exist in the Markdown text: lines that are too long, how a URL is written, a `TODO` left in a file that is checked in. Run the rules on the text that will be saved, then show the results where people write, in the editor.

**Use it for:** markdownlint-style rules, spell checking, link checking, style guides (Vale, textlint), or CI annotations shown while someone edits.

<ClientOnly>
  <LintDemo />
</ClientOnly>

**Try this:** type "a a" in the editor and watch a new problem appear. Click a problem to select it in both panes. **Remove the second "the"** is applied as an editor transaction, and the panel shows the single `edit` that `toMarkdown` wrote. **Wrap in <…>** changes the source text directly, because the document cannot tell a bare autolink from `<url>`.

## Rules over the source

Rules see plain text and return source offsets. They know nothing about ProseMirror:

<<< @/../examples/use-cases/lint.ts#rules

## Showing them in the editor

The plugin reruns the rules whenever `markdownSource` produces a new bound. It maps each result with `sourceRangeToDoc` and draws a wavy underline. A result that covers only syntax gets a dot marker instead, because it has no document text.

<<< @/../examples/use-cases/lint.ts#plugin

- **Fixes as transactions** go through `toMarkdown` like any edit, so a fix rewrites only the bytes it changes, and the user can undo it.
- **Fixes as source edits** suit changes the document cannot express. They go through `loadSource` and are just as undoable.
- **External linters** report `line:column`. Convert it with `new LineIndex(source).offsetAt({ line, column })` from `@lyonbot/markdown-cst`, then use the same plugin.

Code: [`lint.ts`](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/apps/site/examples/use-cases/lint.ts). Demo wiring: [`lint-demo.ts`](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/apps/site/docs/.vitepress/theme/demo/lint-demo.ts).
