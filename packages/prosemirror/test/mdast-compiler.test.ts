import { allSamples } from '@lyonbot/markdown-corpus'
import { tokenize } from '@lyonbot/markdown-cst'
import { fromMarkdown } from 'mdast-util-from-markdown'
import { describe, expect, it } from 'vitest'
import { commonmark } from '../src/commonmark.ts'
import { resolveConfig } from '../src/config.ts'
import { customElements } from '../src/entries/components.ts'
import { gfm } from '../src/entries/gfm.ts'
import { compiler } from '../src/vendor/mdast-compiler.ts'

// The vendored compiler fed the CST's event list must build exactly the tree
// `mdast-util-from-markdown` builds from the source on its own.
const configs = [
  { name: 'commonmark', config: resolveConfig([commonmark]) },
  { name: 'gfm', config: resolveConfig([commonmark, gfm()]) },
  { name: 'gfm + customElements', config: resolveConfig([commonmark, gfm(), customElements()]) },
]

describe.each(configs)('vendored mdast compiler ($name)', ({ config }) => {
  it.each(allSamples)('matches fromMarkdown: $name', ({ markdown }) => {
    const shared = compiler({ mdastExtensions: config.mdast })(tokenize(markdown, { extensions: config.micromark }))
    expect(shared).toEqual(fromMarkdown(markdown, { extensions: config.micromark, mdastExtensions: config.mdast }))
  })
})
