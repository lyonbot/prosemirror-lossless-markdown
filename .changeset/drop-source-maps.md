---
"@lyonbot/markdown-cst": patch
"prosemirror-lossless-markdown": patch
---

Stop shipping `.js.map` / `.d.ts.map` files; they pointed at `src/` files that are not part of the package.
