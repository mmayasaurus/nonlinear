/** One line of saves for the same thing. A new thing can get a second key once the server gives
    it a number; moving the line keeps everything already waiting behind this save in order. */
interface Turn<T> {
  key: string
  tail: Promise<T | undefined>
}

/** The line of saves on its way for each thing, by its key. It belongs to the window and not to
    a page: whoever leaves and comes back still waits for what they sent before. */
const underWay = new Map<string, Turn<unknown>>()

/** Whether something is still on its way under `key`, also from before the page was opened again. */
export const isUnderWay = (key: string) => underWay.has(key)

/** Runs `does` after whatever is on its way under `key`, giving it what the last successful one
    saved (or nothing if none has succeeded yet). `moveTo` gives the line a new key once a new thing
    has its number, without disturbing anything already waiting behind it. */
export async function inTurn<T>(
  key: string,
  does: (before: T | undefined, moveTo: (other: string) => void) => Promise<T>,
): Promise<T> {
  const existing = underWay.get(key) as Turn<T> | undefined
  const turn: Turn<T> = existing ?? { key, tail: Promise.resolve(undefined) }
  if (!existing) underWay.set(key, turn)
  const before = turn.tail
  const moveTo = (other: string) => {
    if (other === turn.key || underWay.has(other)) return
    if (underWay.get(turn.key) === turn) underWay.delete(turn.key)
    turn.key = other
    underWay.set(other, turn)
  }
  const run = async (): Promise<T> => {
    const done = await before
    return does(done, moveTo)
  }
  // `run` waits at once, so `quiet` is on `turn.tail` before it goes on.
  const mine = run()
  // A no to this one keeps what the last successful one saved, so later saves still go on from it.
  const quiet: Promise<T | undefined> = mine.catch(() => before)
  turn.tail = quiet
  try {
    return await mine
  } finally {
    if (turn.tail === quiet && underWay.get(turn.key) === turn) underWay.delete(turn.key)
  }
}
