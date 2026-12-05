<script setup lang="ts">
import 'prosemirror-view/style/prosemirror.css'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import type { SourceMark } from '../demo/highlight'
import type { MiniDemo, MiniView } from '../demo/mini-demo'
import SourcePane from './SourcePane.vue'

const SAMPLE = `Lossless   *Markdown*
=====================

* Markers, __strong__ and _emphasis_ stay as written
* [ ] Tick me: one byte changes
* [x] Entities &amp; escapes \\*survive\\*


| Kept      | As is |
|:----------|------:|
| alignment |   yes |

Reference [links][docs] keep their labels.

Custom elements work too. Questions? Ask <x-mention user="lyonbot" />.

[docs]: https://lyonbot.github.io/prosemirror-lossless-markdown/
`

const editorEl = ref<HTMLElement>()
const pane = ref<InstanceType<typeof SourcePane>>()
const view = shallowRef<MiniView | null>(null)
let demo: MiniDemo | null = null

/** Change highlights plus the ghost of the editor selection; overlapping marks combine their classes. */
const marks = computed<SourceMark[]>(() => {
  const v = view.value
  if (!v) return []
  if (!v.ghost) return v.marks
  const { from, to } = v.ghost
  const ghost: SourceMark[] = [{ from: to, to, class: 'sp-ghost-caret' }]
  if (from < to) ghost.unshift({ from, to, class: 'sp-ghost-range' })
  return [...v.marks, ...ghost]
})

watch(
  () => view.value?.ghost,
  async (next, prev) => {
    if (!next || (prev && prev.from === next.from && prev.to === next.to)) return
    await nextTick()
    pane.value?.reveal(next.to)
  },
)

onMounted(async () => {
  // Loaded on the client only: ProseMirror needs a DOM.
  const { createMiniDemo } = await import('../demo/mini-demo')
  if (!editorEl.value) return
  demo = createMiniDemo(editorEl.value, SAMPLE, (v) => (view.value = v), () => pane.value)
})

onBeforeUnmount(() => demo?.destroy())
</script>

<template>
  <div class="md-demo">
    <div class="md-grid">
      <section class="md-pane">
        <header>
          <span class="md-title">Markdown</span>
          <template v-if="view">
            <span v-if="view.identical" class="md-badge ok">byte-identical</span>
            <span v-else class="md-badge brand">{{ view.edits }} edit{{ view.edits === 1 ? '' : 's' }} · −{{ view.removed }} +{{ view.inserted }}</span>
            <span v-if="view.faithful" class="md-badge ok">faithful</span>
            <span v-else class="md-badge warn" title="Markdown cannot express this document exactly">not faithful</span>
          </template>
          <span v-if="view?.caret" class="md-hint md-push md-caret-pos" :title="view.ghost ? 'Editor caret, mapped to the source' : 'Source caret'">L{{ view.caret.line }}:{{ view.caret.column }}</span>
          <button type="button" class="md-btn" :class="{ 'md-push': !view?.caret }" @click="demo?.setSource(SAMPLE)">Reset</button>
        </header>
        <SourcePane
          ref="pane"
          :text="view?.source ?? SAMPLE"
          :marks="marks"
          @input="(t) => demo?.setSource(t)"
          @focus="demo?.sourceActive()"
          @select="demo?.sourceActive()"
        />
      </section>
      <section class="md-pane">
        <header>
          <span class="md-title">ProseMirror</span>
          <span class="md-hint">type, <kbd>⌘B</kbd>, <kbd>⌘Z</kbd>, tick a box</span>
          <span v-if="view && view.ms > 0" class="md-hint md-push">{{ view.ms.toFixed(1) }} ms</span>
        </header>
        <div ref="editorEl" class="md-editor" />
      </section>
    </div>
  </div>
</template>
