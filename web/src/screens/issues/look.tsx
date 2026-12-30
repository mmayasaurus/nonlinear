import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type ComponentType, type KeyboardEvent, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { useOverlayPosition } from 'react-aria/useOverlayPosition'
import { capsFor, isKeyFor } from '../../keys.ts'
import { PAUSE, type Anchor, type ReturnTo } from '../../parts/hanging.ts'
import { Keys } from '../../parts/keys.tsx'
import { scrollerOf } from '../../parts/scrolled.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { LookedAt } from './look-inside.tsx'
import './look.css'

// A look at an issue, right from its list, with Space. The focus stays on the row all the time. So
// whatever a key does there it goes on doing, for the issue that is shown: the arrows lead to the
// next one, S, P, L and A change it, and Enter opens it.

/** In milliseconds. Whoever holds Space for longer than this only wanted a glance, and it goes when
    the key goes. As long as somebody has to have seen a line before a key on it counts. */
const HELD = PAUSE

/** What shows an issue in the panel: `LiveLook`, or made-up data in the gallery. */
export type Looks = ComponentType<LookedAt>

/** What opens a look on the screen that is open. There is one window in a page, and one screen in
    the window. */
let current: ((id: string) => void) | undefined

/** For the command menu: opens a look at an issue of the list that is open. Nothing if that list
    has no looks. */
export const lookNow = (): ((id: string) => void) | undefined => current

interface LookingProps {
  /** Without it there are no looks here, and Space does what it always did. */
  looks: Looks | undefined
  /** All that can be seen in the list or on the board now. */
  rows: readonly IssueRow[]
  /** Something else has the place just now: a card that is moved. */
  isAway?: boolean
}

/** Which issue of a list or a board somebody looks at, and the keys for it. */
export function useLooking({ looks, rows, isAway = false }: LookingProps) {
  const [on, setOn] = useState<string | null>(null)
  const row = on === null ? undefined : rows.find(({ id }) => id === on)
  // It went out of the list. The look never goes over to another issue by itself.
  if (on !== null && (!row || isAway)) setOn(null)
  /** What scrolls in the panel. Tab leads there from the row, if there is more than fits. */
  const words = useRef<HTMLDivElement>(null)
  /** When Space went down, as long as it is down. */
  const pressed = useRef<number | null>(null)
  const canLook = looks !== undefined
  useEffect(() => {
    if (!canLook) return
    const up = ({ key }: globalThis.KeyboardEvent) => {
      const since = key === ' ' ? pressed.current : null
      if (since === null) return
      pressed.current = null
      if (performance.now() - since >= HELD) setOn(null)
    }
    window.addEventListener('keyup', up, true)
    current = setOn
    return () => {
      window.removeEventListener('keyup', up, true)
      if (current === setOn) current = undefined
    }
  }, [canLook])
  return {
    /** The issue that is looked at. */
    row,
    words,
    lookAt: setOn,
    /** For `onKeyDownCapture` of what stands around the lists. Says whether the key was for this. */
    onKey: (event: KeyboardEvent<HTMLElement>): boolean => {
      const { target, currentTarget, repeat, key, code, metaKey, ctrlKey, altKey, shiftKey } = event
      // What is pressed in something that hangs on a row comes here too.
      if (!canLook || !(target instanceof HTMLElement) || !currentTarget.contains(target)) return false
      const press = { key, code, metaKey, ctrlKey, altKey, shiftKey, repeat: false }
      if (key === 'Tab' && !shiftKey && target.dataset['issue'] !== undefined && words.current?.tabIndex === 0) {
        event.preventDefault()
        event.stopPropagation()
        words.current.focus()
        return true
      }
      const isEnd = row !== undefined && isKeyFor('back', press)
      const id = isKeyFor('look', press) ? target.dataset['issue'] : undefined
      if (!isEnd && id === undefined) return false
      event.preventDefault()
      event.stopPropagation()
      // Held down it does nothing more.
      if (repeat) return true
      const isOpening = !isEnd && row === undefined
      pressed.current = isOpening ? performance.now() : null
      setOn(isOpening && id !== undefined ? id : null)
      return true
    },
  }
}

/** Between the panel and the row, and between the panel and the edge of the window, in pixels. */
const [GAP, EDGE] = [8, 12]
/** It is never higher than this. */
const HIGH = 700
/** How wide it is below or above a row, and beside a card. */
const [WIDE, SLIM] = [580, 440]
/** With so much room it stays on the side where it is, so that it doesn't jump at each step. */
const [ENOUGH_BELOW, ENOUGH_BESIDE] = [340, SLIM]
/** With less than this on both sides of a card it stands below or above that, too. */
const TOO_SLIM = 300
/** So many pictures long its row may be out of sight or not drawn, while a list scrolls to it. */
const PATIENCE = 40

type Side = 'top' | 'bottom' | 'left' | 'right'
interface Stands {
  side: Side
  width: number
}
const placements = { top: 'top end', bottom: 'bottom end', left: 'left top', right: 'right top' } as const

/** Where the panel stands: never over the row that it shows. A row of a list goes from edge to
    edge, so it stands below that or above, at the right, and the titles at the left still show. A
    card has room beside it. `was`: where it stands now. */
