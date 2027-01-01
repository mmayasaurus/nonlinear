import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { expect, test as base, type Page } from '@playwright/test'
import { POLICY } from '../scripts/policy.ts'
import type { AnswerTo } from '../src/store/calls.ts'
import { lookPref } from '../src/theme/look.ts'
import type { Look } from '../src/wire/Look.ts'
import type { Op } from '../src/wire/Op.ts'
import { isOnlyEnded, isOnlySlow } from './said.ts'

// Everything that a test of a screen needs: a real server with a test copy of its own, agents
// that work in it, and windows on it.

const web = join(import.meta.dirname, '..')
const target = process.env['CARGO_TARGET_DIR'] ?? join(web, '../target')
const program = join(target, 'debug/examples/test_copy')

interface There {
  folder: string
  port: number
  key: string
}

/** The one who asks: an agent, or the owner through a window. */
export interface Asks {
  call: <O extends Op>(op: O) => Promise<AnswerTo<O>>
  /** What an agent's program sends along. The window has a key of its own. */
  key?: string
}

export class Nonlinear implements Asks {
  #there: There
  #process: ChildProcess
  /** The finished folder that this one began as a copy of. */
  readonly finished: string

  private constructor(there: There, process: ChildProcess, finished: string) {
    this.#there = there
    this.#process = process
    this.finished = finished
  }

  /** On a copy of a finished folder, which nobody else has. */
  static async start(scratch: string, finished: string): Promise<Nonlinear> {
    const { process, there } = await run(scratch, ['copy', finished, join(scratch, 'data')])
    return new Nonlinear(there, process, finished)
  }

  /** As the app does it: whatever is asked is still answered. */
  async stop() {
    await this.#end('SIGTERM')
  }

  /** Stops the server at once, without giving it time to close the database. */
  async kill() {
    await this.#end('SIGKILL')
  }

  /** At the same address and with the same key, so that a page that is open finds it.
      - `key`: another one. The app makes a new one at each start, and then the windows that
        are open are over.
      - `folder`: one from `copyData`, as if the owner had gone back to a backup. */
  async startAgain({ key = this.#there.key, folder = this.#there.folder }: { key?: string; folder?: string } = {}) {
    const { port } = this.#there
    const { process } = await run(join(folder, '..'), ['again', folder, String(port), key])
    this.#process = process
    this.#there = { folder, port, key }
  }

  /** Everything as it is now, to go back to later. It is stopped for that and started again. */
  async copyData(): Promise<string> {
    const { folder } = this
    const copy = `${folder}-before`
    await this.stop()
    cpSync(folder, copy, { recursive: true })
    await this.startAgain()
    return copy
  }

  get address(): string {
    return `http://127.0.0.1:${String(this.#there.port)}`
  }

  /** The address of a page with the window's key behind it, for a browser. */
  withKey(path = '/'): string {
    return `${this.address}${path}#key=${this.#there.key}`
  }

  /** What the app runs before anything of a page does, see `key_script` in
      crates/app/src/windows.rs: each can be read once after a load. */
  script(region?: string): string {
    const { key } = this.#there
    return `for (const [name, what] of ${JSON.stringify([['givenKey', key], ...(region ? [['givenRegion', region]] : [])])}) {
      Object.defineProperty(window, name, { configurable: true, get() { delete window[name]; return what } })
    }`
  }

  get folder(): string {
    return this.#there.folder
  }

  /** What stands for the owner's home. AI programs are looked for in its `.local/bin` and nowhere
      else, and their settings are in there too: see crates/server/examples/test_copy.rs. */
  get home(): string {
    return join(this.folder, '../home')
  }

  /** Puts a small program of the test's own in the place of `claude`, `codex`, `agy` or `non`. It
      is a shell script, and it is started once at once: that takes long on a Mac, see `stand_in`
      in crates/core/src/testing.rs. */
  program(name: string, lines: string) {
    const folder = join(this.home, '.local/bin')
    mkdirSync(folder, { recursive: true })
    const path = join(folder, name)
    writeFileSync(`${path}.new`, `#!/bin/sh\n[ -z "$NONLINEAR_FIRST_START" ] || exit 0\n${lines}\n`, { mode: 0o755 })
    const began = Date.now()
    const { status } = spawnSync(`${path}.new`, { env: { NONLINEAR_FIRST_START: '1' } })
    // On a busy Mac that has taken two minutes, and it says nothing about the test.
    const info = test.info()
    if (info.timeout > 0) info.setTimeout(info.timeout + Date.now() - began)
    if (status !== 0) throw new Error(`the program in the place of ${name} can’t be started`)
    renameSync(`${path}.new`, path)
  }

  /** The owner, as the window asks. */
  call = <O extends Op>(op: O): Promise<AnswerTo<O>> => this.#ask(this.#there.key, '/', op)

  /** An agent of the crew, in the folder where it is on shift. */
  async asAgent(name: string): Promise<Asks> {
    const keys = JSON.parse(readFileSync(join(this.folder, 'keys.json'), 'utf8')) as Record<string, string>
    const key = keys[name.toUpperCase()]
    const { crew } = await this.call({ window: 'basics' })
    const id = crew.find((one) => one.name === name)?.id
    if (key === undefined || id === undefined) throw new Error(`there is no ${name} in the crew`)
    return { key, call: (op) => this.#ask(key, join(this.folder, `crew-${String(id)}`), op) }
  }

  async #ask<O extends Op>(key: string, folder: string, op: O): Promise<AnswerTo<O>> {
    const response = await fetch(`${this.address}/v1/call`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ request_id: randomUUID(), place: { program: 'test', folder, worktree: null, session: null }, op }),
    })
    const said = (await response.json()) as { ok: AnswerTo<O>; message?: string }
    if (!response.ok) throw new Error(said.message)
    return said.ok
  }

  async #end(signal: 'SIGTERM' | 'SIGKILL') {
    const { exitCode, signalCode } = this.#process
    if (exitCode !== null || signalCode !== null) return
    const gone = new Promise((resolve) => this.#process.once('exit', resolve))
    this.#process.kill(signal)
    await gone
  }
}

