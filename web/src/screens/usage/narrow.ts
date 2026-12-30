import { createContext, useCallback, useState } from 'react'

/** Whether the page is as narrow as in the smallest window. The style sheet asks by itself. This
    is for the charts, which are lower then. */
export const Narrow = createContext(false)

/** The same width as in usage.css. */
const NARROW = 1040

/** `under`: another width than that of Usage and stats, in pixels. */
export function useNarrow(under = NARROW): [boolean, (box: HTMLElement | null) => (() => void) | undefined] {
  const [isNarrow, setNarrow] = useState(false)
  const watch = useCallback((box: HTMLElement | null) => {
    if (!box) return
    const look = () => { setNarrow(box.clientWidth < under) }
    // At once, before anything is painted. The observer only tells later, and a small window would show
    // the wide page for a moment.
    look()
    const size = new ResizeObserver(look)
    size.observe(box)
    return () => { size.disconnect() }
  }, [under])
  return [isNarrow, watch]
}
