// One clock for the whole page. A thousand times on the screen have one timer, and only
// what says something else now is drawn again.

/** How often it looks, in milliseconds. Nothing on a screen is later than this. */
const EVERY = 10_000

const listeners = new Set<() => void>()
let now = Date.now()
let timer: ReturnType<typeof setInterval> | undefined

function tick() {
  now = Date.now()
  for (const tell of listeners) tell()
}

/** A page that nobody sees may sleep. Once it is seen again, its times are right. */
function onSeen() {
  if (document.visibilityState === 'visible') tick()
}

/** What the clock says, in UTC milliseconds. */
export function clockNow(): number {
  // Nobody has been listening, so nobody has kept it going.
  if (timer === undefined) now = Date.now()
  return now
}

/** Tells `listener` when the time has moved on. Gives back what ends that. */
export function onClock(listener: () => void): () => void {
  if (timer === undefined) {
    now = Date.now()
    timer = setInterval(tick, EVERY)
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onSeen)
  }
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
    if (listeners.size > 0) return
    clearInterval(timer)
    timer = undefined
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onSeen)
  }
}
