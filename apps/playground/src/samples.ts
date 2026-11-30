const raw = import.meta.glob('../../../packages/corpus/fixtures/*.md', { query: '?raw', import: 'default', eager: true }) as Record<string, string>

/** A named sample document. */
export interface Sample {
  name: string
  text: string
}

const fixtures: Sample[] = Object.entries(raw)
  .map(([path, text]) => ({ name: path.slice(path.lastIndexOf('/') + 1), text }))
  .sort((a, b) => a.name.localeCompare(b.name))

const containers = fixtures.find((s) => s.name === 'containers.md')

/** Fixtures from `packages/corpus/fixtures`, plus a CRLF variant of `containers.md`. */
export const samples: Sample[] = [...fixtures, ...(containers ? [{ name: 'containers.md (CRLF)', text: containers.text.replace(/\r?\n/g, '\r\n') }] : [])]

export const defaultSampleName = 'style-zoo.md'
