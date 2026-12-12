<script setup lang="ts">
// The home page's opening stage, right under the hero: the looping teaser (editing a line, then ticking a box)
// and the live demo share one frame, so a visitor can go from watching to trying it with one click.
import { nextTick, ref } from 'vue'
import { withBase } from 'vitepress'
import MiniDemo from './MiniDemo.vue'

type Mode = 'video' | 'demo'

const mode = ref<Mode>('video')
/** The demo mounts on first use and then stays mounted, so switching back and forth keeps the edits. */
const demoMounted = ref(false)
const video = ref<HTMLVideoElement>()

const src = withBase('/media/teaser-hero.mp4')
const poster = withBase('/media/teaser-hero.jpg')
const playground = withBase('/playground/')

async function show(next: Mode) {
  mode.value = next
  if (next === 'demo') {
    demoMounted.value = true
    video.value?.pause()
  } else {
    await nextTick()
    void video.value?.play().catch(() => {})
  }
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
          <video
            ref="video"
            :src="src"
            :poster="poster"
            aria-label="Two edits in a rich editor. Fixing one line of a release checklist: a typical WYSIWYG editor saves 34 changed lines, prosemirror-lossless-markdown saves 1. Ticking one box in a migration plan: the typical editor saves 35 changed lines and the AI agent asks what you did; prosemirror-lossless-markdown saves 1."
            autoplay
            muted
            loop
            playsinline
            controls
            preload="auto"
          />
          <button type="button" class="cta" @click="show('demo')">Try it yourself →</button>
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
      <p class="caption">
        Fix one line, or tick one box for your AI agent. A typical WYSIWYG editor rewrites more than 30 lines of
        the file when it saves; this one changes the line you edited.
      </p>
    </div>
  </section>
</template>

<style scoped>
/* Outer padding matches VPHomeContent so the stage lines up with the sections below. */
.home-stage {
  padding: 8px 24px 0;
}
@media (min-width: 640px) {
  .home-stage {
    padding: 8px 48px 0;
  }
}
@media (min-width: 960px) {
  .home-stage {
    padding: 16px 64px 0;
  }
}

.stage {
  position: relative;
  padding-top: 22px;
}

/* The two tabs sit on the stage's top edge, overlapping the frame. */
.tabs {
  position: absolute;
  top: 0;
  left: 50%;
  z-index: 2;
  display: flex;
  gap: 4px;
  padding: 4px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 999px;
  background: var(--vp-c-bg);
  box-shadow: var(--vp-shadow-3);
  transform: translateX(-50%);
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
  background: #15171b;
  box-shadow: var(--vp-shadow-4);
}
video {
  display: block;
  width: 100%;
  aspect-ratio: 16 / 9;
}

/* Over the clip, away from the native controls at the bottom. */
.cta {
  position: absolute;
  top: 44px;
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

.demo {
  padding: 28px 16px 16px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 10px;
  background: var(--vp-c-bg-soft);
  box-shadow: var(--vp-shadow-4);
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

.caption {
  margin-top: 12px;
  color: var(--vp-c-text-2);
  font-size: 14px;
  line-height: 1.5;
}

@media (prefers-reduced-motion: reduce) {
  .tabs button,
  .cta {
    transition: none;
  }
}
</style>
