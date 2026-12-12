import { defineConfig } from 'vitepress'
import { playgroundDevServer } from './playground-dev'

const repo = 'https://github.com/lyonbot/prosemirror-lossless-markdown'
const base = '/prosemirror-lossless-markdown/'
const site = `https://lyonbot.github.io${base}`

export default defineConfig({
  title: 'prosemirror-lossless-markdown',
  description: 'Edit what you see. Change only what you meant. A WYSIWYG Markdown editor for ProseMirror that changes the file only where you typed.',
  base,
  cleanUrls: true,
  lastUpdated: false,
  head: [
    ['link', { rel: 'icon', type: 'image/svg+xml', href: `${base}logo.svg` }],
    ['meta', { name: 'theme-color', content: '#ffffff' }],
    // Link previews (forums, chat apps, social sites). The image is also the repository's social preview.
    ['meta', { property: 'og:type', content: 'website' }],
    ['meta', { property: 'og:title', content: 'prosemirror-lossless-markdown' }],
    ['meta', { property: 'og:description', content: 'Edit what you see. Change only what you meant.' }],
    ['meta', { property: 'og:image', content: `${site}social-preview.png` }],
    ['meta', { property: 'og:image:width', content: '1280' }],
    ['meta', { property: 'og:image:height', content: '640' }],
    ['meta', { name: 'twitter:card', content: 'summary_large_image' }],
    ['link', { rel: 'preconnect', href: 'https://fonts.googleapis.com' }],
    ['link', { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: '' }],
    ['link', { rel: 'stylesheet', href: 'https://fonts.googleapis.com/css2?family=Geist:wght@300..700&family=Geist+Mono:wght@400..600&display=swap' }],
  ],
  // The playground is a separate Vite app, not a VitePress page: copied into `playground/` at deploy time
  // (.github/workflows/pages.yml) and served there in dev by `playgroundDevServer`. The link checker cannot
  // see it, and the nav link needs `target: '_self'` so the router does a full page load instead of a
  // client-side route to a page that does not exist.
  ignoreDeadLinks: [/^\/playground/],
  themeConfig: {
    logo: '/logo.svg',
    siteTitle: 'lossless-markdown',
    nav: [
      { text: 'Guide', link: '/guide/getting-started', activeMatch: '/guide/' },
      { text: 'Use cases', link: '/use-cases/', activeMatch: '/use-cases/' },
      { text: 'API', link: '/reference/api', activeMatch: '/reference/' },
      { text: 'Playground', link: '/playground/', target: '_self' },
    ],
    sidebar: [
      {
        text: 'Introduction',
        items: [
          { text: 'Getting started', link: '/guide/getting-started' },
          { text: 'Core concepts', link: '/guide/concepts' },
        ],
      },
      {
        text: 'Using it',
        items: [
          { text: 'Editor integration', link: '/guide/editor' },
          { text: 'GitHub Flavored Markdown', link: '/guide/gfm' },
          { text: 'Front matter', link: '/guide/frontmatter' },
          { text: 'Source positions', link: '/guide/source-positions' },
          { text: 'Recipes', link: '/guide/recipes' },
          { text: 'Use with AI agents', link: '/guide/ai-agents' },
        ],
      },
      {
        text: 'Use cases',
        items: [
          { text: 'Overview', link: '/use-cases/' },
          { text: 'Comments and annotations', link: '/use-cases/annotations' },
          { text: 'Lint diagnostics', link: '/use-cases/lint' },
          { text: 'Outline', link: '/use-cases/outline' },
          { text: 'Change review', link: '/use-cases/review' },
        ],
      },
      {
        text: 'Extending',
        items: [
          { text: 'Custom nodes', link: '/guide/custom-nodes' },
          { text: 'Node views', link: '/guide/node-views' },
          { text: 'Writing an extension', link: '/guide/extensions' },
        ],
      },
      {
        text: 'Reference',
        items: [{ text: 'API overview', link: '/reference/api' }],
      },
    ],
    socialLinks: [{ icon: 'github', link: repo }],
    search: { provider: 'local' },
    outline: { level: [2, 3] },
    editLink: { pattern: `${repo}/edit/main/apps/site/docs/:path`, text: 'Edit this page on GitHub' },
    footer: { message: 'Released under the MIT License.', copyright: 'Copyright © 2026 lyonbot' },
  },
  vite: {
    // Workspace packages are consumed as TypeScript source; bundle them for SSR too.
    ssr: { noExternal: ['prosemirror-lossless-markdown', '@lyonbot/markdown-cst'] },
    plugins: [playgroundDevServer(base)],
  },
})
