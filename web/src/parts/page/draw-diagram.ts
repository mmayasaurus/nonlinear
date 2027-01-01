// Bundled alone. The sandbox cannot load modules or reach the window's document.
import mermaid from 'mermaid'

mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', suppressErrorRendering: true })
let last = 0
let queue = Promise.resolve()
window.addEventListener('message', ({ data, ports, source, origin }: MessageEvent<unknown>) => {
  // The frame is opaque. The sender must be its parent at the URL’s origin.
  // eslint-disable-next-line no-restricted-properties -- compare the sender’s identity only, without accessing anything in the parent
  const host = window.parent
  if (host === window || source !== host || origin !== window.location.origin || ports.length !== 1) return
  const reply = ports[0]
  if (!reply || typeof data !== 'string') return
  queue = queue.then(() => mermaid.render(`d${String(++last)}`, data)).then(
    ({ svg }) => { reply.postMessage({ svg }) },
    (error: unknown) => { reply.postMessage({ problem: error instanceof Error ? error.message : String(error) }) },
  )
})
