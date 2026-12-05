import type { Sample } from '@lyonbot/markdown-corpus'
import fc from 'fast-check'
import type { Node, NodeType, Schema } from 'prosemirror-model'
import { EditorState, type Transaction } from 'prosemirror-state'
import { canJoin, canSplit, findWrapping, liftTarget } from 'prosemirror-transform'
import { afterAll, expect, it } from 'vitest'
import type { Bound, Escalation, Markdown } from '../../src/index.ts'
import { markdownConstraints } from '../../src/entries/editor.ts'
import type { BlockSource } from '../../src/entries/source-map.ts'
import { checkBound } from '../edit-helpers.ts'

/** `PATCH_FUZZ_RUNS=5000 pnpm vitest run packages/prosemirror/test/patch-fuzz.test.ts` for a deeper search. */
const RUNS = Number(process.env.PATCH_FUZZ_RUNS ?? 600)
const SEED = Number(process.env.PATCH_FUZZ_SEED ?? 20261201)

const TEXTS = ['x', 'hello', ' ', '*', '_', '`', '[a]', '# ', '- ', '1. ', '>', '<b>', '&amp;', '\\', '  ', 'a\tb', '***', '](u)', '!', '=']

const BASE_OPS = [
  'insertText',
  'delete',
  'addMark',
  'removeMark',
  'split',
  'join',
  'deleteBlock',
  'duplicateBlock',
  'moveBlock',
  'wrapQuote',
  'lift',
  'headingLevel',
  'setType',
  'hardBreak',
  'newParagraph',
  'newListItem',
] as const

/** One random operation: `a` and `b` in `[0, 1)` pick positions or blocks; `text` is inserted text. */
export interface Op {
  kind: string
  a: number
  b: number
  text: string
}

/** An extra operation kind: changes `tr` or leaves it alone when it does not fit the document. */
export type OpHandler = (tr: Transaction, o: Op, schema: Schema) => void

/** Positions inside text blocks (content start through content end). */
export function textPositions(doc: Node): number[] {
  const out: number[] = []
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true
    for (let p = pos + 1; p <= pos + 1 + node.content.size; p++) out.push(p)
    return false
  })
  return out
}

/** Block nodes (not the doc) with their positions. */
export function blocks(doc: Node): { node: Node; pos: number }[] {
  const out: { node: Node; pos: number }[] = []
  doc.descendants((node, pos) => {
    if (node.isBlock) out.push({ node, pos })
    return !node.isTextblock
  })
  return out
}

export const pick = <T>(list: readonly T[], f: number): T | undefined => list[Math.floor(f * list.length)]

/** Apply one random operation; operations invalid at the chosen spot do nothing. */
function apply(tr: Transaction, o: Op, schema: Schema, extra: Readonly<Record<string, OpHandler>>): void {
  const doc = tr.doc
  const positions = textPositions(doc)
  const at = pick(positions, o.a)
  const at2 = pick(positions, o.b)
  const block = pick(blocks(doc), o.a)
  const marks = [schema.marks.strong!.create(), schema.marks.em!.create({ marker: '_' }), schema.marks.code!.create(), schema.marks.link!.create({ href: '/u' })]
  try {
    switch (o.kind) {
      case 'insertText':
        if (at !== undefined) tr.insertText(o.text, at)
        break
      case 'delete':
        if (at !== undefined && at2 !== undefined && at !== at2) tr.delete(Math.min(at, at2), Math.max(at, at2))
        break
      case 'addMark':
      case 'removeMark':
        if (at !== undefined && at2 !== undefined && at !== at2) {
          const mark = pick(marks, o.b)!
          if (o.kind === 'addMark') tr.addMark(Math.min(at, at2), Math.max(at, at2), mark)
          else tr.removeMark(Math.min(at, at2), Math.max(at, at2), mark.type)
        }
        break
      case 'split':
        if (at !== undefined && canSplit(doc, at)) tr.split(at)
        break
      case 'join':
        if (block && canJoin(doc, block.pos)) tr.join(block.pos)
        break
      case 'deleteBlock':
        if (block) tr.delete(block.pos, block.pos + block.node.nodeSize)
        break
      case 'duplicateBlock':
        if (block) tr.insert(block.pos + block.node.nodeSize, block.node)
        break
      case 'moveBlock': {
        const target = pick(blocks(doc), o.b)
        if (block && target && (target.pos >= block.pos + block.node.nodeSize || target.pos + target.node.nodeSize <= block.pos)) {
          tr.delete(block.pos, block.pos + block.node.nodeSize)
          tr.insert(tr.mapping.map(target.pos), block.node)
        }
        break
      }
      case 'wrapQuote': {
        const range = at !== undefined ? doc.resolve(at).blockRange() : null
        const wrapping = range && findWrapping(range, schema.nodes.blockquote!)
        if (range && wrapping) tr.wrap(range, wrapping)
        break
      }
      case 'lift': {
        const range = at !== undefined ? doc.resolve(at).blockRange() : null
        const target = range && liftTarget(range)
        if (range && target !== null && target !== undefined) tr.lift(range, target)
        break
      }
      case 'headingLevel':
        if (block?.node.type.name === 'heading') tr.setNodeMarkup(block.pos, undefined, { ...block.node.attrs, level: 1 + Math.floor(o.b * 6) })
        break
      case 'setType': {
        const types: [NodeType, object | null][] = [
          [schema.nodes.paragraph!, null],
          [schema.nodes.heading!, { level: 1 + Math.floor(o.b * 3) }],
          [schema.nodes.code_block!, null],
        ]
        const [type, attrs] = pick(types, o.b)!
        if (at !== undefined) tr.setBlockType(at, at, type, attrs)
        break
      }
      case 'hardBreak':
        if (at !== undefined && doc.resolve(at).parent.type.name !== 'code_block') tr.insert(at, schema.nodes.hard_break!.create())
        break
      case 'newParagraph':
        if (block) tr.insert(block.pos + block.node.nodeSize, schema.node('paragraph', null, o.text.trim() ? [schema.text(o.text)] : []))
        break
      case 'newListItem': {
        const item = blocks(doc).filter((b) => b.node.type.name === 'list_item')
        const target = pick(item, o.b)
        if (target) tr.insert(target.pos + target.node.nodeSize, schema.node('list_item', null, [schema.node('paragraph', null, [schema.text('new')])]))
        break
      }
      default:
        extra[o.kind]?.(tr, o, schema)
    }
  } catch {
    // An operation that does not fit the document is skipped.
  }
}

