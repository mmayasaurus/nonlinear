import { type ReactNode, useCallback, useState } from 'react'

interface ScrollerProps {
  /** What is in it, for VoiceOver. */
  label: string
  className: string
  children: ReactNode
}

/** A part that scrolls if what is in it doesn't fit. Then Tab reaches it, and the arrow keys
    scroll it. WebKit doesn't see to that by itself. */
export function Scroller({ label, className, children }: ScrollerProps) {
  const [scrolls, setScrolls] = useState(false)
  const watch = useCallback((inside: HTMLDivElement | null) => {
    const box = inside?.parentElement
    if (!box) return
    const sizes = new ResizeObserver(() => {
      setScrolls(box.scrollHeight > box.clientHeight)
    })
    sizes.observe(box)
    sizes.observe(inside)
    return () => {
      sizes.disconnect()
    }
  }, [])
  return (
    <div className={className} {...(scrolls && { role: 'group', 'aria-label': label, tabIndex: 0 })}>
      <div ref={watch}>{children}</div>
    </div>
  )
}
