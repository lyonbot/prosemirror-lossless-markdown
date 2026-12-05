import type { MarkdownExtension } from '../index.ts'
import type { TagMatch } from '../helpers/tag-match.ts'
import { buildAtomComponent, buildBlockComponent, buildMarkComponent } from './components.ts'

/** Options of {@link customElements}; type names default to `custom_element`, `custom_element_empty`, `custom_element_atom`, `custom_element_block`. */
export interface CustomElementsOptions {
  /** Mark type for paired elements with content. */
  mark?: string
  /** Node type for empty pairs (`<x-foo></x-foo>`). */
  empty?: string
  /** Inline atom type for self-closing elements (`<x-foo />`). */
  atom?: string
  /** Block atom type for HTML blocks starting with a custom element; `false` leaves them raw. */
  block?: string | false
  /** Narrows the fallback further (it only ever claims custom-element names). Default: every one. */
  match?: TagMatch
}

/** Class on every element the fallback renders, besides `data-tag` (the tag name, for a CSS label such as `content: attr(data-tag)`). */
export const CUSTOM_ELEMENT_CLASS = 'md-custom-element'

/**
 * Structural default for custom elements nobody registered: tags whose name
 * contains a hyphen and that no HTML helper or component claims (registered
 * types always win, whatever the extension order). Shape decides the type:
 * - `<x-foo a="1">text</x-foo>` inline: the mark `custom_element` over editable text;
 * - `<x-foo></x-foo>`: the empty chip `custom_element_empty` (type into it with `markBoundary`);
 * - `<x-foo a="1" />` inline: the atom `custom_element_atom`;
 * - an HTML block starting with `<x-foo`: the block atom `custom_element_block`.
 *
 * Standard tags (`<span>`, `<abbr>`, …) stay raw `html_inline` / `html_block`.
 * The same fidelity rules as the helpers apply: untouched elements keep their
 * bytes, attribute changes rewrite only the opening tag. Rendered elements
 * carry the class {@link CUSTOM_ELEMENT_CLASS} and `data-tag`.
 *
 * Nesting: a pair inside a fallback mark stays raw (the mark cannot hold a
 * second instance of itself); registered components nest freely.
 */
export function customElements(options: CustomElementsOptions = {}): MarkdownExtension[] {
  const match: TagMatch = options.match ?? (() => true)
  const build = { role: 'generic' as const, baseAttrs: { class: CUSTOM_ELEMENT_CLASS } }
  const markName = options.mark ?? 'custom_element'
  const out: MarkdownExtension[] = [
    buildMarkComponent({ name: markName, match, empty: { name: options.empty ?? `${markName}_empty` } }, build),
    buildAtomComponent({ name: options.atom ?? 'custom_element_atom', match }, { ...build, paired: false }),
  ]
  if (options.block !== false) out.push(buildBlockComponent({ name: options.block ?? 'custom_element_block', match }, build))
  return out
}
