import type { Page } from '@playwright/test'
import { expect, test, type Nonlinear } from './nonlinear.ts'
import { hold, row, statusNamed } from './real-parts.ts'

test.use({ issues: 5_000 })

// Within a second is what was asked for. It took 300 ms on a calm Mac, of which the server needed
// 160, and up to 410 on one that was busy with other tests. The limit has room, because GitHub's
// Macs are slower.
test('5,000 rows: the first list is there soon, and one changed row draws one row', async ({ nonlinear, openWindow }) => {
  const page = await openWindow({ shows: 'dev' })
  const first = await page.waitForFunction(() => document.querySelector('[role=row]') !== null && performance.now())
  const ms = Number(await first.jsonValue())
  const count = (await nonlinear.call({ window: { rows: { current: { team: null } } } })).rows.length
  test.info().annotations.push({ type: 'first list', description: `${String(Math.round(ms))} ms for ${String(count)} rows` })
  expect(count).toBeGreaterThanOrEqual(5_000)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(`${String(count)} issues`)
  expect(ms).toBeLessThan(3_000)

  // The store counts as calm once nothing is drawn for a moment.
  const drawn = () => page.evaluate(() => (window as unknown as { drawn: { rows: number } }).drawn.rows)
  let before = -1
  await expect.poll(async () => {
    const [now, last] = [await drawn(), before]
    before = now
    return now === last
  }).toBe(true)
  // One in sight, changed from elsewhere.
  const row = page.getByRole('row').nth(3)
  const shown = (await row.textContent())?.split(' ')[0] ?? ''
  const { title: old } = await nonlinear.call({ view: { id: shown } })
  await nonlinear.call({ edit: [{ what: { issue: shown }, changes: [{ field: 'title', from: old, to: 'Another title' }] }] })
  await expect(row).toContainText('Another title')
  expect((await drawn()) - before).toBe(1)
})

/** How long the same piece of work takes here now, against the Mac on which the limits below were
    measured: 1 there, 2 where all takes twice as long. It is work of the kind that a board is:
    elements that are made, styled and laid out. Never less than 1. */
const slowness = async (page: Page) => LENT * await page.evaluate((usual) => {
  let best = Infinity
  for (let round = 0; round < 8; round++) {
    const began = performance.now()
    const box = document.createElement('div')
    for (let i = 0; i < 1_500; i++) {
      const line = box.appendChild(document.createElement('p'))
      line.style.padding = `${String(i % 7)}px`
      line.textContent = `Line ${String(i)} ${[i, i + 1, i + 2].map((n) => Math.sqrt(n).toFixed(3)).join(' ')}`
    }
    document.body.append(box)
    box.getBoundingClientRect()
    best = Math.min(best, performance.now() - began)
    box.remove()
  }
  return Math.max(1, best / usual)
}, USUAL)
/** In milliseconds. */
const USUAL = 11
/** GitHub lends computers of very different speed. On a slow one the whole window takes longer than this
    small piece of work says: 1,300 ms for the board at 1.5, where the same version took 650 here. */
const LENT = process.env['CI'] ? 1.3 : 1

/** The best of some tries is under the limit. What else this Mac does only ever makes a try slower,
    so one good one says enough, and a board that got slower never has one. */
async function expectSoon(what: string, limit: number, tries: number, once: () => Promise<{ ms: number; slow: number }>) {
  const all: { ms: number; slow: number }[] = []
  while (all.length < tries && !all.some(({ ms, slow }) => ms < limit * slow)) all.push(await once())
  const said = all.map(({ ms, slow }) => `${ms.toFixed(0)} ms (this Mac: ${slow.toFixed(1)})`).join(', ')
  test.info().annotations.push({ type: what, description: said })
  expect(all.some(({ ms, slow }) => ms < limit * slow), `${what}, within ${String(limit)} ms: ${said}`).toBe(true)
}

const keepsView = (nonlinear: Nonlinear, view: object) => nonlinear.call({ window: { set_pref: { key: 'view.team-1', value: { filter: [], groupBy: 'status', sortBy: 'hand', show: ['number', 'priority', 'who'], finished: '2 weeks', ...view } } } })

