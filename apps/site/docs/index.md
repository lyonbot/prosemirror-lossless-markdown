---
layout: home

hero:
  name: Edit what you see.
  text: Change only what you meant.
  tagline: Change one line. Commit one line.
  image:
    src: /logo.svg
    alt: prosemirror-lossless-markdown
  actions:
    - theme: brand
      text: Get Started
      link: /guide/getting-started
    - theme: alt
      text: Live Playground
      link: /playground/
      target: _self
    - theme: alt
      text: GitHub
      link: https://github.com/lyonbot/prosemirror-lossless-markdown
---

<div class="home-section">

## Quick start

::: code-group

```sh [npm]
npm install prosemirror-lossless-markdown prosemirror-state prosemirror-view
```

```sh [pnpm]
pnpm add prosemirror-lossless-markdown prosemirror-state prosemirror-view
```

:::

<<< @/../examples/getting-started.ts#create

<<< @/../examples/getting-started.ts#load

<<< @/../examples/getting-started.ts#edit

[Read the guide →](/guide/getting-started) · Using an AI coding agent? [Get the skill](./guide/ai-agents) that ships with the package.

## Why the file stays yours

<p class="lead">Most rich editors read Markdown into a document and print it back in their own style when you save. Even when nobody edits anything, that rewrites a large part of the file.</p>

We opened and saved 19 popular READMEs (React, Rust, Vite, Tiptap and others) without touching them:

| Saved by | Lines rewritten without any edit |
|---|---|
| prosemirror-markdown | 25.6% |
| Tiptap (`@tiptap/markdown`) | 18.8% |
| remark (`remark-stringify`) | 8.4% |
| **prosemirror-lossless-markdown** | **0%**, every file unchanged |

<p class="footnote">Default settings, measured December 2026 with <a href="https://github.com/lyonbot/prosemirror-lossless-markdown/blob/launch-materials/research/measure.mjs"><code>research/measure.mjs</code></a>.</p>

<div class="teaser-pair">
<TeaserVideo id="agents" name="teaser-agent-tick" label="An agent asks you to tick one box. A typical WYSIWYG editor saves 35 changed lines and the agent asks what you did; prosemirror-lossless-markdown saves 1 line." lazy>
<strong>Tick one box. Commit one line.</strong> Your agent asked you to tick a box. With a typical editor, it finds 35 changed lines and a broken link.
</TeaserVideo>
<TeaserVideo name="teaser-chinese-bold" label="A one-word edit to a Chinese release checklist. A typical WYSIWYG editor escapes the bold markers and rewrites 33 lines; prosemirror-lossless-markdown changes 1." lazy>
<strong>Write in Chinese. Keep your bold.</strong> Every other editor we tried rewrites <code>**重要（注意）**</code> as <code>\*\*重要（注意）\*\*</code>.
</TeaserVideo>
</div>

## How it works

<HomeFeatures />

## FAQ

**Does it work with Tiptap?** Not directly. Tiptap builds its own schema from its extensions, and this library needs the document to use `md.schema`. Use plain ProseMirror instead: create the `EditorView` once when your component mounts ([React, Vue and vanilla notes](/guide/editor#frameworks)).

**Does it support front matter?** Not yet. A YAML block between `---` lines is read as a rule and a heading, though it still saves back unchanged. Split it off before parsing and put it back after saving.

**Does it need a browser?** No. The core entry imports neither `prosemirror-state` nor `prosemirror-view`, so a server can patch stored Markdown from the editor's JSON.

**What are the limits?** A few documents have no Markdown spelling, such as table cells with spans or a hard break at the very end of a paragraph; those are flagged with `faithful: false`. Saving re-parses the file to check it, which takes a few hundred milliseconds for a 100,000-character file, so debounce while typing ([details](/guide/concepts#limits)).

</div>
