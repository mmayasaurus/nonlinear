// A long day: the server and three windows, while ten agents work through the real `non`.
//
//   node scripts/proof/day.ts                                eight hours, as they are
//   node scripts/proof/day.ts --minutes 20                   the same changes, squeezed into 20 minutes
//   node scripts/proof/day.ts --minutes 480 --into day.csv   where the numbers of each minute go
//   node scripts/proof/day.ts --browser                      with windows in the browser of the tests
//
// The windows are those of the finished app, and stand on the screen. The browser of the tests shows
// nothing, but its own processes grow all day, so its memory says little about ours.
//
// 2,400 changes: one every two minutes for each agent, which is more than a real one makes. No agent
// is quiet for long enough to lose its claim. AGENTS.md says what has to be built first.
//
// At the end it says whether the server and the pages have more than 1.5 times the memory that they
// had at the end of the first hour. Of a squeezed day that is the first eighth. It ends with 1 then.

import { appendFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { loadavg, tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Browser } from '@playwright/test'
import { App, wait } from './app.ts'
import { browser, Copy, type Agent } from './copy.ts'
import { areGone, mb, middle, sum, usesOf, withProcesses, type Uses } from './uses.ts'

const value = (name: string, usual: string) => {
  const at = process.argv.indexOf(`--${name}`)
  return at === -1 ? usual : (process.argv[at + 1] ?? usual)
}
const minutes = Number(value('minutes', '480'))
const changes = Number(value('changes', '2400'))
const into = value('into', join(tmpdir(), 'day.csv'))
const AGENTS = 10
const MOST = 1.5
const long = minutes * 60_000
/** Each minute, and in a squeezed day more often, so that its first eighth has some too. */
const every = Math.max(5_000, Math.min(60_000, long / 200))

const say = (line: string) => { process.stdout.write(`${line}\n`) }
const load = () => loadavg().map((one) => one.toFixed(1)).join(' ')
const problems: string[] = []
const counts = { done: 0, refused: 0, answers: 0, slowest: 0 }

/** Three windows, and a way to press an entry of the sidebar in the third. */
interface Windows { copy: Copy; own: Browser | undefined; goTo: (name: string) => Promise<unknown> }
const said: string[] = []
const paths = ['/team/TST/issues?view=board', '/waiting', '/inbox']
const inBrowser = async (): Promise<Windows> => {
  const own = await browser()
  const [, , page] = [await there.window(own, paths[0] ?? '/', { said }), await there.window(own, paths[1] ?? '/', { said }), await there.window(own, paths[2] ?? '/', { said })]
  let moved = 0
  return {
    copy: there, own, goTo: async (name) => {
      // What comes up under a pointer that rests takes no press.
      await page.mouse.move(5, 5 + (moved++ % 3))
      await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: new RegExp(`^${name}`) }).click({ timeout: 10_000 })
    },
  }
}
const inApp = async (): Promise<Windows> => {
  const app = await App.open(200)
  const label = [await app.another(paths[0] ?? '/'), await app.another(paths[1] ?? '/')].at(-1) ?? ''
  for (const one of [app.first, label]) await app.shows(one, 'document.querySelector("nav a")')
  return {
    copy: app, own: undefined, goTo: async (name) => {
      const pressed = await app.js(app.first, `(() => { const one = [...document.querySelectorAll('nav a')].find((a) => a.textContent.startsWith(${JSON.stringify(name)})); one?.click(); return Boolean(one) })()`)
      if (pressed !== true) throw new Error(`there is no entry ${name}`)
    },
  }
}
const isBrowser = process.argv.includes('--browser')
const there = isBrowser ? await Copy.start(200) : (undefined as unknown as Copy)
const { opened, web } = await withProcesses(3, isBrowser, isBrowser ? inBrowser : inApp, async ({ copy, own }) => (own ? own.close() : copy.end())).catch(async (why: unknown) => {
  // Nothing of this stays behind.
  if (isBrowser) await there.end()
  throw why
})
const { copy } = opened
const pidsOf = (what: string) => web.filter(({ kind }) => kind === what).map(({ pid }) => pid)
const [content, network, graphics] = [pidsOf('WebContent'), pidsOf('Networking'), pidsOf('GPU')]

