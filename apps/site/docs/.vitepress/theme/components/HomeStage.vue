<script setup lang="ts">
// The home page's opening stage, right under the hero: the looping clip (editing a line, then ticking a box)
// and the live demo share one frame, so a visitor can go from watching to trying it with one click.
// The clip is drawn on a canvas by an async component in its own chunk, so it never holds up the page; a light
// still of its first frame shows until it has drawn.
import { defineAsyncComponent, ref } from 'vue'
import { withBase } from 'vitepress'
import MiniDemo from './MiniDemo.vue'

const HeroClip = defineAsyncComponent(() => import('./hero-clip/HeroClip.vue'))

type Mode = 'video' | 'demo'

const mode = ref<Mode>('video')
/** The demo mounts on first use and then stays mounted, so switching back and forth keeps the edits. */
const demoMounted = ref(false)
const clipReady = ref(false)
// The corner button shows while the clip plays; when paused, the clip shows its own button under the play icon.
const clipPlaying = ref(true)

const still = withBase('/media/teaser-hero.webp')
const playground = withBase('/playground/')

function show(next: Mode) {
  mode.value = next
  if (next === 'demo') demoMounted.value = true
}
</script>

<template>
  <section id="see-it" class="home-stage">
    <div class="home-section">
      <div class="stage" :class="`is-${mode}`">
        <div class="tabs" role="tablist" aria-label="Watch the clip or try the live demo">
          <button type="button" role="tab" :aria-selected="mode === 'video'" @click="show('video')">Watch</button>
          <button type="button" role="tab" :aria-selected="mode === 'demo'" @click="show('demo')">Try it live</button>
        </div>

        <div v-show="mode === 'video'" class="frame">
          <img v-show="!clipReady" class="still" :src="still" alt="" width="1280" height="720" />
          <ClientOnly>
            <HeroClip :active="mode === 'video'" @ready="clipReady = true" @playing="(on) => (clipPlaying = on)" @try="show('demo')" />
          </ClientOnly>
          <button v-show="clipPlaying" type="button" class="cta" @click="show('demo')">Try it yourself →</button>
        </div>

        <div v-if="demoMounted" v-show="mode === 'demo'" class="demo">
          <ClientOnly>
            <MiniDemo />
          </ClientOnly>
          <p class="demo-foot">
            Edit on either side; the Markdown changes only where you typed.
            <a :href="playground" target="_self">Open the full playground →</a>
          </p>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
/* Side padding matches VPHomeContent so the stage lines up with the sections below.
   The negative top margin pulls the switch about one line closer to the hero. */
.home-stage {
  margin-top: -16px;
  padding: 0 24px;
}
@media (min-width: 640px) {
  .home-stage {
    padding: 0 48px;
  }
}
@media (min-width: 960px) {
  .home-stage {
    margin-top: -8px;
    padding: 0 64px;
  }
}

/* The two tabs get a line of their own above the frame. */
.tabs {
  display: flex;
  gap: 4px;
  width: fit-content;
  margin: 0 auto 14px;
  padding: 4px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 999px;
  background: var(--vp-c-bg);
  box-shadow: var(--vp-shadow-2);
}
.tabs button {
  padding: 8px 18px;
  border-radius: 999px;
  color: var(--vp-c-text-2);
  font-size: 14px;
  font-weight: 500;
  transition: background-color 0.2s, color 0.2s;
}
.tabs button:hover {
  color: var(--vp-c-text-1);
}
.tabs button[aria-selected='true'] {
  background: var(--vp-button-brand-bg);
  color: var(--vp-button-brand-text);
}
.tabs button:focus-visible,
.cta:focus-visible {
  outline: 2px solid var(--vp-c-brand-1);
  outline-offset: 2px;
}

.frame {
  position: relative;
  overflow: hidden;
  border-radius: 10px;
  background: #f1ede4;
  box-shadow: var(--vp-shadow-4);
}
.frame {
  aspect-ratio: 16 / 9;
}
.still {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

/* Over the clip, away from the play button at the bottom left. */
.cta {
  position: absolute;
  z-index: 1;
  top: 16px;
  right: 16px;
  padding: 8px 14px;
  border-radius: 6px;
  background: rgba(17, 18, 20, 0.78);
  color: #fff;
  font-size: 14px;
  font-weight: 500;
  backdrop-filter: blur(4px);
  transition: background-color 0.2s;
}
.cta:hover {
  background: rgba(17, 18, 20, 0.92);
}

/* No outer card: the two panes sit straight on the page. */
.demo :deep(.md-pane) {
  background: var(--vp-c-bg);
}
.demo-foot {
  margin: 12px 2px 0;
  color: var(--vp-c-text-2);
  font-size: 14px;
}
.demo-foot a {
  margin-left: 6px;
  color: var(--vp-c-text-1);
  font-weight: 500;
}


@media (prefers-reduced-motion: reduce) {
  .tabs button,
  .cta {
    transition: none;
  }
}
</style>
