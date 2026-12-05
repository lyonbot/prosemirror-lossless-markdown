# Custom nodes and marks

Every custom type is a **`MarkdownExtension`** passed to `createMarkdown({ extensions })`: schema, parser and printer in one value. Never add node or mark specs to `md.schema` any other way; `toMarkdown` would throw `MissingPrinterError` for them.

## Pick the smallest tool

```text
Fenced code rendered as something else (Mermaid, math)? → codeBlockNode      (./helpers)
Element with editable text, <x-badge>beta</x-badge>?     → markComponent      (./components)
Inline widget, <x-mention name="ada" />?                 → atomComponent      (./components)
Block widget, HTML block starting <x-callout …>?          → blockComponent     (./components)
Every other <x-…> element, generically?                  → customElements()   (./components, opt-in)
New syntax (==highlight==, :::)?                         → write a MarkdownExtension (below)
```

Convention for components in the `.md` file: HTML **custom elements** (hyphenated tag names). They never clash with standard HTML and other renderers show their content.

## Components and fenced code

```ts
import { createMarkdown } from 'prosemirror-lossless-markdown'
import { atomComponent, blockComponent, componentAttrs, customElements, markComponent, setComponentAttrs } from 'prosemirror-lossless-markdown/components'
import { gfm } from 'prosemirror-lossless-markdown/gfm'
import { codeBlockNode } from 'prosemirror-lossless-markdown/helpers'
import { EditorState, TextSelection } from 'prosemirror-state'

const badge = markComponent({
  name: 'badge', // mark type; an empty <x-badge></x-badge> becomes the atom `badge_empty`
  match: 'x-badge', // selector subset, list, or (tag, attrs) => boolean
  attrs: { tone: 'gray' }, // declared defaults, applied when reading; the source keeps only what is written
  render: ({ tone }) => ({ class: `badge badge-${tone}` }), // DOM attrs, or a DOMOutputSpec with the 0 hole
})
const mention = atomComponent({ name: 'mention', match: 'x-mention', attrs: { name: '' } })
const callout = blockComponent({ name: 'callout', match: 'x-callout', attrs: { type: 'note' } })

const md = createMarkdown({
  extensions: [gfm(), codeBlockNode({ name: 'mermaid', lang: 'mermaid' }), callout, mention, badge, customElements()],
})

const bound = md.fromMarkdown('Ship <x-badge tone="green">beta</x-badge> today.\n')
let state = EditorState.create({ doc: bound.doc })
state = state.apply(state.tr.setSelection(TextSelection.create(state.doc, 8))) // caret inside "beta"

const mark = state.doc.resolve(8).marks()[0]!
componentAttrs(mark, badge) // { tone: 'green' }, typed by the declaration

setComponentAttrs({ tone: 'red' })(state, (tr) => void (state = state.apply(tr))) // null removes an attribute
md.toMarkdown(state.doc, bound).edits // [{ from: 20, to: 25, text: 'red' }]: only the value is rewritten
// Not at the selection: `pos` finds a component mark on the text right after (then before) it, or an atom next to it.
// setComponentAttrs({ tone: 'red' }, { pos: 6, type: badge }) // 6 = before "beta"
```

- Node attrs: mark components store the opening tag as written in `open`; atoms and blocks store their source in `html`. Read attributes with `componentAttrs`, never by parsing `html` yourself, and change them with `setComponentAttrs` (or `setTagAttributes` from `./helpers` for low-level types).
- `codeBlockNode` gives an atom block with attrs `code`, `lang`, `meta` (hints `fence`, `fenceLength`). Edit it with `tr.setNodeAttribute(pos, 'code', next)`; only changed source is rewritten.
- Precedence: when two declarations claim the same element, the one listed **last** is asked first. Registered components always beat `customElements()`.
- Each tag must sit on one line. A block component is a Markdown HTML block, so it **ends at the first blank line**: no blank lines inside it.
- `markComponent` marks are `inclusive: false`; add `markBoundary()` from `./editor` to let the caret choose inside / outside at mark edges and type into empty chips.
- `customElements()` changes how existing documents with `<x-…>` tags parse; add it only where that is wanted.

## Rendering: node views

```ts
import { createMarkdown } from 'prosemirror-lossless-markdown'
import { codeBlockNode } from 'prosemirror-lossless-markdown/helpers'
import type { Node } from 'prosemirror-model'
import { EditorState } from 'prosemirror-state'
import { EditorView, type NodeView } from 'prosemirror-view'

const md = createMarkdown({ extensions: [codeBlockNode({ name: 'mermaid', lang: 'mermaid' })] })

function mermaidView(node: Node): NodeView {
  const dom = document.createElement('figure')
  dom.contentEditable = 'false'
  dom.textContent = node.attrs.code as string // render the diagram here
  return {
    dom,
    update(next) {
      if (next.type !== node.type) return false
      dom.textContent = next.attrs.code as string
      return true
    },
    ignoreMutation: () => true,
  }
}

export function mount(parent: HTMLElement, source: string): EditorView {
  const state = EditorState.create({ doc: md.fromMarkdown(source).doc })
  return new EditorView(parent, { state, nodeViews: { mermaid: mermaidView } })
}
```

