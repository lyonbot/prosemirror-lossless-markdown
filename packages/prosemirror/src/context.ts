import { type CstDocument, type CstNode, walk } from '@lyonbot/markdown-cst'
import type { Definition, Nodes, Parent } from 'mdast'
import type { Schema } from 'prosemirror-model'
import type { BlockConverter, InlineConverter } from './extension.ts'
import type { Diagnostic, SourceRange } from './source-tree.ts'

/**
 * CST nodes that the inline and code converters treat as one token, without
 * looking at their children.
 */
const ATOMIC_TOKENS = new Set(['characterEscape', 'characterReference', 'blockQuotePrefix'])

/** State shared by all node converters during one `fromMarkdown` call. */
export interface ConvertContext {
  source: string
  schema: Schema
  cst: CstDocument
  /** Definitions by mdast `identifier`; the first definition of an identifier wins, as in CommonMark. */
  definitions: Map<string, Definition>
  diagnostics: Diagnostic[]
  /** Flow converters by mdast node type, in the order they are tried; when all decline the node becomes a raw `html_block` atom. */
  blockConverters: Readonly<Record<string, readonly BlockConverter[]>>
  /** Phrasing converters by mdast node type, in the order they are tried; when all decline the node becomes a raw `html_inline` atom. */
  inlineConverters: Readonly<Record<string, readonly InlineConverter[]>>
  /** First CST node of `type` whose start lies in `[from, to)`. */
  findCst(type: string, from: number, to?: number): CstNode | undefined
  /** Last CST node of `type` ending exactly at `end`. */
  findCstEndingAt(type: string, end: number): CstNode | undefined
  /**
   * The CST tokens tiling `[from, to)`, in order: leaves, except that escapes,
   * character references and blockquote prefixes are whole tokens. Tokens
   * straddling the range edges are clipped to it.
   */
  tokens(from: number, to: number): CstNode[]
}

/** Source range of an mdast node; `[0, 0)` for nodes without position. */
export function rangeOf(node: Nodes): SourceRange {
  return { from: node.position?.start.offset ?? 0, to: node.position?.end.offset ?? 0 }
}

/** Index the CST (by node type, and as a flat token list) and collect definitions for one conversion. */
export function createContext(
  source: string,
  schema: Schema,
  cst: CstDocument,
  root: Nodes,
  converters: Pick<ConvertContext, 'blockConverters' | 'inlineConverters'>,
): ConvertContext {
  const byType = new Map<string, CstNode[]>()
  const tokens: CstNode[] = []
  walk(cst.root, {
    enter(node) {
      let list = byType.get(node.type)
      if (!list) byType.set(node.type, (list = []))
      list.push(node)
      if (ATOMIC_TOKENS.has(node.type) || node.children.length === 0) {
        tokens.push(node)
        return false
      }
      return undefined
    },
  })

  const definitions = new Map<string, Definition>()
  collectDefinitions(root, definitions)

  return {
    source,
    schema,
    cst,
    definitions,
    diagnostics: [],
    ...converters,
    findCst(type, from, to = from + 1) {
      const list = byType.get(type) ?? []
      const i = lowerBound(list, from, (n) => n.start)
      const node = list[i]
      return node && node.start < to ? node : undefined
    },
    findCstEndingAt(type, end) {
      return (byType.get(type) ?? []).findLast((n) => n.end === end)
    },
    tokens(from, to) {
      const out: CstNode[] = []
      for (let i = lowerBound(tokens, from, (n) => n.end); i < tokens.length; i++) {
        const t = tokens[i]!
        if (t.start >= to) break
        if (t.end <= from) continue
        out.push(t.start >= from && t.end <= to ? t : { ...t, start: Math.max(t.start, from), end: Math.min(t.end, to) })
      }
      return out
    },
  }
}

function collectDefinitions(node: Nodes, out: Map<string, Definition>): void {
  if (node.type === 'definition' && !out.has(node.identifier)) out.set(node.identifier, node)
  for (const child of (node as Partial<Parent>).children ?? []) collectDefinitions(child, out)
}

/** First index whose key is `>= value`, for a list sorted by key. */
function lowerBound<T>(list: readonly T[], value: number, key: (item: T) => number): number {
  let lo = 0
  let hi = list.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (key(list[mid]!) < value) lo = mid + 1
    else hi = mid
  }
  return lo
}
