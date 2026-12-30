import { useEffect, useEffectEvent, useRef, type RefObject } from 'react'
import { isKeyFor } from '../../keys.ts'
import { isComposing } from '../../parts/composing.ts'
import { WRITING } from '../shortcuts/use-shortcuts.ts'

// ↑, ↓, J and K on a page with a list. Nobody has to find the list with Tab first.

/** The list of a page, as React Aria draws it. It has its place in the window by itself. A small
    list in the middle of a page of settings has none, and there the arrows aren't for it. */
const LIST = ':is([role=grid], [role=treegrid], [role=listbox])[data-place]'
/** A plain list. It has no keys of its own, so the arrows go from line to line here. */
const PLAIN = '[data-plain-list]'

/** What takes the focus in a line of a plain list: what the line leads to, or the line. A button
    only if there is nothing else: in the history that is an Undo, and the next key can be Enter. */
const inLine = (line: HTMLElement) =>
  line.querySelector<HTMLElement>('a[href]') ?? (line.hasAttribute('tabindex') ? line : (line.querySelector<HTMLElement>('button:not(:disabled)') ?? undefined))

const linesOf = (plain: Element) => [...plain.querySelectorAll<HTMLElement>('[data-key]')].filter((line) => inLine(line) !== undefined)

const isBefore = (one: Element, other: Element) => (one.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0

/** While nothing on the page has the keyboard, the first of these keys goes to the line that
    somebody left last, or to the first one. J and K go where the arrows go, in every list. */
export function useListKeys(main: RefObject<HTMLElement | null>) {
  /** What was left last: the list, and in a plain one its line. */
  const last = useRef<{ list: Element; line: Element | null }>(undefined)

  /** Says whether there was a list to go to. */
  const enter = (frame: HTMLElement): boolean => {
    const hasLines = (one: Element) => (one.matches(PLAIN) ? linesOf(one).length > 0 : one.querySelector('[data-key]') !== null)
    // A column of the board can be empty since.
    const was = last.current && frame.contains(last.current.list) && hasLines(last.current.list) ? last.current : undefined
    const list = was?.list ?? [...frame.querySelectorAll(`${LIST}, ${PLAIN}`)].find(hasLines)
    if (!(list instanceof HTMLElement)) return false
    if (list.matches(PLAIN)) {
      const line = was?.line?.isConnected === true ? was.line : linesOf(list)[0]
      if (!(line instanceof HTMLElement)) return false
      inLine(line)?.focus()
    } else {
      // It knows by itself which of its lines had the focus, or which one is open.
      list.focus()
    }
    return true
  }

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    const frame = main.current
    if (event.defaultPrevented || !frame || isComposing(event)) return
    const isUp = isKeyFor('up', event, { repeats: true })
    if (!isUp && !isKeyFor('down', event, { repeats: true })) return
    // It has keys of its own.
    if (document.querySelector('.veil, .pop') !== null) return
    // Under the guide nobody sees the list.
    if (frame.closest('[data-guide=over]') !== null) return
    const at = document.activeElement
    // A plain list can have the focus as a whole, such as after its menu.
    if (at === null || at === document.body || at === frame || at.matches(PLAIN)) {
      if (enter(frame)) event.preventDefault()
      return
    }
    if (!frame.contains(at) || at.closest(WRITING) !== null) return
    const plain = at.closest(PLAIN)
    if (plain) {
      const lines = linesOf(plain)
      const next = isUp
        ? lines.findLast((line) => !line.contains(at) && isBefore(line, at))
        : lines.find((line) => !line.contains(at) && isBefore(at, line))
      if (next) inLine(next)?.focus()
      event.preventDefault()
    } else if (event.key.length === 1 && at.closest(LIST)) {
      event.preventDefault()
      at.dispatchEvent(new KeyboardEvent('keydown', { key: isUp ? 'ArrowUp' : 'ArrowDown', bubbles: true, cancelable: true }))
    }
  })
  const onFocus = useEffectEvent((event: FocusEvent) => {
    const at = event.target
    if (!(at instanceof Element) || main.current?.contains(at) !== true) return
    const list = at.closest(`${LIST}, ${PLAIN}`)
    if (list) last.current = { list, line: at.closest('[data-key]') }
  })
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      onKey(event)
    }
    const focus = (event: FocusEvent) => {
      onFocus(event)
    }
    window.addEventListener('keydown', key)
    window.addEventListener('focusin', focus)
    return () => {
      window.removeEventListener('keydown', key)
      window.removeEventListener('focusin', focus)
    }
  }, [])
}
