// Ten windows of the finished app side by side, and how late each of them shows a change.
//
//   node scripts/proof/windows.ts               200 changes, in about a minute
//   node scripts/proof/windows.ts --hidden 20   the windows out of sight are that for 20 minutes before
//
// AGENTS.md says what has to be built first. The windows are on the screen for as long.

import { loadavg } from 'node:os'
import { App, wait } from './app.ts'
import { diskAlone } from './copy.ts'

const CHANGES = 200
/** Between two changes, in milliseconds. */
const GAP = 350
const at = process.argv.indexOf('--hidden')
const minutes = at === -1 ? 0 : Number(process.argv[at + 1])
const say = (line: string) => { process.stdout.write(`${line}\n`) }
const load = () => loadavg().map((one) => one.toFixed(1)).join(' ')

/** Notes in the page when a title came, by the Mac's own clock. */
const NOTES = `(() => {
  window.came = {}
  const look = () => { for (const [, n] of document.body.textContent.matchAll(/Change (\\d+) of the proof/g)) window.came[n] ??= Date.now() }
  new MutationObserver(look).observe(document.body, { childList: true, subtree: true, characterData: true })
  return 1
})()`

const app = await App.open(40)
try {
  const agent = await app.agent('agent-k')
  await app.non(agent, ['sign-on'])
  const made = await app.non(agent, ['create', '--team', 'TST', 'Change 0 of the proof'])
  const id = /TST-\d+/.exec(made.out)?.[0] ?? ''
  if (id === '') throw new Error(made.out + made.err)

  // Lists, boards and the page of the issue itself.
  const pages = ['/team/TST/issues', '/team/TST/issues?view=board', `/issue/${id}`]
  const all = [app.first]
  for (let i = 0; i < 9; i++) all.push(await app.another(pages[i % 3] ?? '/'))
  const how = new Map<string, string>()
  await app.js(app.first, `document.querySelector('nav a[href="/team/TST/issues"]').click(); 1`)
  for (const one of all) await app.shows(one, `document.body?.textContent.includes('Change 0 of the proof')`)
  for (const one of all) await app.js(one, NOTES)
  // The first one goes out of sight by its red button. Three lie in the Dock. The others lie over
  // each other, so that the last one covers those below.
  await app.order('red', app.first)
  how.set(app.first, 'closed with the red button')
  for (const one of all.slice(1, 4)) { await app.order('minimize', one); how.set(one, 'in the Dock') }
  for (const one of all.slice(4)) how.set(one, one === all.at(-1) ? 'in front' : 'covered or beside')
  await wait(1_000)
  const seen = await Promise.all(all.map((one) => app.js(one, 'document.visibilityState')))

  let last = 'Change 0 of the proof'
  const sent = new Map<number, number>()
  /** How long whoever changed it waited for the answer, in milliseconds. */
  const answered = new Map<number, number>()
  const change = async (n: number) => {
    const next = `Change ${String(n)} of the proof`
    // An agent has to say which words it read before it writes others.
    const seen = n % 2 === 0 ? String((JSON.parse((await app.non(agent, ['--json', 'view', id])).out) as { ok: { seen: number } }).ok.seen) : ''
    // From before `non` is started, so all that it does itself is in the time too.
    sent.set(n, Date.now())
    if (n % 2 === 0) {
      const { code, out, err } = await app.non(agent, ['edit', id, '--seen', seen, '--title', next])
      if (code !== 0) throw new Error(out + err)
    } else await app.call({ edit: [{ what: { issue: id }, changes: [{ field: 'title', from: last, to: next }] }] })
    answered.set(n, Date.now() - (sent.get(n) ?? 0))
    last = next
  }
  if (minutes > 0) {
    say(`Out of sight for ${String(minutes)} minutes from ${new Date().toLocaleTimeString('en-US')}. Load ${load()}`)
    await wait(minutes * 60_000)
  }
  say(`Load before: ${load()}. ${diskAlone(app.top)}`)
  for (let n = 1; n <= CHANGES; n++) {
    await change(n)
    // Long enough for each title to be there before the next one takes its place.
    await wait(GAP)
  }
  await wait(2_000)
  let worst = 0
  let missed = 0
  const slow = new Set<number>()
  const cameTo: Record<string, number>[] = []
  for (const [i, one] of all.entries()) {
    const came = JSON.parse(String(await app.js(one, 'JSON.stringify(window.came)'))) as Record<string, number>
    cameTo.push(came)
    // A window that was still busy with one change may go on to the next at once, and never show
    // the one between. Then it counts until it showed a newer one.
    const late = [...sent].map(([n, when]) => {
      const newer = Object.entries(came).filter(([other]) => Number(other) >= n).map(([, at]) => at)
      return [n, newer.length === 0 ? NaN : Math.min(...newer) - when] as const
    })
    const skipped = [...sent.keys()].filter((n) => came[String(n)] === undefined).length
    const never = late.filter(([, ms]) => Number.isNaN(ms))
    const there = late.filter(([, ms]) => !Number.isNaN(ms)).toSorted(([, a], [, b]) => a - b)
    const [slowest = 0, ms = NaN] = there.at(-1) ?? []
    worst = Math.max(worst, ms)
    for (const [n, late] of there) if (late > 1_000) slow.add(n)
    missed += never.length
    say(`${one.padEnd(8)} ${(how.get(one) ?? '').padEnd(27)} ${String(seen[i]).padEnd(8)} half within ${String(there[Math.floor(there.length / 2)]?.[1])} ms, slowest ${String(ms)} ms (change ${String(slowest)}), over 1 second: ${String(there.filter(([, late]) => late > 1_000).length)}, went on to a newer one: ${String(skipped)}, never: ${String(never.length)}`)
  }
  const after = all.flatMap((_, i) => [...answered].flatMap(([n, ms]) => {
    const at = cameTo[i]?.[String(n)]
    return at === undefined ? [] : [Math.max(0, at - (sent.get(n) ?? 0) - ms)]
  })).toSorted((one, other) => one - other)
  say(`The windows alone, from when the change was answered: half within ${String(after[Math.floor(after.length / 2)])} ms, slowest ${String(after.at(-1))} ms, over 1 second: ${String(after.filter((ms) => ms > 1_000).length)} of ${String(after.length)}`)
  // Whether the windows were late, or whoever asked had to wait for the server as well.
  for (const n of [...slow].toSorted((a, b) => a - b)) say(`  change ${String(n)}, ${n % 2 === 0 ? 'by non' : 'by hand'}: later than a second somewhere. Its own answer took ${String(answered.get(n))} ms`)
  say(`${String(CHANGES)} changes, half of them by the real non. The slowest in any window: ${String(worst)} ms. Never there: ${String(missed)}. Load after: ${load()}. ${diskAlone(app.top)}`)
} finally {
  await app.end()
}
