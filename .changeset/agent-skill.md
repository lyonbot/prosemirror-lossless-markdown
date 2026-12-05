---
"prosemirror-lossless-markdown": minor
---

Ship an [Agent Skill](https://agentskills.io) in the package (`skills/prosemirror-lossless-markdown/`), so AI coding agents learn the entry points and usage rules (always serialise against a base, bound cache, `markdownConstraints`, `faithful`, custom nodes). pnpm ≥ 12.11 links it after `pnpm approve`; other setups can use `npx skills add ./node_modules/prosemirror-lossless-markdown/skills`.
