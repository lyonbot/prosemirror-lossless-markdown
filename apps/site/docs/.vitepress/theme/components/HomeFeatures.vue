<script setup lang="ts">
// The home page's "How it works" list, shown right under the stage by HomeHowItWorks.
import HomeGrid, { type GridItem } from './HomeGrid.vue'

const features: GridItem[] = [
  {
    icon: '✂️',
    title: 'Patches, not reprints',
    html: 'It keeps your original text and changes it where the document changed. <code>toMarkdown</code> reports the exact edits.',
    link: '/guide/concepts#patch-don-t-print',
  },
  {
    icon: '🎯',
    title: 'Unedited files save back unchanged',
    html: 'Byte-identical, including setext headings, <code>*</code> or <code>_</code>, entities, escapes, blank lines and reference links.',
    link: '/guide/getting-started',
  },
  {
    icon: '✅',
    title: 'Every save is checked',
    html: 'The result is parsed again. What Markdown cannot express is reported as <code>faithful: false</code>, never silently changed.',
    link: '/guide/concepts#verification-and-escalation',
  },
  {
    icon: '📍',
    title: 'Positions map both ways',
    html: 'Any editor position to a source offset, line and column, and back, so tools built on the source keep working.',
    link: '/guide/source-positions',
  },
  {
    icon: '🧩',
    title: 'Custom nodes in one line',
    html: 'Declare custom elements like <code>&lt;x-badge tone="red"&gt;</code> in one call and get real nodes and marks.',
    link: '/guide/custom-nodes',
  },
  {
    icon: '🐙',
    title: 'GFM included',
    html: 'Tables, task lists, strikethrough, autolinks and footnotes. Ticking a checkbox changes one character.',
    link: '/guide/gfm',
  },
]
</script>

<template>
  <HomeGrid :items="features" />
</template>
