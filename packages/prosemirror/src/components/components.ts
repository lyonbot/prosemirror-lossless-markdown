import type { DOMOutputSpec, Mark, MarkSpec, Node, NodeSpec } from 'prosemirror-model'
import type { MarkdownExtension } from '../index.ts'
import { type HtmlHelperRole, buildHtmlBlockNode } from '../helpers/html-block-node.ts'
import { htmlElementSource, htmlElementSpec } from '../helpers/html-element.ts'
import { buildHtmlInlineMark } from '../helpers/html-inline-mark.ts'
import { buildHtmlInlineNode } from '../helpers/html-inline-node.ts'
import { decodeEntities, htmlTagAttributes, htmlTagName } from '../helpers/tag-attributes.ts'
import { type TagMatch, type TagMatcher, tagMatcher, tagTemplate } from '../helpers/tag-match.ts'

/** Attribute values of a component: names to strings, as HTML writes them. */
export type ComponentAttrs = Record<string, string>

/** DOM attributes a {@link ComponentRender} may return instead of a full spec; `null` / `undefined` values are left out. */
export type ComponentDOMAttrs = Readonly<Record<string, string | null | undefined>>

/**
 * Renders a component in the editor from its attributes (declared defaults
 * filled in). Return DOM attributes for the default element (`<span>` for
 * marks and atoms, `<div>` for blocks; an atom or block shows the element's
 * text), or a full `DOMOutputSpec` (a mark's must contain the `0` hole). The
 * root element always gets `data-component`, `data-tag` and the attribute
 * `parseDOM` reads (`data-open` / `data-html`).
 */
export type ComponentRender<A extends ComponentAttrs> = (attrs: A & ComponentAttrs, element: { tag: string; text: string }) => DOMOutputSpec | ComponentDOMAttrs

/** Options shared by {@link markComponent}, {@link atomComponent} and {@link blockComponent}. */
export interface ComponentOptions<A extends ComponentAttrs> {
  /** ProseMirror type name, e.g. `badge`. */
  name: string
  /** Elements to claim: a selector (`'x-badge'`, `'span.badge'`, `'span[data-kind=badge]'`), a list, or a predicate. New elements are written from the first selector. */
  match: TagMatch
  /** Declared attributes with their defaults, read from the opening tag by {@link componentAttrs}. The source keeps only what is written. */
  attrs?: A
  /** Editor rendering; see {@link ComponentRender}. */
  render?: ComponentRender<A>
}

/** Options of {@link markComponent}. */
export interface MarkComponentOptions<A extends ComponentAttrs> extends ComponentOptions<A> {
  /** Mark spec fields merged over the default. */
  spec?: Partial<MarkSpec>
  /** The empty element's node type (default `${name}_empty`); `false` keeps empty pairs raw. */
  empty?: false | { name?: string; spec?: Partial<NodeSpec> }
}

/** Options of {@link atomComponent} and {@link blockComponent}. */
export interface NodeComponentOptions<A extends ComponentAttrs> extends ComponentOptions<A> {
  /** Node spec fields merged over the default. */
  spec?: Partial<NodeSpec>
}

/**
 * A declared component: a `MarkdownExtension` (pass it to `createMarkdown`)
 * that also describes the types it adds.
 */
export interface Component<A extends ComponentAttrs = ComponentAttrs> extends MarkdownExtension {
  /** `mark`: editable text; `atom`: inline atom; `block`: block atom. */
  readonly kind: 'mark' | 'atom' | 'block'
  /** The mark or node type name. */
  readonly type: string
  /** The node type of an empty element (`mark` components; `null` when `empty: false` or not a mark). */
  readonly emptyType: string | null
  /** Declared attributes with their defaults. */
  readonly attrs: Readonly<A>
  /** Elements the component claims. */
  readonly matches: TagMatcher
}

const isPlainAttrs = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v) && typeof (v as { nodeType?: unknown }).nodeType !== 'number' && !('dom' in v)

/** `out` (a render result) with `base` attributes on its root element. */
function finishDOM(out: DOMOutputSpec | ComponentDOMAttrs | undefined, base: Record<string, string>, tag: string, content: 0 | string): DOMOutputSpec {
  const tail = content === '' ? [] : [content]
  if (out === undefined) return [tag, base, ...tail] as DOMOutputSpec
  if (Array.isArray(out)) {
    const [head, second, ...rest] = out as unknown[]
    return (isPlainAttrs(second) ? [head, { ...base, ...second }, ...rest] : [head, base, ...(second === undefined ? [] : [second]), ...rest]) as unknown as DOMOutputSpec
  }
  if (isPlainAttrs(out)) {
    const attrs: Record<string, string> = { ...base }
    for (const [k, v] of Object.entries(out)) if (typeof v === 'string') attrs[k] = v
    return [tag, attrs, ...tail] as DOMOutputSpec
  }
  return out as DOMOutputSpec
}

