# Custom nodes

Markdown documents grow components: badges, mentions, callouts, keyboard keys. This page shows the recommended way to write them in the `.md` file and to teach the editor about them in one call each.

## The convention: custom elements

Write every component as an HTML **custom element**, a tag whose name contains a hyphen:

```md
Ping <x-mention name="ada" /> about the <x-badge tone="green">open beta</x-badge> build.
```

- **No collisions.** Hyphenated names never clash with standard HTML, so `<span>` and `<abbr>` keep meaning what they mean.
- **Graceful elsewhere.** GitHub, other renderers and plain-text readers show the content (`open beta`) and ignore the unknown tag.
- **Markup describes, the editor decides.** The file says *what* the element is; whether it becomes editable text, an atom or a card is editor configuration. The same `.md` file is read by other tools, so behaviour does not belong in it (see [ADR 0005](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/docs/adr/0005-custom-element-components.md)).

The rules from the rest of the library hold for every component:

- **Untouched means byte-identical.** An element you do not change is never rewritten.
- **One source of truth.** The opening tag as written is stored on the node or mark; attributes are read from it on demand.
- **Minimal edits.** Changing one attribute rewrites only that attribute's value in the source.

## Declare components

Each declaration is a `MarkdownExtension`: add it to `createMarkdown`. Imports come from `@lyonbot/prosemirror-lossless-markdown/components`.

<<< @/../examples/custom-nodes.ts#setup

The examples below use this document:

<<< @/../examples/custom-nodes.md

| Declaration | Element | Becomes | Attrs on the type |
|---|---|---|---|
| [`markComponent`](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/packages/prosemirror/src/components/components.ts) | `<x-badge …>text</x-badge>` | Mark over editable text; an empty pair becomes the atom `${name}_empty` | `open`; hint `close` |
| `atomComponent` | `<x-icon … />` or `<x-mention …>@ana</x-mention>` on one line | Inline atom | `html` |
| `blockComponent` | HTML block starting with `<x-callout …>` | Block atom | `html` |

Options, shared by all three:

