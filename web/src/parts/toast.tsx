import { useEffect, useRef, useState, useSyncExternalStore, type ReactElement } from 'react'
import type { IconName } from '../icons/icons.ts'
import { StatusMark } from '../icons/marks.tsx'
import { Button, IconButton, Lead } from './button.tsx'
import './toast.css'

export interface ToastWords {
  /** What happened, in one sentence. */
  text: string
  /** Before the words. Without one it is the mark of something done. */
  icon?: IconName | ReactElement
  /** One thing that can still be done about it, such as "Undo that". */
  action?: { name: string; icon?: IconName; onPress: () => void }
  /** It stays until somebody closes it: something went wrong, and has to be read. */
  stays?: boolean
}
type Shown = ToastWords & { id: number }

/** How long one stays, in milliseconds. With something to press there is more time. */
const SHORT = 6_000
const LONG = 12_000
/** More than this would cover the page. The oldest goes first, but none that `stays`. */
const MOST = 3

let shown: readonly Shown[] = []
let last = 0
const listeners = new Set<() => void>()

function set(next: readonly Shown[]) {
  shown = next
  for (const tell of listeners) tell()
}

/** Says something at the bottom of the window, from anywhere. Gives back what takes it
    away again. */
export function toast(words: ToastWords): () => void {
  const id = ++last
  const goes = shown.length >= MOST ? shown.find(({ stays }) => !stays) : undefined
  set([...shown.filter((one) => one !== goes), { ...words, id }])
  return () => {
    close(id)
  }
}

function close(id: number) {
  if (shown.some((one) => one.id === id)) set(shown.filter((one) => one.id !== id))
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
  const now = useSyncExternalStore(onChange, () => shown, () => shown)
  return (
    <section
      className="toasts"
      aria-label="Messages"
      // While a dialog is open, React Aria hides the rest of the page from VoiceOver and
      // from the pointer. This isn't part of the rest.
      data-react-aria-top-layer
    >
      <div role="status" aria-live="polite" aria-relevant="additions" aria-atomic="false">
        {now.map((one) => (
          <Toast key={one.id} {...one} />
        ))}
      </div>
    </section>
  )
}

function Toast({ id, text, icon, action, stays = false }: Shown) {
  const [held, setHeld] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  /** What had the focus before something in here got it. */
  const before = useRef<HTMLElement>(null)
  useEffect(() => {
    // The time starts anew when nobody holds it any more.
    if (stays || held) return
    const timer = setTimeout(close, action ? LONG : SHORT, id)
    return () => {
      clearTimeout(timer)
    }
  }, [id, stays, held, action])
  const leave = () => {
    if (box.current?.contains(document.activeElement)) before.current?.focus()
    close(id)
  }
  return (
    <div
      ref={box}
      className="toast"
      // Somebody reads it, or is about to press.
      onPointerEnter={() => {
        setHeld(true)
      }}
      onPointerLeave={() => {
        setHeld(box.current?.contains(document.activeElement) ?? false)
      }}
      onFocus={({ relatedTarget: from }) => {
        if (from instanceof HTMLElement && !box.current?.contains(from)) before.current = from
        setHeld(true)
      }}
      onBlur={() => {
        setHeld(false)
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return
        event.stopPropagation()
        leave()
      }}
    >
      <Lead icon={icon ?? <StatusMark kind="done" silent />} size={18} />
      <span className="toast-words">{text}</span>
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
