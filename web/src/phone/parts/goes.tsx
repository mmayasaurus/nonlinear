import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { useGoesAway, type ReturnTo } from '../../parts/hanging.ts'

/** Around something to press that can go away, because of the press or by itself. The focus goes
    where `returnTo` says then. Else it goes to the line of a list or the sheet that this stands in,
    and without one to the page. If that line goes too, its list says where: see `useNextLine`. It
    takes no room of its own. */
export function Goes({ returnTo, children }: { returnTo?: ReturnTo; children: ReactNode }) {
  const around = useRef<HTMLElement>(null)
  const box = useGoesAway<HTMLDivElement>(() => returnTo?.() ?? toIt(around.current))
  useLayoutEffect(() => { around.current = box.current?.closest<HTMLElement>('[data-key], [role=dialog], [role=alertdialog]') ?? null }, [box])
  return <div ref={box} className="goes">{children}</div>
}

/** A line isn't something to press. It only has the focus until the next key. */
function toIt(around: HTMLElement | null): HTMLElement | null {
  if (around && !around.hasAttribute('tabindex')) around.tabIndex = -1
  return around
}
