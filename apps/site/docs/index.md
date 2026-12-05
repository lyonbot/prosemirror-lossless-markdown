---
layout: home

hero:
  name: Lossless Markdown
  text: for ProseMirror
  tagline: A Markdown editor that <mark>never reformats</mark> what you didn't touch. <mark>Byte-identical</mark> round-trips, with an <u>accurate position map</u> between the editor and the source.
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
      text: Use Cases
      link: /use-cases/
    - theme: alt
      text: GitHub
      link: https://github.com/lyonbot/prosemirror-lossless-markdown
---

<div class="home-section">

## Use cases

<p class="lead">Markdown tools speak source offsets; your users work in a WYSIWYG editor. Every position <mark>maps between the two</mark>, and stays valid because <mark>nothing is reformatted</mark>.</p>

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
