import type { Root } from 'mdast'
import type { Mark, MarkType, Node, NodeType, Schema } from 'prosemirror-model'
import type { TagMatcher } from './tag-match.ts'

/**
 * Name of the node / mark spec field the HTML helpers set (its value: a
 * {@link HtmlElementSpec}). It tells which attr holds the element's source,
 * which elements the type claims, and its declared attribute defaults.
 */
export const HTML_ELEMENT_SPEC = 'htmlElement'

/** Value of the {@link HTML_ELEMENT_SPEC} spec field. */
export interface HtmlElementSpec {
  /** `mark`: `htmlInlineMark` mark; `empty`: its empty-element node; `atom`: `htmlInlineNode`; `block`: `htmlBlockNode`. */
  kind: 'mark' | 'empty' | 'atom' | 'block'
  /** The attr holding the element source the opening tag starts: `open` (marks, empty nodes) or `html` (atoms, blocks). */
  source: 'open' | 'html'
  /** Elements the type claims. */
  matches: TagMatcher
  /** Declared attributes with defaults (components); read with `componentAttrs`. */
  attrs?: Readonly<Record<string, string>>
  /** Set on the custom-element fallback's types: they claim what no registered type does. */
  generic?: boolean
}

/** The {@link HtmlElementSpec} of a node or mark type, if it has one. */
export function htmlElementSpec(type: NodeType | MarkType): HtmlElementSpec | null {
  return (type.spec as Record<string, unknown>)[HTML_ELEMENT_SPEC] as HtmlElementSpec | undefined ?? null
}

/** The element source (`open` or `html` attr) of an HTML helper's node or mark, or `null` for other types. */
export function htmlElementSource(target: Node | Mark): string | null {
  const spec = htmlElementSpec(target.type)
  return spec ? String(target.attrs[spec.source] ?? '') : null
}

const schemaMatchers = new WeakMap<Schema, TagMatcher[]>()

/** Whether a non-generic HTML helper type of `schema` claims the element. */
export function claimedInSchema(schema: Schema, tag: string, attrs: Readonly<Record<string, string>>): boolean {
  let list = schemaMatchers.get(schema)
  if (!list) {
    list = []
    for (const t of [...Object.values(schema.nodes), ...Object.values(schema.marks)]) {
      const spec = htmlElementSpec(t)
      if (spec && !spec.generic) list.push(spec.matches)
    }
    schemaMatchers.set(schema, list)
  }
  return list.some((m) => m(tag, attrs))
}

const treeMatchers = new WeakMap<Root, TagMatcher[]>()

/** Record, during the mdast transforms of one parse, that a registered helper claims elements `matches`. */
export function registerInTree(tree: Root, matches: TagMatcher): void {
  const list = treeMatchers.get(tree)
  if (list) list.push(matches)
  else treeMatchers.set(tree, [matches])
}

/** Whether a helper registered by {@link registerInTree} claims the element (the fallback's transform runs after all of them). */
export function claimedInTree(tree: Root, tag: string, attrs: Readonly<Record<string, string>>): boolean {
  return (treeMatchers.get(tree) ?? []).some((m) => m(tag, attrs))
}
