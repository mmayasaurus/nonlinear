import { useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode, type RefObject } from 'react'
import { howItStands } from '../screens/guide/use-guide.ts'
import { GuideButton } from './guide-button.tsx'

interface FrameProps extends ComponentProps<'main'> {
  frame: RefObject<HTMLElement | null>
  path: string
  panel: ReactNode
}

/** The head keeps the width of the card. The rest of the screen, including its own
    side panes and container queries, gets the space left beside the guide. */
export function ScreenFrame({ frame, path, panel, children, ...props }: FrameProps) {
  const outside = useRef<HTMLDivElement>(null)
  const [corner, setCorner] = useState(false)
  const [how, setHow] = useState<'beside' | 'over'>('over')
  const open = !!panel
  useLayoutEffect(() => {
    const main = frame.current
    const box = outside.current
    if (!main || !box) return
    // A screen can turn into an error page or finish loading without changing address.
    let head: Element | null = null
    const sizes = new ResizeObserver(measure)
    function measure() {
      if (!main || !box) return
      const shared = main.querySelector('.page-head')
      setCorner(!shared)
      if (!open) return
      const card = main.querySelector('.start-page') ?? main
      const next = shared ?? main.querySelector('.past-head, .thrown-head, .issue-head, .file-top, .chats-head, .search-line')
      if (head !== next) {
        if (head) sizes.unobserve(head)
        head = next
        if (head) sizes.observe(head)
      }
      setHow(howItStands(card.clientWidth))
      if (head) box.style.setProperty('--guide-top', String(head.getBoundingClientRect().bottom - box.getBoundingClientRect().top) + 'px')
      else box.style.removeProperty('--guide-top')
    }
    if (open) sizes.observe(main)
    const changes = new MutationObserver(measure)
    changes.observe(main, { childList: true })
    measure()
    return () => {
      sizes.disconnect()
      changes.disconnect()
      box.style.removeProperty('--guide-top')
    }
  }, [frame, path, open])
  return (
    <div ref={outside} className="screen-frame" data-guide={open ? how : undefined}>
      <main {...props} ref={frame}>
        {children}
        {corner && <GuideButton />}
      </main>
      {panel}
    </div>
  )
}
