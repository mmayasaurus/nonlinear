// A clock that only moves when the program says so, so that a course is the same each time.
// It has to be imported before anything of the store.

interface Timer {
  at: number
  run: () => void
  every?: number
}

const realImmediate = globalThis.setImmediate
let now = 1_800_000_000_000
/** The time that has gone by, whatever the clock was set to meanwhile. */
let passed = 0
let last = 0
const timers = new Map<number, Timer>()

const set = (run: () => void, ms: number, every?: number): number => {
  const id = ++last
  timers.set(id, { at: now + Math.max(0, ms || 0), run, ...(every !== undefined && { every }) })
  return id
}

type Any = (...given: unknown[]) => void
Object.assign(globalThis, {
  setTimeout: (run: Any, ms = 0, ...given: unknown[]) => set(() => { run(...given) }, ms),
  setInterval: (run: Any, ms = 0, ...given: unknown[]) => set(() => { run(...given) }, ms, Math.max(1, ms)),
  clearTimeout: (id: number) => { timers.delete(id) },
  clearInterval: (id: number) => { timers.delete(id) },
})
Date.now = () => now
performance.now = () => passed

let ids = 0
globalThis.crypto.randomUUID = () =>
  `00000000-0000-4000-8000-${(++ids).toString(16).padStart(12, '0')}` as ReturnType<typeof crypto.randomUUID>

/** Lets everything run that waits for nothing but its turn. */
export async function settle() {
  for (let i = 0; i < 3; i++) await new Promise((resolve) => realImmediate(resolve))
}

/** Moves the clock on, and runs each timer at its time. */
export async function advance(ms: number) {
  const end = now + ms
  for (;;) {
    await settle()
    let next: [number, Timer] | undefined
    for (const one of timers) if (one[1].at <= end && (!next || one[1].at < next[1].at)) next = one
    if (!next) break
    const [id, timer] = next
    passed += Math.max(0, timer.at - now)
    now = Math.max(now, timer.at)
    if (timer.every === undefined) timers.delete(id)
    else timer.at = now + timer.every
    timer.run()
  }
  passed += Math.max(0, end - now)
  now = end
  await settle()
}

/** The Mac's clock is set to another time. Whatever waits goes on waiting for as long as it had
    left: a timer doesn't go by the time of day. */
export function jump(ms: number) {
  now += ms
  for (const timer of timers.values()) timer.at += ms
}

export const clock = { now: () => now, passed: () => passed, timers: () => timers.size }
