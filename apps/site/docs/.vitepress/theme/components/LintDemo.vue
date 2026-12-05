<script setup lang="ts">
import 'prosemirror-view/style/prosemirror.css'
import { onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import type { LintDemo, LintDemoView } from '../demo/lint-demo'
import { lintSample } from '../../../../examples/use-cases/samples'
import SourcePane from './SourcePane.vue'

const editorEl = ref<HTMLElement>()
const pane = ref<InstanceType<typeof SourcePane>>()
const view = shallowRef<LintDemoView | null>(null)
let demo: LintDemo | null = null

onMounted(async () => {
  const { createLintDemo } = await import('../demo/lint-demo')
  if (!editorEl.value) return
  demo = createLintDemo(editorEl.value, (v) => (view.value = v))
})
onBeforeUnmount(() => demo?.destroy())

function show(i: number): void {
  const p = view.value?.problems[i]
  if (!p) return
  pane.value?.reveal(p.from)
  demo?.reveal(i)
}
</script>

<template>
  <div class="md-demo">
    <div class="md-grid">
      <section class="md-pane">
        <header>
          <span class="md-title">Markdown</span>
          <span class="md-hint">rules run on this text</span>
        </header>
        <SourcePane ref="pane" :text="view?.source ?? lintSample" :marks="view?.marks" @input="(t) => demo?.setSource(t)" />
      </section>
      <section class="md-pane">
        <header>
          <span class="md-title">ProseMirror</span>
          <span class="md-hint">hover an underline; type “the the”</span>
        </header>
        <div ref="editorEl" class="md-editor" />
      </section>
    </div>
    <section class="md-panel">
      <header>
        <span class="md-title">Problems</span>
        <span class="md-badge" :class="view?.problems.length ? 'warn' : 'ok'">{{ view?.problems.length ?? 0 }}</span>
        <span v-if="view?.lastFix" class="md-hint md-push">
          {{ view.lastFix.label }} → <code class="md-code">{{ JSON.stringify(view.lastFix.edits) }}</code>
          {{ view.lastFix.via === 'doc' ? 'from toMarkdown' : 'source edit, re-parsed' }}
        </span>
      </header>
      <ul class="md-rows">
        <li v-for="(p, i) in view?.problems ?? []" :key="`${p.rule}-${p.from}`" @click="show(i)">
          <span class="uc-sev" :class="p.severity" :title="p.severity" />
          <span class="uc-msg">{{ p.message }}</span>
          <span class="md-badge muted">{{ p.rule }}</span>
          <span class="md-loc">L{{ p.start.line }}:{{ p.start.column }}</span>
          <button v-if="p.fix" type="button" class="md-btn" :title="p.fix.via === 'doc' ? 'Applied as an editor transaction' : 'Applied to the Markdown text'" @click.stop="demo?.fix(i)">
            {{ p.fix.label }}
          </button>
        </li>
        <li v-if="view && view.problems.length === 0" class="md-empty">No problems.</li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.uc-sev {
  flex: none;
  width: 8px;
  height: 8px;
  border-radius: 50%;
}
.uc-sev.warning {
  background: var(--vp-c-warning-1);
}
.uc-sev.info {
  background: var(--vp-c-tip-1);
}
.uc-msg {
  flex: 1;
  min-width: 0;
  color: var(--vp-c-text-1);
}
</style>
