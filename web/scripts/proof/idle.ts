// What the finished app costs with one window while nothing at all happens.
//
//   node scripts/proof/idle.ts                 five minutes without a change, then five that are measured
//   node scripts/proof/idle.ts --minutes 1
//   node scripts/proof/idle.ts --tabs          compare one tab with thirty, ending on the same page
//
// AGENTS.md says what has to be built first. The window is on the screen for as long.

import { loadavg } from 'node:os'
import { App, wait } from './app.ts'
import { areGone, mb, sum, usesOf, withProcesses } from './uses.ts'

const tabs = process.argv.includes('--tabs')
const at = process.argv.indexOf('--minutes')
const minutes = at === -1 ? 5 : Number(process.argv[at + 1])
const say = (line: string) => { process.stdout.write(`${line}\n`) }
const load = () => loadavg().map((one) => one.toFixed(1)).join(' ')

const { opened: app, web } = await withProcesses(1, false, async () => {
  const app = await App.open(5_000)
  await app.shows(app.first, 'document.querySelector("main h1")')
  return app
}, (app) => app.end())
try {
  const parts = [
    { name: 'The app with its server', pids: [app.pid] },
    { name: 'The page', pids: web.filter(({ kind }) => kind === 'WebContent').map(({ pid }) => pid) },
    { name: 'What fetches and draws for it', pids: web.filter(({ kind }) => kind !== 'WebContent').map(({ pid }) => pid) },
  ]
  const look = () => Promise.all(parts.map(({ pids }) => usesOf(pids)))
  say(`5,000 issues, one window, ${tabs ? 'one tab and then thirty' : 'nothing happens'}. Load ${load()}`)
  await wait(minutes * 60_000)
  const seen = await app.js(app.first, 'document.visibilityState')
  const before = await look()
  if (tabs) {
    const count = 'document.querySelectorAll(".window-tab").length'
    await app.shows(app.first, `${count} === 1`)
    const pages = [
      '/team/TST/issues', '/mine', '/inbox', '/history', '/projects', '/chats', '/rooms?room=TST-1',
      '/docs', '/docs?doc=1', '/canvas/1', '/file/1', '/preferences/look', '/crew/crew', '/trash',
      ...Array.from({ length: 14 }, (_, i) => `/issue/TST-${String(i + 1)}`),
    ]
    for (const [i, href] of pages.entries()) {
      await app.js(app.first, "window.dispatchEvent(new CustomEvent('nonlinear:tab', {detail: 'new-tab'}))")
      await app.shows(app.first, `${count} === ${String(i + 2)}`)
      await app.js(app.first, `window.dispatchEvent(new CustomEvent('nonlinear:go', {detail: ${JSON.stringify(href)}}))`)
      await app.shows(app.first, `location.pathname === ${JSON.stringify(href.split('?')[0])}`)
    }
    await app.js(app.first, "window.dispatchEvent(new CustomEvent('nonlinear:tab', {detail: 'new-tab'}))")
    await app.shows(app.first, `${count} === 30`)
  }
  const since = Date.now()
  await wait(minutes * 60_000)
  const [after, seconds] = [await look(), (Date.now() - since) / 1000]
  for (const [i, { name }] of parts.entries()) {
    const [one = [], other = []] = [before[i], after[i]]
    const grew = (what: 'seconds' | 'written' | 'wakes' | 'memory') => sum(other, what) - sum(one, what)
    if (tabs && name === 'The page') {
      const extra = grew('memory')
      say(`Thirty tabs used ${mb(extra)} MB more than one. The limit is 20 MB.`)
      if (extra > 20 * 1024 * 1024) process.exitCode = 1
    }
    say(`${name}: ${mb(sum(other, 'memory'))} MB, ${((grew('seconds') / seconds) * 100).toFixed(2)}% of one processor, ${(grew('wakes') / seconds).toFixed(1)} wakes a second, ${(grew('written') / 1024).toFixed(0)} KB written in ${(seconds / 60).toFixed(1)} minutes`)
  }
  say(`The Mac called the window ${String(seen)}. Load ${load()}`)
} finally {
  await app.end()
  if (!(await areGone(web))) say('One of the processes that were counted as the page is still there, so it was somebody else’s. These numbers don’t count.')
}
