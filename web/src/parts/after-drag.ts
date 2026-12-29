// While something is dragged, the page doesn't hear that the button of the mouse was let go. So
// WebKit takes the next press for a second button of a mouse that is still held: it sends a
// `mousedown`, and no `pointerdown`. Everything of React Aria waits for that one, and the first
// press after a drag would do nothing. This sends the one that is missing. Where WebKit sends it
// by itself, it does nothing. Whoever makes something that can be dragged imports this file.
// `web/tests/calendar.spec.ts` presses right after a drag.

/** Something was dragged, and no press has come since. */
let isOwed = false

function onMouseDown(event: MouseEvent) {
  if (!isOwed) return
  isOwed = false
  const { bubbles, cancelable, composed, button, buttons, clientX, clientY, screenX, screenY, detail, metaKey, ctrlKey, altKey, shiftKey } = event
  const missing = new PointerEvent('pointerdown', {
    bubbles, cancelable, composed, button, buttons, clientX, clientY, screenX, screenY, detail, metaKey, ctrlKey, altKey, shiftKey,
    pointerId: 1, pointerType: 'mouse', isPrimary: true, width: 1, height: 1,
  })
  // As the browser does it: whoever stops the one stops the other.
  if (event.target?.dispatchEvent(missing) === false) event.preventDefault()
}

/** For the `onDragEnd` of whatever is moved with the keys, with the `dragAndDropHooks` of its list:
    whether the line that the keyboard holds went away, in another window for example. React Aria
    tells of an end then, but goes on by itself: it takes every key, and most of the page is locked,
    until somebody presses Esc. It has no other way to end it. Its real end comes here at once, and
    calls `onDragEnd` once more: that one counts. */
export function endsLostDrag({ isVirtualDragging }: { isVirtualDragging?: () => boolean }): boolean {
  if (!isVirtualDragging?.()) return false
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
  return true
}

const ON = Symbol.for('nonlinear.after-drag')

function watch() {
  const there = window as unknown as Record<symbol, AbortController | undefined>
  // The page loads this once. While it is being developed, a changed file comes anew.
  there[ON]?.abort()
  const listening = new AbortController()
  there[ON] = listening
  const always = { capture: true, signal: listening.signal }
  window.addEventListener('dragstart', () => { isOwed = true }, always)
  window.addEventListener('pointerdown', () => { isOwed = false }, always)
  window.addEventListener('mousedown', onMouseDown, always)
}

if (typeof window !== 'undefined') watch()
