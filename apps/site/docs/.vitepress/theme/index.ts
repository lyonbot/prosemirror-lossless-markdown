import type { Theme } from 'vitepress'
import DefaultTheme from 'vitepress/theme'
import { h } from 'vue'
import AnnotationDemo from './components/AnnotationDemo.vue'
import HomeFeatures from './components/HomeFeatures.vue'
import HomePlayground from './components/HomePlayground.vue'
import LintDemo from './components/LintDemo.vue'
import MiniDemo from './components/MiniDemo.vue'
import OutlineDemo from './components/OutlineDemo.vue'
import ReviewDemo from './components/ReviewDemo.vue'
import './custom.css'
import './demo/demo.css'

export default {
  extends: DefaultTheme,
  // The `home-features-*` slots only exist in the home layout, so the demo and feature list show on the
  // home page alone. The frontmatter `features:` grid is unused; HomeFeatures replaces it.
  Layout: () =>
    h(DefaultTheme.Layout, null, {
      'home-features-before': () => h(HomePlayground),
      'home-features-after': () => h(HomeFeatures),
    }),
  enhanceApp({ app }) {
    app.component('MiniDemo', MiniDemo)
    app.component('AnnotationDemo', AnnotationDemo)
    app.component('LintDemo', LintDemo)
    app.component('OutlineDemo', OutlineDemo)
    app.component('ReviewDemo', ReviewDemo)
  },
} satisfies Theme
