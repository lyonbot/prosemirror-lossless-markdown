<script setup lang="ts">
// "How it works", right under the stage (clip and live demo), so the explanation sits next to the demo.
import HomeFeatures from './HomeFeatures.vue'
</script>

<template>
  <section class="home-how">
    <div class="home-section vp-doc">
      <h2 id="how-it-works" tabindex="-1">How it works <a class="header-anchor" href="#how-it-works" aria-label="Permalink to &quot;How it works&quot;">&#8203;</a></h2>
      <HomeFeatures />
    </div>
  </section>
</template>

<style scoped>
/* Outer padding matches VPHomeContent so the list lines up with the stage and the sections below. */
.home-how {
  padding: 0 24px;
}
@media (min-width: 640px) {
  .home-how {
    padding: 0 48px;
  }
}
@media (min-width: 960px) {
  .home-how {
    padding: 0 64px;
  }
}
.home-how .home-section h2 {
  margin-top: 48px;
}
</style>
