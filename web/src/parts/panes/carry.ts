import { useEffect, useEffectEvent, useRef, useState, type RefObject } from 'react'
import { restKeys } from '../hanging.ts'
import { floatAt, LEAST, leaves, putAt, targetHere, type Box, type Change, type Room, type TargetHere, type View } from './layout.ts'

// Moving a chat with the pointer: by its head or by its tab. It ends in the same changes as the
// commands. Dockview's own drag can only begin at its own tabs, and the page has none of those.

/** So far the pointer goes before a press is a move, in pixels. */
const FAR = 5
/** So near to the edge of a chat it lands beside it, and not in its place. */
const NEAR = 0.28
/** So near to the edge of the page it lands beside all of them. */
const AT_EDGE = 14

/** Where it would land. `tabs`: nowhere on the page, only its tab is left. */
export type Lands =
  | { at: 'place'; target: TargetHere; box: Box }
  | { at: 'float'; box: Box }
  | { at: 'tabs' }

export interface Carried {
  chat: number
  /** Where the pointer is, in the window. */
  x: number
  y: number
  isShift: boolean
  /** One that floats goes along with the pointer by itself. */
  isFloat: boolean
  lands: Lands | undefined
}

interface Carrying {
  view: View
  room: Room | undefined
  /** Where the chats stand, and the row of their tabs. */
  places: () => HTMLElement | null
  tabs: RefObject<HTMLElement | null>
  /** Window tabs reorder in the same row and never become floating chats. */
  onTabDrop?: (id: number, x: number, y: number) => void
  /** A saved group can also offer its tabs to the surrounding window. */
  onOutside?: (chat: number, x: number, y: number) => void
  onDrop: (chat: number, lands: Lands) => void
  /** The chat that was carried went away before it was let go. */
  onGone?: (chat: number) => void
  /** What the page would show after this was done with a chat. `view` has only those that have
      room, and one that goes can make room for another. */
  after: After
}
type After = (chat: number, by: Change) => View

interface Begun {
  chat: number
  x: number
  y: number
  /** Of one that floats: where it stood. */
  from: Box | undefined
  /** By its tab, by its head, or by the grip in the corner of one that floats. */
  by: Grip
}
type Grip = 'tab' | 'head' | 'corner'

