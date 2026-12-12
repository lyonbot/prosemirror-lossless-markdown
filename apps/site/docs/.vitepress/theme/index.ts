import type { Theme } from 'vitepress'
import DefaultTheme from 'vitepress/theme'
import { h } from 'vue'
import AnnotationDemo from './components/AnnotationDemo.vue'
import HomeFeatures from './components/HomeFeatures.vue'
import HomeHeroLabel from './components/HomeHeroLabel.vue'
import HomePlayground from './components/HomePlayground.vue'
import HomeTeaser from './components/HomeTeaser.vue'
import HomeUnblocks from './components/HomeUnblocks.vue'
import LintDemo from './components/LintDemo.vue'
import MiniDemo from './components/MiniDemo.vue'
import OutlineDemo from './components/OutlineDemo.vue'
import ReviewDemo from './components/ReviewDemo.vue'
import TeaserVideo from './components/TeaserVideo.vue'
import './custom.css'
import './demo/demo.css'

export default {
  extends: DefaultTheme,
  // These slots only exist in the home layout. Order on the page: label above the headline, the teaser clip
  // under the hero, then "What this unblocks" and the live demo; the markdown in docs/index.md follows. The
  // frontmatter `features:` grid is unused; HomeFeatures is placed in docs/index.md instead.
  Layout: () =>
    h(DefaultTheme.Layout, null, {
      'home-hero-info-before': () => h(HomeHeroLabel),
      'home-hero-after': () => h(HomeTeaser),
      'home-features-before': () => [h(HomeUnblocks), h(HomePlayground)],
    }),
  enhanceApp({ app }) {
    app.component('MiniDemo', MiniDemo)
    app.component('AnnotationDemo', AnnotationDemo)
    app.component('LintDemo', LintDemo)
    app.component('OutlineDemo', OutlineDemo)
    app.component('ReviewDemo', ReviewDemo)
    app.component('HomeFeatures', HomeFeatures)
    app.component('TeaserVideo', TeaserVideo)
  },
} satisfies Theme
