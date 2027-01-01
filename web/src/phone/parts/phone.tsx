import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { UNSAFE_PortalProvider as PortalProvider } from 'react-aria/PortalProvider'
import { HeldRow, type IssueFor } from '../../parts/actions/phone.tsx'
import '../phone.css'

/** What is in the way at the edges, in pixels. Only the gallery gives it: on an iPhone it comes
    from the iPhone itself. */
export interface Edges {
  top: number
  bottom: number
  /** How high the keyboard is, while it is up. */
  keyboard: number
}

/** Less than this is no keyboard. On iOS 26 the part in sight can stay some 24 pixels lower than
    the page after the keyboard has gone. */
const LEAST = 100

function writesNow(): boolean {
  const has = document.activeElement
  return has instanceof HTMLTextAreaElement || (has instanceof HTMLInputElement && !['checkbox', 'radio', 'button'].includes(has.type))
}

/** How much of the page the keyboard covers. An iPhone doesn't make the page lower for it, so
    whatever stands at the bottom would be behind it. `visualViewport` is the part in sight. */
function useKeyboard(isGiven: boolean) {
  const [covers, setCovers] = useState({ below: 0, above: 0 })
  useEffect(() => {
    const seen = window.visualViewport
    if (isGiven || !seen) return
    const look = () => {
      const below = Math.round(window.innerHeight - seen.height)
      const isUp = below >= LEAST && writesNow()
      // The iPhone moves the page up to show the field. What it moved by is above.
      const now = isUp ? { below, above: Math.max(0, Math.round(seen.offsetTop)) } : { below: 0, above: 0 }
      setCovers((was) => (was.below === now.below && was.above === now.above ? was : now))
    }
    const listening = new AbortController()
    const { signal } = listening
    seen.addEventListener('resize', look, { signal })
    seen.addEventListener('scroll', look, { signal })
    // Without a field that is written in there is no keyboard, whatever the numbers say.
    document.addEventListener('focusout', () => { requestAnimationFrame(look) }, { signal })
    document.addEventListener('focusin', look, { signal })
    look()
    return () => { listening.abort() }
  }, [isGiven])
  return covers
}

/** Around every screen of the phone: as high as what can be seen, without what the keyboard
    covers. Nothing in it stands behind the notch or the home bar. */
export function Phone({ children, edges, issueFor }: { children: ReactNode; edges?: Edges | undefined; issueFor?: IssueFor }) {
  const ground = useRef<HTMLElement>(null)
  const seen = useKeyboard(edges !== undefined)
  const keyboard = edges?.keyboard ?? seen.below
  const isUp = keyboard > 0
  const bringField = useCallback((page: HTMLElement | null) => {
    ground.current = page
    if (!page) return
    // The page has just become lower: what is written in may be out of sight now.
    const sizes = new ResizeObserver(() => {
      if (writesNow() && page.contains(document.activeElement)) document.activeElement?.scrollIntoView({ block: 'nearest' })
    })
    sizes.observe(page)
    return () => { sizes.disconnect() }
  }, [])
  const style: CSSProperties & Record<`--${string}`, string> = { '--keyboard': `${String(keyboard)}px`, '--moved': `${String(seen.above)}px` }
  if (edges) style['--edge-top'] = `${String(edges.top)}px`
  // The keyboard stands on the home bar, so there is nothing left to keep away from.
  if (isUp) style['--edge-bottom'] = '0px'
  else if (edges) style['--edge-bottom'] = `${String(edges.bottom)}px`
  return (
    <div ref={bringField} className="phone" data-keyboard={isUp || undefined} style={style}>
      {/* A sheet comes up over the phone's own page, and not over the whole window. In the
          gallery the two are different. */}
      <PortalProvider getContainer={() => ground.current}>{children}<HeldRow ground={ground} issueFor={issueFor} /></PortalProvider>
    </div>
  )
}