/** What a press begins, and what is carried just now. */
export function useCarry({ view, room, places, tabs, onTabDrop, onOutside, onDrop, onGone, after }: Carrying) {
  const [begun, setBegun] = useState<Begun | null>(null)
  const [carried, setCarried] = useState<Carried | null>(null)
  /** The same, and already what the page hasn't drawn yet. On a busy Mac Shift or letting go can come
      before the last move is drawn, and goes by where the pointer is now. */
  const latest = useRef<Carried | null>(null)
  const carry = (now: Carried | null) => {
    latest.current = now
    setCarried(now)
  }
  const stops = useRef<(() => void) | undefined>(undefined)
  /** The drag that is still going, set and cleared at once so only the first of `end` and `lost` runs. */
  const active = useRef<Begun | null>(null)

  useEffect(() => () => { stops.current?.() }, [])

  const isHeld = (one: Begun) =>
    view.page.tabs.includes(one.chat) && (one.by !== 'corner' || view.page.floats.some((float) => float.chat === one.chat))

  const landsAt = (one: Begun, x: number, y: number, isShift: boolean): Lands | undefined => {
    const { from } = one
    if (from && one.by === 'corner') return floatsAt(one.chat, { ...from, width: Math.max(from.width + x - one.x, LEAST.width), height: Math.max(from.height + y - one.y, LEAST.height) }, after)
    const page = places()?.getBoundingClientRect()
    const row = tabs.current?.getBoundingClientRect()
    if (!page || !room) return undefined
    if (row && y < row.bottom && y > row.top && x > row.left && x < row.right) return one.by === 'tab' && !onTabDrop ? undefined : { at: 'tabs' }
    const [left, top] = [x - page.left, y - page.top]
    if (left < 0 || top < 0 || left > room.width || top > room.height) return undefined
    // One that floats goes on floating, and with Shift it lands. One that stands does it the
    // other way round.
    if (!onTabDrop && (from ? !isShift : isShift)) {
      return floatsAt(one.chat, from ? { ...from, left: from.left + x - one.x, top: from.top + y - one.y } : { left: left - 120, top: top - 20, width: 510, height: 480 }, after)
    }
    return placeAt(view, one.chat, room, left, top, after)
  }
  const carryAt = (one: Begun, x: number, y: number, isShift: boolean): Carried => {
    const lands = landsAt(one, x, y, isShift)
    return {
      chat: one.chat,
      x,
      y,
      isShift,
      isFloat: one.from !== undefined && (one.by === 'corner' || lands?.at === 'float'),
      lands,
    }
  }
  const go = useEffectEvent((event: PointerEvent) => {
    if (!begun || active.current !== begun || !isHeld(begun)) return
    const { clientX: x, clientY: y } = event
    if (!latest.current && Math.hypot(x - begun.x, y - begun.y) < FAR) return
    carry(carryAt(begun, x, y, event.shiftKey))
  })
  const shift = useEffectEvent((isShift: boolean) => {
    const now = latest.current
    if (!begun || !now || active.current !== begun || !isHeld(begun)) return
    carry(carryAt(begun, now.x, now.y, isShift))
  })
  const end = useEffectEvent((isDone: boolean, up?: PointerEvent, waitsForUp = false) => {
    if (!begun || active.current !== begun) return
    active.current = null
    const now = latest.current
    const cannotDrop = isDone && now !== null && !isHeld(begun)
    if (isDone && now && !cannotDrop) {
      const lands = up ? landsAt(begun, up.clientX, up.clientY, up.shiftKey) : now.lands
      if (lands?.at === 'tabs' && begun.by === 'tab' && onTabDrop) onTabDrop(now.chat, up?.clientX ?? now.x, up?.clientY ?? now.y)
      else if (lands) onDrop(now.chat, lands)
      else if (begun.by !== 'corner') onOutside?.(now.chat, up?.clientX ?? now.x, up?.clientY ?? now.y)
    }
    // The press that comes with letting go is the end of the move, and no press on a tab. Neither
    // is it after Esc, also if nothing had moved yet.
    if (now || waitsForUp) {
      stops.current?.()
      stops.current = stopClick(waitsForUp, () => { stops.current = undefined })
    }
    const { chat } = begun
    const isMissing = cannotDrop && !view.page.tabs.includes(chat)
    setBegun(null)
    carry(null)
    if (cannotDrop) {
      restKeys()
      if (isMissing) onGone?.(chat)
    }
  })
  // The chat that is held went away, or one resized by its corner stopped floating.
  const isGone = begun !== null && !isHeld(begun)
  const lost = useEffectEvent(() => {
    if (!begun || active.current !== begun || isHeld(begun)) return
    const { chat } = begun
    const wasCarried = latest.current !== null
    const isMissing = !view.page.tabs.includes(chat)
    end(false, undefined, wasCarried)
    if (!wasCarried) return
    restKeys()
    if (isMissing) onGone?.(chat)
  })
  useEffect(() => {
    if (!isGone) return
    // Nothing is shown in the hand from the first picture on (`isGone` below). This only tidies up.
    let isStill = true
    queueMicrotask(() => {
      if (isStill) lost()
    })
    return () => {
      isStill = false
    }
  }, [isGone])
  // The window gets smaller, or another one changes the page, while the pointer stands still.
  const again = useEffectEvent(() => {
    const now = latest.current
    if (begun && now && active.current === begun && isHeld(begun)) carry(carryAt(begun, now.x, now.y, now.isShift))
  })
  const isCarried = carried !== null
  useEffect(() => {
    if (!isCarried || isGone) return
    const soon = window.setTimeout(() => { again() }, 0)
    return () => { window.clearTimeout(soon) }
  }, [isCarried, isGone, view, room])
  const isBegun = begun !== null
  useEffect(() => {
    if (!isBegun) return
    const listening = new AbortController()
    const { signal } = listening
    window.addEventListener('pointermove', (event) => { go(event) }, { signal })
    window.addEventListener('pointerup', (event) => { end(true, event) }, { signal })
    window.addEventListener('pointercancel', () => { end(false) }, { signal })
    window.addEventListener('blur', () => { end(false) }, { signal })
    window.addEventListener('keydown', (event) => {
      if (!active.current) return
      if (event.key === 'Shift') {
        if (!event.repeat) shift(true)
        return
      }
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      end(false, undefined, true)
    }, { signal, capture: true })
    window.addEventListener('keyup', (event) => {
      if (event.key === 'Shift') shift(event.shiftKey)
    }, { signal, capture: true })
    return () => { listening.abort() }
  }, [isBegun])

  return {
    carried: isGone ? null : carried,
    byHead: begun?.by === 'head',
    begin: (chat: number, event: { clientX: number; clientY: number; button: number }, by: Grip) => {
      if (event.button !== 0 || !view.page.tabs.includes(chat)) return
      const isFloat = view.page.floats.some((one) => one.chat === chat)
      if (by === 'corner' && !isFloat) return
      const next: Begun = { chat, x: event.clientX, y: event.clientY, from: isFloat && by !== 'tab' ? view.rects.get(chat) : undefined, by }
      active.current = next
      setBegun(next)
    },
  }
}

