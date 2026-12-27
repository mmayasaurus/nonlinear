import { useEffect, useLayoutEffect, useRef, useSyncExternalStore, type ReactElement, type ReactNode } from 'react'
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
}
/** `isHeld`: somebody is at it, with the pointer or the keyboard. */
type Shown = ToastWords & { id: number; isHeld: boolean }

/** How long one stays, in milliseconds. With more to read, or something to press, there is
    more time. */
const SHORT = 6_000
const LONG = 12_000
/** More than this would cover the page. */
const MOST = 3

let shown: readonly Shown[] = []
let last = 0
const listeners = new Set<() => void>()

function set(next: readonly Shown[]) {
  shown = next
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
  const passing = shown.filter(({ stays }) => !stays)
  // Those that pass by share what is left. The oldest goes, but none that somebody is at.
  // The new one always comes, or nobody would see that something worked.
  const room = MOST - staying(shown).now.length
  const goes = words.stays || passing.length < room ? undefined : passing.find(({ isHeld }) => !isHeld)
  set([...shown.filter((one) => one !== goes), { ...words, id, isHeld: false }])
  return () => {
    close(id)
  }
}

/** Does what the newest message offers to take back, and takes the message away: for ⌘Z.
    Says whether there was one. */
export function undoNewest(): boolean {
  const one = shown.findLast(({ action }) => action?.icon === 'undo')
  if (!one?.action) return false
  close(one.id)
  one.action.onPress()
  return true
}

function close(id: number) {
  if (shown.some((one) => one.id === id)) set(shown.filter((one) => one.id !== id))
}

function hold(id: number, isHeld: boolean) {
  if (shown.some((one) => one.id === id && one.isHeld !== isHeld)) {
    set(shown.map((one) => (one.id === id ? { ...one, isHeld } : one)))
  }
}

function onChange(tell: () => void) {
  listeners.add(tell)
  return () => {
    listeners.delete(tell)
  }
}

/** Where toasts show. Once in the window, and always there: VoiceOver only reads out what
    is put into a place that it knows already. `children` stay above them, such as a
    `NotSavedBar`, and no toast ever pushes those out. */
export function Toasts({ children }: { children?: ReactNode }) {
  const all = useSyncExternalStore(onChange, () => shown, () => shown)
  const { now, waiting } = staying(all)
  const place = useRef<HTMLElement>(null)
  // What stays here until somebody does something about it would lie on the foot of a dialog,
  // and a press there would meet it and not the button. So a dialog ends above it: the page is
  // told how high it reaches, from the bottom of the window. What only passes by is not
  // counted, unless it stands below something that stays.
  useLayoutEffect(() => {
    const { current } = place
    if (!current) return
    const measure = () => {
      const first = current.querySelector<HTMLElement>('.not-saved-bar, .toast[data-stays]')
      const { bottom } = getComputedStyle(current)
      const reach = first ? current.offsetHeight - first.offsetTop + Number.parseFloat(bottom) : 0
      document.documentElement.style.setProperty('--stays-below', `${String(Math.ceil(reach))}px`)
    }
    measure()
    // Its words can break into more lines when the window gets narrower.
    const watching = new ResizeObserver(measure)
    watching.observe(current)
    return () => {
      watching.disconnect()
      document.documentElement.style.removeProperty('--stays-below')
    }
  })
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
