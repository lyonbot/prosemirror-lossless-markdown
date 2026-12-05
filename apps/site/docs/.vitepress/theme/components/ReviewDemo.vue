<script setup lang="ts">
import 'prosemirror-view/style/prosemirror.css'
import { onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import type { ReviewDemo, ReviewDemoView } from '../demo/review-demo'
import { reviewSample } from '../../../../examples/use-cases/samples'
import SourcePane from './SourcePane.vue'

const editorEl = ref<HTMLElement>()
const pane = ref<InstanceType<typeof SourcePane>>()
const view = shallowRef<ReviewDemoView | null>(null)
let demo: ReviewDemo | null = null

onMounted(async () => {
  const { createReviewDemo } = await import('../demo/review-demo')
  if (!editorEl.value) return
  demo = createReviewDemo(editorEl.value, (v) => (view.value = v))
})
onBeforeUnmount(() => demo?.destroy())

/** Show whitespace so a changed space or newline is visible. */
const visible = (s: string) => s.replace(/\n/g, '↵').replace(/ /g, '·')
</script>

<template>
  <div class="md-demo">
    <div class="md-grid">
      <section class="md-pane">
        <header>
          <span class="md-title">Markdown</span>
          <span class="md-hint">changes since load are marked</span>
        </header>
        <SourcePane ref="pane" :text="view?.source ?? reviewSample" :marks="view?.marks" :line-classes="view?.lineClasses" @input="(t) => demo?.setSource(t)" />
      </section>
      <section class="md-pane">
        <header>
          <span class="md-title">ProseMirror</span>
          <span class="md-hint">edit anything, then review below</span>
        </header>
        <div ref="editorEl" class="md-editor" />
      </section>
    </div>
    <section class="md-panel">
      <header>
        <span class="md-title">Changes since load</span>
        <span class="md-badge" :class="view?.changes.length ? 'brand' : 'ok'">{{ view?.changes.length ?? 0 }}</span>
        <span v-if="view && !view.exact" class="md-badge warn" title="toMarkdown would write different bytes than the source pane holds, so one text diff is shown">text diff</span>
        <span class="md-push uc-actions">
          <button type="button" class="md-btn" :disabled="!view?.changes.length" @click="demo?.revertAll()">Revert all</button>
          <button type="button" class="md-btn primary" :disabled="!view?.changes.length" @click="demo?.acceptAll()">Accept all</button>
        </span>
      </header>
      <ul class="md-rows">
        <li v-for="(c, i) in view?.changes ?? []" :key="`${c.from}-${c.to}-${i}`" @click="pane?.reveal(c.at)">
          <span class="md-loc">L{{ c.line }}</span>
          <span class="uc-diff">
            <del v-if="c.removed" class="md-code">{{ visible(c.removed) }}</del>
            <ins v-if="c.inserted" class="md-code">{{ visible(c.inserted) }}</ins>
          </span>
          <span class="md-loc">source {{ c.from }}–{{ c.to }}</span>
          <button type="button" class="md-btn" @click.stop="demo?.revert(i)">Revert</button>
        </li>
        <li v-if="view && view.changes.length === 0" class="md-empty">Nothing changed. The file would be saved byte for byte.</li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.uc-diff {
  display: flex;
  flex: 1;
  flex-wrap: wrap;
  gap: 6px;
  min-width: 0;
}
.uc-diff del {
  color: var(--vp-c-danger-1);
  background: var(--vp-c-danger-soft);
}
.uc-diff ins {
  text-decoration: none;
  color: var(--vp-c-green-1);
  background: var(--vp-c-green-soft);
}
.uc-actions {
  display: flex;
  gap: 6px;
}
</style>
