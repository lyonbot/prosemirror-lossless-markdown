# Front matter

<<< @/../examples/frontmatter.ts#setup

Front matter is a metadata block at the very start of a document, between two fence lines. It is not part of CommonMark or GFM, so it is a separate extension: `prosemirror-lossless-markdown/frontmatter`. Source: [`frontmatter/`](https://github.com/lyonbot/prosemirror-lossless-markdown/tree/main/packages/prosemirror/src/frontmatter).

## Styles

Tokenising is done by [`micromark-extension-frontmatter`](https://github.com/micromark/micromark-extension-frontmatter), so the rules are its rules: the block counts only at offset 0 (a `---` after a blank line is a thematic break), the fences may carry trailing spaces or tabs, and CRLF works.

| Style | Fences | How |
|---|---|---|
| YAML | `---` … `---` | default (`yamlFrontmatter`) |
| TOML | `+++` … `+++` | default (`tomlFrontmatter`) |
| JSON | `;;;` … `;;;` | `jsonFrontmatter` |
| Anything else | your choice | a matter: `{ type: 'yaml', fence: { open: '---', close: '...' } }`, or `{ type: 'json', marker: ';' }` (the character, three times) |

Pass the styles you accept as `formats`. A document with a style you did not list keeps its text as ordinary Markdown (a `+++` line is a paragraph), so list only what your content uses. Several styles can be active at once; each node remembers its own in `format`.

## The node

`frontmatter` is an atom block, **not** in the `block` group: `doc` becomes `frontmatter? block+`. The schema allows it first and only once, so editing cannot put it where Markdown would not read it as front matter. A document that holds nothing but front matter gets an empty paragraph after it, so there is somewhere to type.

| Attr | Meaning |
|---|---|
| `value` | The text between the fences, with `\n` line endings; `''` when empty. The only source of truth. |
| `format` | The matter's `type`: `'yaml'`, `'toml'`, `'json'`, … |

<<< @/../examples/frontmatter.ts#read

Fidelity is the usual one. Untouched, the block stays byte-identical: fence whitespace, CRLF, comments and odd spacing inside included. Editing the body never touches it, and changing `value` or `format` rewrites the block only, with the configured fences.

<<< @/../examples/frontmatter.ts#edit

<<< @/../examples/frontmatter.ts#body

Adding front matter is inserting a `frontmatter` node at position 0; removing it is deleting that node.

::: warning A value that contains its own closing fence
A `value` with a line that is exactly the closing fence (`---` in YAML) cannot be written as front matter. The result is `faithful: false`, as for any construct Markdown cannot express.
:::

## Editing the value: bring your own

The library does not interpret `value`, and ships no YAML editor. This is deliberate:

- **YAML round trips are lossy.** Parse-then-dump drops comments, quoting, key order choices and spacing, which is exactly what this library exists to keep. A built-in form editor would have to be comment-preserving (a CST-level YAML library) or silently rewrite your users' metadata.
- **Schemas are yours.** Which keys exist, their types, dates, tag pickers: that is application knowledge. A generic key / value table is too weak for real front matter (nested values, lists) and too opinionated to be useful as a default.
- **Dependencies.** YAML and TOML parsers are large, and most hosts already have one.

So the contract is small: read `node.attrs.value`, parse it with whatever you use, and write text back with `setNodeMarkup`. For a form UI, use a YAML library that edits the document and keeps comments (for example [`yaml`](https://eemeli.org/yaml/)'s `parseDocument`, `doc.set(...)`, `String(doc)`), and put the result in `value`. For a quick editor, a text area is enough.

The [playground](https://lyonbot.github.io/prosemirror-lossless-markdown/playground/) has such a default, in [`frontmatter-view.ts`](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/apps/playground/src/views/frontmatter-view.ts): a node view with a text area, a format switch, a Remove button, and a read-only summary of simple top-level `key: value` lines. Copy it and replace the summary with your own form. See [Node views](./node-views) for the mechanics. Without a node view, the node renders as a `<pre>`.
