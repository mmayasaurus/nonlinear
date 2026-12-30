// How long the finished app takes to start, and to open one more window on a big board.
//
//   node scripts/proof/start.ts 5000
//
// AGENTS.md says what has to be built first. Its windows are on the screen for a moment each.

import { loadavg } from 'node:os'
import { App } from './app.ts'
import { diskAlone, folder } from './copy.ts'

const issues = Number(process.argv[2] ?? 5_000)
const TIMES = 10
const say = (line: string) => { process.stdout.write(`${line}\n`) }
const load = () => loadavg().map((one) => one.toFixed(1)).join(' ')
const whole = (all: readonly number[]) => `${all.map((ms) => String(Math.round(ms))).join(', ')} ms. Slowest ${String(Math.round(Math.max(...all)))}`

const there = await folder(issues)
say(`${String(issues)} issues. Load before: ${load()}. ${diskAlone(there.top)}`)
const started: number[] = []
let app: App | undefined
// Once before, so that the Mac has looked at the program.
for (let i = 0; i <= TIMES; i++) {
  await app?.end({ keep: true })
  const since = Date.now()
  app = await App.open(0, there)
  await app.shows(app.first, `document.querySelector('nav a[href="/waiting"]') && document.querySelector('main h1')`)
  if (i > 0) started.push(Date.now() - since)
}
say(`From the start of the program to its first screen, "Waiting on you": ${whole(started)}`)
if (app) {
  say(`The Mac calls its window ${String(await app.js(app.first, 'document.visibilityState'))}.`)
  const opened: number[] = []
  for (let i = 0; i < TIMES; i++) {
    const since = Date.now()
    const label = await app.another('/team/TST/issues?view=board')
    await app.shows(label, `document.querySelector('.issue-column [data-issue]')`)
    opened.push(Date.now() - since)
    // One that is closed is gone.
    await app.order('red', label)
  }
  say(`One more window on the board, until its first cards: ${whole(opened)}`)
  await app.end()
}
say(`Load after: ${load()}`)
