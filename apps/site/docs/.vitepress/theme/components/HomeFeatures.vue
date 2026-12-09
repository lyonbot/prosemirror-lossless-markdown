<script setup lang="ts">
// The home page's compact feature list, rendered in the layout slot after the "Try it" demo.
import { withBase } from 'vitepress'

interface Feature {
  icon: string
  title: string
  /** Trusted inline HTML, so the sentence can contain `<code>`. */
  html: string
  link: string
}

const features: Feature[] = [
  {
    icon: '🎯',
    title: 'Byte-identical round trip',
    html: 'Save without edits and get the same bytes back, odd spacing, escapes and reference links included.',
    link: '/guide/getting-started',
  },
  {
    icon: '✂️',
    title: 'Patches, not reprints',
    html: 'Only what changed is rewritten, and <code>toMarkdown</code> reports the exact edits.',
    link: '/guide/concepts',
  },
  {
    icon: '✅',
    title: 'Verified output',
    html: 'Every result is parsed again; a region that does not round-trip is reprinted coarser or flagged.',
    link: '/guide/concepts#verification-and-escalation',
  },
  {
    icon: '📍',
    title: 'Source positions',
    html: 'Map any document position to a source offset, line and column, and back.',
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
    html: 'Tables, task lists, strikethrough, autolinks and footnotes. Ticking a checkbox changes one byte.',
    link: '/guide/gfm',
  },
]
</script>

<template>
  <section class="home-features">
    <div class="home-section vp-doc">
      <h2 id="features" tabindex="-1">Features <a class="header-anchor" href="#features" aria-label="Permalink to &quot;Features&quot;">&#8203;</a></h2>
      <ul class="list">
        <li v-for="f in features" :key="f.title">
          <a class="item" :href="withBase(f.link)">
            <span class="icon" aria-hidden="true">{{ f.icon }}</span>
            <span class="body">
              <strong class="title">{{ f.title }}</strong>
              <span class="text" v-html="f.html" />
            </span>
          </a>
        </li>
      </ul>
    </div>
  </section>
</template>

<style scoped>
/* Outer padding matches .home-playground so both share the same left edge. */
.home-features {
  padding: 0 24px;
}
@media (min-width: 640px) {
  .home-features {
    padding: 0 48px;
  }
}
@media (min-width: 960px) {
  .home-features {
    padding: 0 64px;
  }
}

.home-features .home-section h2 {
  margin-top: 0;
}

.list {
  display: grid;
  grid-template-columns: 1fr;
  gap: 2px 16px;
  margin: 12px -12px 0;
  padding: 0;
  list-style: none;
}
@media (min-width: 640px) {
  .list {
    grid-template-columns: repeat(2, 1fr);
  }
}
@media (min-width: 960px) {
  .list {
    grid-template-columns: repeat(3, 1fr);
  }
}
.list li {
  margin: 0;
}
.list li + li {
  margin-top: 0;
}

.item {
  display: flex;
  gap: 12px;
  height: 100%;
  padding: 10px 12px;
  border-radius: 6px;
  color: var(--vp-c-text-2);
  font-weight: 400;
  text-decoration: none;
  transition: background-color 0.2s;
}
.item:hover {
  background: var(--vp-c-default-soft);
  color: var(--vp-c-text-2);
}
.icon {
  flex: none;
  width: 24px;
  font-size: 18px;
  line-height: 24px;
  text-align: center;
}
.body {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.title {
  color: var(--vp-c-text-1);
  font-size: 15px;
  font-weight: 600;
  line-height: 24px;
  transition: color 0.2s;
}
.item:hover .title {
  color: var(--vp-c-brand-1);
}
.text {
  font-size: 14px;
  line-height: 1.5;
}
.text :deep(code) {
  white-space: nowrap;
}
</style>
