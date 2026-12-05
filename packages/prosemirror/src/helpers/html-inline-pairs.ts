import type { Nodes, Parent, PhrasingContent, Root } from 'mdast'
import { claimedInTree, registerInTree } from './html-element.ts'
import { htmlTagAttributes } from './tag-attributes.ts'
import { type TagMatcher, isCustomElementName } from './tag-match.ts'

type Position = NonNullable<Nodes['position']>

/** mdast type of a merged paired element, shared by {@link htmlInlineNode} and {@link htmlInlineMark}. */
export const ELEMENT = 'htmlInlineElement'

/**
 * mdast node standing for one paired element `<tag …>…</tag>`; `name` is the
 * ProseMirror type (node or mark) it converts to. `open` / `close` are the
 * positions of the two tags; `children` is the phrasing content between them
 * (empty when the merge drops it).
 */
export interface HtmlInlineElement {
  type: typeof ELEMENT
  name: string
  position: Position
  open: Position
  close: Position
  children: PhrasingContent[]
}

/** The tag name (lower case) of an opening (`open`), self-closing (`self`) or closing (`close`) tag that is all of `html`. */
export function tagOf(html: string): { kind: 'open' | 'self' | 'close'; tag: string } | null {
  const close = /^<\/([A-Za-z][A-Za-z0-9-]*)\s*>$/.exec(html)
  if (close) return { kind: 'close', tag: close[1]!.toLowerCase() }
  const open = /^<([A-Za-z][A-Za-z0-9-]*)(?=[\s/>])[^]*>$/.exec(html)
  if (!open) return null
  return { kind: /\/>$/.test(html) ? 'self' : 'open', tag: open[1]!.toLowerCase() }
}

/** How {@link mergePairsTransform} merges. */
export interface MergeOptions {
  /** Opening tags to merge from; the closing tag is the next unnested one of the same name. */
  matches: TagMatcher
  name: string
  /** Keep the content between the tags as `children`; otherwise drop it. */
  keepChildren: boolean
  /** Merge only when the whole element lies on one source line; otherwise each tag must lie on one line. */
  sameLine: boolean
  /** Whether a pair with nothing between the tags is merged. */
  allowEmpty: boolean
  /**
   * `registered` (default): record `matches` in the tree so the fallback skips
   * these elements; `generic`: merge only custom-element names `matches`
   * accepts and no registered helper claims (run it last).
   */
  role?: 'registered' | 'generic' | undefined
}

const oneLine = (p: Position) => p.start.line === p.end.line

/**
 * An mdast transform replacing each `open … close` sibling run whose opening
 * tag `matches` (closing tag of the same name, nesting of that name counted)
 * by one {@link HtmlInlineElement}. Markdown parses a paired element as
 * separate open tag, content and close tag siblings, so a pair split by a
 * mark boundary is never merged. With `keepChildren`, pairs this transform
 * would merge inside a merged element stay unmerged.
 */
export function mergePairsTransform(options: MergeOptions): (tree: Root) => void {
  const { name, keepChildren, sameLine, allowEmpty } = options
  const generic = options.role === 'generic'
  return (tree) => {
    if (!generic) registerInTree(tree, options.matches)
    const accepts = (tag: string, attrs: Record<string, string>) =>
      generic ? isCustomElementName(tag) && options.matches(tag, attrs) && !claimedInTree(tree, tag, attrs) : options.matches(tag, attrs)
    const merge = (parent: Parent, inside: boolean) => {
      const children = parent.children as Nodes[]
      for (let i = 0; i < children.length; i++) {
        const node = children[i]!
        if ('children' in node) merge(node, inside)
        if (inside || node.type !== 'html' || !node.position) continue
        const open = tagOf(node.value)
        if (open?.kind !== 'open' || !accepts(open.tag, htmlTagAttributes(node.value))) continue
        let depth = 0
        for (let j = i + 1; j < children.length; j++) {
          const other = children[j]!
          if (other.type !== 'html') continue
          const t = tagOf(other.value)
          if (t?.tag !== open.tag || t.kind === 'self') continue
          if (t.kind === 'open') depth++
          else if (depth > 0) depth--
          else {
            const close = other.position
            const fits = close && (sameLine ? close.end.line === node.position.start.line : oneLine(node.position) && oneLine(close))
            if (fits && (allowEmpty || j > i + 1)) {
              const merged: HtmlInlineElement = {
                type: ELEMENT,
                name,
                position: { start: node.position.start, end: close.end },
                open: node.position,
                close,
                children: keepChildren ? (children.slice(i + 1, j) as PhrasingContent[]) : [],
              }
              children.splice(i, j - i + 1, merged as unknown as Nodes)
              if (keepChildren) merge(merged as unknown as Parent, true)
            }
            break
          }
        }
      }
    }
    merge(tree, false)
  }
}
