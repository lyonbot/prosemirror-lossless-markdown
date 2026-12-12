<script setup lang="ts">
// "What this unblocks": who gets something new from a rich editor that changes only what was edited.
import { withBase } from 'vitepress'

interface Item {
  icon: string
  title: string
  text: string
  link: string
}

const items: Item[] = [
  {
    icon: '📚',
    title: 'Docs-as-code teams',
    text: "People who don't write code edit the docs in your repo, and the pull request still shows only what they changed.",
    link: '/guide/editor',
  },
  {
    icon: '📝',
    title: 'CMS and blogs that store Markdown',
    text: 'Posts stay hand-written Markdown, however many people open and save them.',
    link: '/guide/recipes#store-documents-as-json',
  },
  {
    icon: '🗂️',
    title: 'Wikis in git',
    text: 'Tables and task lists in a visual editor, a history you can read, and fewer merge conflicts.',
    link: '/guide/gfm',
  },
  {
    icon: '🤖',
    title: 'People and AI agents on one file',
    text: "You tick a box in the editor, and the agent's line numbers still point to the right place.",
    link: '/#agents',
  },
  {
    icon: '🗒️',
    title: 'Git-backed and local-first notes',
    text: 'Opening a note never rewrites it, so sync and history only see real changes.',
    link: '/guide/recipes#keep-a-markdown-file-and-a-wysiwyg-editor-in-sync',
  },
  {
    icon: '💬',
    title: 'Review tools',
    text: 'Comments, lint and suggestions stay pinned to the right text while people edit.',
    link: '/use-cases/',
  },
]
</script>

<template>
  <section class="home-unblocks">
    <div class="home-section vp-doc">
      <h2 id="what-this-unblocks" tabindex="-1">What this unblocks <a class="header-anchor" href="#what-this-unblocks" aria-label="Permalink to &quot;What this unblocks&quot;">&#8203;</a></h2>
      <p class="lead">Your users get a rich editor. Your Markdown changes only where they typed, so everything built on the file keeps working.</p>
      <div class="use-case-cards">
        <a v-for="item in items" :key="item.title" class="use-case-card" :href="withBase(item.link)">
          <strong><span aria-hidden="true">{{ item.icon }}</span> {{ item.title }}</strong>
          <span>{{ item.text }}</span>
        </a>
      </div>
    </div>
  </section>
</template>

<style scoped>
.home-unblocks {
  padding: 0 24px 48px;
}
@media (min-width: 640px) {
  .home-unblocks {
    padding: 0 48px 56px;
  }
}
@media (min-width: 960px) {
  .home-unblocks {
    padding: 0 64px 64px;
  }
}
.home-unblocks .home-section h2 {
  margin-top: 56px;
}
.use-case-cards {
  grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
}
</style>
