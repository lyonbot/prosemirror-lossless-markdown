import type { Node, Schema } from 'prosemirror-model'
import { commonmark } from './commonmark.ts'
import { resolveConfig } from './config.ts'
import type { Extensions, MarkdownExtension } from './extension.ts'
import { type Bound, parseMarkdown } from './from-markdown.ts'
import { semanticEq } from './semantic-eq.ts'
import { type SourceMap, createSourceMap } from './source-map.ts'
import { type ToMarkdownResult, serialise } from './to-markdown.ts'

/** Options of {@link createMarkdown}. */
export interface MarkdownOptions {
  /** Extensions applied after CommonMark, in order; see `MarkdownExtension` for precedence. */
  extensions?: readonly Extensions[]
}

/**
 * A Markdown ⇄ ProseMirror configuration. Documents passed in must be built
 * with {@link Markdown.schema} (node types are compared by identity).
 */
export interface Markdown {
  /** The schema: CommonMark plus every extension's node and mark types. */
  readonly schema: Schema
  /** The applied extensions, flattened, CommonMark first. */
  readonly extensions: readonly MarkdownExtension[]
  /**
   * Parse Markdown into a document bound to its source. Never throws: mdast
   * nodes no converter accepts become raw `html_block` / `html_inline` atoms,
   * reported in `diagnostics`.
   */
  fromMarkdown(source: string): Bound
  /**
   * Serialise a document. Without `base`, the document is printed
   * canonically, honouring style hints. With `base` (from `fromMarkdown` or a
   * previous call), `base.source` is patched: only the source of what differs
   * between `base.doc` and `doc` is replaced, and `doc === base.doc` returns
   * `base.source` untouched. Every output is verified by parsing it again;
   * regions that do not parse back are reprinted at coarser granularity (see
   * `Escalation`). Throws `MissingPrinterError` for a node or mark type no
   * printer accepts; a document Markdown cannot express gives `faithful: false`.
   */
  toMarkdown(doc: Node, base?: Bound): ToMarkdownResult
  /** Bidirectional mapping between document positions and source offsets of a bound document. */
  createSourceMap(bound: Bound): SourceMap
  /** Whether two documents mean the same Markdown, ignoring style hints and empty paragraphs. */
  semanticEq(a: Node, b: Node): boolean
}

/** Build a configuration from extensions; with none, plain CommonMark. */
export function createMarkdown(options: MarkdownOptions = {}): Markdown {
  const config = resolveConfig([commonmark, ...(options.extensions ?? [])])
  return {
    schema: config.schema,
    extensions: config.extensions,
    fromMarkdown: (source) => parseMarkdown(source, config),
    toMarkdown: (doc, base) => serialise(doc, base, config),
    createSourceMap,
    semanticEq,
  }
}
