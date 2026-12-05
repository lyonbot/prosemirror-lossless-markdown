<div align="center">

<img src="apps/site/docs/public/logo.svg" width="88" height="88" alt="">

# prosemirror-lossless-markdown

**Lossless Markdown ⇄ ProseMirror.** Edit Markdown in a WYSIWYG editor without reformatting the file.

[![CI](https://github.com/lyonbot/prosemirror-lossless-markdown/actions/workflows/ci.yml/badge.svg)](https://github.com/lyonbot/prosemirror-lossless-markdown/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-7c3aed.svg)](LICENSE)

[**Documentation**](https://lyonbot.github.io/prosemirror-lossless-markdown/) ·
[**Live playground**](https://lyonbot.github.io/prosemirror-lossless-markdown/playground/) ·
[Getting started](https://lyonbot.github.io/prosemirror-lossless-markdown/guide/getting-started)

</div>

Unedited Markdown saves back byte-identical; edits patch only the source they touch, and every result is verified by re-parsing.

```sh
pnpm add prosemirror-lossless-markdown prosemirror-state prosemirror-view
```

Quick start, entry points and the `faithful` flag: [package README](packages/prosemirror/README.md).

## Packages

| Package | Purpose | Entry |
|---|---|---|
| [`prosemirror-lossless-markdown`](packages/prosemirror/README.md) | Schema, Markdown ⇄ document, editor plugins, source positions, annotations | [`packages/prosemirror/src/index.ts`](packages/prosemirror/src/index.ts) |
| [`@lyonbot/markdown-cst`](packages/cst/README.md) | Lossless concrete syntax tree for Markdown | [`packages/cst/src/index.ts`](packages/cst/src/index.ts) |

## Learn more

- [Guides](https://lyonbot.github.io/prosemirror-lossless-markdown/guide/getting-started): editor integration, GFM, source positions, custom nodes, node views, recipes
- [Use cases](https://lyonbot.github.io/prosemirror-lossless-markdown/use-cases/): comments anchored through edits, lint diagnostics, outline, change review (live demos)
- [API overview](https://lyonbot.github.io/prosemirror-lossless-markdown/reference/api)
- Design decisions: [`docs/adr/`](docs/adr/)
- Status and backlog: [`docs/status-and-follow-ups.md`](docs/status-and-follow-ups.md)
- Contributing: [`DEVELOPMENT.md`](DEVELOPMENT.md)

## License

[MIT](LICENSE)
