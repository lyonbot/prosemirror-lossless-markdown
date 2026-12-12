<script setup lang="ts">
// The home page clip, drawn on a canvas at the screen's own resolution (see scenes.ts). HomeStage loads this
// component on its own, after the page, and shows a still frame until the first frame here is drawn.
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { createClip, FONTS_TO_LOAD, H, LOOP, W, type Clip } from './scenes'

const props = defineProps<{ active: boolean }>()
const emit = defineEmits<{ ready: []; playing: [on: boolean]; try: [] }>()

const canvas = ref<HTMLCanvasElement>()
const playing = ref(true)

let clip: Clip | undefined
let ctx: CanvasRenderingContext2D | null = null
let raf = 0
let visible = false
/** Clip time in seconds; advanced by frame deltas so pausing and resuming carries on where it stopped. */
let time = 0.35
let last = 0
let ro: ResizeObserver | undefined
let io: IntersectionObserver | undefined

function size() {
  const el = canvas.value
  if (!el) return
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const w = Math.max(1, Math.round(el.clientWidth * dpr))
  const h = Math.round((w * H) / W)
  if (el.width !== w || el.height !== h) {
    el.width = w
    el.height = h
    draw()
  }
}

function draw() {
  if (!ctx || !clip || !canvas.value) return
  const k = canvas.value.width / W
  ctx.setTransform(k, 0, 0, k, 0, 0)
  clip.draw(ctx, time)
}

function frame(now: number) {
  raf = 0
  if (last) time = (time + Math.min(0.1, (now - last) / 1000)) % LOOP
  last = now
  draw()
  schedule()
}

function schedule() {
  if (!raf && playing.value && visible && props.active && clip) raf = requestAnimationFrame(frame)
}

function stop() {
  if (raf) cancelAnimationFrame(raf)
  raf = 0
  last = 0
}

function toggle() {
  playing.value = !playing.value
  if (playing.value) schedule()
  else stop()
}

watch(playing, (on) => emit('playing', on))

watch(() => props.active, (on) => (on ? schedule() : stop()))

onMounted(async () => {
  const el = canvas.value!
  ctx = el.getContext('2d')
  // Without motion, show the moment both results are on screen and let the visitor start it.
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    playing.value = false
    time = 7.5
    emit('playing', false)
  }
  try {
    await Promise.all(FONTS_TO_LOAD.map((f) => document.fonts.load(f)))
  } catch {
    // draw with whatever fonts are there
  }
  clip = createClip()
  ro = new ResizeObserver(size)
  ro.observe(el)
  io = new IntersectionObserver(([e]) => {
    visible = e.isIntersecting
    if (visible) schedule()
    else stop()
  })
  io.observe(el)
  size()
  draw()
  emit('ready')
})

onBeforeUnmount(() => {
  stop()
  ro?.disconnect()
  io?.disconnect()
})
</script>

<template>
  <!-- A click anywhere on the clip pauses or plays it; the small button does the same for the keyboard. -->
  <div class="hero-clip" :class="{ paused: !playing }" @click="toggle">
    <canvas
      ref="canvas"
      role="img"
      aria-label="Two edits in a rich editor. Fixing one line of a release checklist: a typical WYSIWYG editor saves 34 changed lines, prosemirror-lossless-markdown saves 1. Ticking one box in a migration plan: the typical editor saves 35 changed lines and the AI agent asks what you did; prosemirror-lossless-markdown saves 1."
    />
    <div v-if="!playing" class="paused-overlay">
      <span class="big-play" aria-hidden="true">
        <svg viewBox="0 0 16 16"><path d="M4 2.5v11a.5.5 0 0 0 .77.42l8.5-5.5a.5.5 0 0 0 0-.84l-8.5-5.5A.5.5 0 0 0 4 2.5z" /></svg>
      </span>
      <button type="button" class="try" @click.stop="emit('try')">Try it yourself →</button>
    </div>
    <button type="button" class="play" :aria-label="playing ? 'Pause the clip' : 'Play the clip'" @click.stop="toggle">
      <svg v-if="playing" viewBox="0 0 16 16" aria-hidden="true"><rect x="3" y="2" width="3.5" height="12" rx="1" /><rect x="9.5" y="2" width="3.5" height="12" rx="1" /></svg>
      <svg v-else viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2.5v11a.5.5 0 0 0 .77.42l8.5-5.5a.5.5 0 0 0 0-.84l-8.5-5.5A.5.5 0 0 0 4 2.5z" /></svg>
    </button>
  </div>
</template>

<style scoped>
.hero-clip {
  position: absolute;
  inset: 0;
  cursor: pointer;
}
/* Paused: a large play icon in the middle, with the way into the live demo right under it. */
.paused-overlay {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 16px;
  background: rgba(17, 18, 20, 0.28);
}
.big-play {
  display: grid;
  place-items: center;
  width: 72px;
  height: 72px;
  border-radius: 50%;
  background: rgba(17, 18, 20, 0.78);
  color: #fff;
  backdrop-filter: blur(4px);
}
.big-play svg {
  width: 28px;
  height: 28px;
  margin-left: 4px;
  fill: currentColor;
}
.try {
  padding: 10px 18px;
  border-radius: 8px;
  background: var(--vp-button-brand-bg);
  color: var(--vp-button-brand-text);
  font-size: 15px;
  font-weight: 600;
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.25);
  transition: background-color 0.2s;
}
.try:hover {
  background: var(--vp-button-brand-hover-bg);
}
.try:focus-visible {
  outline: 2px solid #fff;
  outline-offset: 2px;
}
@media (max-width: 480px) {
  .big-play {
    width: 52px;
    height: 52px;
  }
  .big-play svg {
    width: 20px;
    height: 20px;
  }
  .try {
    padding: 7px 14px;
    font-size: 14px;
  }
}
canvas {
  display: block;
  width: 100%;
  height: 100%;
}
.play {
  position: absolute;
  bottom: 12px;
  left: 12px;
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  border-radius: 50%;
  background: rgba(17, 18, 20, 0.7);
  color: #fff;
  opacity: 0.75;
  transition: opacity 0.2s, background-color 0.2s;
}
.play:hover,
.play:focus-visible {
  opacity: 1;
  background: rgba(17, 18, 20, 0.9);
}
.play:focus-visible {
  outline: 2px solid var(--vp-c-brand-1);
  outline-offset: 2px;
}
.play svg {
  width: 14px;
  height: 14px;
  fill: currentColor;
}
</style>
