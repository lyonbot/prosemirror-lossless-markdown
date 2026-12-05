/** `@lyonbot/prosemirror-lossless-markdown/helpers`: extensions that turn fenced code and HTML into dedicated node and mark types, and the tag utilities they share. */
export { type CodeBlockNodeOptions, codeBlockNode } from '../helpers/code-block-node.ts'
export { type HtmlBlockNodeOptions, htmlBlockNode } from '../helpers/html-block-node.ts'
export { type HtmlInlineNodeOptions, htmlInlineNode } from '../helpers/html-inline-node.ts'
export { type HtmlInlineMarkOptions, htmlInlineMark } from '../helpers/html-inline-mark.ts'
export { HTML_ELEMENT_SPEC, type HtmlElementSpec } from '../helpers/html-element.ts'
export { htmlTagAttributes, htmlTagName, setTagAttributes } from '../helpers/tag-attributes.ts'
export { type TagMatch, type TagMatcher, isCustomElementName, tagMatcher } from '../helpers/tag-match.ts'
