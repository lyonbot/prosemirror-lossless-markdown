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

[repo]: https://example.com/repo "Example repository"
[^1]: The footnote text.
