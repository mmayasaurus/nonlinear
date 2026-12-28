// Keys that an input method takes for itself.
//
// Whoever writes Japanese, Chinese or Korean puts a word together first, and Enter then takes
// the word that is proposed, Esc takes a proposal back, and Tab and the arrows go through the
// proposals. None of those keys is meant for the page: Enter may not send the form, and Esc
// may not close the window with the text in it.

interface Key {
  isComposing?: boolean
  keyCode?: number
  /** React and React Aria hand out their own event, with the browser's inside. */
  nativeEvent?: { isComposing?: boolean; keyCode?: number }
}

/** What a browser gives as `keyCode` for a key that an input method has taken. */
const TAKEN = 229

/** Whether this key belongs to a word that an input method is putting together.

    `isComposing` alone doesn't say so in WebKit: the Enter that takes a word comes after the
    word is done, with `isComposing` false and `keyCode` 229
    (https://bugs.webkit.org/show_bug.cgi?id=165004). That was mended, and the mend was taken
    back again (https://bugs.webkit.org/show_bug.cgi?id=311717). So both are asked.

    Nothing in a part or a screen has to ask this: such a key never gets that far, see below.
    It is for what listens at the window before anything else. */
export function isComposing(event: Key): boolean {
  const { isComposing: says, keyCode } = event.nativeEvent ?? event
  return says === true || keyCode === TAKEN || event.isComposing === true || event.keyCode === TAKEN
}

const ON = Symbol.for('nonlinear.composing')

/** No such key reaches the page: not a part, not React Aria, not a screen. The field still gets
    its letters, because the input method writes them, and not the key. */
function hold() {
  const there = window as unknown as Record<symbol, AbortController | undefined>
  // The page loads this once. While it is being developed, a changed file comes anew.
  there[ON]?.abort()
  const listening = new AbortController()
  there[ON] = listening
  const keep = (event: KeyboardEvent) => {
    if (isComposing(event)) event.stopImmediatePropagation()
  }
  for (const kind of ['keydown', 'keyup'] as const) window.addEventListener(kind, keep, { capture: true, signal: listening.signal })
}

if (typeof window !== 'undefined') hold()
