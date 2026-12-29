import { type ReactNode, useCallback, useState } from 'react'

interface ScrollerProps {
  /** What is in it, for VoiceOver. */
  label: string
  className: string
  /** The name by which the window keeps how far it was scrolled, for whoever comes back. Each
      one on a screen has its own. */
  place?: string | undefined
  children: ReactNode
}

/** A part that scrolls if what is in it doesn't fit. Then Tab reaches it, and the arrow keys
    scroll it. WebKit doesn't see to that by itself. */
export function Scroller({ label, className, place, children }: ScrollerProps) {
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
    <div className={className} data-place={place} {...(scrolls && { role: 'group', 'aria-label': label, tabIndex: 0 })}>
      <div ref={watch}>{children}</div>
    </div>
  )
}
