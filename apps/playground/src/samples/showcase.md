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
Mentions are atoms (double-click edits their HTML); badge text is editable in place, and with the caret inside a badge a button edits its opening tag.

**Bold around a <x-badge tone="yellow">beta</x-badge> badge**, and a paired mention <x-mention id="u2">grace</x-mention>.

- in a list item: <x-badge tone="red">deprecated</x-badge> by <x-mention name="linus"/>

| Feature | State |
|---------|-------|
| inline atoms | <x-badge tone="green">done</x-badge> |

Fallbacks stay raw HTML: an unmatched <x-badge>open tag, a <x-badge>mismatched</x-mention> pair
and an unknown <x-unknown>tag</x-unknown>.

[repo]: https://example.com/repo "Example repository"
[^1]: The footnote text.
