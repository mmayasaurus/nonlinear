import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { closeSync, existsSync, fsyncSync, mkdirSync, mkdtempSync, openSync, readFileSync, realpathSync, rmSync, writeSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { promisify } from 'node:util'
import { webkit, type Browser, type Page } from '@playwright/test'
import type { AnswerTo } from '../../src/store/calls.ts'
import type { Op } from '../../src/wire/Op.ts'

// The finished programs on a data folder of their own, for what is measured by hand: the server
// as it is built for a release, the real `non`, and windows in WebKit.

export const target = process.env['CARGO_TARGET_DIR'] ?? join(import.meta.dirname, '../../../target')
const built = {
  server: join(target, 'release/nonlinear-server'),
  non: join(target, 'release/non'),
  fills: join(target, 'debug/examples/test_copy'),
}

export interface Agent {
  name: string
  folder: string
}

export interface Said {
  code: number
  out: string
  err: string
}

/** Somewhere to begin: a folder for this run, with a data folder in it. */
export async function folder(issues: number): Promise<{ top: string; data: string }> {
  for (const program of Object.values(built)) if (!existsSync(program)) throw new Error(`${program} isn’t built. AGENTS.md says how, at “The proof of the window”.`)
  const top = realpathSync(mkdtempSync(join(tmpdir(), 'nonlinear-proof-')))
  const data = join(top, 'data')
  if (issues === 0) {
    mkdirSync(data, { mode: 0o700 })
    return { top, data }
  }
  const { stdout } = await promisify(execFile)(built.fills, ['finish', String(issues)], { env: { ...process.env, TMPDIR: top } })
  return { top, data: (JSON.parse(stdout.trim().split('\n').at(-1) ?? '') as { folder: string }).folder }
}

export class Copy {
  readonly #process: ChildProcess
  readonly #address: string
  readonly #key: string
  /** Everything of this run is in here: the data, and a folder for each agent. */
  readonly top: string
  readonly data: string
  log = ''

  protected constructor(child: ChildProcess, first: string, top: string, data: string) {
    this.#process = child
    const { origin, hash } = new URL(first)
    this.#address = origin
    this.#key = hash.replace('#key=', '')
    this.top = top
    this.data = data
    child.stderr?.on('data', (piece: Buffer) => { this.log = (this.log + piece.toString()).slice(-8_000) })
  }

  /** `issues`: so many come from the core's bench. Without any it is an empty folder. */
  static async start(issues = 0): Promise<Copy> {
    const { top, data } = await folder(issues)
    // Nothing of whoever starts this has a say.
    const child = spawn(built.server, ['--window-for-tests'], { env: { HOME: top, TMPDIR: top, NONLINEAR_HOME: data, NONLINEAR_PORT: '0' }, stdio: ['ignore', 'pipe', 'pipe'] })
    const first = await new Promise<string>((resolve, reject) => {
      createInterface(child.stdout).once('line', resolve)
      child.once('exit', (code) => { reject(new Error(`the server ended with ${String(code)}`)) })
    })
    return new Copy(child, first, top, data)
  }

  get pid(): number {
    return this.#process.pid ?? 0
  }

  /** The owner, as the window asks. */
  call = async <O extends Op>(op: O): Promise<AnswerTo<O>> => {
    const response = await fetch(`${this.#address}/v1/call`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.#key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ request_id: randomUUID(), place: { program: 'proof', folder: this.top, worktree: null, session: null }, op }),
    })
    const said = (await response.json()) as { ok: AnswerTo<O>; message?: string }
    if (!response.ok) throw new Error(said.message)
    return said.ok
  }

  /** An agent of the crew with a folder of its own. It isn't on shift yet. */
  async agent(name: string, family = name): Promise<Agent> {
    await this.call({ owner: { add_crew: { name, family, portrait: null, strengths: '', account_label: null, teams: [] } } })
    const folder = join(this.top, 'work', name)
    mkdirSync(folder, { recursive: true })
    return { name, folder }
  }

  /** The real `non`, with nothing in its environment but who it is and where the data is. */
  non = ({ name, folder }: Agent, words: readonly string[]): Promise<Said> => new Promise((resolve) => {
    const env = { HOME: folder, NONLINEAR_HOME: this.data, NONLINEAR_AGENT: name }
    const child = execFile(built.non, [...words], { cwd: folder, env, timeout: 60_000 }, (error, out, err) => {
      resolve({ code: error ? (typeof error.code === 'number' ? error.code : 1) : 0, out, err })
    })
    child.stdin?.end()
  })

  /** A window as the app opens it: with a store of its own, and the key given once. `said` gets
      whatever it writes into its console. */
  async window(browser: Browser, path: string, { width = 1440, height = 900, said = [] as string[] } = {}): Promise<Page> {
    const context = await browser.newContext({ viewport: { width, height } })
    await context.addInitScript(`Object.defineProperty(window, 'givenKey', { configurable: true, get() { delete window.givenKey; return ${JSON.stringify(this.#key)} } })`)
    const page = await context.newPage()
    page.on('console', (message) => { said.push(`${message.type()}: ${message.text()}`) })
    page.on('pageerror', (error) => { said.push(`error: ${error.message}`) })
    await page.goto(this.#address + path)
    return page
  }

  /** Stops the server in good order, and takes away what this run made. */
  async end({ keep = false } = {}) {
    const { exitCode, signalCode } = this.#process
    if (exitCode === null && signalCode === null) {
      const gone = new Promise((resolve) => this.#process.once('exit', resolve))
      this.#process.kill('SIGTERM')
      await gone
    }
    if (!keep) rmSync(this.top, { recursive: true, force: true })
  }

  readonly file = (name: string) => readFileSync(join(this.data, name))
}

/** How long the disk takes to keep one byte, without anything of Nonlinear, 100 times. A change is only
    answered once the disk has it, so nothing here can be faster than that. */
export function diskAlone(folder: string): string {
  const file = openSync(join(folder, 'disk-alone'), 'w')
  const all = Array.from({ length: 100 }, () => {
    const since = performance.now()
    writeSync(file, 'x')
    fsyncSync(file)
    return performance.now() - since
  }).toSorted((one, other) => one - other)
  closeSync(file)
  return `The disk alone, one byte 100 times: half within ${String(Math.round(all[50] ?? 0))} ms, the slowest ${String(Math.round(all.at(-1) ?? 0))} ms, ${String(all.filter((ms) => ms > 400).length)} over 400 ms`
}

/** The web view that the window is, without a picture on the screen. */
export const browser = (): Promise<Browser> => webkit.launch()
