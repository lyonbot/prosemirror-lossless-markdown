import { readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

interface SpecExample {
  markdown: string
  html: string
  section: string
  number: number
}

// commonmark-spec is CommonJS and ships no type declarations.
const spec = createRequire(import.meta.url)('commonmark-spec') as { tests: SpecExample[] }

export interface Sample {
  /** Stable identifier used in test names. */
  name: string
  markdown: string
}

/** Every example of the CommonMark spec, with the spec's visible tab glyph turned back into a real tab. */
export const commonmarkExamples: Sample[] = spec.tests.map((t) => ({
  name: `commonmark #${t.number} (${t.section})`,
  markdown: t.markdown.replaceAll('→', '\t'),
}))

const fixturesDir = fileURLToPath(new URL('../fixtures/', import.meta.url))

/** Hand-written documents exercising formatting choices that normalising serialisers destroy. */
export const fixtures: Sample[] = readdirSync(fixturesDir)
  .filter((f) => f.endsWith('.md'))
  .sort()
  .map((f) => ({ name: `fixture ${f}`, markdown: readFileSync(fixturesDir + f, 'utf8') }))

/** Fixtures re-encoded with CRLF line endings. */
export const crlfFixtures: Sample[] = fixtures.map((s) => ({
  name: `${s.name} (CRLF)`,
  markdown: s.markdown.replaceAll('\n', '\r\n'),
}))

export const allSamples: Sample[] = [...commonmarkExamples, ...fixtures, ...crlfFixtures]
