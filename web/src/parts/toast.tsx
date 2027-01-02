import { useEffect, useLayoutEffect, useRef, useSyncExternalStore, type ReactElement, type ReactNode, type RefObject } from 'react'
import type { IconName } from '../icons/icons.ts'
import { StatusMark } from '../icons/marks.tsx'
import { AnyWords } from './any-words.tsx'
import { Button, IconButton, Lead } from './button.tsx'
import { focusAfter } from './hanging.ts'
import './toast.css'

export interface ToastWords {
  /** What happened, in one sentence. */
  text: string
  /** A second, quiet line: what else is so now, or why something was refused. */
  note?: string
  /** It didn't work. Then it is red. */
  wrong?: boolean
  /** Before the words. Without one it is the mark of something done, or of something wrong. */
  icon?: IconName | ReactElement
  /** One thing that can still be done about it, such as "Undo that". With the icon `undo` it
      takes something back, and ⌘Z does the same as a press on it. */
  action?: { name: string; icon?: IconName; onPress: () => void }
  /** It stays until somebody closes it: something went wrong, and has to be read. */
  stays?: boolean
  /** It has gone, however: its time was over, it was closed, or what it offers was pressed.
      For whoever puts several things into one message, and has to know when to begin anew. */
  onGone?: () => void
  /** What it offers is nowhere else: words that were thrown away come back by this Undo or
      not at all. Then nothing pushes it out, for its whole time. Whoever sets this shows
      never more than one such message, and puts into it what comes after. The undo of a
      change to an issue is in its history too, and doesn't need this. */
  onlyWayBack?: boolean
}
/** `isHeld`: somebody is at it, with the pointer or the keyboard. `at`: when it came. */
type Shown = ToastWords & { id: number; isHeld: boolean; at: number }

/** How long one stays, in milliseconds. With more to read, or something to press, there is
    more time. */
const SHORT = 6_000
const LONG = 12_000
/** More than this would cover the page. */
const MOST = 3
/** In milliseconds. For so long nothing pushes out a message with something to press:
    nobody has read it yet. After that it can go like any other, so six quick changes are
    not six messages for twelve seconds. */
const YOUNG = 5_000

let shown: readonly Shown[] = []
/** What is in sight. A message that comes during a press could push what is pressed away, or lie
    on it, and the press would be lost. So it comes right after it. */
let inSight = shown
let isPressing = false
let last = 0
const listeners = new Set<() => void>()

function set(next: readonly Shown[]) {
  shown = next
  if (!isPressing) tellAll()
}

function tellAll() {
  inSight = shown
  for (const tell of listeners) tell()
}

/** Those that stay, the first three of them. The others wait until one is closed. */
function staying(all: readonly Shown[]) {
  const stays = all.filter((one) => one.stays)
  return { now: stays.slice(0, MOST), waiting: Math.max(0, stays.length - MOST) }
}

/** Says something at the bottom of the window, from anywhere. Gives back what takes it
    away again. */
export function toast(words: ToastWords): () => void {
  const id = ++last
  set([...shown, { ...words, id, isHeld: false, at: performance.now() }])
  // One that stays pushes nothing out: it waits for its turn if there are too many.
  if (!words.stays) makeRoom()
  return () => {
    close(id)
  }
}

/** Does what the newest message offers to take back, and takes the message away: for ⌘Z.
    Says whether there was one. `since`: when something was changed last. A message from before that
    is about something older, and isn't what ⌘Z is for now. */
export function undoNewest(since = 0): boolean {
  const one = shown.findLast(({ action }) => action?.icon === 'undo')
  if (!one?.action || one.at < since) return false
  close(one.id)
  one.action.onPress()
  return true
}

let young: ReturnType<typeof setTimeout> | undefined

/** Those that pass by share what those that stay leave of the three places. While there are
    more, the oldest goes. But not one that somebody is at, not one with something to press
    in its first five seconds, and never the only way back to something. And not the newest passing one:
    it always comes, or nobody would see that something worked. So there can be more than
    three for a moment, and never for longer than five seconds. */
