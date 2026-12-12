<script setup lang="ts">
// The home page's opening clip, right under the hero.
import TeaserVideo from './TeaserVideo.vue'
</script>

<template>
  <section id="see-it" class="home-teaser">
    <div class="home-section">
      <TeaserVideo
        name="teaser-fix-one-line"
        label="Fixing one line of a release checklist in a rich editor. A typical WYSIWYG editor saves it as 34 changed lines; prosemirror-lossless-markdown saves it as 1."
      >
        You fix one line in a rich editor. A typical WYSIWYG editor rewrites 34 lines of the file when it saves;
        this one changes the line you fixed.
      </TeaserVideo>
    </div>
  </section>
</template>

<style scoped>
/* Outer padding matches VPHomeContent so the clip lines up with the sections below. */
.home-teaser {
  padding: 8px 24px 0;
}
@media (min-width: 640px) {
  .home-teaser {
    padding: 8px 48px 0;
  }
}
@media (min-width: 960px) {
  .home-teaser {
    padding: 16px 64px 0;
  }
}
.home-section {
  max-width: 960px;
}
</style>
