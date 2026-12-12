/** `prosemirror-lossless-markdown/frontmatter`: front matter (`---` YAML, `+++` TOML, `;;;` JSON, custom fences) as a first-block atom. */
export { type FrontmatterFormat, type FrontmatterOptions, frontmatter, getFrontmatter, jsonFrontmatter, tomlFrontmatter, yamlFrontmatter } from '../frontmatter/index.ts'
