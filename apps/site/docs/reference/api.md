<script setup>
const src = 'https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/packages/prosemirror/src/'
</script>

# API overview

Every export of `prosemirror-lossless-markdown`, grouped by **entry point**. Signatures and full contracts are in the JSDoc of the linked source files. This page does not repeat them.

| Import from | Contents | Entry file |
|---|---|---|
| `prosemirror-lossless-markdown` | [Core](#core): configuration, conversion, extension and printer types | <a :href="src + 'index.ts'">index.ts</a> |
| `…/gfm` | [GFM](#gfm) extensions | <a :href="src + 'entries/gfm.ts'">entries/gfm.ts</a> |
| `…/components` | [Components](#components): custom-element declarations, fallback, attributes | <a :href="src + 'entries/components.ts'">entries/components.ts</a> |
| `…/helpers` | [Node and mark helpers](#helpers) for fenced code and HTML, tag utilities | <a :href="src + 'entries/helpers.ts'">entries/helpers.ts</a> |
| `…/editor` | [Editor](#editor) plugins and source reloads | <a :href="src + 'entries/editor.ts'">entries/editor.ts</a> |
| `…/source-map` | [Source positions](#source-map), ranges and offsets through edits | <a :href="src + 'entries/source-map.ts'">entries/source-map.ts</a> |
| `…/annotations` | [Annotations](#annotations): anchored ranges, save and restore | <a :href="src + 'entries/annotations.ts'">entries/annotations.ts</a> |

Only `./editor` and `./annotations` import `prosemirror-view`. Design notes: [ADR 0004](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/docs/adr/0004-subpath-exports.md).

## Core {#core}

`import { … } from 'prosemirror-lossless-markdown'`

### Configuration

| Export | Purpose | Source |
|---|---|---|
| `createMarkdown(options?)` | Build a configuration from extensions: `schema`, `fromMarkdown`, `toMarkdown`, `createSourceMap`, `semanticEq`, `extensions`. | <a :href="src + 'create-markdown.ts'">create-markdown.ts</a> |
| `Markdown`, `MarkdownOptions` | The configuration object and its options (`extensions`). | <a :href="src + 'create-markdown.ts'">create-markdown.ts</a> |
| `commonmarkMarkdown` | The plain CommonMark configuration. | <a :href="src + 'index.ts'">index.ts</a> |
| `schema`, `fromMarkdown`, `toMarkdown` | Shortcuts bound to `commonmarkMarkdown`. | <a :href="src + 'index.ts'">index.ts</a> |

### Converting

| Export | Purpose | Source |
|---|---|---|
| `Bound` | `{ doc, source, tree, diagnostics }`: a document bound to its source. | <a :href="src + 'from-markdown.ts'">from-markdown.ts</a> |
| `ToMarkdownResult` | `{ markdown, bound, faithful, escalation, edits }`; each edit is trimmed to the bytes that differ. | <a :href="src + 'to-markdown.ts'">to-markdown.ts</a> |
| `Escalation` | `'none' \| 'inline' \| 'textblock' \| 'block' \| 'document'`: how far verification widened a patch. | <a :href="src + 'to-markdown.ts'">to-markdown.ts</a> |
| `Edit` | `{ from, to, text }`: one source replacement. | <a :href="src + 'patch-inline.ts'">patch-inline.ts</a> |
| `semanticEq(a, b)` | Document equality that ignores style hints and empty paragraphs. Used for verification. | <a :href="src + 'semantic-eq.ts'">semantic-eq.ts</a> |
| `styleAttrs(type)` | Style-hint attr names of a node or mark type. | <a :href="src + 'schema.ts'">schema.ts</a> |
| `MissingPrinterError` | Thrown by `toMarkdown` for a node or mark type that no printer accepts. | <a :href="src + 'print-context.ts'">print-context.ts</a> |
| `Diagnostic` | `unknownNode` / `opaqueText` entries of `bound.diagnostics`. | <a :href="src + 'source-tree.ts'">source-tree.ts</a> |

### Writing extensions

Types only. See [Writing an extension](../guide/extensions).

| Export | Purpose | Source |
|---|---|---|
| `MarkdownExtension`, `Extensions` | An extension, and arbitrarily nested lists of them. | <a :href="src + 'extension.ts'">extension.ts</a> |
| `BlockConverter`, `InlineConverter`, `Converted`, `ConvertContext`, `InlineState` | Parsing: mdast node → document nodes plus source. | <a :href="src + 'extension.ts'">extension.ts</a>, <a :href="src + 'blocks.ts'">blocks.ts</a>, <a :href="src + 'context.ts'">context.ts</a>, <a :href="src + 'segments.ts'">segments.ts</a> |
| `BlockPrinter`, `InlinePrinter`, `MarkPrinter`, `Printers`, `PrintContext`, `BlockEnv` | Printing new or changed nodes. | <a :href="src + 'print-context.ts'">print-context.ts</a> |
| `NodePatching`, `ContainerPatching`, `PatchEnv`, `TextblockPatchOptions` | Patching a node type in place. | <a :href="src + 'extension.ts'">extension.ts</a> |
| `TextEscaper` | Escapes so text is not read as your syntax. | <a :href="src + 'extension.ts'">extension.ts</a> |
| `MicromarkExtension`, `MdastExtension` | Re-exported syntax and mdast extension types. | <a :href="src + 'extension.ts'">extension.ts</a> |

## GFM {#gfm}

`import { … } from 'prosemirror-lossless-markdown/gfm'`

| Export | Purpose | Source |
|---|---|---|
| `gfm()` | All GFM extensions below. | <a :href="src + 'gfm/index.ts'">gfm/index.ts</a> |
| `gfmTable()` | Tables, `prosemirror-tables` compatible; includes `htmlBreaks()`. | <a :href="src + 'gfm/table.ts'">gfm/table.ts</a> |
| `gfmTaskListItem()` | `checked` attr on `list_item`. | <a :href="src + 'gfm/task-list-item.ts'">gfm/task-list-item.ts</a> |
| `gfmStrikethrough()` | `strikethrough` mark. | <a :href="src + 'gfm/strikethrough.ts'">gfm/strikethrough.ts</a> |
| `gfmAutolinkLiteral()` | Bare URLs and emails as links. | <a :href="src + 'gfm/autolink-literal.ts'">gfm/autolink-literal.ts</a> |
| `gfmFootnote()` | `footnote_reference`, `footnote_definition`. | <a :href="src + 'gfm/footnote.ts'">gfm/footnote.ts</a> |
| `htmlBreaks()` | Inline `<br>` as `hard_break`, spelling kept. | <a :href="src + 'gfm/html-break.ts'">gfm/html-break.ts</a> |

## Front matter {#frontmatter}

`import { … } from 'prosemirror-lossless-markdown/frontmatter'`

| Export | Purpose | Source |
|---|---|---|
| `frontmatter(options?)` | `frontmatter` atom node, always the first block; `---` YAML and `+++` TOML by default. | <a :href="src + 'frontmatter/index.ts'">frontmatter/index.ts</a> |
| `yamlFrontmatter`, `tomlFrontmatter`, `jsonFrontmatter` | Matter definitions (`---`, `+++`, `;;;`) for `options.formats`; the first two are the default. | <a :href="src + 'frontmatter/index.ts'">frontmatter/index.ts</a> |
| `getFrontmatter(doc)` | `{ format, value }` of the first child, or `null`. | <a :href="src + 'frontmatter/index.ts'">frontmatter/index.ts</a> |
| `FrontmatterOptions`, `FrontmatterFormat` | Option types; a format is a preset name or a custom `{ type, marker \| fence }` matter. | <a :href="src + 'frontmatter/index.ts'">frontmatter/index.ts</a> |

## Components {#components}

`import { … } from 'prosemirror-lossless-markdown/components'` · guide: [Custom nodes](../guide/custom-nodes)

| Export | Purpose | Source |
|---|---|---|
| `markComponent(options)` | Custom element with editable text → mark (`open`, hint `close`); empty pair → `${name}_empty` atom. | <a :href="src + 'components/components.ts'">components.ts</a> |
| `atomComponent(options)` | Inline element → inline atom (`html`). | <a :href="src + 'components/components.ts'">components.ts</a> |
| `blockComponent(options)` | HTML block starting with the element → block atom (`html`). | <a :href="src + 'components/components.ts'">components.ts</a> |
| `Component`, `ComponentOptions`, `MarkComponentOptions`, `NodeComponentOptions`, `ComponentRender`, `ComponentAttrs`, `ComponentDOMAttrs` | Declaration result (an extension plus `kind`, `type`, `emptyType`, `attrs`, `matches`) and options: `name`, `match`, `attrs`, `render`, `spec`. | <a :href="src + 'components/components.ts'">components.ts</a> |
| `componentAttrs(target, component?)` | Declared defaults overridden by the tag's attributes; typed when `component` is given. | <a :href="src + 'components/components.ts'">components.ts</a> |
| `componentAt(state, lookup?)`, `ComponentTarget`, `ComponentLookup` | The component element at the selection or `pos`: kind, type, tag, range, attrs, declared defaults. | <a :href="src + 'components/commands.ts'">commands.ts</a> |
| `setComponentAttrs(changes, lookup?)` | Command setting (string) or removing (`null`) attributes; only the changed bytes of the opening tag are rewritten. | <a :href="src + 'components/commands.ts'">commands.ts</a> |
| `customElements(options?)`, `CustomElementsOptions`, `CUSTOM_ELEMENT_CLASS` | Fallback for unregistered hyphenated tags: mark / empty chip / atom / block by shape; registered types win. | <a :href="src + 'components/custom-elements.ts'">custom-elements.ts</a> |

## Node and mark helpers {#helpers}

`import { … } from 'prosemirror-lossless-markdown/helpers'`

| Export | Purpose | Source |
|---|---|---|
| `codeBlockNode(options)` | Fenced code of given languages → atom block (`code`, `lang`, `meta`). | <a :href="src + 'helpers/code-block-node.ts'">code-block-node.ts</a> |
| `htmlBlockNode(options)` | HTML block whose first tag matches → atom block (`html`). | <a :href="src + 'helpers/html-block-node.ts'">html-block-node.ts</a> |
| `htmlInlineNode(options)` | Inline HTML element → inline atom (`html`). | <a :href="src + 'helpers/html-inline-node.ts'">html-inline-node.ts</a> |
| `htmlInlineMark(options)` | Paired inline element → mark over editable content (`open`); an empty pair → `${name}_empty` atom. | <a :href="src + 'helpers/html-inline-mark.ts'">html-inline-mark.ts</a> |
| `CodeBlockNodeOptions`, `HtmlBlockNodeOptions`, `HtmlInlineNodeOptions`, `HtmlInlineMarkOptions` | Helper options: `name`, `lang` / `match`, `spec`. | <a :href="src + 'helpers/'">helpers/</a> |
| `htmlTagAttributes(html)`, `htmlTagName(html)` | Attributes (entities decoded) and lower-case name of the opening tag. | <a :href="src + 'helpers/tag-attributes.ts'">tag-attributes.ts</a> |
| `setTagAttributes(html, changes)` | Opening tag with attributes set or removed, everything else kept as written. | <a :href="src + 'helpers/tag-attributes.ts'">tag-attributes.ts</a> |
| `tagMatcher(match)`, `TagMatch`, `TagMatcher`, `isCustomElementName(tag)` | Selector subset (`tag`, `.class`, `[attr]`, `[attr=value]`, lists) or predicate → predicate; the hyphen rule. | <a :href="src + 'helpers/tag-match.ts'">tag-match.ts</a> |
| `HTML_ELEMENT_SPEC`, `HtmlElementSpec` | Spec field (`htmlElement`) the HTML helpers set: kind, source attr, matcher, declared attrs. | <a :href="src + 'helpers/html-element.ts'">html-element.ts</a> |

## Editor {#editor}

`import { … } from 'prosemirror-lossless-markdown/editor'`

| Export | Purpose | Source |
|---|---|---|
| `markdownConstraints(md, options?)` | ProseMirror plugin keeping the document expressible in Markdown. | <a :href="src + 'constraints.ts'">constraints.ts</a> |
| `MarkdownConstraintsOptions` | Toggles: `edgeWhitespace`, `listTightness`, `lineBreaks`, `tableHeader`. | <a :href="src + 'constraints.ts'">constraints.ts</a> |
| `skipConstraintsMeta` | Transaction meta key that exempts a transaction from the plugin. | <a :href="src + 'constraints.ts'">constraints.ts</a> |
| `markBoundary(options?)` | Plugin giving the caret an inside / outside side at mark edges; keeps and enters empty elements. Default: marks whose spec sets `markBoundary: true` (component, custom-element and `htmlInlineMark` marks); `{ marks }` picks others (e.g. links). | <a :href="src + 'mark-boundary.ts'">mark-boundary.ts</a> |
| `markBoundaryArrow(dir)`, `markBoundaryDelete(dir)` | Its ArrowLeft / ArrowRight and Backspace / Delete commands. | <a :href="src + 'mark-boundary.ts'">mark-boundary.ts</a> |
| `markBoundaryKey`, `MarkBoundaryState`, `EMPTY_MARK_SPEC`, `MARK_BOUNDARY_SPEC` | Plugin key (state: caret side, composing); node spec field (`emptyMark`) naming the mark an empty-form node stands for; mark spec field (`markBoundary`) opting into the default. | <a :href="src + 'mark-boundary.ts'">mark-boundary.ts</a> |
| `createBoundCache(md, initial?, options?)` | Recent bounds: `toMarkdown(doc)`, `remember`, `latest`, `clear`. Undo restores exact bytes. | <a :href="src + 'bound-cache.ts'">bound-cache.ts</a> |
| `BoundCache`, `BoundCacheOptions` | Its interface and `{ size }` (default 32). | <a :href="src + 'bound-cache.ts'">bound-cache.ts</a> |
| `replaceFromSource(state, md, before, text, edits?)` | Transaction replacing the document with a parse of edited source: undoable, selection kept in the source, constraints skipped, tagged with `sourceReloadMeta`. | <a :href="src + 'source-reload.ts'">source-reload.ts</a> |
| `sourceReloadMeta`, `SourceReload` | Meta key and value `{ before, after, edits }` that position-keeping plugins read to map through a source edit. Set it yourself when you replace the document another way. | <a :href="src + 'source-reload.ts'">source-reload.ts</a> |

## Source positions {#source-map}

`import { … } from 'prosemirror-lossless-markdown/source-map'`

| Export | Purpose | Source |
|---|---|---|
| `createSourceMap(bound)` | `{ toOffset(pos, bias?), fromOffset(offset, bias?) }`. Also available as `md.createSourceMap`. | <a :href="src + 'source-map.ts'">source-map.ts</a> |
| `SourceMap`, `Bias` | The map interface, and `-1 \| 1`. | <a :href="src + 'source-map.ts'">source-map.ts</a> |
| `BlockSource`, `InlineMap`, `InlineSegment`, `MarkSpan`, `SourceRange`, `UnitKind` | SourceTree data types (`bound.tree`). | <a :href="src + 'source-tree.ts'">source-tree.ts</a> |
| `docRangeToSource(map, range)`, `sourceRangeToDoc(map, range)` | Range conversion; non-empty ranges map tightly (edge syntax left out). | <a :href="src + 'source-range.ts'">source-range.ts</a> |
| `sourceLocator(bound)`, `SourceLocation` | Document range → source range with 1-based line:column and the source text. | <a :href="src + 'source-range.ts'">source-range.ts</a> |
| `DocRange` | `{ from, to }` in document positions (`SourceRange` is the source-offset twin). | <a :href="src + 'source-range.ts'">source-range.ts</a> |
| `diffText(before, after)` | The smallest single `Edit` between two texts, CRLF-safe. | <a :href="src + 'source-edits.ts'">source-edits.ts</a> |
| `applyEdits(text, edits)` | Apply non-overlapping `Edit`s. | <a :href="src + 'source-edits.ts'">source-edits.ts</a> |
| `mapOffset(offset, edits, assoc?)`, `mapSourceRange(range, edits, inclusive?)` | Offsets and ranges through `Edit`s, with `StepMap` rules. | <a :href="src + 'source-edits.ts'">source-edits.ts</a> |
| `Inclusive`, `MappedRange` | Edge behaviour `{ start?, end? }`; a mapped range with `deleted`. | <a :href="src + 'source-edits.ts'">source-edits.ts</a> |

## Annotations {#annotations}

`import { … } from 'prosemirror-lossless-markdown/annotations'`. See the [comments use case](../use-cases/annotations).

| Export | Purpose | Source |
|---|---|---|
| `anchorsPlugin(options?)` | Plugin keeping `Anchor`s on their content through editor transactions and `sourceReloadMeta` reloads; decorates them. | <a :href="src + 'annotations/anchors.ts'">annotations/anchors.ts</a> |
| `Anchor`, `AnchorsState`, `AnchorsOptions` | `{ id, from, to, orphaned, data }`; plugin state; `{ key, anchors, inclusive, decorate }`. | <a :href="src + 'annotations/anchors.ts'">annotations/anchors.ts</a> |
| `anchorsKey`, `getAnchors(state, key?)` | Default plugin key; read the anchors. | <a :href="src + 'annotations/anchors.ts'">annotations/anchors.ts</a> |
| `addAnchor`, `removeAnchor`, `updateAnchor`, `setAnchors`, `selectAnchor` | Transactions changing the anchors. | <a :href="src + 'annotations/anchors.ts'">annotations/anchors.ts</a> |
| `serializeAnchors(anchors, bound)`, `StoredAnchor` | Anchors as source offsets plus quoted text, for a sidecar file. | <a :href="src + 'annotations/persist.ts'">annotations/persist.ts</a> |
| `restoreAnchors(stored, bound)`, `RestoredAnchor`, `RestoreStatus` | Anchors back on a parse of the current file: `exact`, `moved` (quote re-found) or `orphaned`. | <a :href="src + 'annotations/persist.ts'">annotations/persist.ts</a> |

## `@lyonbot/markdown-cst`

The lossless concrete syntax tree underneath ([`index.ts`](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/packages/cst/src/index.ts)). Most apps only need `LineIndex`.

| Export | Purpose |
|---|---|
| `parse(source, options?)` | Source → `CstDocument` whose leaves tile the source. `print(parse(s)) === s`. |
| `tokenize(source, options?)`, `fromEvents(source, events)` | The two halves of `parse`: micromark events, then the tree. `fromEvents` leaves the events untouched, so another consumer (an mdast compiler) can reuse them. |
| `print(doc)` | CST → source. |
| `LineIndex` | Offset ⇄ 1-based `{ line, column }` (`positionAt`, `offsetAt`, `lineRange`, `lineCount`). |
| `walk`, `leaves`, `nodeAt` | Tree traversal helpers. |
| `CstDocument`, `CstNode`, `SyntheticType`, `ParseOptions`, `LinePosition`, `Visitor` | Types. |