- **`name`**: the ProseMirror type.
- **`match`**: which elements: a selector (`'x-badge'`, `'span.badge'`, `'span[data-kind=badge]'`, `'[data-kind]'`, `'x-a, x-b'`), a list, or a predicate `(tag, attrs) => boolean`. Only claimed elements change type, so `'span.badge'` leaves other spans alone. New elements are written from the first selector, so they parse back as the component.
- **`attrs`**: declared attributes with defaults (`{ tone: 'gray' }`). Defaults are applied when reading; the source keeps only what is written.
- **`render`**: `(attrs, { tag, text }) => …` returning DOM attributes for the default element, or a full `DOMOutputSpec` (a mark's needs the `0` hole). Or use a [node view](./node-views).
- **`spec`**: fields merged over the generated mark / node spec.

Several declarations coexist. When two claim the same element, the one added last is asked first.

## Read and change attributes

`componentAttrs(markOrNode, component?)` returns the declared defaults overridden by every attribute the tag writes. With the component, the result is typed by its `attrs`:

<<< @/../examples/custom-nodes.ts#read-attrs

`setComponentAttrs(changes, lookup?)` is a command for the component at the selection: the mark run the caret is in, an entered empty chip, or a selected atom or block. A string sets an attribute, `null` removes it. Quoting, order and other attributes are kept, so `toMarkdown` writes only the changed bytes:

<<< @/../examples/custom-nodes.ts#set-attrs

- `componentAt(state, lookup?)` finds the target without changing it (kind, type, tag, range, attrs, declared defaults). The playground's attribute bar is built on it: [`component-attr-editor.ts`](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/apps/playground/src/views/component-attr-editor.ts).
- `lookup` narrows to a position (`pos`) or a component / type name (`type`).

## Editable text: `markComponent`

<<< @/../examples/custom-nodes.ts#typing

- Characters that would be Markdown syntax are escaped like anywhere else.
- `inclusive: false`: without [`markBoundary`](#caret-inside-or-outside-markboundary), typing at either edge lands outside the mark.
- Other marks can sit inside or around it; patched edits keep the source nesting.
- Each tag must be on one line, but the content may span lines.
- An empty element `<x-badge></x-badge>` becomes the atom `badge_empty`, since a mark needs text to sit on (`empty: false` keeps it raw).

### Caret inside or outside: `markBoundary`

Add the `markBoundary()` editor plugin (`./editor`) to let the caret choose a side at the edges of component marks, like `prosemirror-codemark`:

<<< @/../examples/custom-nodes.ts#mark-boundary

- By default it applies to marks whose spec sets `markBoundary: true`: every component and custom-element mark. Links only when listed: `markBoundary({ marks: (t) => t.spec.markBoundary === true || t.name === 'link' })`.
- At an edge, ArrowLeft / ArrowRight first switch between inside and outside, then move. The side is the state's stored marks, so typing, IME composition and undo behave as for any stored mark.
- Empty chips: ArrowRight onto one (or a click) puts the caret inside; typed text replaces it with marked text (one source insertion). Deleting all of a badge's text leaves the empty element; one more Backspace removes it.
- Display: the editor gets `data-mark-boundary="inside" | "outside"`, and a `.mark-boundary-caret` widget marks the side (`.mark-boundary-empty-inside` on an entered empty chip). The playground's CSS is in [`style.css`](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/apps/playground/src/style.css).

## Unregistered elements: `customElements()`

Add `customElements()` to give every custom element nobody declared a generic shape, decided by how it is written:

| Written | Becomes |
|---|---|
| `<x-kbd>Ctrl</x-kbd>` inline | mark `custom_element` over editable text |
| `<x-slot></x-slot>` | empty chip `custom_element_empty` |
| `<x-icon name="star" />` inline | atom `custom_element_atom` |
| HTML block starting with `<x-panel …>` | block atom `custom_element_block` (`block: false` keeps it raw) |

<<< @/../examples/custom-nodes.ts#fallback

- Only hyphenated tags; standard HTML stays raw `html_inline` / `html_block`.
- Registered components always win, whatever the extension order. A registered tag its component declines (a mark tag written self-closing, a block tag used inline) stays raw.
- Rendered elements carry the class `md-custom-element` and `data-tag`, e.g. for a CSS label `content: attr(data-tag)`.
- `componentAttrs` and `setComponentAttrs` work on them too; `declared` is `{}`.
- A fallback pair nested in another fallback mark stays raw (a mark cannot hold two instances of itself); declared components nest freely.
- It is opt-in: it changes how existing documents with custom elements parse, so add it where that is wanted.

## Fenced code: `codeBlockNode`

For Mermaid, PlantUML, math or chart fences: anything you want to render instead of showing as code. It lives in `./helpers`.

<<< @/../examples/custom-nodes.ts#code-block

- Indented code blocks never match. Other languages stay ordinary `code_block`s.
- `lang` accepts a list (`['plantuml', 'puml']`) or a predicate.
- If the new code contains the fence, the fence is lengthened automatically.

::: tip HTML block rules
A Markdown HTML block ends at a blank line. Write a block component's content without blank lines, or the part after the blank line becomes ordinary Markdown.
:::

## Advanced: low-level helpers

The declarations are built on three helpers in `./helpers`, which take the same `name`, `match` and `spec` but no `attrs` or `render`: `htmlInlineMark` (mark), `htmlInlineNode` (inline atom), `htmlBlockNode` (block atom). Their types carry the same `open` / `html` attrs and work with `componentAttrs`, `setComponentAttrs` and the fallback's precedence.

<<< @/../examples/custom-nodes.ts#low-level

- `htmlTagAttributes(html)` reads the opening tag's attributes (quoted, unquoted and bare, entities decoded); `setTagAttributes(html, changes)` writes them back minimally.
- `tagMatcher(match)` compiles a `match` value; `isCustomElementName(tag)` tests the hyphen rule.

## Which one?

```text
Is it a fenced code block?             → codeBlockNode
A component with editable text?        → markComponent
An inline widget (mention, icon)?      → atomComponent
A block (card, callout, embed)?        → blockComponent
Other <x-…> elements, generically?     → customElements()
New syntax (==highlight==, :::)?       → write a MarkdownExtension
```

Something else? [Writing an extension](./extensions).
