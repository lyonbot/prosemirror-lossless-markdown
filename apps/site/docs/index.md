---
layout: home

hero:
  name: Lossless Markdown
  text: for ProseMirror
  tagline: Unedited documents round-trip byte-identical. Edits touch only the bytes they change. Every position maps to source line and column.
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

features:
  - icon: 🎯
    title: Byte-identical round trip
    details: Load and save without edits and you get the same bytes back. Setext headings, * markers, entities, escapes, odd spacing and reference links all survive.
    link: /guide/getting-started
    linkText: How it works
  - icon: ✂️
    title: Patches, not reprints
    details: Saving diffs the edited document against the one you loaded and rewrites only what changed. toMarkdown reports the exact edits, ready for a text buffer or a git diff.
    link: /guide/concepts
    linkText: Core concepts
  - icon: ✅
    title: Verified output
    details: Every result is parsed again and compared with your document. A region that does not parse back is reprinted at a coarser level, and anything Markdown cannot express is flagged.
    link: /guide/concepts#verification-and-escalation
    linkText: Verification
  - icon: 📍
    title: Source positions
    details: Map any document position to a source offset and back, then to line and column. Use it to sync carets with a code editor or to point at errors.
    link: /guide/source-positions
    linkText: Source maps
  - icon: 🧩
    title: Custom nodes in one line
    details: Write components as custom elements (<x-badge tone="red">) and declare each in one call; Mermaid fences, cards, @mentions and badges become real ProseMirror nodes and marks. Untouched ones keep their bytes.
    link: /guide/custom-nodes
    linkText: Extending
  - icon: 🐙
    title: GFM included
    details: Tables, task lists, strikethrough, autolink literals and footnotes. Ticking a checkbox changes one byte, and editing a cell leaves the other rows alone.
    link: /guide/gfm
    linkText: GFM guide
---

<div class="home-section">

## Try it

<p class="lead">Edit the document on the right. The Markdown on the left follows and highlights the bytes <code>toMarkdown</code> rewrote. Everything else is the input, byte for byte. You can also type in the Markdown pane to load new text.</p>

<ClientOnly>
  <MiniDemo />
</ClientOnly>

## Use cases

<p class="lead">Every position maps to a source offset and back, so features built on the Markdown text work inside a WYSIWYG editor.</p>

<div class="use-case-cards">
  <a class="use-case-card" href="./use-cases/annotations"><strong>💬 Comments</strong><span>Anchored through edits on both sides, saved as source offsets in a sidecar.</span></a>
  <a class="use-case-card" href="./use-cases/lint"><strong>〰️ Lint</strong><span>Rules on the Markdown text, underlined in the editor, with minimal quick fixes.</span></a>
  <a class="use-case-card" href="./use-cases/outline"><strong>🧭 Outline</strong><span>Live headings with source lines. Click to jump in both panes.</span></a>
  <a class="use-case-card" href="./use-cases/review"><strong>🔍 Change review</strong><span>The exact edits since load. Revert one, or accept all.</span></a>
</div>

## Install

::: code-group

```sh [pnpm]
pnpm add @lyonbot/prosemirror-lossless-markdown prosemirror-state prosemirror-view
```

```sh [npm]
npm install @lyonbot/prosemirror-lossless-markdown prosemirror-state prosemirror-view
```

:::

::: warning Early development
The packages are not published to npm yet. Until then, use the workspace from [GitHub](https://github.com/lyonbot/prosemirror-lossless-markdown).
:::

## Thirty seconds

<<< @/../examples/getting-started.ts#create

<<< @/../examples/getting-started.ts#load

<<< @/../examples/getting-started.ts#edit

[Read the guide →](/guide/getting-started)

</div>
