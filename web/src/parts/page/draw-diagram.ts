// Bundled alone. The sandbox cannot load modules or reach the window's document.
import mermaid from 'mermaid'

mermaid.initialize({ startOnLoad: false, securityLevel: 'strict' })
let last = 0
window.addEventListener('message', ({ data, ports }: MessageEvent<unknown>) => {
  const reply = ports[0]
  if (!reply || typeof data !== 'string') return
  void mermaid.render(`d${String(++last)}`, data).then(
    ({ svg }) => { reply.postMessage({ svg }) },
    (error: unknown) => { reply.postMessage({ problem: error instanceof Error ? error.message : String(error) }) },
  )
})
