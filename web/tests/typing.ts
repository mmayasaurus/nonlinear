import type { Locator } from '@playwright/test'

/** Time from an input event to the next paint, using the same five letters in every layout. */
export function letterTime(field: Locator) {
  return field.evaluate(async (one) => {
    const drawn = () => new Promise((done) => requestAnimationFrame(() => setTimeout(done)))
    const all: number[] = []
    for (const text of ['H', 'He', 'Hel', 'Hell', 'Hello']) {
      const letter = performance.now()
      // Past React, which notes what it has set itself, as a real letter is.
      Reflect.set(HTMLTextAreaElement.prototype, 'value', text, one)
      one.dispatchEvent(new Event('input', { bubbles: true }))
      await drawn()
      all.push(performance.now() - letter)
    }
    // The middle one: something else on a busy computer can come in between.
    return Math.round(all.toSorted((a, b) => a - b)[2] ?? Infinity)
  })
}
