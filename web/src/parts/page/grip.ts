import { useRef, type PointerEvent } from 'react'

/** A grip opens a menu, and it can be dragged. A menu opens as soon as its button is pressed, and all
    that is behind an open menu can’t be dragged anymore: so this one waits until the pointer is let go.
    What it gives back goes around the button of the menu. */
export function useGrip(onOpenChange: (isOpen: boolean) => void) {
  const isPressed = useRef(false)
  const waits = useRef(false)
  return {
    onOpenChange: (isOpen: boolean) => {
      if (isOpen && isPressed.current) waits.current = true
      else onOpenChange(isOpen)
    },
    onPointerDownCapture: ({ currentTarget, target, pointerId }: PointerEvent) => {
      isPressed.current = true
      waits.current = false
      const till = new AbortController()
      const end = (event: Event) => {
        till.abort()
        isPressed.current = false
        if (event.type === 'pointerup' && waits.current && event.target instanceof Node && currentTarget.contains(event.target)) onOpenChange(true)
      }
      window.addEventListener('pointerup', end, { signal: till.signal })
      window.addEventListener('pointercancel', end, { signal: till.signal })
      // WebKit says nothing more of a press that became a drag, and the button would take the next one
      // for the same.
      window.addEventListener('dragstart', (event) => {
        end(event)
        target.dispatchEvent(new globalThis.PointerEvent('pointercancel', { bubbles: true, pointerId }))
      }, { capture: true, signal: till.signal })
    },
  }
}
