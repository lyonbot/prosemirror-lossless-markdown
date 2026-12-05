/**
 * `@lyonbot/prosemirror-lossless-markdown/components`: one-call declarations
 * for custom elements written in Markdown (`<x-badge tone="red">beta</x-badge>`),
 * the structural fallback for unregistered ones, and reading / changing their
 * attributes. Low-level helpers: `./helpers`.
 */
export {
  type Component,
  type ComponentAttrs,
  type ComponentDOMAttrs,
  type ComponentOptions,
  type ComponentRender,
  type MarkComponentOptions,
  type NodeComponentOptions,
  atomComponent,
  blockComponent,
  componentAttrs,
  markComponent,
} from '../components/components.ts'
export { type ComponentLookup, type ComponentTarget, componentAt, setComponentAttrs } from '../components/commands.ts'
export { CUSTOM_ELEMENT_CLASS, type CustomElementsOptions, customElements } from '../components/custom-elements.ts'