function makeRoom() {
  const now = performance.now()
  const mayGo = ({ isHeld, action, onlyWayBack, at }: Shown) => !isHeld && !onlyWayBack && (!action || now - at >= YOUNG)
  for (;;) {
    const passing = shown.filter(({ stays }) => !stays)
    const room = Math.max(1, MOST - staying(shown).now.length)
    const goes = passing.length > room ? passing.slice(0, -1).find(mayGo) : undefined
    if (!goes) break
    set(shown.filter((one) => one !== goes))
    goes.onGone?.()
  }
  // Once more when the next one with something to press is old enough.
  clearTimeout(young)
  const next = shown.filter(({ stays, action, onlyWayBack, at }) => !stays && action && !onlyWayBack && now - at < YOUNG).map(({ at }) => at + YOUNG - now)
  young = next.length > 0 ? setTimeout(makeRoom, Math.min(...next)) : undefined
}

function close(id: number) {
  const goes = shown.find((one) => one.id === id)
  if (!goes) return
  set(shown.filter((one) => one !== goes))
  goes.onGone?.()
}

function hold(id: number, isHeld: boolean) {
  if (shown.some((one) => one.id === id && one.isHeld !== isHeld)) {
    set(shown.map((one) => (one.id === id ? { ...one, isHeld } : one)))
    // Nobody is at it any more: it may have been in the way of the others.
    if (!isHeld) makeRoom()
  }
}

function onChange(tell: () => void) {
  listeners.add(tell)
  return () => {
    listeners.delete(tell)
  }
}

const bars = new Set<HTMLElement>()

function tellHowFarAbove() {
  const { style, dataset } = document.documentElement
  if (bars.size === 0) {
    style.removeProperty('--toasts-above')
    delete dataset['barBelow']
    return
  }
  dataset['barBelow'] = ''
  // Where a bar stands while nothing stays. What stays moves the whole page up, and the bar with it.
  const moved = Math.max(0, reach - 8)
  const above = [...bars].map((bar) => window.innerHeight - bar.getBoundingClientRect().top - moved - 20)
  style.setProperty('--toasts-above', `${String(Math.max(0, ...above.map(Math.round)))}px`)
}

/** For a bar at the bottom of the window that has buttons, such as the one for several issues:
    messages come above it and not on top of it, and lie behind what its buttons
    open. Two pages side by side each have one: the messages stay above both. */
export function useBelowToasts(bar: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const { current } = bar
    if (!current) return
    bars.add(current)
    const watching = new ResizeObserver(tellHowFarAbove)
    watching.observe(current)
    return () => {
      watching.disconnect()
      bars.delete(current)
      tellHowFarAbove()
    }
  }, [bar])
}

/** How high what stays reaches, as the page was told last. */
let reach = 0

/** Tells the page how high what stays reaches, from the bottom of the window. Above a bar the
    messages that only pass by count too: the page ends above all of them, and the bar with it. */
function tellHowHigh(place: HTMLElement) {
  // The page would move away under the pointer, and the press would be lost.
  if (isPressing) return
  const first = place.querySelector<HTMLElement>('.not-saved-bar, .toast[data-stays]')
  place.toggleAttribute('data-low', first !== null)
  const from = document.documentElement.dataset['barBelow'] === undefined ? first?.offsetTop ?? 0 : 0
  reach = first ? Math.ceil(place.offsetHeight - from + Number.parseFloat(getComputedStyle(place).bottom)) : 0
  document.documentElement.style.setProperty('--stays-below', `${String(reach)}px`)
}

/** Where toasts show. Once in the window, and always there: VoiceOver only reads out what
    is put into a place that it knows already. `children` stay above them, such as a
    `NotSavedBar`, and no toast ever pushes those out. */
