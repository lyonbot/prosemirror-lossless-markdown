import { JSDOM } from 'jsdom'
const dom = new JSDOM('<div id=e></div>', { pretendToBeVisual: true })
for (const k of ['window', 'document', 'navigator', 'Node', 'HTMLElement', 'getComputedStyle', 'MutationObserver', 'DOMParser', 'Element']) { try { globalThis[k] = dom.window[k] ?? dom.window } catch {} }
globalThis.window = dom.window
const { Editor } = await import('@tiptap/core')
const StarterKit = (await import('@tiptap/starter-kit')).default
const { Markdown } = await import('@tiptap/markdown')
const src = 'Read the [guide][1] &mdash; it takes\nabout five minutes.\n\n1) One\n2) Two\n\n[1]: https://example.com\n'
const ed = new Editor({ element: dom.window.document.getElementById('e'), extensions: [StarterKit, Markdown], content: src, contentType: 'markdown' })
console.log('editor text:', JSON.stringify(ed.state.doc.textContent))
console.log(ed.getMarkdown())
