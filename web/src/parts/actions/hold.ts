import { useEffect, useEffectEvent } from 'react'

/** A finger can move a little while resting. A scroll cancels the press. */
export function useHold(find: (target: EventTarget | null) => Element | undefined | null, open: (row: Element) => boolean) {
  const at = useEffectEvent(find)
  const show = useEffectEvent(open)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    let start: PointerEvent | undefined
    let opened: Element | undefined
    const cancel = () => { clearTimeout(timer); start = undefined }
    const down = (event: PointerEvent) => {
      cancel()
      opened = undefined
      if (event.pointerType !== 'touch' || !event.isPrimary) return
      const row = at(event.target)
      if (!row) return
      start = event
      timer = setTimeout(() => {
        if (row.isConnected && show(row)) opened = row
      }, 500)
    }
    const move = (event: PointerEvent) => {
      if (start && Math.hypot(event.clientX - start.clientX, event.clientY - start.clientY) > 8) cancel()
    }
    const after = (event: MouseEvent) => {
      if (!opened || !(event.target instanceof Element) || !opened.contains(event.target) || !event.isTrusted) return
      event.preventDefault()
      event.stopPropagation()
    }
    window.addEventListener('pointerdown', down, true)
    window.addEventListener('pointermove', move, true)
    window.addEventListener('pointerup', cancel, true)
    window.addEventListener('pointercancel', cancel, true)
    window.addEventListener('click', after, true)
    window.addEventListener('contextmenu', after, true)
    return () => {
      cancel()
      window.removeEventListener('pointerdown', down, true)
      window.removeEventListener('pointermove', move, true)
      window.removeEventListener('pointerup', cancel, true)
      window.removeEventListener('pointercancel', cancel, true)
      window.removeEventListener('click', after, true)
      window.removeEventListener('contextmenu', after, true)
    }
  }, [])
}
