<script setup lang="ts">
// A teaser clip from `public/media/`: muted autoplay loop with a poster, controls so a visitor can turn the sound on.
import { withBase } from 'vitepress'

const props = defineProps<{
  /** File name stem under `public/media/`, e.g. `teaser-fix-one-line` (needs `.mp4` and `.jpg`). */
  name: string
  /** Describes what the clip shows, for screen readers. */
  label: string
  /** Load and play only when asked (for the smaller clips further down the page). */
  lazy?: boolean
}>()

const src = withBase(`/media/${props.name}.mp4`)
const poster = withBase(`/media/${props.name}.jpg`)
</script>

<template>
  <figure class="teaser-video">
    <video
      :src="src"
      :poster="poster"
      :aria-label="label"
      :autoplay="!lazy"
      :preload="lazy ? 'none' : 'auto'"
      muted
      loop
      playsinline
      controls
    />
    <figcaption v-if="$slots.default"><slot /></figcaption>
  </figure>
</template>

<style scoped>
.teaser-video {
  margin: 0;
}
video {
  display: block;
  width: 100%;
  aspect-ratio: 16 / 9;
  border-radius: 10px;
  background: #15171b;
  box-shadow: var(--vp-shadow-4);
}
figcaption {
  margin-top: 10px;
  color: var(--vp-c-text-2);
  font-size: 14px;
  line-height: 1.5;
}
</style>
