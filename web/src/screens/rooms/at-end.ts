import { useEffect, useEffectEvent, useLayoutEffect, useRef } from 'react'

/** So near the end counts as there, in pixels. */
const NEAR = 32

/** For the messages of a room: it goes along with what comes in at the end as long as somebody is
    at the end, and stays where it is once they have scrolled up. What comes in at the top moves
    nothing either.

    `first`: the oldest line that is there. `sent`: the newest message of the owner's: whoever has
    just written something is at the end again. `onEnd` whenever the end is on the screen, with
    `last`, the newest line. */
export function useAtEnd({ first, last, sent, onEnd }: { first: string | undefined; last: string | undefined; sent: string | undefined; onEnd: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  const isAtEnd = useRef(true)
  const height = useRef(0)
  const holds = useRef(false)
  const seen = useEffectEvent(() => {
    if (isAtEnd.current && document.visibilityState === 'visible') onEnd()
  })

  useLayoutEffect(() => {
    const at = box.current
    const inside = at?.firstElementChild
    if (!at || !inside) return
    const onScroll = () => {
      // What has just grown is below, too, and nobody went anywhere.
      const isNear = at.scrollHeight - at.scrollTop - at.clientHeight <= NEAR
      if (isNear) isAtEnd.current = true
      else if (at.scrollHeight === height.current) isAtEnd.current = false
      height.current = at.scrollHeight
      if (isNear) seen()
    }
    const grown = new ResizeObserver(() => {
      if (holds.current) isAtEnd.current = at.scrollHeight - at.scrollTop - at.clientHeight <= NEAR
      else if (isAtEnd.current) at.scrollTop = at.scrollHeight
      holds.current = false
      height.current = at.scrollHeight
    })
    grown.observe(at)
    grown.observe(inside)
    at.addEventListener('scroll', onScroll, { passive: true })
    document.addEventListener('visibilitychange', seen)
    return () => {
      grown.disconnect()
      at.removeEventListener('scroll', onScroll)
      document.removeEventListener('visibilitychange', seen)
    }
  }, [])

  const was = useRef({ first, sent })
  useLayoutEffect(() => {
    const at = box.current
    const before = was.current
    was.current = { first, sent }
    if (!at) return
    if (sent !== before.sent) isAtEnd.current = true
    if (isAtEnd.current) at.scrollTop = at.scrollHeight
    // Something came in above. What was in sight stays there.
    else if (first !== before.first) at.scrollTop += at.scrollHeight - height.current
    height.current = at.scrollHeight
  }, [first, sent, last])

  useEffect(() => {
    if (last !== undefined) seen()
  }, [last])
  return {
    box,
    /** To call right before something opens or closes by a press: what was pressed stays where it
        is, also if somebody is at the end. */
    hold: () => { holds.current = true },
  }
}
