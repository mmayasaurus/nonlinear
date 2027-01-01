import { useEffect, useEffectEvent } from 'react'
import { toast, undoNewest } from '../../parts/toast.tsx'
import type { Going } from './router.tsx'
import { lastChange } from './undoing.tsx'

// What the window does with keys and buttons that the list of shortcuts doesn't have, because
// they are the same in every program on a Mac: Backspace, back and forward, ⌘Z for what a
// message offers, and a link that is pressed with ⌘.

/** Whether somebody writes there. The same as in the script that the app runs in every page,
    `NO_WAY_BACK` in crates/app/src/windows.rs. */
export function writesAt(at: EventTarget | null): boolean {
  if (at instanceof HTMLTextAreaElement) return !at.readOnly && !at.disabled
  if (at instanceof HTMLInputElement) {
    const other = ['button', 'checkbox', 'color', 'file', 'image', 'radio', 'range', 'reset', 'submit']
    return !other.includes(at.type) && !at.readOnly && !at.disabled
  }
  return at instanceof HTMLElement && at.isContentEditable
}

/** A link of the page itself that was pressed, and where it leads. */
function ownLink(at: EventTarget | null): string | undefined {
  const link = at instanceof Element ? at.closest('a[href]') : null
  if (!(link instanceof HTMLAnchorElement) || link.origin !== window.location.origin) return undefined
  return link.pathname + link.search
}

interface Does extends Going {
  /** Opens another window at an address of the page. It gives a promise that breaks with the
      server's sentence if no window was opened. */
  newWindow: (address: string) => Promise<unknown>
}

export function useOwnKeys({ to, back, forward, newWindow }: Does) {
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || event.isComposing) return
    const writes = writesAt(event.target)
    // In the Mac's web view Backspace leads to the page before, unless somebody writes. That
    // would take the screen away. This hears the key last, so a list can still use it.
    if (event.key === 'Backspace') {
      if (!writes) event.preventDefault()
      return
    }
    if (!event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return
    if (event.key === '[') {
      event.preventDefault()
      back()
    } else if (event.key === ']') {
      event.preventDefault()
      forward()
    } else if (event.key.toLowerCase() === 'z' && !writes && undoNewest(lastChange())) {
      // In a field ⌘Z is the field's own: it takes back what was typed.
      event.preventDefault()
    }
  })
  /** The fourth and fifth button of a mouse. */
  const onButton = useEffectEvent((event: MouseEvent) => {
    if (event.button !== 3 && event.button !== 4) return
    event.preventDefault()
    if (event.button === 3) back()
    else forward()
  })
  /** A link with ⌘, or with the middle button: the same screen in a second window. The web
      view would ask the app for a window of its own making, and the app refuses those. */
  const onPress = useEffectEvent((event: MouseEvent) => {
    const address = (event.metaKey || event.button === 1) && !event.defaultPrevented ? ownLink(event.target) : undefined
    if (address === undefined) return
    // Only this. If the link never heard of the press, React Aria would press it again by
    // itself a moment later, without the ⌘.
    event.preventDefault()
    newWindow(address).catch((why: unknown) => {
      toast({ text: 'No new window was opened.', note: why instanceof Error ? why.message : String(why), wrong: true })
    })
  })
  /** The app leads the window somewhere: its menu "Waiting on you", or a notice of the Mac
      that was pressed. Without this it would load the whole page anew. */
  const onGo = useEffectEvent((event: Event) => {
    const address: unknown = event instanceof CustomEvent ? event.detail : undefined
    if (typeof address !== 'string' || !/^\/(?!\/)/.test(address)) return
    event.preventDefault()
    to(address)
  })
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      onKey(event)
    }
    const button = (event: MouseEvent) => {
      onButton(event)
    }
    const press = (event: MouseEvent) => {
      onPress(event)
    }
    const go = (event: Event) => {
      onGo(event)
    }
    window.addEventListener('keydown', key)
    window.addEventListener('mouseup', button)
    // Before the link itself hears of it.
    window.addEventListener('click', press, true)
    window.addEventListener('auxclick', press, true)
    window.addEventListener('nonlinear:go', go)
    return () => {
      window.removeEventListener('keydown', key)
      window.removeEventListener('mouseup', button)
      window.removeEventListener('click', press, true)
      window.removeEventListener('auxclick', press, true)
      window.removeEventListener('nonlinear:go', go)
    }
  }, [])
}
