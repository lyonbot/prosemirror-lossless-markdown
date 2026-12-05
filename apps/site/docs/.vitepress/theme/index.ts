import type { Theme } from 'vitepress'
import DefaultTheme from 'vitepress/theme'
import AnnotationDemo from './components/AnnotationDemo.vue'
import LintDemo from './components/LintDemo.vue'
import MiniDemo from './components/MiniDemo.vue'
import OutlineDemo from './components/OutlineDemo.vue'
import ReviewDemo from './components/ReviewDemo.vue'
import './custom.css'
import './demo/demo.css'

export default {
  extends: DefaultTheme,
  enhanceApp({ app }) {
    app.component('MiniDemo', MiniDemo)
    app.component('AnnotationDemo', AnnotationDemo)
    app.component('LintDemo', LintDemo)
    app.component('OutlineDemo', OutlineDemo)
    app.component('ReviewDemo', ReviewDemo)
  },
} satisfies Theme