/** So long tests get copies of the same finished folder, in milliseconds. All that is in it
    happened until it was made. After two minutes without a server the core takes it that the Mac
    was asleep, and counts from anew (`GAP` in crates/core/src/clock.rs). A run takes far longer. */
const FRESH = 60_000

/** Finished data folders, one for each number of issues, made when a test first needs one. */
class Finished {
  readonly scratch: string
  #made = new Map<number, { folder: string; at: number }>()

  constructor(scratch: string) {
    this.scratch = scratch
  }

  /** `issues`: how many the bench makes, 5 at least. Without any there are only the team
      `TST`, `agent-a` and `agent-b`. */
  async with(issues: number): Promise<string> {
    if (issues > 0 && issues < 5) throw new Error('The bench makes 5 issues at least. For fewer, take none and create them.')
    const there = this.#made.get(issues)
    if (there && Date.now() - there.at < FRESH) return there.folder
    const { process, there: { folder } } = await run(this.scratch, ['finish', String(issues)])
    if (process.exitCode === null) await new Promise((resolve) => process.once('exit', resolve))
    this.#made.set(issues, { folder, at: Date.now() })
    if (there) rmSync(there.folder, { recursive: true, force: true })
    return folder
  }
}

async function run(scratch: string, words: string[]): Promise<{ process: ChildProcess; there: There }> {
  if (!existsSync(program)) {
    throw new Error('The server for these tests isn’t built. Run `npm run test-copy` in web/ first.')
  }
  // The server looks for iCloud Drive under HOME. Keep it in the same test home as the programs.
  const process = spawn(program, words, { env: { ...globalThis.process.env, HOME: join(scratch, 'home'), TMPDIR: scratch }, stdio: ['pipe', 'pipe', 'pipe'] })
  let log = ''
  process.stderr.on('data', (piece: Buffer) => (log = (log + piece.toString()).slice(-4_000)))
  const line = await new Promise<string>((resolve, reject) => {
    createInterface(process.stdout).once('line', resolve)
    // Not `exit`: that can come before its last line has been read.
    process.once('close', (code) => {
      reject(new Error(`the test copy ended with ${String(code)}: ${log}`))
    })
  })
  return { process, there: JSON.parse(line) as There }
}