const began = Date.now()
const isOver = () => Date.now() - began >= long
writeFileSync(into, 'seconds,changes,server_mb,pages_mb,network_mb,graphics_mb,server_cpu_seconds,pages_cpu_seconds,server_written_mb,data_mb,load\n')

interface Moment { at: number; server: number; pages: number; network: number }
const moments: Moment[] = []
const sizeOf = (folder: string): number => readdirSync(folder, { withFileTypes: true }).reduce((all, one) => {
  const path = join(folder, one.name)
  try {
    return all + (one.isDirectory() ? sizeOf(path) : statSync(path).size)
  } catch {
    // An old backup can go while this looks.
    return all
  }
}, 0)
let first: Uses | undefined
async function note() {
  const [server] = await usesOf([copy.pid])
  const [pages, net, drawn] = [await usesOf(content), await usesOf(network), graphics.length > 0 ? await usesOf(graphics) : []]
  if (!server || pages.length !== content.length || net.length !== 1) throw new Error(`The server or a page has ended. ${copy.log}`)
  first ??= server
  const at = Date.now() - began
  moments.push({ at, server: server.memory, pages: sum(pages, 'memory'), network: sum(net, 'memory') })
  appendFileSync(into, `${[(at / 1000).toFixed(0), counts.done, mb(server.memory), mb(sum(pages, 'memory')), mb(sum(net, 'memory')), mb(sum(drawn, 'memory')), server.seconds.toFixed(1), sum(pages, 'seconds').toFixed(1), mb(server.written), mb(sizeOf(copy.data)), loadavg()[0]?.toFixed(1)].join(',')}\n`)
}

/** Issues that wait for somebody else to look at them. */
const finished: { id: string; by: string }[] = []

/** What one agent does with one issue after the other, one change in each step. */
async function works(agent: Agent, number: number) {
  const pause = (long * AGENTS) / changes
  // They don't all begin in the same moment.
  await wait((pause * number) / AGENTS)
  let next = Date.now()
  const does = async (...words: string[]) => {
    if (isOver()) return ''
    const since = Date.now()
    const { code, out, err } = await copy.non(agent, words)
    counts.slowest = Math.max(counts.slowest, Date.now() - since)
    if (code === 0) counts.done++
    else {
      counts.refused++
      problems.push(`${agent.name} ${words.join(' ').slice(0, 80)}: ${(out + err).slice(0, 200)}`)
    }
    next += pause
    await wait(Math.max(0, next - Date.now()))
    return out
  }
  for (let round = 1; !isOver(); round++) {
    const out = await does('create', '--team', 'TST', '--anyway', '--desc', `Round ${String(round)} of ${agent.name}. `.repeat(20), `${agent.name} does piece ${String(round)}`)
    const id = /TST-\d+/.exec(out)?.[0]
    if (id === undefined) continue
    await does('claim', id)
    await copy.non(agent, ['brief', id])
    await does('comment', id, `I begin with **${String(round)}**. ${'It is slow going. '.repeat(10)}`)
    await does('edit', id, '--priority', String((round % 4) + 1))
    await does('ask', id, 'Which color should it have?', '--choice', 'Blue', '--choice', 'Red', '--pick', 'Blue')
    await does('comment', id, 'Meanwhile I did the rest.')
    await does('handoff', id, '--tried', 'Cold water', '--works', 'Warm water', '--next', 'The red')
    await does('done', id, 'It is done. I looked at it twice.')
    finished.push({ id, by: agent.name })
    const other = finished.findIndex(({ by }) => by !== agent.name)
    const [check] = other === -1 ? [] : finished.splice(other, 1)
    if (check) {
      await does('claim', check.id)
      await does('check', check.id, '--pass', 'I looked at it, and it is as it should be.')
    }
  }
}