// Within a second is what was asked for. It takes 300 to 700 ms, and a bit more with 500 columns.
for (const [name, view, layout, limit] of [
  ['list', {}, 'list', 800],
  ['board', {}, 'board', 800],
  ['board with 500 columns', { groupBy: 'parent' }, 'board', 1_000],
] as const) {
  test(`5,000 issues: the window opens on the ${name} within a second, and draws only what is in sight`, async ({ nonlinear, openWindow }) => {
    await keepsView(nonlinear, view)
    await expectSoon(`the ${name} is there`, limit, 8, async () => {
      const page = await openWindow({ path: `/team/TST/issues?view=${layout}` })
      const first = await page.waitForFunction(() => document.querySelector('[data-issue]') !== null && performance.now())
      const ms = Number(await first.jsonValue())
      expect(await page.locator('[data-issue]').count()).toBeLessThan(150)
      if (name.includes('500')) expect(await page.locator('.issue-column').count()).toBeGreaterThan(400)
      const slow = await slowness(page)
      await page.context().close()
      return { ms, slow }
    })
  })
}

test('5,000 issues: a card that is carried with the keys goes on at once', async ({ openWindow }) => {
  const page = await openWindow({ path: '/team/TST/issues?view=board' })
  const card = page.locator('.issue-column [data-issue]').first()
  await expect(card).toBeVisible()
  // Keys rest for a moment after the cards have come.
  await page.waitForTimeout(500)
  await card.focus()
  await page.keyboard.down('Alt')
  await page.keyboard.press('ArrowDown')
  await expect(page.locator('[data-carried]')).toHaveCount(1)
  await expectSoon('one step of a card', 40, 5, async () => {
    // From the key until all of the board is laid out anew, eight times, and the best of those.
    const ms = await page.evaluate(async () => {
      let best = Infinity
      for (let step = 0; step < 8; step++) {
        const began = performance.now()
        document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: step % 2 ? 'ArrowUp' : 'ArrowDown', altKey: true, bubbles: true, cancelable: true }))
        // React draws what a key did before anything else gets its turn.
        await new Promise((resolve) => { setTimeout(resolve) })
        document.body.getBoundingClientRect()
        best = Math.min(best, performance.now() - began)
        await new Promise((resolve) => { requestAnimationFrame(resolve) })
      }
      return best
    })
    return { ms, slow: await slowness(page) }
  })
  await page.keyboard.press('Escape')
  await page.keyboard.up('Alt')
})

test('5,000 issues: a card is dragged over the board without a picture that takes long', async ({ nonlinear, openWindow }) => {
  const page = await openWindow({ path: '/team/TST/issues?view=board' })
  const card = page.locator('.issue-column [data-issue]').first()
  await expect(card).toBeVisible()
  const id = (await card.getAttribute('data-issue')) ?? ''
  const { status: before } = await nonlinear.call({ view: { id } })
  const columns = await page.locator('.issue-column').evaluateAll((all) => all.map((one) => { const { x, width } = one.getBoundingClientRect(); return x + width / 2 }))
  await card.hover()
  await page.mouse.down()
  await page.mouse.move((columns[0] ?? 0) + 20, 300, { steps: 4 })
  // From picture to picture, while it goes over all columns and back, up and down.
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
  const rounds: number[][] = []
  for (let round = 0; round < 10; round++) {
    for (const [i, x] of [...columns, ...columns.toReversed()].entries()) await page.mouse.move(x, i % 2 ? 260 : 640, { steps: 12 })
    rounds.push(await page.evaluate(() => (window as unknown as { pictures: number[] }).pictures.splice(0)))
  }
  const slow = await slowness(page)
  await page.mouse.move((columns[1] ?? 0) + 5, 330, { steps: 6 })
  await expect(async () => {
    await page.mouse.move((columns[1] ?? 0) + 1, 330)
    await page.mouse.move(columns[1] ?? 0, 330)
    await expect(page.locator('[data-drop-target]').first()).toBeAttached({ timeout: 200 })
  }).toPass()
  await page.mouse.up()
  await expect.poll(async () => (await nonlinear.call({ view: { id } })).status).not.toBe(before)
  const inOrder = (all: readonly number[]) => all.toSorted((one, other) => one - other)
  const half = (all: readonly number[]) => inOrder(all)[Math.floor(all.length / 2)] ?? Infinity
  const sorted = inOrder(rounds.flat())
  const long = sorted.filter((ms) => ms > 32).length
  const best = Math.min(...rounds.map(half))
  test.info().annotations.push({ type: 'pictures while dragging', description: `${String(sorted.length)}, half within ${String(Math.round(half(sorted)))} ms, in the best round ${String(Math.round(best))}, the longest ${String(Math.round(sorted.at(-1) ?? 0))} ms, ${String(long)} over 32 ms` })
  // What was asked for is none over 32 ms. Only a calm Mac can say that, so those numbers stand in the
  // report of the run. In the best round half of them come at the pace of the screen, 60 in a second,
  // also while everything else on this Mac is busy. A board that needs longer than one of those for
  // each of its pictures never has such a round.
  expect(best).toBeLessThan(25 * slow)
})