const kinds: Record<string, string> = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.ttf': 'font/ttf', '.woff2': 'font/woff2' }

/** A page for development comes from its own folder, but at the server's address and under
    the server's rules. */
async function takeDevPage(page: Page, address: string, shows: 'dev' | 'shell') {
  const folder = join(web, `node_modules/.${shows}`)
  await page.route(
    (url) => url.origin === address && !url.pathname.startsWith('/v1/'),
    async (route) => {
      const { pathname } = new URL(route.request().url())
      const file = pathname.startsWith('/assets/') ? pathname.slice(1) : `${shows}.html`
      const ending = /\.\w+$/.exec(file)?.[0] ?? ''
      if (!existsSync(join(folder, file))) return route.fulfill({ status: 404, headers: { 'Content-Security-Policy': POLICY } })
      await route.fulfill({
        body: readFileSync(join(folder, file)),
        headers: { 'Content-Type': kinds[ending] ?? 'application/octet-stream', 'Content-Security-Policy': POLICY },
      })
    },
  )
}

interface OpenWindow {
  path?: string
  /** The Mac supplies the same number when it reopens a window. */
  givenWindow?: number
  /** `dev`: the page that tries out the store. `shell`: the window around screens that are
      made up. Else it is the one that ships. */
  shows?: 'window' | 'dev' | 'shell'
  /** The size of the page: the usual one, or the smallest that a window can have. */
  size?: 'usual' | 'least'
  /** Light or dark, as the Mac is. */
  colorScheme?: 'light' | 'dark'
  /** What the owner chose. Each window of this server gets it. */
  theme?: string
  font?: string
  /** Where the Mac is, such as `AT`. */
  region?: string
  /** For a test in which the server says no, or is gone: the browser writes a line into the
      console for each answer that is a no and for each request that fails, and only those lines
      pass. Whatever else the window says fails the test as in any other window. */
  mayComplain?: boolean
  /** What this test causes by its own doing and no screen could, such as the browser's line for
      an answer that the test cuts off. Each is matched against a whole line, as the failing test
      prints it: `info: Web Inspector blocked ...`. */
  causes?: RegExp[]
}

/** What each window that a test opened has said so far, and whether a picture is being taken. */
const windows = new WeakMap<Page, { said: string[]; inPicture: boolean }>()

/** The line that WebKit writes when Playwright takes a picture: it puts a style sheet of its own
    into the page for that, and the page's policy refuses it. */
const byPicture = /^error: Refused to apply a stylesheet because /

/** What has happened in the page so far has been told to the test: the browser tells it in the
    order in which it happened. */
const told = (page: Page) => page.evaluate(() => new Promise((done) => setTimeout(done)))

/** Takes a picture of a window that `openWindow` opened, into a file. Use this and not
    `page.screenshot()`: it asks first that the window has said nothing in its console, so no
    picture shows a screen that complained, and it leaves out the one line that the picture
    itself causes. */
export async function picture(page: Page, path: string) {
  const window = windows.get(page)
  if (!window) throw new Error('picture() takes a window that openWindow opened')
  await told(page)
  expect(window.said, 'what the window said before the picture').toEqual([])
  window.inPicture = true
  try {
    await page.screenshot({ path })
    await told(page)
  } finally {
    window.inPicture = false
  }
}

interface Tools {
  nonlinear: Nonlinear
  /** How many issues `nonlinear` has: `test.use({ issues: 40 })`. */
  issues: number
  /** Opens a window as the app does it, each with a store of its own. Two in one would share
      their six connections, and the seventh wouldn't load. */
  openWindow: (how?: OpenWindow) => Promise<Page>
}

/** What the tests of one worker share. */
interface Shared {
  finished: Finished
}

