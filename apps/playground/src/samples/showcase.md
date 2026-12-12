---   
title: Showcase   # comments and odd spacing stay as typed
tags: [markdown,   lossless]
draft: false
---

Showcase
========



_Irregular_ hand-formatting survives: three blank lines above, a setext heading, underscore emphasis,
an entity (&copy; 2026 &amp; co.) and a comment below.

<!-- a comment the editor never touches -->

## Table

| Name   |  Qty | Note              |
|:-------|-----:|:-----------------:|
| apple  |   3  | a \| b            |
| pear | 12 |   line<br>break |
| ~~fig~~ | 7 |  |

## Tasks

- [ ] write the parser
- [x] keep the bytes
- plain item

Text with ~~strikethrough~~, a reference link to [the repo][repo] and a footnote.[^1]

## Diagram

````mermaid
flowchart LR
  A[Markdown] --> B[ProseMirror] --> C[Markdown]
````

## Custom block

<some-custom-block id="demo" title="Hello">
Inner text of the custom block.
</some-custom-block>

## Custom inline

Thanks <x-mention id="u1" name="ada" /> for the review; status is <x-badge tone="green">stable</x-badge>.
Mentions are atoms and badge text is editable in place; with the caret in a badge (or a mention selected) a bar edits its attributes, and changing `tone` rewrites only that value in the source.
At a badge edge, ArrowLeft / ArrowRight first switch the caret between inside and outside, and typing goes to that side.
An empty badge <x-badge tone="yellow"></x-badge> is an empty chip: ArrowRight onto it (or click it) and type.

**Bold around a <x-badge tone="yellow">beta</x-badge> badge**, and a paired mention <x-mention id="u2">grace</x-mention>.

- in a list item: <x-badge tone="red">deprecated</x-badge> by <x-mention name="linus"/>

| Feature | State |
|---------|-------|
| inline atoms | <x-badge tone="green">done</x-badge> |

Unregistered custom elements get a generic shape: press <x-kbd>Ctrl</x-kbd> + <x-kbd>K</x-kbd> (editable text), an icon <x-icon name="star" /> (atom), an empty <x-slot></x-slot> chip.

Fallbacks stay raw HTML: an unmatched <x-badge>open tag, a <x-badge>mismatched</x-mention> pair
and a standard <abbr title="HyperText Markup Language">HTML</abbr> tag.

[repo]: https://example.com/repo "Example repository"
[^1]: The footnote text.
