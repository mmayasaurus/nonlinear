import { useEffect, useLayoutEffect, useRef, useSyncExternalStore, type ReactElement } from 'react'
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
  /** One thing that can still be done about it, such as "Undo that". */
  action?: { name: string; icon?: IconName; onPress: () => void }
  /** It stays until somebody closes it: something went wrong, and has to be read. */
  stays?: boolean
  /** It has gone, however: its time was over, it was closed, or what it offers was pressed.
      For whoever puts several things into one message, and has to know when to begin anew. */
  onGone?: () => void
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
  // Those that pass by share what is left. The oldest goes, but none that somebody is at, and
  // none with something to press: an Undo that is pushed out by the next message is no Undo.
  // The new one always comes, or nobody would see that something worked.
  const room = MOST - staying(shown).now.length
  const goes = words.stays || passing.length < room ? undefined : passing.find(({ isHeld, action }) => !isHeld && !action)
  set([...shown.filter((one) => one !== goes), { ...words, id, isHeld: false }])
  goes?.onGone?.()
  return () => {
    close(id)
  }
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
  }
}

function onChange(tell: () => void) {
  listeners.add(tell)
  return () => {
    listeners.delete(tell)
  }
}

/** Where toasts show. Once in the window, and always there: VoiceOver only reads out what
    is put into a place that it knows already. */
export function Toasts() {
  const all = useSyncExternalStore(onChange, () => shown, () => shown)
  const { now, waiting } = staying(all)
  return (
    <section
      className="toasts"
      aria-label="Messages"
      // While a dialog is open, React Aria hides the rest of the page from VoiceOver and
      // from the pointer. This isn't part of the rest.
      data-react-aria-top-layer
    >
      <div role="status" aria-live="polite" aria-relevant="additions" aria-atomic="false">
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
