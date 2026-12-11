# Showcase examples (draft)

Four realistic ways to use prosemirror-lossless-markdown. Examples 1 to 3 were run against the published npm package (1.1.0); their output is shown below each. Example 4 follows the library's editor guide and was not run here.

## 1. Docs-as-code editing

Writers edit Markdown that lives in a git repo through a rich editor. The file is saved with only their change, so the pull request shows one line, not a reformatted file.

File: `1-docs-as-code.mjs`. Run `node 1-docs-as-code.mjs notes.md --write`, then `git diff`.

```
edits: [{"from":156,"to":156,"text":"incremental "}]

-* Fast parsing
+* Fast incremental parsing
```

Pitch line: "Give your docs team WYSIWYG without giving your reviewers 200-line diffs."

## 2. CMS or blog backend

The browser sends `editor.state.doc.toJSON()`; the server re-parses the stored Markdown and patches it. Nodes are matched structurally, so the server keeps no editor state between requests.

File: `2-cms-save-endpoint.mjs` (exports `savePost(stored, docJSON)`).

```
* Faster *saves*
* Much smaller diffs      <- only this line changed
[docs]: https://example.com   <- reference definition kept
edits: [ { from: 48, to: 49, text: 'Much s' } ]
```

Pitch line: "Posts stay hand-written Markdown in your store, however many times editors save them."

## 3. Team wiki with YAML front matter

GitLab-style wiki pages: front matter, GFM tables and task lists. Front matter is kept out of the editor and re-attached on save; edit offsets are shifted so they point into the whole file.

File: `3-wiki-front-matter.mjs`.

```
edits: [{"from":115,"to":115,"text":" to GitLab"}]
---
title: Onboarding
owner: platform
---
...
| Step | Who |
|:--|--:|
- [ ] Get access to GitLab
```

Note for Lyon: the library itself has no front matter support (a `---` block is read as a rule plus a setext heading, though bytes still round-trip). This split is the honest recipe for now. A built-in front matter extension would make this example one line.

## 4. React editor on plain ProseMirror (the Tiptap question)

Tiptap builds its schema from its own extensions, and this library needs documents in `md.schema`, so it does not plug into Tiptap today. The answer for Tiptap-curious teams is a small React component on plain ProseMirror.

File: `4-react-editor.tsx`. Creates the view once in `useEffect`, debounces `cache.toMarkdown`, saves only when the text changed, destroys on unmount.

Suggested README FAQ wording:

> **Does it work with Tiptap?** Not directly. Tiptap generates its own schema, and lossless saving needs the document to be in this library's `md.schema`. Use plain ProseMirror instead; a React component is about 40 lines (see the editor guide's Frameworks section).

## The before/after demo itself

`demo-source/compare.mjs` runs both libraries on `sample/notes.md` with the same one-word edit and prints both diffs. Results:

| | prosemirror-markdown | prosemirror-lossless-markdown |
|---|---|---|
| Save with no edits | +8 −14 lines | no change |
| Add one word | +9 −15 lines | +1 −1 |
