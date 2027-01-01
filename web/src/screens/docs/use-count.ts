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
    second, with at most one count in flight. Only a comparison needs a copy back. */
export function useCount(session: Editing, root: RefObject<HTMLElement | null>, shown: string, on: boolean) {
  const [numbers, setNumbers] = useState<Numbers>()
  const [compare, setCompare] = useState<string>()
  const [failed, fail] = useState(false)
  const ask = useRef<(compare?: boolean) => void>(null)
  const latest = useEffectEvent(() => ({ shown, on }))
  useEffect(() => {
    let worker: Worker | undefined
    let timer: ReturnType<typeof setTimeout> | undefined
    let busy = false
    let waiting = false
    let comparing = false
    const send = () => {
      timer = undefined
      const { shown: text, on: active } = latest()
      if (!active) return
      const selected = selection(root.current)
      const first = !worker
      if (!worker) {
        try {
          worker = new Worker(new URL('./count.worker.ts', import.meta.url), { type: 'module' })
        } catch {
          fail(true)
          return
        }
        worker.onmessage = ({ data }: MessageEvent<Numbers>) => {
          busy = false
          setNumbers(data)
          if (data.mine !== undefined) setCompare(data.mine)
          if (waiting) schedule()
        }
        worker.onerror = () => { fail(true) }
      }
      busy = true
      waiting = false
      worker.postMessage({
        ...(first && { start: session.start }),
        updates: session.take(), text, compare: comparing,
        ...(selected !== undefined && { selection: selected }),
      } satisfies Asked)
      comparing = false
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
      worker?.terminate()
    }
  }, [root, session])
  useEffect(() => {
    if (on) ask.current?.()
  }, [shown, on, session])
  return { numbers, failed, compare, open: () => { ask.current?.(true) }, close: () => { setCompare(undefined) } }
}
