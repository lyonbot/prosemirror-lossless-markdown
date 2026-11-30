import type { MarkSpec, MarkType, NodeSpec, NodeType } from 'prosemirror-model'

/**
 * Node and mark specs may list, under `styleAttrs`, the names of attrs that are
 * pure style hints: they record how the construct was written (or should be
 * written) and never change its rendered meaning. Hints are ignored by
 * {@link semanticEq}. Every hint attr must have a default.
 */
declare module 'prosemirror-model' {
  interface NodeSpec {
    styleAttrs?: readonly string[]
  }
  interface MarkSpec {
    styleAttrs?: readonly string[]
  }
}

/** Style-hint attr names of a node or mark type; empty for types that declare none (including unknown ones). */
export function styleAttrs(type: NodeType | MarkType): readonly string[] {
  return type.spec.styleAttrs ?? []
}

/** CommonMark node specs, in schema order. */
export const commonmarkNodes: Record<string, NodeSpec> = {
  doc: { content: 'block+' },

  paragraph: {
    group: 'block',
    content: 'inline*',
    parseDOM: [{ tag: 'p' }],
    toDOM: () => ['p', 0],
  },

  /** `style`: `atx` (`# x`) or `setext` (underlined). */
  heading: {
    group: 'block',
    content: 'inline*',
    defining: true,
    attrs: { level: { default: 1 }, style: { default: 'atx' } },
    styleAttrs: ['style'],
    parseDOM: [1, 2, 3, 4, 5, 6].map((level) => ({ tag: `h${level}`, attrs: { level } })),
    toDOM: (node) => [`h${node.attrs.level as number}`, 0],
  },

  blockquote: {
    group: 'block',
    content: 'block+',
    defining: true,
    parseDOM: [{ tag: 'blockquote' }],
    toDOM: () => ['blockquote', 0],
  },

  /**
   * `tight`: items render without `<p>` (semantic). `marker`: `-`, `+` or `*`.
   * Lists carry their own attrs; items never do.
   */
  bullet_list: {
    group: 'block',
    content: 'list_item+',
    attrs: { tight: { default: true }, marker: { default: '-' } },
    styleAttrs: ['marker'],
    parseDOM: [{ tag: 'ul', getAttrs: (dom) => ({ tight: !(dom as HTMLElement).querySelector(':scope > li > p') }) }],
    toDOM: (node) => ['ul', { 'data-tight': node.attrs.tight ? 'true' : null }, 0],
  },

  /** `start`: number of the first item. `delimiter`: `.` or `)`. */
  ordered_list: {
    group: 'block',
    content: 'list_item+',
    attrs: { start: { default: 1 }, tight: { default: true }, delimiter: { default: '.' } },
    styleAttrs: ['delimiter'],
    parseDOM: [
      {
        tag: 'ol',
        getAttrs: (dom) => {
          const el = dom as HTMLElement
          return { start: el.hasAttribute('start') ? Number(el.getAttribute('start')) : 1, tight: !el.querySelector(':scope > li > p') }
        },
      },
    ],
    toDOM: (node) => ['ol', { start: node.attrs.start === 1 ? null : node.attrs.start, 'data-tight': node.attrs.tight ? 'true' : null }, 0],
  },

  list_item: {
    content: 'block+',
    defining: true,
    parseDOM: [{ tag: 'li' }],
    toDOM: () => ['li', 0],
  },

  /**
   * `info`: the decoded info string (language, then a single space and the rest), `''` when absent.
   * Hints: `style` (`fenced` | `indented`), `fence` (`` ` `` or `~`), `fenceLength`.
   */
  code_block: {
    group: 'block',
    content: 'text*',
    marks: '',
    code: true,
    defining: true,
    attrs: { info: { default: '' }, style: { default: 'fenced' }, fence: { default: '`' }, fenceLength: { default: 3 } },
    styleAttrs: ['style', 'fence', 'fenceLength'],
    parseDOM: [{ tag: 'pre', preserveWhitespace: 'full', getAttrs: (dom) => ({ info: (dom as HTMLElement).getAttribute('data-info') ?? '' }) }],
    toDOM: (node) => ['pre', { 'data-info': node.attrs.info || null }, ['code', 0]],
  },

  /** `markup`: the rule as written, e.g. `***` or `- - -`. */
  horizontal_rule: {
    group: 'block',
    attrs: { markup: { default: '---' } },
    styleAttrs: ['markup'],
    parseDOM: [{ tag: 'hr' }],
    toDOM: () => ['hr'],
  },

  /** `value`: the HTML exactly as written, with container prefixes (`> `, list indentation) removed. */
  html_block: {
    group: 'block',
    atom: true,
    attrs: { value: { default: '' } },
    parseDOM: [{ tag: 'div[data-html-block]', getAttrs: (dom) => ({ value: (dom as HTMLElement).getAttribute('data-html-block') ?? '' }) }],
    toDOM: (node) => ['div', { 'data-html-block': node.attrs.value as string }],
  },

  /**
   * Link reference definition. `identifier` is the normalised label links match against;
   * `label` is the label as written (hint). Renders nothing visible.
   */
  definition: {
    group: 'block',
    atom: true,
    attrs: { identifier: {}, label: { default: '' }, url: { default: '' }, title: { default: null } },
    styleAttrs: ['label'],
    parseDOM: [
      {
        tag: 'div[data-definition]',
        getAttrs: (dom) => {
          const el = dom as HTMLElement
          return { identifier: el.getAttribute('data-definition'), url: el.getAttribute('data-url') ?? '', title: el.getAttribute('title') }
        },
      },
    ],
    toDOM: (node) => [
      'div',
      { 'data-definition': node.attrs.identifier as string, 'data-url': node.attrs.url as string, title: node.attrs.title as string | null, hidden: '' },
    ],
  },

  text: { group: 'inline' },

  /**
   * `style`: `spaces` (two or more trailing spaces), `backslash`, or an HTML
   * spelling such as `<br>` / `<br />` where an extension reads inline `<br>`
   * as a line break.
   */
  hard_break: {
    group: 'inline',
    inline: true,
    attrs: { style: { default: 'backslash' } },
    styleAttrs: ['style'],
    selectable: false,
    leafText: () => '\n',
    parseDOM: [{ tag: 'br' }],
    toDOM: () => ['br'],
  },

  /** A line ending inside a paragraph; renders as a space. */
  soft_break: {
    group: 'inline',
    inline: true,
    selectable: false,
    leafText: () => ' ',
    toDOM: () => ['span', { 'data-soft-break': '' }, ' '],
    parseDOM: [{ tag: 'span[data-soft-break]' }],
  },

  /** `kind` and `label` (the reference label as written, or null): hints. */
  image: {
    group: 'inline',
    inline: true,
    draggable: true,
    attrs: { src: {}, alt: { default: '' }, title: { default: null }, kind: { default: 'inline' }, label: { default: null } },
    styleAttrs: ['kind', 'label'],
    parseDOM: [
      {
        tag: 'img[src]',
        getAttrs: (dom) => {
          const el = dom as HTMLElement
          return { src: el.getAttribute('src'), alt: el.getAttribute('alt') ?? '', title: el.getAttribute('title') }
        },
      },
    ],
    toDOM: (node) => ['img', { src: node.attrs.src as string, alt: node.attrs.alt as string, title: node.attrs.title as string | null }],
  },

  /** `value`: raw inline HTML or comment, as written (container prefixes removed). */
  html_inline: {
    group: 'inline',
    inline: true,
    atom: true,
    attrs: { value: { default: '' } },
    parseDOM: [{ tag: 'span[data-html-inline]', getAttrs: (dom) => ({ value: (dom as HTMLElement).getAttribute('data-html-inline') ?? '' }) }],
    toDOM: (node) => ['span', { 'data-html-inline': node.attrs.value as string }, node.attrs.value as string],
  },
}

