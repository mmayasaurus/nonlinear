// How soon a big board is there, and whether carrying a card over it is smooth.
//
//   node scripts/proof/board.ts 5000
//   node scripts/proof/board.ts 20000
//
// AGENTS.md says what has to be built first. It needs a quiet Mac, so it says how busy it was.

import { loadavg } from 'node:os'
import type { Page } from '@playwright/test'
import { browser, Copy } from './copy.ts'

const issues = Number(process.argv[2] ?? 5_000)
const TIMES = 10
const say = (line: string) => { process.stdout.write(`${line}\n`) }
const load = () => loadavg().map((one) => one.toFixed(1)).join(' ')
const whole = (all: readonly number[]) => all.map((ms) => String(Math.round(ms))).join(', ')

/** In the page itself, so that no way to this program and back is in the time. A picture later than
    the first card, because only then can somebody see it. */
const untilCards = (page: Page) => page.evaluate(() => new Promise<number>((resolve) => {
  const look = () => {
    if (document.querySelector('.issue-column [data-issue]')) requestAnimationFrame(() => { setTimeout(() => { resolve(performance.now()) }) })
    else requestAnimationFrame(look)
  }
  look()
}))

const copy = await Copy.start(issues)
const own = await browser()
try {
  say(`${String(issues)} open and finished issues, and a fifth more from long ago. Load before: ${load()}`)
  await copy.call({ window: { set_pref: { key: 'view.team-1', value: { filter: [], groupBy: 'status', sortBy: 'hand', show: ['number', 'priority', 'who'], finished: '2 weeks', layout: 'board' } } } })

  const opened: number[] = []
  for (let i = 0; i < TIMES; i++) {
    const page = await copy.window(own, '/team/TST/issues?view=board')
    opened.push(await untilCards(page))
    await page.context().close()
  }
  say(`A window opens on the board, from its address to the first cards: ${whole(opened)} ms. Slowest ${whole([Math.max(...opened)])}`)

  const page = await copy.window(own, '/team/TST/issues?view=board')
  await untilCards(page)
  const clicked: number[] = []
  for (let i = 0; i < TIMES; i++) {
    await page.getByRole('link', { name: /^Waiting on you/ }).click()
    await page.getByRole('heading', { level: 1, name: 'Waiting on you' }).waitFor()
    // What just came up under a pointer that rests takes no press.
    await page.mouse.move(5, 5)
    const link = page.getByRole('link', { name: 'All issues' })
    await link.evaluate((one) => { one.addEventListener('click', () => { Object.assign(window, { pressed: performance.now() }) }, { capture: true, once: true }) })
    await link.click()
    const there = await untilCards(page)
    clicked.push(there - await page.evaluate(() => (window as unknown as { pressed: number }).pressed))
  }
  say(`A click on "All issues" in a window that is open, to the first cards: ${whole(clicked)} ms. Slowest ${whole([Math.max(...clicked)])}`)

  // Over all columns and back, up and down, ten times.
  const card = page.locator('.issue-column [data-issue]').first()
  const columns = await page.locator('.issue-column').evaluateAll((all) => all.map((one) => { const { x, width } = one.getBoundingClientRect(); return x + width / 2 }).filter((x) => x < innerWidth))
  await card.hover()
  await page.mouse.down()
  await page.mouse.move((columns[0] ?? 0) + 20, 300, { steps: 4 })
  await page.evaluate(() => {
    const all: number[] = []
    let last = performance.now()
    const next = (now: number) => {
      all.push(now - last)
      last = now
      requestAnimationFrame(next)
    }
    requestAnimationFrame(next)
    Object.assign(window, { pictures: all })
  })
  for (let round = 0; round < TIMES; round++) {
    // As fast as a hand: about a quarter of a second from column to column.
    let [atX, atY] = [columns[0] ?? 0, 300]
    for (const [i, x] of [...columns, ...columns.toReversed()].entries()) {
      const y = i % 2 ? 260 : 640
      for (let step = 1; step <= 15; step++) {
        await page.mouse.move(atX + ((x - atX) * step) / 15, atY + ((y - atY) * step) / 15)
        await page.waitForTimeout(12)
      }
      ;[atX, atY] = [x, y]
    }
  }
  const carried = await page.locator('[data-drop-target]').count()
  const pictures = (await page.evaluate(() => (window as unknown as { pictures: number[] }).pictures)).slice(1).toSorted((one, other) => one - other)
  await page.keyboard.press('Escape')
  await page.mouse.up()
  const over = pictures.filter((ms) => ms > 32)
  say(`A card is carried over ${String(columns.length)} columns (${carried > 0 ? 'and a place takes it' : 'BUT NO PLACE TOOK IT'}): ${String(pictures.length)} pictures, half within ${whole([pictures[Math.floor(pictures.length / 2)] ?? 0])} ms, the slowest ${whole([pictures.at(-1) ?? 0])} ms, ${String(over.length)} over 32 ms${over.length > 0 ? ` (${whole(over)})` : ''}`)
  say(`Load after: ${load()}`)
} finally {
  await own.close()
  await copy.end()
}
