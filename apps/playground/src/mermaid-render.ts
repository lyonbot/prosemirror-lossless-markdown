type Mermaid = typeof import('mermaid').default

let loading: Promise<Mermaid> | null = null
let queue: Promise<unknown> = Promise.resolve()
let counter = 0

function load(): Promise<Mermaid> {
  loading ??= import('mermaid').then(({ default: mermaid }) => {
    const dark = window.matchMedia('(prefers-color-scheme: dark)').matches
    mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: dark ? 'dark' : 'default', suppressErrorRendering: true })
    return mermaid
  })
  return loading
}

/** Result of {@link renderMermaid}: an SVG string, or the parser's message. */
export type MermaidResult = { svg: string } | { error: string }

/** Render a diagram definition to SVG. `mermaid` is imported on first use; renders run one at a time because it shares global state. */
export function renderMermaid(code: string): Promise<MermaidResult> {
  const run = async (): Promise<MermaidResult> => {
    const id = `mermaid-render-${counter++}`
    try {
      const mermaid = await load()
      return { svg: (await mermaid.render(id, code)).svg }
    } catch (error) {
      document.getElementById(id)?.remove()
      document.getElementById(`d${id}`)?.remove()
      return { error: error instanceof Error ? error.message : String(error) }
    }
  }
  const result = queue.then(run, run)
  queue = result
  return result
}
