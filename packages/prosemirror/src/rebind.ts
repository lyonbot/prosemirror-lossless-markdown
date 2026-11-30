import type { Node } from 'prosemirror-model'
import type { Bound } from './from-markdown.ts'
import { isEmptyParagraph } from './print-block.ts'
import type { BlockSource } from './source-tree.ts'

/**
 * Bind `doc` to the source of `parsed`, a parse that is `semanticEq` to `doc`.
 *
 * The two documents differ only in style hints and in empty paragraphs, so
 * every non-empty-paragraph node of `doc` takes the source description of its
 * counterpart in `parsed` (text blocks have identical content, so their
 * segments and mark spans carry over unchanged).
 *
 * An empty paragraph has no source of its own. It is described as a
 * placeholder (all four offsets equal) inside the gap between its printed
 * neighbours: at a placeholder `parsed` already has there, else at the start
 * of a blank line in the gap, else at any offset strictly between the
 * neighbours. Printing gives each empty paragraph outside tight lists its own
 * blank line, so distinct offsets normally exist; where they do not (tight
 * lists, item edges), placeholders share the offset of a neighbour and
 * positions inside them do not round-trip through the source map.
 */
export function rebind(doc: Node, parsed: Bound): Bound {
  return { doc, source: parsed.source, tree: adapt(doc, parsed.doc, parsed.tree, parsed.source), diagnostics: parsed.diagnostics }
}

function adapt(node: Node, other: Node, src: BlockSource, source: string): BlockSource {
  if (node.isTextblock || node.isLeaf) return src
  const sig = significant(other)
  const out: (BlockSource | null)[] = []
  let k = 0
  node.forEach((child) => {
    if (isEmptyParagraph(child)) out.push(null)
    else {
      const j = sig[k++]!
      out.push(adapt(child, other.child(j), src.children[j]!, source))
    }
  })
  const placeholders = src.children.filter((c, j) => !sig.includes(j) && c.from === c.to).map((c) => c.from)
  for (let i = 0; i < out.length; ) {
    if (out[i] !== null) {
      i++
      continue
    }
    let end = i
    while (end < out.length && out[end] === null) end++
    const left = out[i - 1] ?? null
    const right = out[end] ?? null
    const offsets = placeOffsets(source, left ? left.to : src.contentFrom, right ? right.from : src.contentTo, left !== null, right !== null, end - i, placeholders)
    for (let k2 = i; k2 < end; k2++) {
      const o = offsets[k2 - i]!
      out[k2] = { from: o, to: o, contentFrom: o, contentTo: o, children: [], inline: { segments: [], marks: [] } }
    }
    i = end
  }
  return { ...src, children: out as BlockSource[] }
}

function significant(node: Node): number[] {
  const out: number[] = []
  node.forEach((c, _o, i) => {
    if (!isEmptyParagraph(c)) out.push(i)
  })
  return out
}

/**
 * `count` increasing offsets in `[lo, hi]` for placeholders, excluding `lo`
 * when a block ends there and `hi` when one starts there. Prefers existing
 * placeholders, then line starts; repeats the last choice when room runs out.
 */
function placeOffsets(source: string, lo: number, hi: number, excludeLo: boolean, excludeHi: boolean, count: number, existing: number[]): number[] {
  const min = excludeLo ? lo + 1 : lo
  const max = excludeHi ? hi - 1 : hi
  const ok = (o: number) => o >= min && o <= max
  const lineStart = (o: number) => o > 0 && (source[o - 1] === '\n' || (source[o - 1] === '\r' && source[o] !== '\n'))
  const candidates = new Set<number>()
  for (const o of existing) if (ok(o)) candidates.add(o)
  for (let o = min; o <= max && candidates.size < count; o++) if (lineStart(o)) candidates.add(o)
  for (let o = min; o <= max && candidates.size < count; o++) candidates.add(o)
  const picked = [...candidates].sort((a, b) => a - b).slice(0, count)
  const fallback = picked[picked.length - 1] ?? Math.min(Math.max(lo, 0), hi)
  while (picked.length < count) picked.push(fallback)
  return picked
}
