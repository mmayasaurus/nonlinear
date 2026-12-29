// Somebody is in the middle of a sentence, and their chat goes away: to the trash in another
// window, for example. They go on typing before they see it. `restKeys` in `parts/hanging.ts` rests
// until there is a pause, and whoever writes a sentence pauses often. So here every key of a
// sentence rests until they do something else on purpose.

import { isNowhere } from './leads-to.ts'

/** Tab and Esc are no part of a sentence, and neither is a command such as ⌘K. But what somebody
    who writes does with ⌘ is: ⌘Z would take back the newest thing in the window. */
function isTyped({ key, metaKey }: KeyboardEvent): boolean {
  if (['Tab', 'Escape', 'Shift', 'Alt', 'CapsLock', 'Meta', 'Control', 'Fn'].includes(key)) return false
  return !metaKey || key.length > 1 || key.toLowerCase() === 'z'
}

/** Holds back what is typed for as long as nothing has the keyboard but the page itself. It ends
    with a press, with Tab or Esc, or as soon as the keyboard is somewhere else. `isStillThere`:
    whether it is still in what goes away, where the words belong. Gives back what ends it. */
export function holdTyping(isStillThere: () => boolean): () => void {
  const until = new AbortController()
  const { signal } = until
  const end = () => { until.abort() }
  window.addEventListener('keydown', (event) => {
    if (isStillThere()) return
    if (!isNowhere()) end()
    else if (isTyped(event)) {
      event.preventDefault()
      event.stopImmediatePropagation()
    } else if (event.key === 'Tab' || event.key === 'Escape') end()
  }, { signal, capture: true })
  window.addEventListener('pointerdown', end, { signal, capture: true })
  return end
}