/** Line range `[first, last]` (0-based) of top-level block `i`, widened by the blank lines next to it. */
function blockLines(b: Bound, i: number): [number, number] {
  const lines = b.source.split(/\r\n|\r|\n/)
  const lineOf = (offset: number) => b.source.slice(0, offset).split(/\r\n|\r|\n/).length - 1
  const src = b.tree.children[i]!
  let first = lineOf(src.from)
  let last = lineOf(src.to)
  while (first > 0 && lines[first - 1]!.trim() === '') first--
  while (last + 1 < lines.length && lines[last + 1]!.trim() === '') last++
  return [first, last]
}

/** Lines `[first, last]` of `before` (0-based) that differ from `after`, by common prefix and suffix; null when equal. */
function changedLines(before: string, after: string): [number, number] | null {
  if (before === after) return null
  const a = before.split(/\r\n|\r|\n/)
  const b = after.split(/\r\n|\r|\n/)
  let p = 0
  while (p < a.length && p < b.length && a[p] === b[p]) p++
  let q = 0
  while (q < a.length - p && q < b.length - p && a[a.length - 1 - q] === b[b.length - 1 - q]) q++
  return [p, Math.max(p, a.length - 1 - q)]
}

/** Length of the longer of the two differing middles of `a` and `b` (after their common prefix and suffix). */
function changedSpan(a: string, b: string): number {
  let p = 0
  while (p < a.length && p < b.length && a[p] === b[p]) p++
  let q = 0
  while (q < a.length - p && q < b.length - p && a[a.length - 1 - q] === b[b.length - 1 - q]) q++
  return Math.max(a.length - p - q, b.length - p - q)
}

/** The only top-level index whose child changed, when old and new have the same number of top-level children. */
function singleChangedBlock(a: Node, b: Node): number | null {
  if (a.childCount !== b.childCount) return null
  let found: number | null = null
  for (let i = 0; i < a.childCount; i++) {
    if (a.child(i) === b.child(i)) continue
    if (found !== null) return null
    found = i
  }
  return found
}

/**
 * Whether some placeholder (empty paragraph) shares its offset with a
 * sibling's edge: positions inside it cannot round-trip (see `rebind.ts`).
 * Only such documents skip the mapping invariant.
 */
function crowdedPlaceholders(b: Bound): boolean {
  let crowded = false
  const visit = (src: BlockSource) => {
    src.children.forEach((c, i) => {
      if (c.from !== c.to || c.inline === null) return visit(c)
      const prev = src.children[i - 1]
      const next = src.children[i + 1]
      if ((prev && prev.to >= c.from) || (next && next.from <= c.to)) crowded = true
    })
  }
  visit(b.tree)
  return crowded
}

/**
 * Random edits (up to three operations) on random samples, serialised against
 * the sample's bound document with configuration `md`. `extraOps` adds
 * operation kinds for the configuration's node types. With `constraints`, the
 * edit is dispatched to an editor state running `markdownConstraints`, whose
 * fix-up is part of the serialised document.
 */
