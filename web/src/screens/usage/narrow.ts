import { createContext, useCallback, useState } from 'react'

/** Whether the page is as narrow as in the smallest window. The style sheet asks by itself. This
    is for the charts, which are lower then. */
export const Narrow = createContext(false)

/** The same width as in usage.css. */
const NARROW = 1040

export function useNarrow(): [boolean, (box: HTMLElement | null) => (() => void) | undefined] {
  const [isNarrow, setNarrow] = useState(false)
  const watch = useCallback((box: HTMLElement | null) => {
    if (!box) return
    const size = new ResizeObserver(() => { setNarrow(box.clientWidth < NARROW) })
    size.observe(box)
    return () => { size.disconnect() }
  }, [])
  return [isNarrow, watch]
}
