import { useRef } from 'react'
import { useDragAndDrop, type DragAndDrop, type DragAndDropOptions } from 'react-aria-components/useDragAndDrop'
import './after-drag.ts'

export type { DragAndDrop, DragAndDropOptions }

type DragEndEvent = Parameters<NonNullable<DragAndDropOptions['onDragEnd']>>[0]

/** Ends a drag by the keyboard that React Aria left running. */
function endVirtualDrag() {
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
}

/** Dragging in a list of React Aria, as `useDragAndDrop`, with two things that every list needs:
    the first press after a drag works in WebKit (`after-drag.ts`), and if the line that the
    keyboard holds goes away, the drag ends at once instead of keeping every key until Esc.
    `onDragEnd` is called only at that real end, with `wasCutShort` set when the drag was ended
    that way. */
export function useDragList<T = object>({
  onDragStart,
  onDragEnd,
  ...options
}: Omit<DragAndDropOptions<T>, 'onDragEnd'> & {
  onDragEnd?: (event: DragEndEvent, wasCutShort: boolean) => void
}): DragAndDrop<T> {
  const cutShort = useRef(false)
  const { dragAndDropHooks }: DragAndDrop<T> = useDragAndDrop({
    ...options,
    onDragStart: (event) => {
      cutShort.current = false
      onDragStart?.(event)
    },
    onDragEnd: (event) => {
      // The line that the keyboard holds went away. React Aria tells of an end then, but goes on
      // by itself: it takes every key, and most of the page is locked, until somebody presses Esc.
      // It has no other way to end it. Its real end comes here at once, and that one counts.
      if (dragAndDropHooks.isVirtualDragging?.()) {
        cutShort.current = true
        endVirtualDrag()
        // If the line went in the same frame it was taken, React Aria listens for Esc only after
        // the next picture.
        if (dragAndDropHooks.isVirtualDragging()) {
          requestAnimationFrame(() => {
            if (dragAndDropHooks.isVirtualDragging?.()) endVirtualDrag()
          })
        }
        return
      }
      const wasCutShort = cutShort.current
      cutShort.current = false
      onDragEnd?.(event, wasCutShort)
    },
  })
  return { dragAndDropHooks }
}
