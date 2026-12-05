# 0005 — Custom-element components, declared in editor configuration

- **Status:** accepted
- **Date:** 2026-12-05

## Context

- Users add many components to their Markdown (badges, mentions, cards, keys). Each needed a
  low-level helper call with a `tag` option claiming every element of that name, a hand-written
  `toDOM`, and custom code to edit attributes in the raw opening tag.
- A `tag: 'span'` helper claimed every `<span>`; unknown elements stayed raw atoms with no editing.
- Options considered for "what an element is": markup-level behaviour attributes
  (`<span data-editable>`), a naming convention alone, or explicit registration.

## Decision

- **Convention: custom-element names** (`<x-badge tone="red">`). A hyphen never collides with
  standard HTML, and other renderers show the content and ignore the tag.
- **Explicit registration decides the kind**, one call each, in `./components`
  (`packages/prosemirror/src/components/components.ts`): `markComponent` (editable text, on
  `htmlInlineMark`), `atomComponent` (inline atom, on `htmlInlineNode`), `blockComponent` (block
  atom, on `htmlBlockNode`). Three functions instead of one `component({ kind })`: options and
  result types differ per kind (`empty` exists only for marks) and the call site names the kind.
- **Unified `match`** across helpers and components (`packages/prosemirror/src/helpers/tag-match.ts`):
  a selector subset (`tag`, `.class`, `[attr]`, `[attr=value]`, lists) or a predicate. It replaces
  `tag`; nothing was published.
- **Raw HTML stays the single source of truth.** Declared `attrs` are defaults applied when reading
  (`componentAttrs`); `setComponentAttrs` rewrites only the changed attribute in the opening tag
  (`setTagAttributes`, `packages/prosemirror/src/helpers/tag-attributes.ts`), and `toMarkdown`
  trims every patch edit to the differing bytes.
- **Structural fallback, opt-in:** `customElements()` (`components/custom-elements.ts`) shapes
  unregistered hyphenated tags by how they are written: pair with content → mark, empty pair →
  empty chip, self-closing → atom, HTML block → block atom. Not on by default: it changes how
  existing documents parse. Registered types always win: their mdast transforms record what they
  claim (`helpers/html-element.ts`), the fallback's transforms run last (`RUN_LAST` in
  `config.ts`), and its converters skip types claimed in the schema.
- **`markBoundary` defaults to component marks** (spec field `markBoundary: true`, set by
  `htmlInlineMark`); links only when listed.

```mermaid
flowchart LR
  TAG["&lt;x-foo …&gt; in Markdown"] --> REG{registered match?}
  REG -->|yes| KIND[declared kind: mark / atom / block]
  REG -->|no, hyphenated, customElements| SHAPE[shape: pair / empty / self-closing / block]
  REG -->|no| RAW[raw html_inline / html_block]
```

## Consequences

- Why not behaviour attributes in the markup: the `.md` file is read by other tools (renderers,
  linters, people), which would show or keep editor-only attributes; behaviour belongs to the
  editor configuration, and changing it must not require rewriting documents.
- A component's editing UI can be generic: `componentAt` + `setComponentAttrs` drive the
  playground's attribute bar (`apps/playground/src/views/component-attr-editor.ts`) for every
  component and fallback element.
- A fallback pair nested inside another fallback mark stays raw (one mark type cannot hold two
  instances of itself).
- Edits reported by `toMarkdown` are now trimmed to the bytes that differ everywhere, not only
  inside tags.