/** Text of an element's source (tags dropped, entities decoded, whitespace collapsed); shown, never parsed as HTML. */
function elementText(html: string): string {
  return decodeEntities(html.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim()
}

/** Internal: the custom-element fallback builds its types with the same code. */
export interface ComponentBuild {
  role?: HtmlHelperRole['role'] | undefined
  /** Extra attributes on every rendered root (the fallback's class). */
  baseAttrs?: Record<string, string>
}

function readAttrs(defaults: ComponentAttrs, source: string): ComponentAttrs {
  return { ...defaults, ...htmlTagAttributes(source) }
}

export function buildMarkComponent<A extends ComponentAttrs>(options: MarkComponentOptions<A>, build: ComponentBuild = {}): Component<A> {
  const defaults = (options.attrs ?? {}) as A
  const { tag: fallback } = tagTemplate(options.match, 'span')
  const toDOM = (mark: Mark): DOMOutputSpec => {
    const open = String(mark.attrs.open)
    const tag = htmlTagName(open) ?? fallback
    const base = { ...build.baseAttrs, 'data-html-mark': mark.type.name, 'data-open': open, 'data-component': options.name, 'data-tag': tag }
    return finishDOM(options.render?.(readAttrs(defaults, open) as A & ComponentAttrs, { tag, text: '' }), base, 'span', 0)
  }
  const ext = buildHtmlInlineMark(
    { name: options.name, match: options.match, spec: { toDOM, ...options.spec }, ...(options.empty !== undefined ? { empty: options.empty } : {}) },
    { role: build.role, attrs: defaults },
  )
  const emptyType = options.empty === false ? null : (options.empty?.name ?? `${options.name}_empty`)
  return { ...ext, kind: 'mark', type: options.name, emptyType, attrs: defaults, matches: tagMatcher(options.match) }
}

function nodeToDOM<A extends ComponentAttrs>(options: NodeComponentOptions<A>, build: ComponentBuild, element: string, fallback: string) {
  const defaults = (options.attrs ?? {}) as A
  return (node: Node): DOMOutputSpec => {
    const html = String(node.attrs.html)
    const tag = htmlTagName(html) ?? fallback
    const text = elementText(html)
    const base = { ...build.baseAttrs, 'data-html-node': node.type.name, 'data-html': html, 'data-component': options.name, 'data-tag': tag }
    return finishDOM(options.render?.(readAttrs(defaults, html) as A & ComponentAttrs, { tag, text }), base, element, text)
  }
}

export function buildAtomComponent<A extends ComponentAttrs>(options: NodeComponentOptions<A>, build: ComponentBuild & { paired?: boolean } = {}): Component<A> {
  const defaults = (options.attrs ?? {}) as A
  const toDOM = nodeToDOM(options, build, 'span', tagTemplate(options.match, 'span').tag)
  const ext = buildHtmlInlineNode({ name: options.name, match: options.match, spec: { toDOM, ...options.spec } }, { role: build.role, attrs: defaults, ...(build.paired === false ? { paired: false } : {}) })
  return { ...ext, kind: 'atom', type: options.name, emptyType: null, attrs: defaults, matches: tagMatcher(options.match) }
}

export function buildBlockComponent<A extends ComponentAttrs>(options: NodeComponentOptions<A>, build: ComponentBuild = {}): Component<A> {
  const defaults = (options.attrs ?? {}) as A
  const toDOM = nodeToDOM(options, build, 'div', tagTemplate(options.match, 'div').tag)
  const ext = buildHtmlBlockNode({ name: options.name, match: options.match, spec: { toDOM, ...options.spec } }, { role: build.role, attrs: defaults })
  return { ...ext, kind: 'block', type: options.name, emptyType: null, attrs: defaults, matches: tagMatcher(options.match) }
}

/**
 * A component whose content is editable text: `<x-badge tone="red">beta</x-badge>`
 * becomes the mark `name` over `beta` (attrs `open`, the opening tag as
 * written, and the `close` hint), and an empty pair the inline atom
 * `${name}_empty` that `markBoundary` lets you type into. Built on
 * `htmlInlineMark`: untouched elements keep their bytes, an attribute change
 * rewrites only the changed bytes of the opening tag.
 */
export function markComponent<A extends ComponentAttrs = ComponentAttrs>(options: MarkComponentOptions<A>): Component<A> {
  return buildMarkComponent(options)
}

/**
 * An inline atom component: `<x-icon name="star" />` or `<x-mention id="1">@ana</x-mention>`
 * (on one line) becomes the inline node `name` with attr `html`, the element's
 * source. Built on `htmlInlineNode`.
 */
export function atomComponent<A extends ComponentAttrs = ComponentAttrs>(options: NodeComponentOptions<A>): Component<A> {
  return buildAtomComponent(options)
}

/**
 * A block atom component: an HTML block whose first tag matches becomes the
 * block node `name` with attr `html`, the block's source. Built on
 * `htmlBlockNode`; the block ends at a blank line, as Markdown HTML blocks do.
 */
export function blockComponent<A extends ComponentAttrs = ComponentAttrs>(options: NodeComponentOptions<A>): Component<A> {
  return buildBlockComponent(options)
}

/**
 * Attributes of a component mark or node: the declared defaults, overridden
 * by every attribute written in its opening tag (entities decoded). Works for
 * any HTML helper type (`htmlInlineMark`, custom-element fallback, …); `null`
 * for other types, or when `component` is given and `target` is not one of
 * its types.
 */
export function componentAttrs<A extends ComponentAttrs>(target: Node | Mark, component: Component<A>): (A & ComponentAttrs) | null
export function componentAttrs(target: Node | Mark): ComponentAttrs | null
export function componentAttrs(target: Node | Mark, component?: Component): ComponentAttrs | null {
  const spec = htmlElementSpec(target.type)
  const source = htmlElementSource(target)
  if (!spec || source === null) return null
  if (component && target.type.name !== component.type && target.type.name !== component.emptyType) return null
  return readAttrs(spec.attrs ?? {}, source)
}
