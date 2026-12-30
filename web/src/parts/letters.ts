// No letter is lost while the page is drawn.
//
// React hears of a letter in two halves: once on the way down to the field, and once on the way
// up. Only on the way up does it compare the field with what it has drawn, and tell us. In between
// the browser lets waiting promises go on. If the server's answer is one of them, React takes it
// for a part of the letter and draws at once: it puts the field back to what stood there before.
// On the way up nothing seems to have changed then, and nobody is ever told of the letter
// (react-dom 19.3.1). It can happen in any field, when an answer comes in the middle of a letter.
//
// So we hand the letter on ourselves. Nothing waiting goes on while a script of the page is at
// work, so React hears both halves at once, and the letter is written down before anything is drawn.

const ON = Symbol.for('nonlinear.letters')

/** The same event once more, for the page. A slider has one without any text. */
function again(event: Event): Event {
  const { bubbles, composed } = event
  if (!(event instanceof InputEvent)) return new Event('input', { bubbles, composed })
  const { data, dataTransfer, inputType, isComposing, detail } = event
  return new InputEvent('input', { bubbles, composed, data, dataTransfer, inputType, isComposing, detail })
}

/** The first who hears of it: before the window there is nobody. */
function handOn() {
  const there = window as unknown as Record<symbol, AbortController | undefined>
  // The page loads this once. While it is being developed, a changed file comes anew.
  there[ON]?.abort()
  const listening = new AbortController()
  there[ON] = listening
  const take = (event: Event) => {
    const { target, isTrusted } = event
    // Ours comes by here too, and goes on.
    if (!isTrusted || !(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) return
    event.stopImmediatePropagation()
    target.dispatchEvent(again(event))
  }
  window.addEventListener('input', take, { capture: true, signal: listening.signal })
}

if (typeof window !== 'undefined') handOn()

export {}
