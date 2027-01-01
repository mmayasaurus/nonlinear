import { useEffect, useState } from 'react'
import { Button } from '../button.tsx'
import { Field } from '../field.tsx'
import { Words } from '../long-words.tsx'
import type { IssuesBlockProps } from './blocks.ts'

type Result = { picture: string } | { problem: string }
const waiting = new Set<() => void>()
let frame: HTMLIFrameElement | undefined
let loaded = false

/** All diagrams share one copy of the renderer, only while the page needs it.
    Each request has a private reply port. Other frames can’t answer it. */
function draw(text: string, show: (result: Result) => void) {
  const { port1, port2 } = new MessageChannel()
  port1.onmessage = ({ data }: MessageEvent<unknown>) => {
    if (!data || typeof data !== 'object') return
    const { svg, problem } = data as Record<string, unknown>
    // Only an image. No part of the SVG becomes an element of our page.
    if (typeof svg === 'string') show({ picture: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg) })
    else if (typeof problem === 'string') show({ problem })
    port1.close()
  }
  const send = () => { frame?.contentWindow?.postMessage(text, '*', [port2]) }
  waiting.add(send)
  if (!frame) {
    frame = document.createElement('iframe')
    // The renderer measures labels. A display:none frame gives them no size.
    frame.className = 'page-diagram-frame'
    frame.inert = true
    frame.title = 'Draw diagrams'
    frame.sandbox.add('allow-scripts')
    frame.src = '/diagram'
    const current = frame
    frame.onload = () => {
      if (frame !== current || loaded) return
      loaded = true
      for (const start of waiting) start()
    }
    document.body.append(frame)
  } else if (loaded) send()
  return () => {
    port1.close()
    waiting.delete(send)
    // An edit immediately asks again. Keep the renderer through that handoff.
    queueMicrotask(() => {
      if (waiting.size > 0) return
      frame?.remove()
      frame = undefined
      loaded = false
    })
  }
}

export function Diagram({ text, onText }: IssuesBlockProps) {
  const [result, setResult] = useState<{ text: string; drawn: Result }>()
  const [edit, setEdit] = useState(!text)
  useEffect(() => {
    if (!text) return
    const time = setTimeout(() => {
      setResult({ text, drawn: { problem: 'The diagram is taking longer than expected. Try reopening the page.' } })
    }, 10000)
    const stop = draw(text, (drawn) => {
      clearTimeout(time)
      setResult({ text, drawn })
    })
    return () => {
      clearTimeout(time)
      stop()
    }
  }, [text])
  const shown = result?.text === text ? result.drawn : undefined
  const problem = shown && 'problem' in shown ? shown.problem : undefined
  return (
    <div className="page-diagram">
      {shown && 'picture' in shown && <img alt="Diagram" src={shown.picture} />}
      {problem !== undefined && <p role="status">Check the diagram text. <Words>{problem}</Words></p>}
      {onText && (edit || !text) ? (
        <Field label="Mermaid diagram text" lines={4} value={text} onChange={onText} placeholder={'flowchart LR\n  A --> B'} />
      ) : (!shown || problem !== undefined) && <pre><code><Words>{text}</Words></code></pre>}
      {onText && <Button size="small" look="quiet" icon="write" isDisabled={!text} onPress={() => { setEdit(!edit) }}>{edit ? 'Hide text' : 'Edit diagram'}</Button>}
    </div>
  )
}
