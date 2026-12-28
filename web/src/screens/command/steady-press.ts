import { useRef, type PointerEvent } from 'react'

/** So far the hand may move while it presses, in pixels. Further is on purpose. */
const STILL = 4

/** For lines that can change while somebody presses: what the server finds comes in between.
    React Aria chooses the line on which the mouse is let go. Here it is the one on which the
    press began. If that isn't there any more, or the mouse was moved away, it is none.

    `around` goes to what the lines are in. Each line asks `mayDo` before it does anything.
    `act` is called for a line that has moved away from under the mouse. */
export function useSteadyPress(isThere: (id: string) => boolean, act: (id: string) => void) {
  const began = useRef<{ id: string; x: number; y: number }>(undefined)
  const forget = () => {
    // The click comes with this event, before any timer.
    setTimeout(() => {
      began.current = undefined
    })
  }
  return {
    around: {
      onPointerDownCapture: ({ target, clientX: x, clientY: y, button }: PointerEvent) => {
        const id = button === 0 ? lineAt(target) : undefined
        began.current = id === undefined ? undefined : { id, x, y }
      },
      onPointerUpCapture: ({ target, clientX, clientY }: PointerEvent) => {
        const from = began.current
        if (!from) return
        forget()
        const isStill = Math.hypot(clientX - from.x, clientY - from.y) <= STILL
        if (lineAt(target) !== from.id && isStill && isThere(from.id)) act(from.id)
      },
      onPointerCancelCapture: forget,
    },
    /** By keyboard or by VoiceOver no press has begun, and any line may. */
    mayDo: (id: string) => began.current === undefined || began.current.id === id,
    /** A press of the pointer began on this line, and isn't over yet. */
    isOn: (id: string) => began.current?.id === id,
  }
}

/** React Aria writes the `id` of a line there. */
export function lineAt(target: EventTarget): string | undefined {
  return target instanceof Element ? target.closest<HTMLElement>('[role=menuitem]')?.dataset['key'] : undefined
}
