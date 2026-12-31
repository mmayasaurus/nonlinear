import { useCallback, useLayoutEffect, useRef, type RefObject } from 'react'

/** Keeps the lines that somebody reads where they are while lines come and go above them. Safari
    doesn't do that by itself. `shown` is what is drawn, and both answers go on the box around it. */
export function useStays(shown: unknown): { ref: RefObject<HTMLDivElement | null>; onScroll: () => void } {
  const ref = useRef<HTMLDivElement>(null)
  const seen = useRef<{ line: HTMLElement; top: number }[]>([])
  const note = useCallback(() => {
    const at = ref.current
    if (!at) return
    const { scrollTop, clientHeight } = at
    seen.current = []
    for (const line of at.querySelectorAll<HTMLElement>('[data-line]')) {
      const top = line.offsetTop - scrollTop
      if (top > clientHeight) break
      if (top + line.offsetHeight > 0) seen.current.push({ line, top })
    }
  }, [])
  useLayoutEffect(() => {
    const at = ref.current
    // At the very top, new lines there are what somebody wants to see.
    if (at && at.scrollTop > 0) {
      const first = seen.current.find(({ line }) => at.contains(line))
      if (first) at.scrollTo({ top: first.line.offsetTop - first.top })
    }
    note()
  }, [shown, note])
  return { ref, onScroll: note }
}
