<script setup lang="ts">
import 'prosemirror-view/style/prosemirror.css'
import { onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import type { MiniView } from '../demo/mini-demo'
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

[docs]: https://lyonbot.github.io/prosemirror-lossless-markdown/
`

const editorEl = ref<HTMLElement>()
const view = shallowRef<MiniView | null>(null)
let demo: { setSource(text: string): void; destroy(): void } | null = null

onMounted(async () => {
  // Loaded on the client only: ProseMirror needs a DOM.
  const { createMiniDemo } = await import('../demo/mini-demo')
  if (!editorEl.value) return
  demo = createMiniDemo(editorEl.value, SAMPLE, (v) => (view.value = v))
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
          <button type="button" class="md-btn md-push" @click="demo?.setSource(SAMPLE)">Reset</button>
        </header>
        <SourcePane :text="view?.source ?? SAMPLE" :marks="view?.marks" @input="(t) => demo?.setSource(t)" />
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