export function standsAt(its: Pick<DOMRect, 'top' | 'bottom' | 'left' | 'right'>, isCard: boolean, window: { innerWidth: number; innerHeight: number }, was?: Side): Stands {
  const room: Record<Side, number> = {
    top: its.top - GAP - EDGE,
    bottom: window.innerHeight - its.bottom - GAP - EDGE,
    left: its.left - GAP - EDGE,
    right: window.innerWidth - its.right - GAP - EDGE,
  }
  const isBeside = isCard && Math.max(room.left, room.right) >= TOO_SLIM
  const sides: Side[] = isBeside ? ['right', 'left'] : ['bottom', 'top']
  const enough = isBeside ? ENOUGH_BESIDE : ENOUGH_BELOW
  if (was && sides.includes(was)) sides.unshift(was)
  const side = sides.find((one) => room[one] >= enough) ?? sides.reduce((most, one) => (room[one] > room[most] ? one : most))
  return { side, width: isBeside ? Math.min(SLIM, room[side]) : Math.min(WIDE, window.innerWidth - 2 * EDGE) }
}

interface PanelProps extends LookedAt {
  looks: Looks
  /** From `useLooking`. */
  words: RefObject<HTMLDivElement | null>
  /** The row with the focus, from `useLines`. */
  line: Anchor
  /** What stands around the lists. */
  around: RefObject<HTMLElement | null>
  isCard?: boolean
  /** The focus went to another row. */
  onGo: (id: string) => void
  onClose: () => void
  returnTo: ReturnTo
}

/** What hangs on a row or lies over the page. While somebody is in there, the look waits below. */
const OVER = '.pop, .veil, [role=dialog], [role=alertdialog]'

/** The panel with the look. It never takes the focus by itself. */
export function LookPanel({ looks: Inside, words, line, around, isCard = false, onGo, onClose, returnTo, ...its }: PanelProps) {
  const { id } = its.row
  const box = useRef<HTMLElement>(null)
  const [stands, setStands] = useState<Stands>({ side: 'bottom', width: WIDE })
  const placed = useOverlayPosition({
    targetRef: line, overlayRef: box, placement: placements[stands.side],
    offset: GAP, containerPadding: EDGE, maxHeight: HIGH, shouldFlip: false, isOpen: true, onClose: null,
  })
  const before = useRef<{ x: number; y: number; high: number } | null>(null)
  const away = useRef(0)
  /** Whether not all of it fits, and whether it goes on below. */
  const [scrolls, setScrolls] = useState(false)
  const [isMore, setMore] = useState(false)
  // Another issue begins at its top.
  useLayoutEffect(() => {
    if (words.current) words.current.scrollTop = 0
  }, [words, id])
  /** Once for each picture. Nothing tells when a row has moved, or when its list draws it anew. */
  const look = useEffectEvent(() => {
    const { scrollHeight = 0, scrollTop = 0, clientHeight = 0 } = words.current ?? {}
    setScrolls(scrollHeight > clientHeight)
    setMore(scrollHeight - scrollTop - clientHeight > 4)
    const has = document.activeElement
    const isHere = !has || has === document.body || has.tagName === 'MAIN' || around.current?.contains(has) === true || box.current?.contains(has) === true
    if (!isHere && !has.closest(OVER)) {
      onClose()
      return
    }
    const at = line.current
    const now = at instanceof HTMLElement ? at.dataset['issue'] : undefined
    if (at && now !== undefined && now !== id) onGo(now)
    const rect = at?.getBoundingClientRect()
    const list = scrollerOf(at)?.getBoundingClientRect()
    if (!rect || (list && (rect.bottom <= list.top || rect.top >= list.bottom))) {
      // Whoever scrolls away from the row has left it.
      if (++away.current > PATIENCE) onClose()
      return
    }
    away.current = 0
    const { x, y } = rect
    const high = rect.height
    const { current: was } = before
    if (was?.x === x && was.y === y && was.high === high) return
    before.current = { x, y, high }
    const next = standsAt(rect, isCard, window, was ? stands.side : undefined)
    // On another side it is placed when that is drawn.
    if (next.side !== stands.side || next.width !== stands.width) setStands(next)
    else placed.updatePosition()
  })
  // Before anybody sees it anywhere else.
  useLayoutEffect(() => {
    look()
  }, [])
  const onPress = useEffectEvent((target: EventTarget | null) => {
    if (target instanceof Element && !box.current?.contains(target) && !target.closest(OVER)) onClose()
  })
  useEffect(() => {
    let frame = requestAnimationFrame(function next() {
      look()
      frame = requestAnimationFrame(next)
    })
    const press = ({ target }: PointerEvent) => {
      onPress(target)
    }
    const sized = () => {
      before.current = null
    }
    window.addEventListener('pointerdown', press, true)
    window.addEventListener('resize', sized)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('pointerdown', press, true)
      window.removeEventListener('resize', sized)
    }
  }, [])
  return createPortal(
    <section
      ref={box}
      className="look"
      aria-label={`A look at ${id}`}
      style={{ ...placed.overlayProps.style, width: stands.width, zIndex: undefined }}
      // A press on its words leaves the focus where it is. A link in them can still be pressed.
      onMouseDown={(event) => {
        if (!(event.target instanceof Element && event.target.closest('a'))) event.preventDefault()
      }}
      onKeyDown={(event) => {
        const isEnd = isKeyFor('back', event)
        if (!isEnd && !(event.key === 'Tab' && event.shiftKey && event.target === words.current)) return
        event.preventDefault()
        event.stopPropagation()
        returnTo()?.focus()
        if (isEnd) onClose()
      }}
    >
      <div ref={words} className="look-words" data-more={isMore || undefined} {...(scrolls && { role: 'group', 'aria-label': `All about ${id}`, tabIndex: 0 })}>
        <Inside {...its} />
      </div>
      <p className="look-foot">
        <span><Keys press={capsFor('open')} /> opens</span>
        <span><Keys press={[...capsFor('up'), ...capsFor('down')]} /> another</span>
        {scrolls && <span><Keys press={['Tab']} /> reads on</span>}
        <span><Keys press={capsFor('back')} /> closes</span>
      </p>
    </section>,
    document.body,
  )
}
