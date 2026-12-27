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
/** Those that wait for a second try. */
const again = new Set<() => void>()
/** The one whose turn it is. It hasn't been drawn yet. */
let told: (() => void) | undefined
let timer: ReturnType<typeof setTimeout> | undefined

/** For a text for which nothing is left. It is told when its turn comes: one at a time, and
    after one that took long the page has the next seconds for itself. A second try can take
    longer than a first one, so it waits until no first one is left and nothing was drawn for
    a while. Gives back what ends the waiting. */
export function waitForTurn(tell: () => void, isSecondTry = false): () => void {
  const line = isSecondTry ? again : waiting
  line.add(tell)
  plan()
  return () => {
    line.delete(tell)
    if (told === tell) told = undefined
  }
}

/** A text that took less than this isn't worth a rest, in milliseconds. */
const LITTLE = 50

function plan() {
  if (waiting.size + again.size > 0) timer ??= setTimeout(next, LITTLE)
}

function next() {
  timer = undefined
  const isQuiet = performance.now() - began >= WITHIN
  const line = waiting.size > 0 ? waiting : again
  const isRested = line === again ? isQuiet : spent < LITTLE || isQuiet
  const [tell] = line
  if (isRested && tell && !told) {
    line.delete(tell)
    told = tell
    renew()
    tell()
  }
  plan()
}
