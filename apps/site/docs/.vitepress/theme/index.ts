import type { Theme } from 'vitepress'
import DefaultTheme from 'vitepress/theme'
import { h } from 'vue'
import AnnotationDemo from './components/AnnotationDemo.vue'
import HomeHeroLabel from './components/HomeHeroLabel.vue'
import HomeHowItWorks from './components/HomeHowItWorks.vue'
import HomeStage from './components/HomeStage.vue'
import HomeUnblocks from './components/HomeUnblocks.vue'
import LintDemo from './components/LintDemo.vue'
import MiniDemo from './components/MiniDemo.vue'
import OutlineDemo from './components/OutlineDemo.vue'
import ReviewDemo from './components/ReviewDemo.vue'
import './custom.css'
import './demo/demo.css'

export default {
  extends: DefaultTheme,
  // These slots only exist in the home layout. Order on the page: label above the headline, the stage under
  // the hero (teaser clip and live demo in one frame), "How it works", then "What this unblocks";
  // docs/index.md follows. The frontmatter `features:` grid is unused; HomeHowItWorks replaces it.
  Layout: () =>
    h(DefaultTheme.Layout, null, {
      'home-hero-info-before': () => h(HomeHeroLabel),
      'home-hero-after': () => h(HomeStage),
      'home-features-before': () => [h(HomeHowItWorks), h(HomeUnblocks)],
    }),
  enhanceApp({ app }) {
    app.component('MiniDemo', MiniDemo)
    app.component('AnnotationDemo', AnnotationDemo)
    app.component('LintDemo', LintDemo)
    app.component('OutlineDemo', OutlineDemo)
    app.component('ReviewDemo', ReviewDemo)
  },
} satisfies Theme