/** Stops the click that comes when the button is let go. After Esc the button is still held, so
    this waits until it is let go (or until a new press starts if it was let go outside). */
function stopClick(waitsForUp: boolean, onEnd: () => void): () => void {
  const listening = new AbortController()
  const { signal } = listening
  let timer: number | undefined
  const stop = () => {
    window.clearTimeout(timer)
    listening.abort()
    onEnd()
  }
  window.addEventListener('click', (event) => {
    event.stopPropagation()
    event.preventDefault()
    stop()
  }, { capture: true, signal })
  const soon = () => { timer = window.setTimeout(stop, 0) }
  if (waitsForUp) {
    window.addEventListener('pointerup', soon, { capture: true, once: true, signal })
    window.addEventListener('pointercancel', stop, { capture: true, once: true, signal })
    window.addEventListener('blur', stop, { once: true, signal })
    window.addEventListener('pointerdown', stop, { capture: true, once: true, signal })
  } else soon()
  return stop
}

/** Where one floats if it is let go at this box: all of it in the room. Nowhere if it stays where it
    is, as the only chat on the page does. */
export function floatsAt(chat: number, box: Box, after: After): Lands | undefined {
  const { page, rects } = after(chat, floatAt(chat, box))
  const there = rects.get(chat)
  return there && page.floats.some((one) => one.chat === chat) ? { at: 'float', box: there } : undefined
}

/** The place under the pointer, and the box in which the chat would stand there. */
export function placeAt(view: View, chat: number, room: Room, left: number, top: number, after: After): Lands | undefined {
  const { page, rects } = view
  const docked = leaves(page.fills ?? page.places)
  const others = docked.filter((one) => one !== chat)
  if (others.length === 0) return undefined
  const lands = (side: TargetHere['side'], of: readonly number[], around: Box): Lands => {
    const target = targetHere(view, chat, { side, of }, room)
    const box = target.fits ? after(chat, putAt(chat, target)).rects.get(chat) : undefined
    return { at: 'place', target, box: box ?? (side === 'instead' ? around : half(around, side)) }
  }
  if (others.length > 1) {
    const all = { left: 0, top: 0, ...room }
    if (left < AT_EDGE) return lands('left', others, all)
    if (left > room.width - AT_EDGE) return lands('right', others, all)
    if (top < AT_EDGE) return lands('above', others, all)
    if (top > room.height - AT_EDGE) return lands('below', others, all)
  }
  const near = others.find((one) => {
    const box = rects.get(one)
    return box && left >= box.left && left <= box.left + box.width && top >= box.top && top <= box.top + box.height
  })
  const box = near === undefined ? undefined : rects.get(near)
  if (near === undefined || !box) return undefined
  const [x, y] = [(left - box.left) / box.width, (top - box.top) / box.height]
  const edges = [['left', x], ['right', 1 - x], ['above', y], ['below', 1 - y]] as const
  const [side, far] = edges.reduce((best, one) => (one[1] < best[1] ? one : best))
  return lands(far < NEAR ? side : 'instead', [near], box)
}

function half(box: Box, side: 'left' | 'right' | 'above' | 'below'): Box {
  const { left, top, width, height } = box
  if (side === 'left' || side === 'right') return { ...box, width: width / 2, left: side === 'left' ? left : left + width / 2 }
  return { ...box, height: height / 2, top: side === 'above' ? top : top + height / 2 }
}