- Key `nodeViews` by the component / node `name`. A mark component renders through `render` (or `spec.toDOM`).
- A view that edits its node dispatches a transaction (`tr.setNodeAttribute(getPos()!, 'code', text)` or `setComponentAttrs`); never keep state only in the DOM.
- `html` / `value` attrs come from the file and may be untrusted: do not assign them to `innerHTML` unsanitised.

## Writing a `MarkdownExtension`

A block atom that claims a subset of an existing construct (here: `<!-- toc -->` HTML comments) needs only public API:

```ts
import { type BlockConverter, type BlockPrinter, type MarkdownExtension, createMarkdown } from 'prosemirror-lossless-markdown'

export function tocMarker(): MarkdownExtension {
  const convert: BlockConverter = (node, ctx) => {
    // Return undefined to decline: the previous converter for `html` (finally CommonMark's html_block) is asked.
    if (node.type !== 'html' || !/^<!--\s*toc\s*-->$/i.test(node.value) || !node.position) return undefined
    const from = node.position.start.offset!
    const to = node.position.end.offset!
    // An atom: all four offsets are the node's full range, no children, no inline map.
    return [{ node: ctx.schema.nodes.toc!.create(), source: { from, to, contentFrom: from, contentTo: to, children: [], inline: null } }]
  }
  // Called only for new or changed nodes; untouched ones keep their bytes.
  const print: BlockPrinter = () => ['<!-- toc -->']

  return {
    name: 'tocMarker', // unique: a later extension with a name already seen is ignored
    nodes: { toc: { group: 'block', atom: true, selectable: true, toDOM: () => ['nav', { class: 'toc' }] } },
    blocks: { html: convert }, // keyed by mdast node type
    printers: { blocks: { toc: print } }, // keyed by ProseMirror type name
  }
}

const md = createMarkdown({ extensions: [tocMarker()] })
md.fromMarkdown('<!--   TOC   -->\n').doc.child(0).type.name // 'toc'; saved unchanged as '<!--   TOC   -->\n'
```

Fields (contracts in the JSDoc of `extension.ts` in the shipped types):

| Field | Needed when |
|---|---|
| `nodes`, `marks` | Always for new types. Mark order is nesting rank (earlier prints outside). Attrs that only record spelling go in the spec's `styleAttrs`, each with a default. |
| `updateNodes` | Adding an attr to an existing type (as GFM task lists do to `list_item`). |
| `micromark`, `mdast` | New syntax: a `micromark-extension-*` and its `mdast-util-*` from-markdown extension. |
| `blocks` / `inlines` | Converters by mdast type. Blocks return `Converted[]` with a `BlockSource`; inline converters return `true` when handled. Decline with `undefined`. |
| `printers.blocks` / `.inlines` / `.marks` | Every new type. Block printers return lines, inline printers a string, mark printers `open` / `close` (`accepts` to decline). |
| `patching` | Containers whose children should be patched one by one, or attr changes patched in place (`patchAttrs`). Without it, a changed non-text block is reprinted whole. |
| `textEscapes` | New inline syntax: characters to backslash-escape in plain text so it is not read as your syntax. |

Pitfalls:

- Converters and printers for the same key: the **last** extension is asked first, CommonMark last. Declining is how you claim only a subset of a construct.
- Wrong `BlockSource` offsets break round trips and source maps. For anything but an atom (text blocks, containers, inline syntax, marks), you need segment maps and patching rules; the inline helpers use conversion internals that are not exported. Prefer the components above; otherwise model it on the package's own GFM extensions (`gfm/strikethrough`, `gfm/task-list-item`, `gfm/footnote`, `gfm/table-*` in `dist/src`).
- A printer whose output does not parse back to the node is caught by verification: escalation, then `faithful: false`. It never silently corrupts the file, but test round trips (`md.toMarkdown(md.schema.nodeFromJSON(bound.doc.toJSON()), bound).markdown === source`) and fresh prints (`faithful` with no base).

Docs: [custom nodes](https://lyonbot.github.io/prosemirror-lossless-markdown/guide/custom-nodes) · [node views](https://lyonbot.github.io/prosemirror-lossless-markdown/guide/node-views) · [writing an extension](https://lyonbot.github.io/prosemirror-lossless-markdown/guide/extensions)
