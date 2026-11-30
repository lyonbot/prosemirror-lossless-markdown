import { gfmStrikethroughFromMarkdown } from 'mdast-util-gfm-strikethrough'
import { gfmStrikethrough as syntax } from 'micromark-extension-gfm-strikethrough'
import type { Mark } from 'prosemirror-model'
import type { MarkdownExtension } from '../extension.ts'
import { delimitedMark } from '../inline.ts'

const isSpace = (ch: string) => ch === '' || /\s/u.test(ch)

/** GFM strikethrough: a `strikethrough` mark; hint `marker` is `~` or `~~` (default). */
export function gfmStrikethrough(): MarkdownExtension {
  const delimiter = (mark: Mark) => (mark.attrs.marker === '~' ? '~' : '~~')
  return {
    name: 'gfmStrikethrough',
    marks: {
      strikethrough: {
        attrs: { marker: { default: '~~' } },
        styleAttrs: ['marker'],
        parseDOM: [{ tag: 's' }, { tag: 'del' }, { tag: 'strike' }, { style: 'text-decoration=line-through' }],
        toDOM: () => ['s', 0],
      },
    },
    micromark: [syntax()],
    mdast: [gfmStrikethroughFromMarkdown()],
    inlines: { delete: delimitedMark('strikethrough', 'strikethrough', (open) => ({ marker: open })) },
    printers: { marks: { strikethrough: { open: delimiter, close: delimiter } } },
    textEscapes: [
      // A tilde run opens or closes unless whitespace (or a line edge) is on both sides.
      (text, { before, after, strict }) => {
        const out: number[] = []
        for (let i = 0; i < text.length; i++) {
          if (text[i] !== '~') continue
          if (strict || !(isSpace(i > 0 ? text[i - 1]! : before) && isSpace(i + 1 < text.length ? text[i + 1]! : after))) out.push(i)
        }
        return out
      },
    ],
  }
}
