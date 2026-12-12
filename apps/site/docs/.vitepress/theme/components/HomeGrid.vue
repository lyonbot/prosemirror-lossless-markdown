<script setup lang="ts">
// The borderless icon grid shared by the home page's "How it works" and "What this unblocks" sections.
import { withBase } from 'vitepress'

export interface GridItem {
  icon: string
  title: string
  /** Trusted inline HTML, so the sentence can contain `<code>`. */
  html: string
  link: string
}

defineProps<{ items: GridItem[] }>()
</script>

<template>
  <ul class="list">
    <li v-for="f in items" :key="f.title">
      <a class="item" :href="withBase(f.link)">
        <span class="icon" aria-hidden="true">{{ f.icon }}</span>
        <span class="body">
          <strong class="title">{{ f.title }}</strong>
          <span class="text" v-html="f.html" />
        </span>
      </a>
    </li>
  </ul>
</template>

<style scoped>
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
