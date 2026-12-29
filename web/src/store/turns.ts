import { Lost } from './carrier.ts'
import { words } from './words.ts'

/** So many at a time, and the others wait for their turn, in the order in which they came. */
export class Turns {
  #free: number
  readonly #waiting: (() => void)[] = []

  constructor(atOnce: number) {
    this.#free = atOnce
  }

  /** Whether there is a turn right now. Then it is taken. */
  take(): boolean {
    if (this.#free === 0) return false
    this.#free -= 1
    return true
  }

  /** Comes with the turn. It breaks if `until` ends first. */
  wait(until: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
      const go = () => {
        until.removeEventListener('abort', leave)
        resolve()
      }
      const leave = () => {
        const at = this.#waiting.indexOf(go)
        if (at >= 0) this.#waiting.splice(at, 1)
        reject(new Lost(words.noAnswer))
      }
      if (until.aborted) {
        leave()
        return
      }
      this.#waiting.push(go)
      until.addEventListener('abort', leave, { once: true })
    })
  }

  /** The turn is over. The next one begins. */
  end() {
    const next = this.#waiting.shift()
    if (next) next()
    else this.#free += 1
  }
}