/** CommonMark mark specs, in schema order (outermost first). */
export const commonmarkMarks: Record<string, MarkSpec> = {
  /** `kind`: `inline`, `full`, `collapsed`, `shortcut` or `autolink`; `label`: reference label as written. Both hints. */
  link: {
    attrs: { href: {}, title: { default: null }, kind: { default: 'inline' }, label: { default: null } },
    styleAttrs: ['kind', 'label'],
    inclusive: false,
    parseDOM: [
      { tag: 'a[href]', getAttrs: (dom) => ({ href: (dom as HTMLElement).getAttribute('href'), title: (dom as HTMLElement).getAttribute('title') }) },
    ],
    toDOM: (mark) => ['a', { href: mark.attrs.href as string, title: mark.attrs.title as string | null }, 0],
  },

  /** `marker`: `*` or `_`. */
  em: {
    attrs: { marker: { default: '*' } },
    styleAttrs: ['marker'],
    parseDOM: [{ tag: 'em' }, { tag: 'i' }],
    toDOM: () => ['em', 0],
  },

  /** `marker`: `*` or `_`. */
  strong: {
    attrs: { marker: { default: '*' } },
    styleAttrs: ['marker'],
    parseDOM: [{ tag: 'strong' }, { tag: 'b' }],
    toDOM: () => ['strong', 0],
  },

  /** Coexists with every other mark: Markdown allows `` *`x`* `` and `` [`x`](u) ``. */
  code: {
    code: true,
    parseDOM: [{ tag: 'code' }],
    toDOM: () => ['code', 0],
  },
}
