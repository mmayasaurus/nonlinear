import type { ReactNode, RefObject } from 'react'
import { useGoesAway } from '../parts/hanging.ts'

interface GoesProps {
  /** What has the focus afterwards: the line or the section that this stands in. It has to
      take the focus, so give it `tabIndex={-1}`. */
  to: RefObject<HTMLElement | null>
  className?: string
  children: ReactNode
}

/** Around buttons that go away when what they stand in becomes something else: "Stop" on a file
    that was stopped, "Ask again" on an account that has answered. If one of them had the focus,
    the line itself has it then, and never a button that came in its place: a second Enter would
    press that one. If they went by themselves, the keys rest for a moment. */
export function Goes({ to, className, children }: GoesProps) {
  const goes = useGoesAway<HTMLSpanElement>(() => to.current)
  return <span ref={goes} className={className}>{children}</span>
}
