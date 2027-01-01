// One clock for the whole page. A thousand times on the screen have one timer, and only
// what says something else now is drawn again.

/** How often it looks, in milliseconds. Nothing on a screen is later than this. */
const EVERY = 10_000

const listeners = new Set<() => void>()
const seconds = new Set<() => void>()
let told = 0
let now = Date.now()
let timer: ReturnType<typeof setInterval> | undefined

function tick(all = false) {
  now = Date.now()
  for (const tell of seconds) tell()
  if (all || now - told >= EVERY || now < told) {
    told = now
    for (const tell of listeners) tell()
  }
}

/** A page that nobody sees may sleep. Once it is seen again, its times are right. */
function onSeen() {
  if (document.visibilityState === 'visible') tick(true)
}

/** What the clock says, in UTC milliseconds. */
export function clockNow(): number {
  // Nobody has been listening, so nobody has kept it going.
  if (timer === undefined) now = Date.now()
  return now
}

/** Only run the clock every second while a short time is on screen. */
function listen(group: Set<() => void>, listener: () => void) {
  const faster = group === seconds && seconds.size === 0
  if (timer === undefined) {
    told = now = Date.now()
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onSeen)
  }
  group.add(listener)
  if (timer === undefined || faster) {
    clearInterval(timer)
    timer = setInterval(tick, seconds.size ? 1000 : EVERY)
    if (faster) tick()
  }
  return () => {
    group.delete(listener)
    if (seconds.size || (listeners.size && group !== seconds)) return
    clearInterval(timer)
    timer = listeners.size ? setInterval(tick, EVERY) : undefined
    if (timer === undefined && typeof document !== 'undefined') document.removeEventListener('visibilitychange', onSeen)
  }
}

export const onClock = (listener: () => void) => listen(listeners, listener)
export const onSecond = (listener: () => void) => listen(seconds, listener)
