import { allSamples } from '@lyonbot/markdown-corpus'
import { gfm } from 'micromark-extension-gfm'
import { describe, expect, it } from 'vitest'
import { fromEvents, parse, tokenize } from '../src/index.ts'

const configs = [
  { name: 'commonmark', options: {} },
  { name: 'gfm', options: { extensions: [gfm()] } },
]

describe.each(configs)('tokenize + fromEvents ($name)', ({ options }) => {
  it.each(allSamples)('equals parse and leaves the events untouched: $name', ({ markdown }) => {
    const events = tokenize(markdown, options)
    const before = events.map(([kind, token]) => [kind, token.type, token.start.offset, token.end.offset])
    expect(fromEvents(markdown, events)).toEqual(parse(markdown, options))
    expect(events.map(([kind, token]) => [kind, token.type, token.start.offset, token.end.offset])).toEqual(before)
  })
})
