# Launch materials

This is an orphan branch. It shares no history with `main` and only stores
launch assets for prosemirror-lossless-markdown: teaser videos, GIFs, a README
draft, a homepage draft, showcase examples and the research behind the numbers.

## Teasers

| File | What it shows |
| --- | --- |
| `teasers/04-manga-panels.*` | One-word edit, then save. A typical editor rewrites 34 lines; lossless changes 1. |
| `teasers/05-chinese-bold.*` | Chinese version for V2EX and Juejin. Bold text with full-width brackets gets escaped by other serializers. |
| `teasers/06-agent-ticks-a-box.*` | An agent asks the user to tick a box. After save, the agent's file has 35 changed lines and a broken link; lossless changes 1. |

Each teaser comes as `.mp4` (1920x1080, 30 fps, with sound), `.gif` (1200 px),
`-900.gif` (900 px) and `-still.png`. `teasers/music-bed.m4a` is the shared
music on its own.

### Rebuilding

The numbers in the teasers come from real serializer output, stored in
`teasers/data-*.json` (made by `export-02.mjs`, `export-06.mjs` and
`tick-06.mjs` from the sample docs `release.md`, `release-zh.md`,
`deploy.md` and `migration-plan.md`).

- Frames: `python3 render-04.py data-02.json out04` (Pillow), likewise
  `render-05.py data-05.json` and `render-06.py data-06.json`.
- Sound: `python3 sound.py 04 f04.wav --music cine` (numpy, all synthesized,
  no samples).
- Encode: ffmpeg, libx264 crf 19, AAC 192k, `loudnorm=I=-14:TP=-1.5:LRA=11`.

## Other folders

- `README.draft.md`: proposed README for `main`.
- `before-after.*`: the first before/after diff demo (`demo-source/` builds it).
- `homepage-draft/`: static draft of a new docs homepage.
- `showcase/`: four integration examples (docs-as-code, CMS save endpoint,
  wiki with front matter, React editor).
- `research/`: scripts and results for the reformatting measurements across
  19 real READMEs.
