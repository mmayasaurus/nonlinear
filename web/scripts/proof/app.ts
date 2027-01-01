import { spawn, type ChildProcess } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { Copy, folder, target } from './copy.ts'

// The finished app with its real windows, as `crates/app/tests/tries.rs` starts it: a build that takes
// orders on standard input, with a home and a data folder of its own. Nothing of whoever sits at
// this Mac is touched, but its windows are on the screen.

const program = join(target, 'tries/release/nonlinear-app')
/** What only a build for tries has in it, see `crates/app/src/trial.rs`. Any other would take no
    orders, and could open the everyday data. */
const FOR_TRIES = 'This copy of Nonlinear takes orders from tries.'

type Orders = (order: Record<string, unknown>) => Promise<unknown>
interface Seen { visible: boolean }

export const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function until<T>(what: string, look: () => Promise<T | undefined>, ms = 60_000): Promise<T> {
  for (const end = Date.now() + ms; Date.now() < end; await wait(10)) {
    const found = await look()
    if (found !== undefined) return found
  }
  throw new Error(`waited too long for ${what}`)
}

export class App extends Copy {
  readonly #send: Orders
  /** The first window, which only hides when it is closed. */
  readonly first: string
  #more = 0

  private constructor(child: ChildProcess, first: string, data: { top: string; data: string }, send: Orders, label: string) {
    super(child, first, data.top, data.data)
    this.#send = send
    this.first = label
  }

  static async open(issues = 0, there?: { top: string; data: string }): Promise<App> {
    if (!readFileSync(program).includes(FOR_TRIES)) throw new Error(`${program} isn’t a build for tries, so it wasn’t started.`)
    const place = there ?? (await folder(issues))
    const home = join(place.top, 'home')
    mkdirSync(home, { recursive: true })
    const child = spawn(program, [], { env: { HOME: home, TMPDIR: place.top, NONLINEAR_HOME: place.data, NONLINEAR_PORT: '0' }, stdio: ['pipe', 'pipe', 'pipe'] })
    const waiting = new Map<number, (answer: unknown) => void>()
    const failing = new Map<number, (why: Error) => void>()
    child.once('exit', () => { for (const fail of [...failing.values()]) fail(new Error('the app has ended')) })
    createInterface(child.stdout).on('line', (line) => {
      try {
        const { to, answer } = JSON.parse(line) as { to?: number; answer?: unknown }
        if (to !== undefined) waiting.get(to)?.(answer)
      } catch {
        // Half a line. Whoever waits for it hears that there was no answer.
      }
    })
    let count = 0
    const send: Orders = (order) => new Promise((resolve, reject) => {
      const id = ++count
      const over = () => { clearTimeout(late); waiting.delete(id); failing.delete(id) }
      const fail = (why: Error) => { over(); reject(why) }
      const late = setTimeout(() => { fail(new Error(`no answer to ${JSON.stringify(order).slice(0, 200)}`)) }, 60_000)
      waiting.set(id, (answer) => { over(); resolve(answer) })
      failing.set(id, fail)
      if (child.exitCode !== null || child.signalCode !== null) {
        fail(new Error('the app has ended'))
        return
      }
      child.stdin.write(`${JSON.stringify({ ...order, id })}\n`)
    })
    try {
      const label = await until('the first window', async () =>
        Object.entries((await send({ do: 'windows' })) as Record<string, Seen>).find(([name, { visible }]) => name.startsWith('page-') && visible)?.[0])
      const key = await until('the page', async () => {
        const found = await send({ do: 'js', window: label, code: 'window.keptKey ? location.origin + "/#key=" + window.keptKey : ""' })
        return typeof found === 'string' && found.startsWith('http') ? found : undefined
      })
      return new App(child, key, place, send, label)
    } catch (why) {
      child.kill('SIGTERM')
      throw why
    }
  }

  js = (window: string, code: string): Promise<unknown> => this.#send({ do: 'js', window, code })
  order = (what: string, window: string): Promise<unknown> => this.#send({ do: what, window })

  /** Another window, as the menu of a tab opens one. Gives back its label, without waiting for its page. */
  async another(address: string): Promise<string> {
    await this.call({ window: { new_window: { address } } })
    return `more-${String(this.#more++)}`
  }

  /** Until this is true in a window. */
  shows = (window: string, code: string): Promise<true> => until(code, async () => ((await this.js(window, `Boolean(${code})`)) === true ? true : undefined), 30_000).catch(async (why: unknown) => {
    throw new Error(`${window}: ${String(why)}. It shows: ${String(await this.js(window, 'location.pathname + " " + document.body?.innerText.slice(0, 300)'))}`)
  })
}
