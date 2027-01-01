// Bundled alone. The sandbox cannot load modules or reach the window's document.
import mermaid from 'mermaid'

mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', suppressErrorRendering: true })
let last = 0
let queue = Promise.resolve()
window.addEventListener('message', ({ data, ports }: MessageEvent<unknown>) => {
  const reply = ports[0]
  if (!reply || typeof data !== 'string') return
  queue = queue.then(() => mermaid.render(`d${String(++last)}`, data)).then(
    ({ svg }) => { reply.postMessage({ svg }) },
    (error: unknown) => { reply.postMessage({ problem: error instanceof Error ? error.message : String(error) }) },
  )
})
