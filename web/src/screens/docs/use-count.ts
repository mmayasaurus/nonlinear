import { useEffect, useEffectEvent, useRef, useState, type RefObject } from 'react'
import type { Editing } from './editing.ts'
import type { Asked, Numbers } from './count.ts'

function selection(here: HTMLElement | null) {
  const field = document.activeElement
  if (!here?.contains(field)) return
  if (field instanceof HTMLTextAreaElement) {
    if (field.selectionStart !== field.selectionEnd) return field.value.slice(field.selectionStart, field.selectionEnd)
    return
  }
  const choice = window.getSelection()
  if (choice && !choice.isCollapsed && here.contains(choice.anchorNode) && here.contains(choice.focusNode)) return choice.toString()
  return undefined
}

/** No parsing on the input path. Send the latest text at most ten times a
    second, with at most one count in flight. Keep the last acknowledged edit
    until the next count succeeds. */
export function useCount(session: Editing, root: RefObject<HTMLElement | null>, shown: string, on: boolean) {
  const [numbers, setNumbers] = useState<Numbers>()
  const [compare, setCompare] = useState<string>()
  const [failed, fail] = useState(false)
  const ask = useRef<(compare?: boolean) => void>(null)
  const latest = useEffectEvent(() => ({ shown, on }))
  useEffect(() => {
    let worker: Worker | undefined
    let timer: ReturnType<typeof setTimeout> | undefined
    let busy: Asked | undefined
    let mine: string | null = session.start
    let retry: Asked['updates'] = []
    let waiting = false
    let comparing = false
    const discard = () => {
      if (!worker) return
      worker.onmessage = worker.onerror = worker.onmessageerror = null
      worker.terminate()
      worker = undefined
    }
    const broken = () => {
      discard()
      if (busy) retry = busy.updates
      busy = undefined
      setNumbers(undefined)
      setCompare(undefined)
      fail(true)
      if (waiting) schedule()
    }
    const send = () => {
      timer = undefined
      const { shown: text, on: active } = latest()
      if (!active) return
      waiting = false
      const selected = selection(root.current)
      const first = !worker
      if (!worker) {
        try {
          worker = new Worker(new URL('./count.worker.ts', import.meta.url), { type: 'module' })
        } catch {
          broken()
          return
        }
        worker.onmessage = ({ data }: MessageEvent<Numbers>) => {
          if (!busy) return
          const sent = busy
          busy = undefined
          if (sent.updates.length) mine = data.lost ? null : data.mine ?? sent.text
          if (sent.text === latest().shown) {
            fail(false)
            setNumbers(data)
            if (sent.compare) setCompare(data.mine)
          } else if (sent.compare) comparing = true
          if (waiting) schedule()
        }
        worker.onerror = worker.onmessageerror = broken
      }
      busy = {
        ...(first && { start: session.start }),
        ...(first && mine !== session.start && { resume: mine }),
        updates: retry.concat(session.take()), text, compare: comparing,
        ...(selected !== undefined && { selection: selected }),
      }
      retry = []
      comparing = false
      try {
        worker.postMessage(busy)
      } catch {
        broken()
      }
    }
    const schedule = () => {
      waiting = true
      if (!busy && timer === undefined) timer = setTimeout(send, comparing ? 0 : 100)
    }
    ask.current = (compare) => {
      if (compare) comparing = true
      schedule()
    }
    document.addEventListener('selectionchange', schedule, true)
    return () => {
      document.removeEventListener('selectionchange', schedule, true)
      ask.current = null
      clearTimeout(timer)
      discard()
    }
  }, [root, session])
  useEffect(() => {
    if (on) ask.current?.()
  }, [shown, on, session])
  return { numbers, failed, compare, open: () => { ask.current?.(true) }, close: () => { setCompare(undefined) } }
}