export function Toasts({ children }: { children?: ReactNode }) {
  const all = useSyncExternalStore(onChange, () => inSight, () => inSight)
  const { now, waiting } = staying(all)
  const place = useRef<HTMLElement>(null)
  // What stays here until somebody does something about it would lie on the foot of a dialog,
  // and a press there would meet it and not the button. So a dialog ends above it: the page is
  // told how high it reaches, from the bottom of the window. What only passes by is not
  // counted, unless it stands below something that stays.
  useLayoutEffect(() => {
    if (place.current) tellHowHigh(place.current)
  })
  // Its words can break into more lines when the window gets narrower. It is watched once, and not
  // anew with each drawing: React can draw while the browser is telling sizes, as React Aria's long
  // lists make it do, and whoever begins to watch then is told too late. The browser complains of it.
  useLayoutEffect(() => {
    const { current } = place
    if (!current) return
    const watching = new ResizeObserver(() => { tellHowHigh(current) })
    watching.observe(current)
    const listening = new AbortController()
    const { signal } = listening
    let longest: ReturnType<typeof setTimeout> | undefined
    const over = () => {
      clearTimeout(longest)
      isPressing = false
      if (inSight !== shown) tellAll()
      if (!signal.aborted) tellHowHigh(current)
    }
    let from = { x: 0, y: 0 }
    window.addEventListener('pointerdown', ({ button, ctrlKey, clientX, clientY }) => {
      clearTimeout(longest)
      from = { x: clientX, y: clientY }
      // The menu of the browser doesn't say when the button is let go.
      isPressing = button === 0 && !ctrlKey
      // Nor does the browser always say it. Nothing waits longer than a slow press takes.
      if (isPressing) longest = setTimeout(over, 1000)
    }, { capture: true, signal })
    // Whoever moves something presses no button.
    window.addEventListener('pointermove', ({ clientX, clientY }) => {
      if (isPressing && Math.hypot(clientX - from.x, clientY - from.y) > 5) over()
    }, { capture: true, signal })
    // The click comes after the pointer is let go, and a message to oneself after the click. After a drag there is none.
    const after = new MessageChannel()
    after.port1.onmessage = over
    for (const end of ['pointerup', 'pointercancel', 'dragstart']) {
      window.addEventListener(end, () => { after.port2.postMessage(null) }, { capture: true, signal })
    }
    return () => {
      watching.disconnect()
      listening.abort()
      after.port1.close()
      clearTimeout(longest)
      isPressing = false
      reach = 0
      document.documentElement.style.removeProperty('--stays-below')
    }
  }, [])
  return (
    <section
      ref={place}
      className="toasts"
      aria-label="Messages"
      // While a dialog is open, React Aria hides the rest of the page from VoiceOver and
      // from the pointer. This isn't part of the rest.
      data-react-aria-top-layer
    >
      <div role="status" aria-live="polite" aria-relevant="additions" aria-atomic="false">
        {children}
        {all
          .filter((one) => !one.stays || now.includes(one))
          .map((one) => (
            <Toast key={one.id} {...one} />
          ))}
      </div>
      {waiting > 0 && <p className="toasts-more">and {waiting} more</p>}
    </section>
  )
}

function Toast({ id, isHeld, text, note, wrong = false, icon, action, stays = false }: Shown) {
  const box = useRef<HTMLDivElement>(null)
  /** What had the focus before something in here got it. */
  const before = useRef<HTMLElement>(null)
  useEffect(() => {
    // The time starts anew when nobody holds it any more.
    if (stays || isHeld) return
    const timer = setTimeout(close, action || note || wrong ? LONG : SHORT, id)
    return () => {
      clearTimeout(timer)
    }
  }, [id, stays, isHeld, action, note, wrong])
  // However it goes: if it has the focus, that goes back to where it was.
  const giveBack = () => {
    if (!box.current?.contains(document.activeElement)) return
    const { current } = before
    focusAfter(undefined)({ defaultTarget: current?.isConnected ? current : null })?.focus()
  }
  useLayoutEffect(() => giveBack, [])
  const leave = () => {
    giveBack()
    close(id)
  }
  return (
    <div
      ref={box}
      className="toast"
      data-stays={stays || undefined}
      // Somebody reads it, or is about to press.
      onPointerEnter={() => {
        hold(id, true)
      }}
      onPointerLeave={() => {
        hold(id, box.current?.contains(document.activeElement) ?? false)
      }}
      onFocus={({ relatedTarget: from }) => {
        if (from instanceof HTMLElement && !box.current?.contains(from)) before.current = from
        hold(id, true)
      }}
      onBlur={() => {
        hold(id, box.current?.matches(':hover') ?? false)
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return
        event.stopPropagation()
        leave()
      }}
    >
      <Lead icon={icon ?? <StatusMark kind={wrong ? 'stuck' : 'done'} silent />} size={18} />
      <span className="toast-words" data-wrong={wrong || undefined}>
        <span className={note ? 'toast-text toast-first' : 'toast-text'}><AnyWords>{text}</AnyWords></span>
        {note && <span className="toast-note"><AnyWords>{note}</AnyWords></span>}
      </span>
      {action && (
        <Button
          size="small"
          icon={action.icon}
          onPress={() => {
            leave()
            action.onPress()
          }}
        >
          {action.name}
        </Button>
      )}
      {stays && (
        <IconButton
          icon="close"
          label="Close"
          size={28}
          iconSize={14}
          onPress={leave}
        />
      )}
    </div>
  )
}
