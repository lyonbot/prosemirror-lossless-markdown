import { createRequire } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Plugin } from 'vitepress'

/** The subset of the playground's Vite (a different major than VitePress's) that this plugin uses. */
interface PlaygroundVite {
  createServer(config: Record<string, unknown>): Promise<{
    middlewares: (req: IncomingMessage, res: ServerResponse, next: (err?: unknown) => void) => void
    close(): Promise<void>
  }>
}

/**
 * Dev-only: serves `apps/playground` at `<base>playground/` from the VitePress dev server, mirroring
 * the deployed layout (.github/workflows/pages.yml copies the playground build there).
 *
 * The playground runs as a second Vite server in middleware mode, created with the playground's own
 * Vite and `vite.config.ts` so its plugins, dependencies and optimizer behave as in `pnpm --filter
 * @lyonbot/playground dev`. Its HMR WebSocket shares the VitePress HTTP server; both Vite servers only
 * accept upgrades whose path equals their own base, so the two sockets do not collide.
 */
export function playgroundDevServer(siteBase: string): Plugin {
  const root = fileURLToPath(new URL('../../../playground/', import.meta.url))
  const prefix = `${siteBase}playground/`
  const bare = prefix.slice(0, -1)

  return {
    name: 'site:playground-dev-server',
    apply: 'serve',
    async configureServer(server) {
      const vitePath = createRequire(`${root}package.json`).resolve('vite')
      const vite = (await import(pathToFileURL(vitePath).href)) as PlaygroundVite
      const playground = await vite.createServer({
        root,
        configFile: `${root}vite.config.ts`,
        base: prefix,
        appType: 'spa',
        // Separate optimizer cache so a standalone playground dev server can run at the same time.
        cacheDir: `${root}node_modules/.vite-site`,
        clearScreen: false,
        server: { middlewareMode: true, ws: { server: server.httpServer } },
      })
      server.httpServer?.once('close', () => void playground.close())

      // Registered directly (not via a returned post hook) so it runs before VitePress's middlewares.
      server.middlewares.use((req, res, next) => {
        const url = req.url ?? ''
        const path = url.split('?', 1)[0] ?? ''
        if (path === bare) {
          res.statusCode = 301
          res.setHeader('Location', prefix + url.slice(bare.length))
          res.end()
          return
        }
        if (path.startsWith(prefix)) playground.middlewares(req, res, next)
        else next()
      })
    },
  }
}
