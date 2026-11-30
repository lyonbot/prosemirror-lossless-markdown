import showcase from './samples/showcase.md?raw'

const raw = import.meta.glob('../../../packages/corpus/fixtures/*.md', { query: '?raw', import: 'default', eager: true }) as Record<string, string>

/** A named sample document. */
export interface Sample {
  name: string
  text: string
}

const fixtures: Sample[] = Object.entries(raw)
  .map(([path, text]) => ({ name: path.slice(path.lastIndexOf('/') + 1), text }))
  .sort((a, b) => a.name.localeCompare(b.name))

const byName = (name: string) => fixtures.find((s) => s.name === name)?.text
const containers = byName('containers.md')
const zoo = byName('style-zoo.md')

/** Characters the generated `large.md` sample grows to. */
const LARGE_CHARS = 100_000

/** `text` repeated, separated by blank lines, until it reaches `chars`. */
function repeatTo(text: string, chars: number): string {
  const unit = `${text.replace(/\s+$/, '')}\n\n`
  return unit.repeat(Math.ceil(chars / unit.length))
}

/** Every other line ending of `text` turned into a lone `\r`, to exercise mixed terminators. */
function mixEndings(text: string): string {
  let n = 0
  return text.replace(/\r?\n/g, () => ['\n', '\r', '\r\n'][n++ % 3]!)
}

/**
 * `showcase.md` (playground-local), fixtures from `packages/corpus/fixtures`, plus generated variants: `containers.md` with CRLF and
 * with a mix of `\n` / `\r` / `\r\n`, and `style-zoo.md` repeated to about 100k characters.
 */
export const samples: Sample[] = [
  { name: 'showcase.md', text: showcase },
  ...fixtures,
  ...(containers
    ? [
        { name: 'containers.md (CRLF)', text: containers.replace(/\r?\n/g, '\r\n') },
        { name: 'containers.md (mixed EOL)', text: mixEndings(containers) },
      ]
    : []),
  ...(zoo ? [{ name: 'large.md (~100k)', text: repeatTo(zoo, LARGE_CHARS) }] : []),
]

export const defaultSampleName = 'showcase.md'
