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
  const [how, setHow] = useState<'beside' | 'over'>('over')
  const open = !!panel
  useLayoutEffect(() => {
    const main = frame.current
    const box = outside.current
    if (!main || !box || !open) return
    let head: Element | null = null
    const headNow = () => main.querySelector('.page-head') ?? main.querySelector('.past-head, .thrown-head, .issue-head, .file-top, .chats-head, .search-line, .room-head')
    const sizes = new ResizeObserver(measure)
    function measure() {
      if (!main || !box) return
      const card = main.querySelector('.start-page') ?? main
      const next = headNow()
      if (head !== next) {
        if (head) sizes.unobserve(head)
        head = next
        if (head) sizes.observe(head)
      }
      setHow(howItStands(card.clientWidth))
      if (head) box.style.setProperty('--guide-top', String(head.getBoundingClientRect().bottom - box.getBoundingClientRect().top) + 'px')
      else box.style.removeProperty('--guide-top')
    }
    sizes.observe(main)
    // A screen can turn into an error page, finish loading, or lose its file to the trash without
    // changing address. Its head can stand anywhere in it.
    const changes = new MutationObserver(() => { if (headNow() !== head) measure() })
    changes.observe(main, { childList: true, subtree: true })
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
        {/* Hidden while the screen has a shared head, which has one of its own. */}
        <GuideButton />
      </main>
      {panel}
    </div>
  )
}
