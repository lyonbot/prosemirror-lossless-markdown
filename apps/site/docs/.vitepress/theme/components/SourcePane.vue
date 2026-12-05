<script setup lang="ts">
// An editable Markdown textarea with a highlight layer behind it. The text is
// uncontrolled: `text` updates (from editor edits) are written in place and the
// caret is mapped through the change, so it does not jump while you look.
import { computed, onMounted, ref, watch } from 'vue'
import { diffText, mapOffset } from '@lyonbot/prosemirror-lossless-markdown/source-map'
import { type SourceMark, segmentLines } from '../demo/highlight'

const props = withDefaults(defineProps<{ text: string; marks?: SourceMark[]; lineClasses?: Record<number, string>; label?: string }>(), {
  marks: () => [],
  lineClasses: () => ({}),
  label: 'Markdown source',
})
const emit = defineEmits<{ input: [text: string]; select: [range: { from: number; to: number }]; focus: [] }>()

const area = ref<HTMLTextAreaElement>()
const back = ref<HTMLElement>()
const lines = computed(() => segmentLines(props.text, props.marks))

function syncScroll(): void {
  if (!area.value || !back.value) return
  back.value.scrollTop = area.value.scrollTop
  back.value.scrollLeft = area.value.scrollLeft
}

onMounted(() => {
  if (area.value) area.value.value = props.text
})

watch(
  () => props.text,
  (next) => {
    const el = area.value
    if (!el || el.value === next) return
    const change = diffText(el.value, next)
    const { selectionStart, selectionEnd, scrollTop, scrollLeft } = el
    el.value = next
    el.setSelectionRange(mapOffset(selectionStart, change, -1), mapOffset(selectionEnd, change, -1))
    el.scrollTop = scrollTop
    el.scrollLeft = scrollLeft
    syncScroll()
  },
)

/**
 * Report user selections only. Writing `text` in place moves the selection and the
 * browser fires `select` for that too; it happens while the textarea is unfocused
 * (the user is editing elsewhere) and must not read as the user selecting here.
 */
function reportSelection(): void {
  const el = area.value
  if (el && document.activeElement === el) emit('select', { from: el.selectionStart, to: el.selectionEnd })
}

/** Scroll so that `offset` is in view, about a third from the top. Lines wrap, so the highlight layer's line boxes give the height. */
function reveal(offset: number): void {
  const el = area.value
  if (!el) return
  const line = el.value.slice(0, offset).split('\n').length - 1
  const box = back.value?.querySelectorAll<HTMLElement>('.sp-line')[line]
  const lh = parseFloat(getComputedStyle(el).lineHeight) || 20
  const top = box?.offsetTop ?? line * lh
  if (top < el.scrollTop || top > el.scrollTop + el.clientHeight - 2 * lh) el.scrollTop = Math.max(0, top - el.clientHeight / 3)
  syncScroll()
}

/** Select a source range; with `focus`, the textarea takes focus so the selection shows. */
function select(from: number, to: number, focus = true): void {
  const el = area.value
  if (!el) return
  if (focus) el.focus({ preventScroll: true })
  el.setSelectionRange(from, to)
  reveal(from)
}

const selection = () => ({ from: area.value?.selectionStart ?? 0, to: area.value?.selectionEnd ?? 0 })
/** The textarea's current text; it can run ahead of `text` while the user types. */
const value = () => area.value?.value ?? props.text

defineExpose({ select, reveal, selection, value })
</script>

<template>
  <div class="sp">
    <div ref="back" class="sp-back" aria-hidden="true">
      <div class="sp-lines">
        <div v-for="l in lines" :key="l.line" class="sp-line" :class="lineClasses[l.line]">
          <span v-for="(s, i) in l.segments" :key="i" :class="s.class || undefined">{{ s.text }}</span>&#8203;
        </div>
      </div>
    </div>
    <textarea
      ref="area"
      class="sp-area"
      wrap="soft"
      spellcheck="false"
      autocapitalize="off"
      autocomplete="off"
      :aria-label="label"
      @input="emit('input', ($event.target as HTMLTextAreaElement).value)"
      @scroll="syncScroll"
      @select="reportSelection"
      @keyup="reportSelection"
      @mouseup="reportSelection"
      @focus="emit('focus')"
    />
  </div>
</template>

<style scoped>
.sp {
  position: relative;
  flex: 1;
  display: flex;
  min-height: var(--md-pane-height, 340px);
}
/* The textarea and the highlight layer behind it must wrap identically: same font,
   padding, wrapping rules and a reserved scrollbar gutter on both. */
.sp-back,
.sp-area {
  font-family: var(--vp-font-family-mono);
  font-size: 13px;
  line-height: 1.6;
  tab-size: 4;
  letter-spacing: normal;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  scrollbar-gutter: stable;
}
.sp-back {
  position: absolute;
  inset: 0;
  overflow: hidden;
  pointer-events: none;
  color: transparent;
}
.sp-lines {
  padding: 12px 0 40px;
}
.sp-line {
  padding: 0 14px;
}
.sp-area {
  position: relative;
  flex: 1;
  width: 100%;
  min-height: var(--md-pane-height, 340px);
  max-height: 520px;
  margin: 0;
  padding: 12px 14px;
  border: 0;
  resize: vertical;
  background: transparent;
  color: var(--vp-c-text-1);
  caret-color: var(--vp-c-brand-1);
  overflow-x: hidden;
  overflow-y: auto;
  outline: none;
}
.sp-area::selection {
  background: color-mix(in srgb, var(--vp-c-brand-1) 30%, transparent);
}
</style>
