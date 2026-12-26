// A page can have hundreds of texts. All that are drawn within a few seconds share half a
// second, or twenty that take half a second each would hold the window up for ten.

/** In milliseconds. When nothing happens for longer than that, a person notices. */
export const SHARE = 500
const WITHIN = 3_000

let began = -Infinity
let spent = 0

/** What is left for the texts that are drawn now. */
export function left(): number {
  if (performance.now() - began >= WITHIN) renew()
  return SHARE - spent
}

export function renew() {
  began = performance.now()
  spent = 0
}

export function spend(much: number) {
  spent += much
  told = undefined
}

const waiting = new Set<() => void>()
/** The one whose turn it is. It hasn't been drawn yet. */
let told: (() => void) | undefined
let timer: ReturnType<typeof setTimeout> | undefined

/** For a text for which nothing is left. It is told when its turn comes: one at a time, and
    after one that took long the page has the next seconds for itself. Gives back what ends
    the waiting. */
export function waitForTurn(tell: () => void): () => void {
  waiting.add(tell)
  plan()
  return () => {
    waiting.delete(tell)
    if (told === tell) told = undefined
  }
}

/** A text that took less than this isn't worth a rest, in milliseconds. */
const LITTLE = 50

function plan() {
  if (waiting.size > 0) timer ??= setTimeout(next, LITTLE)
}

function next() {
  timer = undefined
  const isRested = spent < LITTLE || performance.now() - began >= WITHIN
  const [tell] = waiting
  if (isRested && tell && !told) {
    waiting.delete(tell)
    told = tell
    renew()
    tell()
  }
  plan()
}