export function randomEditSuite(md: Markdown, samples: readonly Sample[], extraOps: Readonly<Record<string, OpHandler>>, label: string, options: { constraints?: boolean } = {}): void {
  const stats = {
    cases: 0,
    edited: 0,
    levels: { none: 0, inline: 0, textblock: 0, block: 0, document: 0 } as Record<Escalation, number>,
    unfaithful: 0,
    single: 0,
    singleLocal: 0,
    nonLocal: [] as string[],
    crowded: 0,
    /** Characters between the common prefix and suffix of base and output, summed over faithful outputs. */
    span: 0,
  }

  const bounds = samples.map((s) => md.fromMarkdown(s.markdown))
  const plugins = options.constraints ? [markdownConstraints(md)] : []
  const op = fc.record({
    kind: fc.constantFrom(...BASE_OPS, ...Object.keys(extraOps)),
    a: fc.double({ min: 0, max: 1, noNaN: true, maxExcluded: true }),
    b: fc.double({ min: 0, max: 1, noNaN: true, maxExcluded: true }),
    text: fc.constantFrom(...TEXTS),
  })

  it('serialise without throwing; faithful output parses back; rebinding holds', () => {
    fc.assert(
      fc.property(fc.nat(samples.length - 1), fc.array(op, { minLength: 1, maxLength: 3 }), (sample, ops) => {
        const base = bounds[sample]!
        const state = EditorState.create({ doc: base.doc, plugins })
        const tr = state.tr
        for (const o of ops) apply(tr, o, md.schema, extraOps)
        const doc = state.applyTransaction(tr).state.doc
        doc.check()
        stats.cases++
        if (doc === base.doc) return
        stats.edited++
        const res = md.toMarkdown(doc, base)
        stats.levels[res.escalation]++
        if (process.env.PATCH_FUZZ_VERBOSE && (!res.faithful || res.escalation === 'document'))
          console.info(`  ${res.faithful ? 'document' : 'UNFAITHFUL'} ${samples[sample]!.name} ${JSON.stringify(ops.map((o) => o.kind))}: ${JSON.stringify(base.source)} -> ${JSON.stringify(res.markdown)}\n    doc ${JSON.stringify(doc.toJSON())}`)
        if (res.faithful) {
          expect(md.semanticEq(md.fromMarkdown(res.markdown).doc, doc)).toBe(true)
          stats.span += changedSpan(base.source, res.markdown)
        }
        else {
          stats.unfaithful++
          expect(md.toMarkdown(doc).faithful, 'canonical print faithful but patch is not').toBe(false)
        }
        const crowded = res.faithful && crowdedPlaceholders(res.bound)
        if (crowded) stats.crowded++
        if (crowded && process.env.PATCH_FUZZ_CROWDED) console.info(`  CROWDED ${JSON.stringify(base.source).slice(0, 80)} ${JSON.stringify(ops)} ${JSON.stringify(res.markdown)} ${JSON.stringify(doc.toJSON()).slice(0, 300)}`)
        checkBound(res, doc, { mapping: !crowded, md })
        const single = singleChangedBlock(base.doc, doc)
        if (single !== null && res.faithful && res.escalation !== 'document') {
          stats.single++
          const changed = changedLines(base.source, res.markdown)
          const [first, last] = blockLines(base, single)
          // The line after the block counts: a sibling appended there is part of the edit.
          if (!changed || (changed[0] >= first && changed[1] <= last + 1)) stats.singleLocal++
          else if (stats.nonLocal.length < 20) stats.nonLocal.push(`${samples[sample]!.name}: ${JSON.stringify(base.source)} -> ${JSON.stringify(res.markdown)}`)
        }
      }),
      { numRuns: RUNS, seed: SEED },
    )
  }, Math.max(120_000, RUNS * 200))


  afterAll(() => {
    const pct = (n: number, d: number) => `${d ? ((100 * n) / d).toFixed(1) : '0'}%`
    console.info(
      `random edits (${label}): ${stats.cases} cases, ${stats.edited} changed the document; escalation ${JSON.stringify(stats.levels)}; ` +
        `unfaithful ${stats.unfaithful} (${pct(stats.unfaithful, stats.edited)}); ` +
        `single-top-level-block edits ${stats.single}, changed lines within the block ± blank lines ${stats.singleLocal} (${pct(stats.singleLocal, stats.single)}); ` +
        `crowded placeholders (mapping not checked) ${stats.crowded}; mean changed span ${(stats.span / Math.max(1, stats.edited - stats.unfaithful)).toFixed(1)} chars`,
    )
    if (process.env.PATCH_FUZZ_VERBOSE) for (const line of stats.nonLocal) console.info(`  ${line}`)
  })
}