/** The owner answers what is asked, moves a card now and then, and goes from screen to screen. */
async function owns() {
  const steps = ['All issues', 'Inbox', 'My issues', 'Usage and stats', 'Waiting on you']
  for (let round = 0; !isOver(); round++) {
    await wait(Math.min(60_000, long / 160))
    // One call that goes wrong is written down, and doesn't end a day of eight hours.
    const open = await copy.call('ask_list').catch((why: unknown) => { problems.push(`the list of questions: ${String(why)}`); return [] })
    for (const ask of open) {
      if (ask.issue === null || ask.answered_at !== null) continue
      await copy.call({ owner: { answer: { ask: ask.id, answer: 'Blue' } } }).then(() => { counts.answers++ }, (why: unknown) => { problems.push(`the owner's answer: ${String(why)}`) })
    }
    await opened.goTo(steps[round % steps.length] ?? 'Inbox').catch((why: unknown) => { problems.push(`a press in the window: ${String(why).slice(0, 200)}`) })
  }
}

let isLeaking = false
try {
  say(`${String(minutes)} minutes with ${String(changes)} changes by ${String(AGENTS)} agents and three windows, from ${new Date().toLocaleTimeString('en-US')}. Load ${load()}. The numbers go into ${into}`)
  const agents = await Promise.all(Array.from({ length: AGENTS }, (_, i) => copy.agent(`worker-${String(i + 1)}`)))
  for (const agent of agents) await copy.non(agent, ['sign-on'])
  if (copy instanceof App) say(`The Mac calls its first window ${String(await copy.js(copy.first, 'document.visibilityState'))}.`)
  const notes = (async () => {
    // Asking the Mac can fail once. Twice in a row the server or a page is gone.
    let failed = 0
    while (!isOver()) {
      try {
        await note()
        failed = 0
      } catch (why) {
        if (++failed > 1) throw why
        problems.push(`the numbers at ${new Date().toLocaleTimeString('en-US')}: ${String(why)}`)
      }
      await wait(every)
    }
  })()
  await Promise.all([...agents.map(works), owns(), notes])
  await note()

  const hour = long / 8
  const last = (what: 'server' | 'pages' | 'network', until: number) => middle(moments.filter(({ at }) => at <= until && at > until - hour / 2).map((one) => one[what]))
  for (const what of ['server', 'pages', 'network'] as const) {
    const [then, now] = [last(what, hour), last(what, moments.at(-1)?.at ?? long)]
    const most = Math.max(...moments.map((one) => one[what]))
    // Without a number for either there is nothing to compare, and that isn't good.
    if (!(now <= then * MOST)) isLeaking = true
    say(`${{ server: isBrowser ? 'The server' : 'The app with its server', pages: 'The three pages', network: 'What fetches for the pages' }[what]}: ${mb(then)} MB at the end of the first ${minutes >= 480 ? 'hour' : 'eighth'}, ${mb(now)} MB at the end, ${(now / then).toFixed(2)} times. The most was ${mb(most)} MB.`)
  }
  const [server] = await usesOf([copy.pid])
  if (server && first) say(`The server had a processor for ${(server.seconds - first.seconds).toFixed(1)} seconds and wrote ${mb(server.written - first.written)} MB. Its data is ${mb(sizeOf(copy.data))} MB now.`)
  say(`${String(counts.done)} changes by non, ${String(counts.answers)} answers by the owner, ${String(counts.refused)} refused. The slowest command took ${String(counts.slowest)} ms. Load ${load()}`)
  for (const one of new Set(problems.slice(0, 10))) say(`  went wrong: ${one}`)
  if (isBrowser) say(said.length === 0 ? 'No window wrote anything into its console.' : `The windows complained ${String(said.length)} times: ${said.slice(0, 5).join(' | ')}`)
} finally {
  await opened.own?.close()
  await copy.end()
  if (!(await areGone(web))) say('One of the processes that were counted as a page is still there, so it was somebody else’s. The numbers of the pages don’t count.')
}
say(isLeaking ? 'NOT GOOD: something has more than 1.5 times the memory of the first hour, or it couldn’t be compared.' : 'Good: nothing has more than 1.5 times the memory of the first hour.')
process.exitCode = isLeaking ? 1 : 0
