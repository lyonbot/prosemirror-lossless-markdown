<script setup lang="ts">
import 'prosemirror-view/style/prosemirror.css'
import { onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import type { OutlineDemoView } from '../demo/outline-demo'
import { outlineSample } from '../../../../examples/use-cases/samples'
import SourcePane from './SourcePane.vue'

const editorEl = ref<HTMLElement>()
const pane = ref<InstanceType<typeof SourcePane>>()
const view = shallowRef<OutlineDemoView | null>(null)
const open = ref(true)
let demo: { setSource(text: string): void; jump(index: number): void; destroy(): void } | null = null

onMounted(async () => {
  const { createOutlineDemo } = await import('../demo/outline-demo')
  if (!editorEl.value) return
  demo = createOutlineDemo(editorEl.value, (v) => (view.value = v))
})
onBeforeUnmount(() => demo?.destroy())

function jump(i: number): void {
  const h = view.value?.headings[i]
  if (!h) return
  demo?.jump(i)
  pane.value?.reveal(h.from)
}
</script>

<template>
  <div class="md-demo">
    <div class="md-grid">
      <section class="md-pane">
        <header>
          <span class="md-title">Markdown</span>
          <span class="md-hint">the current section's heading is highlighted</span>
        </header>
        <SourcePane ref="pane" :text="view?.source ?? outlineSample" :line-classes="view?.lineClasses" @input="(t) => demo?.setSource(t)" />
      </section>
      <section class="md-pane uc-outline-pane" :class="{ 'is-open': open }">
        <header>
          <span class="md-title">ProseMirror</span>
          <span class="md-hint">add a heading, or click one in the outline</span>
        </header>
        <nav class="uc-outline" aria-label="Document outline">
          <button type="button" class="uc-outline-toggle" :aria-expanded="open" @click="open = !open">
            <span>Outline</span>
            <span class="md-badge muted">{{ view?.headings.length ?? 0 }}</span>
            <span class="uc-chevron" aria-hidden="true">{{ open ? '▾' : '▸' }}</span>
          </button>
          <ol v-if="open" class="uc-outline-list">
            <li v-for="(h, i) in view?.headings ?? []" :key="`${h.from}-${h.text}`">
              <button type="button" :class="{ 'is-active': view?.active === i }" :style="{ paddingLeft: `${8 + (h.level - 1) * 12}px` }" @click="jump(i)">
                <span class="uc-h">H{{ h.level }}</span>
                <span class="uc-text">{{ h.text || '(empty)' }}</span>
                <span class="md-loc">L{{ h.line }}{{ h.endLine > h.line ? `–${h.endLine}` : '' }}</span>
              </button>
            </li>
            <li v-if="view && view.headings.length === 0" class="md-hint uc-none">No headings</li>
          </ol>
        </nav>
        <div ref="editorEl" class="md-editor" />
      </section>
    </div>
  </div>
</template>

<style scoped>
.uc-outline {
  position: absolute;
  top: 50px;
  right: 10px;
  z-index: 2;
  width: 210px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 10px;
  background: color-mix(in srgb, var(--vp-c-bg-elv) 92%, transparent);
  backdrop-filter: blur(6px);
  box-shadow: var(--vp-shadow-3);
  font-size: 12px;
  overflow: hidden;
}
.uc-outline-pane {
  container-type: inline-size;
}
/* Wide pane: the outline floats beside the text. Narrow pane: it sits above the editor. */
@container (min-width: 500px) {
  .uc-outline-pane.is-open :deep(.ProseMirror) {
    padding-right: 232px;
  }
}
@container (max-width: 499px) {
  .uc-outline {
    position: static;
    width: auto;
    margin: 8px 8px 0;
    box-shadow: none;
  }
}
.uc-outline-toggle {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  padding: 6px 10px;
  font-weight: 600;
  color: var(--vp-c-text-1);
}
.uc-chevron {
  margin-left: auto;
  color: var(--vp-c-text-3);
}
.uc-outline-list {
  margin: 0;
  padding: 2px 0 6px;
  list-style: none;
  border-top: 1px solid var(--vp-c-divider);
  max-height: 260px;
  overflow: auto;
}
.uc-outline-list li {
  margin: 0;
}
.uc-outline-list button {
  display: flex;
  align-items: baseline;
  gap: 6px;
  width: 100%;
  padding: 3px 10px 3px 8px;
  text-align: left;
  color: var(--vp-c-text-2);
  border-left: 2px solid transparent;
}
.uc-outline-list button:hover {
  color: var(--vp-c-text-1);
  background: var(--vp-c-default-soft);
}
.uc-outline-list button.is-active {
  color: var(--vp-c-brand-1);
  border-left-color: var(--vp-c-brand-1);
  background: var(--vp-c-brand-soft);
}
.uc-h {
  flex: none;
  font-family: var(--vp-font-family-mono);
  font-size: 10px;
  color: var(--vp-c-text-3);
}
.uc-text {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.uc-none {
  padding: 4px 10px;
}
</style>
