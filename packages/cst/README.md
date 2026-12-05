# @lyonbot/markdown-cst

Lossless concrete syntax tree for Markdown, built on micromark events: `print(parse(src)) === src` for any input.

Used by [`prosemirror-lossless-markdown`](https://www.npmjs.com/package/prosemirror-lossless-markdown); most applications want that package instead.

- Public API: [`src/index.ts`](src/index.ts)
- Design: [ADR 0001](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/docs/adr/0001-lossless-cst-and-source-patching.md)
- Docs: https://lyonbot.github.io/prosemirror-lossless-markdown/
