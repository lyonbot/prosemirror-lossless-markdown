<script setup lang="ts">
// The home page's "Try it" demo, rendered in the layout slot between the hero and the feature list.
import MiniDemo from './MiniDemo.vue'
</script>

<template>
  <section class="home-playground">
    <div class="home-section vp-doc">
      <h2 id="try-it" tabindex="-1">Try it <a class="header-anchor" href="#try-it" aria-label="Permalink to &quot;Try it&quot;">&#8203;</a></h2>
      <ClientOnly>
        <MiniDemo />
      </ClientOnly>
    </div>
  </section>
</template>
