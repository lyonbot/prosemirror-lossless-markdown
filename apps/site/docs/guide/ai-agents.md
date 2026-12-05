# Use with AI agents

The npm package ships an [Agent Skill](https://agentskills.io): instructions that coding agents (Claude Code, Cursor, Codex, Copilot, Gemini CLI and others) load when a task involves this library. It covers the entry points, the usage rules that keep saves lossless (serialise against a base, bound cache, `markdownConstraints`, `faithful`), editor wiring (list keys, task checkboxes, reloading) and custom nodes. Its code samples are type-checked against the package in CI.

::: tip Get the skill
**[prosemirror-lossless-markdown skill on GitHub →](https://github.com/lyonbot/prosemirror-lossless-markdown/tree/main/packages/prosemirror/skills/prosemirror-lossless-markdown)**

Or let your package manager install it from `node_modules`, below.
:::

## Install it

The skill is inside the package, at `node_modules/prosemirror-lossless-markdown/skills/prosemirror-lossless-markdown/`. Pick one:

- **pnpm ≥ 12.11** links the skills of direct dependencies. After `pnpm add prosemirror-lossless-markdown`, the install lists the package as awaiting approval for `skills`; approve it with `pnpm approve`. pnpm links approved skills into the agent skill directories under the workspace root (`.claude/skills`, `.cursor/skills`, `.agents/skills`, …). Which directories, and how the approval is recorded: [pnpm → Agent Skills](https://pnpm.io/agent-skills).
- **[`skills` CLI](https://github.com/vercel-labs/skills)** (any package manager), from the installed package or straight from GitHub:

  ```sh
  npx skills add ./node_modules/prosemirror-lossless-markdown/skills
  npx skills add https://github.com/lyonbot/prosemirror-lossless-markdown/tree/main/packages/prosemirror/skills/prosemirror-lossless-markdown
  ```

  Add `-a claude-code` (or another agent) to skip the prompt.
- **Manual:** copy the `prosemirror-lossless-markdown/` skill folder into your agent's skills directory, e.g. `.claude/skills/`.

The copy in `node_modules` matches the installed version; the GitHub link tracks `main`.

## What is in it

| File | Contents |
|---|---|
| [`SKILL.md`](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/packages/prosemirror/skills/prosemirror-lossless-markdown/SKILL.md) | Mental model, entry points, core and editor snippets, rules, source positions |
| [`references/editor.md`](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/packages/prosemirror/skills/prosemirror-lossless-markdown/references/editor.md) | List keys, task checkboxes, reloading a file and switching files |
| [`references/custom-nodes.md`](https://github.com/lyonbot/prosemirror-lossless-markdown/blob/main/packages/prosemirror/skills/prosemirror-lossless-markdown/references/custom-nodes.md) | Components, fenced-code nodes, writing a `MarkdownExtension` |

The skill summarises these guides; when they disagree, the guides and the JSDoc in the shipped types are authoritative.