test.describe('what was finished long ago', () => {
  // 800 more were finished 20 days ago. The server gives a thousand finished ones at once.
  test.use({ issues: 4_000 })

  test('all of it stays in the list, whatever is finished, opened again or comes back out of the trash', async ({ nonlinear, openWindow }) => {
    const [done, canceled, todo] = await Promise.all(['Done', 'Canceled', 'To do'].map((name) => statusNamed(nonlinear, name)))
    await keepsView(nonlinear, { finished: 'all', filter: [{ by: 'status', is: true, any: [done, canceled] }] })
    const page = await openWindow({ path: '/team/TST/issues?view=list' })
    const count = page.locator('.issue-filters-count')
    await expect(count).toHaveText(/^1,?600 of 4,?800 issues$/)
    const change = (issue: string, field: 'title' | 'status', from: string | number, to: string | number) =>
      nonlinear.call({ edit: [{ what: { issue }, changes: [{ field, from, to }] }] })
    const find = async (words: string) => {
      await page.getByRole('searchbox', { name: 'Search in this view' }).fill(words)
    }

    // One more is finished. The first page hears of that when one of its own changes, and then its
    // last one belongs to the second page.
    await change('TST-4', 'status', todo ?? 0, done ?? 0)
    await expect(count).toHaveText(/^1,?601 of 4,?800 issues$/)
    const second = await hold(page, '"finished":{"before":1')
    await change('TST-1', 'title', 'An issue with the number 1', 'Another title')
    await page.getByRole('button', { name: 'Search in this view' }).click()
    await find('Another title')
    await expect(row(page, 'TST-1')).toBeVisible()
    await second.isHeld()
    // As long as the second page is on its way, nothing goes out of the list.
    await find('An issue with the number 4200')
    await expect(row(page, 'TST-4200')).toBeVisible()
    const answered = page.waitForResponse((one) => (one.request().postData() ?? '').includes('"finished":{"before":1'))
    second.go('on')
    await answered
    // The last one of that page is there, and so is the one that was pushed into it.
    await find('An issue with the number 4800')
    await expect(row(page, 'TST-4800')).toBeVisible()
    await find('An issue with the number 4200')
    await expect(row(page, 'TST-4200')).toBeVisible()
    await expect(count).toHaveText(/^1,?601 of 4,?800 issues$/)

    // Out of the trash, and opened by mistake: it comes back with the time that it had.
    const [gone] = await nonlinear.call({ owner: { trash: [{ kind: 'issue', id: 'TST-4500', held_by: null }] } })
    await expect(count).toHaveText(/^1,?600 of 4,?799 issues$/)
    await nonlinear.call({ owner: { undo: { event: gone ?? 0, anyway: null } } })
    await expect(count).toHaveText(/^1,?601 of 4,?800 issues$/)
    const [opened] = await change('TST-4300', 'status', done ?? 0, todo ?? 0)
    await expect(count).toHaveText(/^1,?600 of 4,?800 issues$/)
    await nonlinear.call({ owner: { undo: { event: opened ?? 0, anyway: null } } })
    await expect(count).toHaveText(/^1,?601 of 4,?800 issues$/)
  })
})
