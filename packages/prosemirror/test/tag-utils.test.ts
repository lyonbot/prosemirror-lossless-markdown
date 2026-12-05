import { describe, expect, it } from 'vitest'
import { htmlTagAttributes, isCustomElementName, setTagAttributes, tagMatcher } from '../src/entries/helpers.ts'
import { tagTemplate } from '../src/helpers/tag-match.ts'

describe('tagMatcher', () => {
  const m = (sel: Parameters<typeof tagMatcher>[0], open: string) => {
    const tag = /^<([A-Za-z][A-Za-z0-9-]*)/.exec(open)![1]!.toLowerCase()
    return tagMatcher(sel)(tag, htmlTagAttributes(open))
  }

  it('matches tag names case-insensitively', () => {
    expect(m('x-badge', '<x-badge tone="red">')).toBe(true)
    expect(m('X-Badge', '<x-BADGE>')).toBe(true)
    expect(m('x-badge', '<x-badges>')).toBe(false)
    expect(m('*', '<b>')).toBe(true)
  })

  it('classes are whole words of the class attribute', () => {
    expect(m('span.badge', '<span class="x badge">')).toBe(true)
    expect(m('span.badge', '<span class="badges">')).toBe(false)
    expect(m('span.badge', '<span>')).toBe(false)
    expect(m('span.a.b', '<span class="b a">')).toBe(true)
    expect(m('.badge', '<em class="badge">')).toBe(true)
  })

  it('attribute presence and exact values; names case-insensitive, values exact', () => {
    expect(m('span[data-kind]', '<span data-kind>')).toBe(true)
    expect(m('span[data-kind]', '<span>')).toBe(false)
    expect(m('span[data-kind=badge]', '<span DATA-KIND="badge">')).toBe(true)
    expect(m('span[data-kind=badge]', '<span data-kind="Badge">')).toBe(false)
    expect(m('[data-kind="a b"]', "<i data-kind='a b'>")).toBe(true)
    expect(m("x-a[title='x]y']", '<x-a title="x]y">')).toBe(true)
    expect(m('x-a[v="&"]', '<x-a v="&amp;">')).toBe(true)
  })

  it('lists and comma alternatives', () => {
    expect(m(['x-a', 'x-b'], '<x-b>')).toBe(true)
    expect(m('x-a, span.k', '<span class="k">')).toBe(true)
    expect(m('x-a, span.k', '<span>')).toBe(false)
  })

  it('predicates pass through', () => {
    expect(m((tag, attrs) => tag === 'abbr' && 'title' in attrs, '<abbr title="t">')).toBe(true)
  })

  it('rejects selectors outside the subset', () => {
    for (const bad of ['', 'span > b', 'span b', 'a:hover', '#id', '[x', '.', 'span[]']) expect(() => tagMatcher(bad), bad).toThrow(SyntaxError)
  })

  it('templates satisfy their selector', () => {
    expect(tagTemplate('span.badge.k[data-kind=a]', 'x').open).toBe('<span class="badge k" data-kind="a">')
    expect(tagTemplate('[data-x]', 'span').open).toBe('<span data-x>')
    expect(tagTemplate('x-a', 'span')).toEqual({ tag: 'x-a', open: '<x-a>' })
    expect(tagTemplate(() => true, 'div').open).toBe('<div>')
    const open = tagTemplate('span[data-kind=badge].b', 'x').open
    expect(m('span[data-kind=badge].b', open)).toBe(true)
  })

  it('custom-element names contain a hyphen', () => {
    expect(isCustomElementName('x-badge')).toBe(true)
    expect(isCustomElementName('span')).toBe(false)
  })
})

describe('setTagAttributes', () => {
  it('changes only the value, keeping the quote style', () => {
    expect(setTagAttributes('<x-a tone="green" id=1>', { tone: 'red' })).toBe('<x-a tone="red" id=1>')
    expect(setTagAttributes("<x-a tone='green'>", { tone: 'red' })).toBe("<x-a tone='red'>")
    expect(setTagAttributes('<x-a id=1 b>', { id: '22' })).toBe('<x-a id=22 b>')
    expect(setTagAttributes('<X-A TONE = "g">', { tone: 'r' })).toBe('<X-A TONE = "r">')
  })

  it('touches only the opening tag of a whole element', () => {
    expect(setTagAttributes('<x-m id="1">tone="1"</x-m>', { id: '2' })).toBe('<x-m id="2">tone="1"</x-m>')
    expect(setTagAttributes('<x-card title="a">\nbody\n</x-card>', { title: 'b' })).toBe('<x-card title="b">\nbody\n</x-card>')
  })

  it('adds after the last attribute and removes with the leading space', () => {
    expect(setTagAttributes('<x-a id="1" />', { tone: 'red' })).toBe('<x-a id="1" tone="red" />')
    expect(setTagAttributes('<x-a>', { tone: 'red' })).toBe('<x-a tone="red">')
    expect(setTagAttributes('<x-a id="1" tone="red">', { tone: null })).toBe('<x-a id="1">')
    expect(setTagAttributes('<x-a b>', { b: 'v' })).toBe('<x-a b="v">')
    expect(setTagAttributes('<x-a b>', { b: '' })).toBe('<x-a b>')
  })

  it('encodes values so they read back exactly', () => {
    for (const v of ['say "hi"', "it's", `both " and '`, 'a & b', 'a&amp;b', 'line\nbreak', '', '<>']) {
      for (const open of ['<x-a v="x">', "<x-a v='x'>", '<x-a v=x>', '<x-a v>', '<x-a>']) {
        const out = setTagAttributes(open, { v })
        expect(htmlTagAttributes(out).v, `${open} ${JSON.stringify(v)}`).toBe(v)
        expect(out).not.toMatch(/\n/)
      }
    }
    expect(setTagAttributes('<x-a v="x">', { v: 'say "hi"' })).toBe(`<x-a v='say "hi"'>`)
  })

  it('no change returns the input; non-tags are left alone; bad names throw', () => {
    expect(setTagAttributes('<x-a v="&amp;">', { v: '&' })).toBe('<x-a v="&amp;">')
    expect(setTagAttributes('<x-a>', { v: undefined })).toBe('<x-a>')
    expect(setTagAttributes('text', { v: '1' })).toBe('text')
    expect(() => setTagAttributes('<x-a>', { 'a b': '1' })).toThrow(SyntaxError)
  })
})