/** A connection to a model on this Mac goes through a file whose whole path may have 103 bytes, and
    the Mac's own folder for temporary things takes up half of that. */
const SHORT = process.platform === 'darwin' ? '/private/tmp' : tmpdir()

async function inScratch(parent: string, use: (scratch: string) => Promise<void>) {
  const scratch = realpathSync(mkdtempSync(join(parent, 'nonlinear-window-')))
  try {
    await use(scratch)
  } finally {
    rmSync(scratch, { recursive: true, force: true })
  }
}

const plain: Look = { v: 1, theme: 'fleece', mode: 'mac', rows: 'roomy', icons: 'pencil', fonts: {}, own: {}, on: null, paint: { light: {}, dark: {} } }
/** The look that the server has. */
export const lookOn = async (call: Asks['call']) => ({ ...plain, ...((await call({ window: 'basics' })).prefs[lookPref] as Partial<Look> | undefined) })
/** It is on from now on, with this in it. */
export async function wears(call: Asks['call'], change: Partial<Look>) {
  await call({ owner: { set_look: { ...(await lookOn(call)), ...change } } })
}

export const test = base.extend<Tools, Shared>({
  finished: [
    // eslint-disable-next-line no-empty-pattern -- Playwright wants to see what it takes
    async ({}, use) => inScratch(SHORT, (scratch) => use(new Finished(scratch))),
    { scope: 'worker' },
  ],
  issues: [0, { option: true }],
  nonlinear: async ({ issues, finished }, use) =>
    inScratch(finished.scratch, async (scratch) => {
      const nonlinear = await Nonlinear.start(scratch, await finished.with(issues))
      await use(nonlinear)
      await nonlinear.stop()
    }),
  openWindow: async ({ browser, nonlinear }, use) => {
    const complaints: string[] = []
    const open: Page[] = []
    await use(async ({ path = '/', givenWindow, shows = 'window', size = 'usual', colorScheme = 'light', theme, font, region, mayComplain = false, causes = [] } = {}) => {
      if (theme !== undefined || font !== undefined) {
        await wears(nonlinear.call, { ...(theme !== undefined && { theme }), ...(font !== undefined && { fonts: { app: { built: font } } }) })
      }
      const context = await browser.newContext({
        viewport: size === 'usual' ? { width: 1440, height: 900 } : { width: 960, height: 640 },
        colorScheme,
      })
      await context.addInitScript({ content: nonlinear.script(region) })
      if (givenWindow !== undefined) await context.addInitScript((id) => { globalThis.window.givenWindow = id }, givenWindow)
      const page = await context.newPage()
      const window = { said: [] as string[], inPicture: false }
      windows.set(page, window)
      const says = (line: string) => {
        if (causes.some((one) => one.test(line))) return
        if (window.inPicture && byPicture.test(line)) return
        window.said.push(line)
        complaints.push(line)
      }
      page.on('console', (message) => {
        if (isOnlySlow(message) || (mayComplain && message.text().startsWith('Failed to load resource'))) return
        says(`${message.type()}: ${message.text()}`)
      })
      page.on('requestfailed', (request) => {
        if (!mayComplain && !isOnlyEnded(request)) says(`failed: ${new URL(request.url()).pathname}`)
      })
      page.on('pageerror', (error) => {
        says(`error: ${error.message}`)
      })
      if (shows !== 'window') await takeDevPage(page, nonlinear.address, shows)
      await page.goto(nonlinear.address + path)
      open.push(page)
      return page
    })
    // Before the windows close, because that breaks what is on its way.
    const said = [...complaints]
    // They close whatever was said. A test that is meant to fail doesn't end its browser, so each
    // window that stayed open there went on looking for its server, and made the next tests slower.
    for (const page of open) await page.context().close()
    expect(said, 'what the windows complained about').toEqual([])
  },
})

export { expect }
export { expectNoBarriers } from './gallery.ts'
export { expectBigEnough, expectNothingCutOff, expectRefusalIsSaid, expectWellMade, looks } from './well-made.ts'
