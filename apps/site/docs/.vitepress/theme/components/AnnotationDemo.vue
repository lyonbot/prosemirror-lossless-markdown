<script setup lang="ts">
import 'prosemirror-view/style/prosemirror.css'
import { nextTick, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import type { AnnotationDemo, AnnotationDemoView } from '../demo/annotation-demo'
import { notes } from '../../../../examples/use-cases/samples'
import SourcePane from './SourcePane.vue'

const editorEl = ref<HTMLElement>()
const view = shallowRef<AnnotationDemoView | null>(null)
const drafting = ref(false)
const draft = ref('')
const draftInput = ref<HTMLInputElement>()
const note = ref('')
let demo: AnnotationDemo | null = null

onMounted(async () => {
  const { createAnnotationDemo } = await import('../demo/annotation-demo')
  if (!editorEl.value) return
  demo = createAnnotationDemo(editorEl.value, (v) => (view.value = v))
})
onBeforeUnmount(() => demo?.destroy())

async function startDraft(): Promise<void> {
  drafting.value = true
  draft.value = ''
  await nextTick()
  draftInput.value?.focus()
}

function saveDraft(): void {
  if (demo?.addComment(draft.value.trim() || 'Untitled comment')) drafting.value = false
}

function reload(outside: boolean): void {
  demo?.reload(outside)
  const statuses = Object.values(view.value?.restored ?? {})
  const count = (s: string) => statuses.filter((x) => x === s).length
  note.value = `Restored ${statuses.length} comment${statuses.length === 1 ? '' : 's'}: ${count('exact')} at their offsets, ${count('moved')} re-anchored by quote, ${count('orphaned')} orphaned.`
}

const range = (a: number, b: number) => (a === b ? `${a}` : `${a}–${b}`)
const lc = (p: { line: number; column: number }) => `${p.line}:${p.column}`
</script>

<template>
  <div class="md-demo uc-annotations">
    <div class="md-grid with-aside">
      <section class="md-pane">
        <header>
          <span class="md-title">notes.md</span>
          <span class="md-hint">Markdown, editable</span>
        </header>
        <SourcePane
          :text="view?.source ?? notes"
          :marks="view?.marks"
          label="notes.md source"
          @input="(t) => demo?.setSource(t)"
          @select="(r) => demo?.setSourceSelection(r)"
          @focus="demo?.focused('source')"
        />
      </section>
      <section class="md-pane">
        <header>
          <span class="md-title">ProseMirror</span>
          <span class="md-hint">select text in either pane</span>
          <button type="button" class="md-btn primary md-push" :disabled="!view?.target" :title="view?.target ? `Comment on “${view.target.text}”` : 'Select some text first'" @mousedown.prevent @click="startDraft">
            Add comment
          </button>
        </header>
        <div ref="editorEl" class="md-editor" />
      </section>
      <aside class="md-pane md-aside">
        <header>
          <span class="md-title">Comments</span>
          <span class="md-badge muted">{{ view?.comments.length ?? 0 }}</span>
          <span v-if="view && !view.inSync" class="md-badge warn md-push" title="The last edit had no exact Markdown spelling">not faithful</span>
        </header>
        <div class="uc-cards">
          <form v-if="drafting" class="uc-card uc-draft" @submit.prevent="saveDraft">
            <div class="uc-quote">“{{ view?.target?.text ?? '' }}” <span class="md-hint">from the {{ view?.target?.side }} pane</span></div>
            <input ref="draftInput" v-model="draft" class="uc-input" placeholder="Write a comment…" @keydown.esc="drafting = false" />
            <div class="uc-actions">
              <button type="button" class="md-btn" @click="drafting = false">Cancel</button>
              <button type="submit" class="md-btn primary" :disabled="!view?.target">Comment</button>
            </div>
          </form>
          <article
            v-for="c in view?.comments ?? []"
            :key="c.anchor.id"
            class="uc-card"
            :class="{ 'is-active': view?.selected === c.anchor.id, 'is-orphan': c.anchor.orphaned }"
            @mouseenter="demo?.select(c.anchor.id)"
            @mouseleave="demo?.select(null)"
            @click="!c.anchor.orphaned && demo?.reveal(c.anchor.id)"
          >
            <div class="uc-card-head">
              <p class="uc-comment">{{ c.anchor.data.text }}</p>
              <button type="button" class="uc-x" title="Delete comment" @click.stop="demo?.remove(c.anchor.id)">×</button>
            </div>
            <div v-if="c.anchor.orphaned" class="uc-quote">
              <s>“{{ c.anchor.data.quote }}”</s>
              <span class="md-badge danger">orphaned</span>
              <div class="md-hint">The commented text was deleted. The comment stays, pinned at source {{ c.source.from }}.</div>
            </div>
            <div v-else class="uc-quote">“{{ c.text }}”</div>
            <dl v-if="!c.anchor.orphaned" class="uc-coords">
              <dt>doc</dt>
              <dd>{{ range(c.anchor.from, c.anchor.to) }}</dd>
              <dt>source</dt>
              <dd>{{ range(c.source.from, c.source.to) }} · L{{ lc(c.source.start) }}–{{ lc(c.source.end) }}</dd>
              <dt>bytes</dt>
              <dd>
                <code class="md-code">{{ c.source.text }}</code>
                <span v-if="c.roundTrip" class="uc-ok" title="Mapping the source range back gives the same document range">✓</span>
                <span v-else class="md-badge warn">mismatch</span>
              </dd>
            </dl>
            <div v-if="view?.restored[c.anchor.id] === 'moved'" class="md-hint">Re-anchored by its quote after the outside edit.</div>
          </article>
          <p v-if="view && view.comments.length === 0 && !drafting" class="md-hint uc-empty">No comments. Select text and press <b>Add comment</b>.</p>
        </div>
      </aside>
    </div>
    <details class="md-panel uc-sidecar" open>
      <summary>
        <span class="md-title">notes.md.comments.json</span>
        <span class="md-hint">saved next to the file: offsets into notes.md plus the quoted bytes</span>
        <span class="md-push uc-actions">
          <button type="button" class="md-btn" @click.prevent="reload(false)">Save &amp; reload</button>
          <button type="button" class="md-btn" title="Prepend a line to notes.md without the editor, then reload" @click.prevent="reload(true)">Reload after an outside edit</button>
        </span>
      </summary>
      <p v-if="note" class="uc-note">{{ note }}</p>
      <pre class="uc-json"><code>{{ view?.sidecar ?? '' }}</code></pre>
    </details>
  </div>
</template>

<style scoped>
.uc-cards {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px;
  max-height: 520px;
  overflow: auto;
  flex: 1;
}
.uc-card {
  padding: 10px 12px;
  border: 1px solid var(--vp-c-divider);
  border-left: 3px solid var(--md-anno-line);
  border-radius: 6px;
  background: var(--vp-c-bg);
  font-size: 13px;
  line-height: 1.5;
  cursor: pointer;
  transition: border-color 0.15s, box-shadow 0.15s;
}
.uc-card.is-active {
  border-color: var(--md-anno-line);
  box-shadow: 0 0 0 3px var(--md-anno-bg);
}
.uc-card.is-orphan {
  border-left-color: var(--vp-c-danger-1);
  cursor: default;
}
.uc-draft {
  border-left-color: var(--vp-c-brand-1);
  cursor: default;
}
.uc-card-head {
  display: flex;
  gap: 8px;
  align-items: flex-start;
}
.uc-comment {
  flex: 1;
  margin: 0;
  font-weight: 500;
  color: var(--vp-c-text-1);
}
.uc-x {
  padding: 0 4px;
  border-radius: 4px;
  font-size: 16px;
  line-height: 18px;
  color: var(--vp-c-text-3);
}
.uc-x:hover {
  color: var(--vp-c-danger-1);
  background: var(--vp-c-danger-soft);
}
.uc-quote {
  margin: 4px 0 6px;
  color: var(--vp-c-text-2);
  font-style: italic;
  word-break: break-word;
}
.uc-quote .md-badge {
  margin-left: 6px;
  font-style: normal;
}
.uc-coords {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 2px 10px;
  margin: 0;
  font-size: 12px;
}
.uc-coords dt {
  color: var(--vp-c-text-3);
}
.uc-coords dd {
  margin: 0;
  font-family: var(--vp-font-family-mono);
  color: var(--vp-c-text-2);
  word-break: break-all;
}
.uc-ok {
  margin-left: 4px;
  color: var(--vp-c-green-1);
  font-weight: 700;
}
.uc-input {
  width: 100%;
  margin: 4px 0 8px;
  padding: 5px 8px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 5px;
  background: var(--vp-c-bg-soft);
  color: var(--vp-c-text-1);
  font-size: 13px;
}
.uc-input:focus {
  outline: none;
  border-color: var(--vp-c-brand-1);
}
.uc-actions {
  display: flex;
  gap: 6px;
  justify-content: flex-end;
}
.uc-empty {
  margin: 8px 4px;
}
.uc-sidecar summary {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 8px;
  padding: 7px 12px;
  background: var(--vp-c-bg-alt);
  font-size: 13px;
  cursor: pointer;
}
.uc-sidecar[open] summary {
  border-bottom: 1px solid var(--vp-c-divider);
}
.uc-note {
  margin: 0;
  padding: 8px 12px 0;
  font-size: 13px;
  color: var(--vp-c-green-1);
}
.uc-json {
  margin: 0;
  padding: 10px 14px;
  max-height: 220px;
  overflow: auto;
  font-family: var(--vp-font-family-mono);
  font-size: 12px;
  line-height: 1.5;
  color: var(--vp-c-text-2);
  background: transparent;
}
</style>
