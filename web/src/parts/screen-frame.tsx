import { use, useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode, type RefObject } from 'react'
import { howItStands } from '../screens/guide/use-guide.ts'
import { PaneClose } from './panes/active.ts'
import { GuideButton } from './guide-button.tsx'

interface FrameProps extends ComponentProps<'main'> {
  frame: RefObject<HTMLElement | null>
  path: string
  panel: ReactNode
}

const headOf = (main: Element) =>
  main.querySelector('.page-head') ?? main.querySelector('.past-head, .thrown-head, .issue-head, .file-top, .folder-head, .chats-head, .search-line, .room-head')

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
    let pending = 0
    const sizes = new ResizeObserver(() => { measure(true) })
    function measure(defer = false) {
      if (!main || !box) return
      const card = main.querySelector('.start-page') ?? main
      const next = headOf(main)
      if (head !== next) {
        if (head) sizes.unobserve(head)
        head = next
        if (head) sizes.observe(head)
      }
      const mode = howItStands(card.clientWidth)
      const top = head && head.getBoundingClientRect().bottom - box.getBoundingClientRect().top
      const apply = () => {
        setHow(mode)
        if (top === null) box.style.removeProperty('--guide-top')
        else box.style.setProperty('--guide-top', String(top) + 'px')
      }
      // Putting the guide beside the list changes the width of the observed main.
      cancelAnimationFrame(pending)
      if (defer) pending = requestAnimationFrame(apply)
      else apply()
    }
    sizes.observe(main)
    // A screen can turn into an error page, finish loading, or lose its file to the trash without
    // changing address. Its head can stand anywhere in it.
    const changes = new MutationObserver(() => { if (headOf(main) !== head) measure() })
    changes.observe(main, { childList: true, subtree: true })
    measure()
    return () => {
      cancelAnimationFrame(pending)
      sizes.disconnect()
      changes.disconnect()
      box.style.removeProperty('--guide-top')
    }
  }, [frame, path, open])
  // Under the shade nothing can be seen, so neither the keys nor VoiceOver get there. The head
  // stays: it isn't covered. What hangs over the page and stays open is covered too.
  useLayoutEffect(() => {
    const main = frame.current
    if (!main || !open || how !== 'over') return
    const covered = new Set<HTMLElement>()
    const uncover = () => {
      for (const one of covered) one.inert = false
      covered.clear()
    }
    const cover = () => {
      uncover()
      let line = headOf(main)
      const below = line ? [] : [...main.children]
      for (; line && line !== main; line = line.parentElement) {
        const its = line
        below.push(...[...(line.parentElement?.children ?? [])].filter((one) => one !== its))
      }
      below.push(...document.querySelectorAll('[data-of-page]'))
      for (const one of below) {
        if (!(one instanceof HTMLElement) || one.inert || one.matches('[data-guide-sign], [data-pane-close]')) continue
        one.inert = true
        covered.add(one)
      }
    }
    cover()
    const changes = new MutationObserver(cover)
    changes.observe(main, { childList: true, subtree: true })
    return () => {
      changes.disconnect()
      uncover()
    }
  }, [frame, path, open, how])
  return (
    <div ref={outside} className="screen-frame" data-guide={open ? how : undefined}>
      <main {...props} ref={frame}>
        {children}
        {/* Hidden while the screen has a shared head, which has one of its own. */}
        <GuideButton />
        {use(PaneClose)}
      </main>
      {panel}
    </div>
  )
}
