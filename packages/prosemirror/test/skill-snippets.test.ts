/**
 * Type-checks every ```ts / ```typescript block of the shipped agent skill
 * (`skills/**\/*.md`) against this package, imported by its public name
 * (`prosemirror-lossless-markdown/...`) exactly as a user would.
 *
 * Each block becomes one module in a temporary project whose `node_modules`
 * links this package and its installed dependencies, then `tsc` runs over it
 * with the repository's base compiler options. Blocks must be self-contained.
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, expect, test } from 'vitest'

const pkgDir = fileURLToPath(new URL('..', import.meta.url))
const repoDir = join(pkgDir, '..', '..')
const skillsDir = join(pkgDir, 'skills')

interface Snippet {
  /** Markdown file, relative to the package. */
  file: string
  /** 1-based line of the opening fence. */
  line: number
  code: string
}

function markdownFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name)
    if (e.isDirectory()) return markdownFiles(path)
    return e.name.endsWith('.md') ? [path] : []
  })
}

function extractSnippets(path: string): Snippet[] {
  const lines = readFileSync(path, 'utf8').split('\n')
  const out: Snippet[] = []
  for (let i = 0; i < lines.length; i++) {
    if (!/^```(ts|typescript)\s*$/.test(lines[i]!)) continue
    const start = i
    const body: string[] = []
    for (i++; i < lines.length && !/^```\s*$/.test(lines[i]!); i++) body.push(lines[i]!)
    out.push({ file: relative(pkgDir, path), line: start + 1, code: body.join('\n') })
  }
  return out
}

const snippets = markdownFiles(skillsDir).flatMap(extractSnippets)
const work = mkdtempSync(join(tmpdir(), 'skill-snippets-'))
afterAll(() => rmSync(work, { recursive: true, force: true }))

test('the skill has TypeScript snippets', () => {
  expect(snippets.length).toBeGreaterThan(0)
})

test('skill snippets type-check against the package', () => {
  const modules = join(work, 'node_modules')
  mkdirSync(modules)
  symlinkSync(pkgDir, join(modules, 'prosemirror-lossless-markdown'), 'dir')
  for (const name of readdirSync(join(pkgDir, 'node_modules'))) {
    if (!name.startsWith('.')) symlinkSync(join(pkgDir, 'node_modules', name), join(modules, name), 'dir')
  }
  writeFileSync(join(work, 'package.json'), JSON.stringify({ type: 'module' }))
  writeFileSync(
    join(work, 'tsconfig.json'),
    JSON.stringify({
      extends: join(repoDir, 'tsconfig.base.json'),
      compilerOptions: { noEmit: true, composite: false, declaration: false, declarationMap: false, sourceMap: false, moduleDetection: 'force', types: [] },
      include: ['*.ts'],
    }),
  )
  for (const s of snippets) {
    const name = `${s.file.replace(/[^a-zA-Z0-9]+/g, '_')}_L${s.line}.ts`
    writeFileSync(join(work, name), s.code + '\n')
  }

  let output = ''
  try {
    execFileSync(join(repoDir, 'node_modules', '.bin', 'tsc'), ['-p', join(work, 'tsconfig.json'), '--pretty', 'false'], { cwd: work, encoding: 'utf8', stdio: 'pipe' })
  } catch (e) {
    const err = e as { stdout?: string; stderr?: string; message: string }
    output = `${err.stdout ?? ''}${err.stderr ?? ''}` || err.message
  }
  // File names encode `<markdown file>_L<fence line>`.
  expect(output).toBe('')
})
