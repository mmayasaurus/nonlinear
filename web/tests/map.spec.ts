import { expect, test, type Locator, type Page } from '@playwright/test'
import type { MapOp } from '../src/screens/map/map.tsx'
import type { LinkedRow } from '../src/screens/map/links.ts'
import type { View } from '../src/screens/issues/view.ts'
import { expectNoBarriers, openGallery, openStill, palettes, until } from './gallery.ts'
import { expectBigEnough, expectNothingCutOff, expectWellMade } from './well-made.ts'

/** What the gallery page of the map keeps for the tests, see `src/gallery/map.tsx`. */
declare global {
  var mapped: {
    sent: MapOp[]
    opened: string[]
    links: string[]
    rows: readonly LinkedRow[]
    give: (given: { rows?: readonly LinkedRow[]; view?: Partial<View>; off?: string | null }) => void
  }
}

// The room that the window leaves beside its sidebar at 1440 by 900.
test.use({ viewport: { width: 1194, height: 826 } })

const open = async (page: Page, more: Record<string, string> = {}) => {
  const said = await openGallery(page, { only: 'map', ...more })
  // A worker works out the map, so it takes a moment.
  await expect(page.locator('.map-box, .empty').first()).toBeVisible()
  await expect(page.locator('.map-ground[aria-busy=true]')).toHaveCount(0)
  return said
}
const box = (page: Page, id: string) => page.locator(`.map-box[data-issue="${id}"]`)
const line = (page: Page, from: string, to: string) => page.locator(`.react-flow__edge[data-id="${from} ${to}"]`)
const note = (page: Page) => page.locator('.map-note')
const drawing = (page: Page) => page.locator('.map-drawing')
const message = (page: Page) => page.getByRole('region', { name: 'Messages' })
const status = (page: Page) => page.locator('.map > [role=status]')
const focused = (page: Page) => page.evaluate(() => document.activeElement?.getAttribute('data-issue') ?? document.activeElement?.tagName ?? null)
const sent = (page: Page) => page.evaluate(() => window.mapped.sent)
const relate = (from: string, to: string) => ({ relate: { from, kind: 'blocks', to } })
const unrelate = (from: string, to: string) => ({ unrelate: { from, kind: 'blocks', to } })
const center = async (one: Locator) => {
  const at = await one.boundingBox()
  if (!at) throw new Error('It is not on the page.')
  return { x: at.x + at.width / 2, y: at.y + at.height / 2 }
}
/** An agent does something meanwhile. */
const agent = (page: Page, id: string, more: Partial<LinkedRow>) =>
  page.evaluate(([id, more]) => {
    window.mapped.give({ rows: window.mapped.rows.map((row) => (row.id === id ? { ...row, ...more } : row)) })
  }, [id, more] as const)
const DONE = { status: 7, status_kind: 'done' }
/** Begins a line at one box and holds it over another one. */
async function hold(page: Page, from: string, to: string) {
  const [a, b] = [await center(box(page, from)), await center(box(page, to))]
  // What comes to lie under a pointer that hasn't moved takes no press, so it comes from elsewhere.
  await page.mouse.move(a.x - 40, a.y - 20)
  await page.mouse.move(a.x, a.y)
  await page.mouse.down()
  await page.mouse.move(a.x + 12, a.y + 8, { steps: 3 })
  await expect(drawing(page)).toHaveText(`Let go on the issue that has to wait for ${from}.`)
  await page.mouse.move(b.x, b.y, { steps: 6 })
}

test('the longest chain is numbered and said in words, and a hidden issue in it isn’t left out', async ({ page }) => {
  const said = await open(page)
  await expect(note(page)).toContainText('Longest chain, 5 steps')
  await expect(note(page)).toContainText('It begins with TST-21, and that one is stuck. Once it moves, 5 other issues can follow.')
  await expect(page.locator('.map-step')).toHaveText(['1', '2', '3', '4', '5'])
  await expect(page.locator('.map-line[data-look=chain]')).toHaveCount(4)
  await expect(page.getByText('8 more issues wait for nothing, and nothing waits for them.')).toBeVisible()
  await expect(box(page, 'OTH-12')).toContainText('Not in this view')
  await expect(page.locator('.map-line[data-look=hidden]')).toHaveCount(1)

  // What the filter takes out of the middle of the chain is still there, small and faint.
  await page.evaluate(() => { window.mapped.give({ view: { filter: [{ by: 'priority', is: true, any: [2] }] } }) })
  await expect(box(page, 'TST-34')).toContainText('Not in this view')
  await expect(page.locator('.map-step')).toHaveText(['1', '2', '3', '4', '5'])
  expect(said).toEqual([])
})

test('in planned days it is another chain, and issues without dates are named', async ({ page }) => {
  await open(page)
  await page.getByRole('radio', { name: 'Planned days' }).click()
  await expect(note(page)).toContainText('Longest chain, 13 days')
  await expect(note(page)).toContainText('4 of its issues have no start or no due date, so each counts as 1 day.')
  // The same stands under "Display", for the smallest window.
  await page.getByRole('button', { name: 'Display' }).click()
  await page.getByRole('dialog', { name: 'Display' }).getByRole('radio', { name: 'Steps' }).click()
  await page.keyboard.press('Escape')
  await expect(note(page)).toContainText('Longest chain, 5 steps')
})

test('a finished issue goes from the map, and the chain begins with the next one', async ({ page }) => {
  await open(page)
  await agent(page, 'TST-21', DONE)
  await expect(box(page, 'TST-21')).toHaveCount(0)
  await expect(note(page)).toContainText('Longest chain, 4 steps')
  await expect(note(page)).toContainText('It begins with TST-33.')
})

test('a line that is drawn makes the other one wait: said before it is let go, one change, one undo', async ({ page }) => {
  const said = await open(page)
  await hold(page, 'TST-19', 'TST-14')
  await expect(drawing(page)).toHaveText('TST-14 will wait for TST-19.')
  await page.mouse.up()
  await expect(line(page, 'TST-19', 'TST-14')).toBeVisible()
  await expect(status(page)).toHaveText('TST-14 waits for TST-19 now.')
  await expect(drawing(page)).toHaveText('')
  expect(await sent(page)).toEqual([relate('TST-19', 'TST-14')])
  // A line isn't a press: nothing was opened.
  expect(await page.evaluate(() => window.mapped.opened)).toEqual([])
  await message(page).getByRole('button', { name: 'Undo it' }).click()
  await expect(line(page, 'TST-19', 'TST-14')).toHaveCount(0)
  expect(said).toEqual([])
})

test('a circle is refused with a reason, before and after it is let go', async ({ page }) => {
  await open(page)
  const why = 'That would make a circle: TST-34 blocks TST-21, which blocks TST-33, which blocks TST-34.'
  await hold(page, 'TST-34', 'TST-21')
  await expect(drawing(page)).toHaveText(why)
  await page.mouse.up()
  await expect(message(page)).toContainText(why)
  expect(await sent(page)).toEqual([])
  await hold(page, 'TST-21', 'TST-33')
  await expect(drawing(page)).toHaveText('TST-33 waits for TST-21 already.')
  await page.mouse.up()
  expect(await sent(page)).toEqual([])
})

test('a line that is let go beside a box, where it began, or after Esc, does nothing', async ({ page }) => {
  await open(page)
  await hold(page, 'TST-19', 'TST-14')
  await page.mouse.move(600, 420, { steps: 4 })
  await expect(drawing(page)).toHaveText('Let go on the issue that has to wait for TST-19.')
  await page.mouse.up()
  await hold(page, 'TST-19', 'TST-14')
  const back = await center(box(page, 'TST-19'))
  await page.mouse.move(back.x, back.y, { steps: 4 })
  await page.mouse.up()
  await hold(page, 'TST-19', 'TST-14')
  await page.keyboard.press('Escape')
  await expect(drawing(page)).toHaveText('')
  await page.mouse.up()
  expect(await sent(page)).toEqual([])
  expect(await page.evaluate(() => window.mapped.opened)).toEqual([])
})

test('while a line is drawn an agent finishes the other issue: nothing moves, and it is named', async ({ page }) => {
  await open(page)
  await hold(page, 'TST-19', 'TST-14')
  const before = await box(page, 'TST-14').boundingBox()
  await agent(page, 'TST-14', DONE)
  await page.evaluate(() => new Promise((done) => setTimeout(done, 300)))
  expect(await box(page, 'TST-14').boundingBox()).toEqual(before)
  await page.mouse.up()
  await expect(message(page)).toContainText('TST-14 was finished meanwhile, so no line was drawn.')
  expect(await sent(page)).toEqual([])
  await expect(box(page, 'TST-14')).toHaveCount(0)
})

test('a line is chosen with a press and taken away, and one undo brings it back', async ({ page }) => {
  await open(page)
  const { x, y } = await line(page, 'TST-14', 'TST-17').evaluate((one) => {
    const path = one.querySelector('path')
    if (!path) throw new Error('It has no line.')
    const at = path.getPointAtLength(path.getTotalLength() / 2).matrixTransform(path.getScreenCTM() ?? undefined)
    return { x: at.x, y: at.y }
  })
  await page.mouse.click(x, y)
  const menu = page.getByRole('menu', { name: 'TST-17 waits for TST-14' })
  await expect(menu).toBeVisible()
  await expect(line(page, 'TST-14', 'TST-17').locator('.map-line')).toHaveAttribute('data-look', 'picked')
  await menu.getByRole('menuitem', { name: 'Take it away' }).click()
  await expect(line(page, 'TST-14', 'TST-17')).toHaveCount(0)
  await expect(status(page)).toHaveText('TST-17 doesn’t wait for TST-14 any more.')
  expect(await sent(page)).toEqual([unrelate('TST-14', 'TST-17')])
  await message(page).getByRole('button', { name: 'Undo it' }).click()
  await expect(line(page, 'TST-14', 'TST-17')).toBeVisible()
})

test('a line is drawn and taken away by the keyboard alone', async ({ page }) => {
  await open(page)
  await box(page, 'TST-19').focus()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: 'Lines of TST-19' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('menu', { name: 'Lines of TST-19' })).toBeVisible()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(page.getByText('TST-19 is blocked by…')).toBeVisible()
  // One that would make a circle says so, and can't be chosen. Here none would: 19 holds up nobody.
  await page.keyboard.type('14')
  await expect(page.getByRole('menuitem')).toHaveCount(1)
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(line(page, 'TST-14', 'TST-19')).toBeVisible()
  expect(await sent(page)).toEqual([relate('TST-14', 'TST-19')])
  await expect(box(page, 'TST-19')).toBeFocused()

  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  await page.getByRole('menuitem', { name: 'TST-19 waits for TST-14' }).focus()
  await page.keyboard.press('Enter')
  await expect(line(page, 'TST-14', 'TST-19')).toHaveCount(0)
  expect(await sent(page)).toEqual([relate('TST-14', 'TST-19'), unrelate('TST-14', 'TST-19')])
  await expect(box(page, 'TST-19')).toBeFocused()
})

test('in the menu, an issue that would make a circle is off and says why', async ({ page }) => {
  await open(page)
  await box(page, 'TST-34').hover()
  await page.getByRole('button', { name: 'Lines of TST-34' }).click()
  await page.getByRole('menuitem', { name: /^Blocks/ }).click()
  await page.keyboard.type('Bring issues')
  const one = page.getByRole('menuitem', { name: /TST-21/ })
  await expect(one).toHaveAttribute('aria-disabled', 'true')
  await expect(one).toContainText('That would make a circle: TST-34 blocks TST-21')
  await page.getByRole('button', { name: 'Back to the lines' }).click()
  await expect(page.getByRole('menu', { name: 'Lines of TST-34' })).toBeVisible()
})

test('every box can be reached by the arrows, along the lines and through all of them', async ({ page }) => {
  await open(page)
  await box(page, 'TST-21').focus()
  const way = ['TST-21']
  for (const key of ['ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowLeft', 'ArrowLeft']) {
    await page.keyboard.press(key)
    way.push(String(await focused(page)))
  }
  expect(way).toEqual(['TST-21', 'TST-33', 'TST-34', 'TST-35', 'TST-36', 'TST-35', 'TST-34'])
  await page.keyboard.press('Home')
  const all = [await focused(page)]
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('ArrowDown')
    all.push(await focused(page))
  }
  expect(new Set(all).size).toBe(13)
  // Tab goes past all others: to what belongs to this one, and then on.
  await expect(page.locator('.map-box[tabindex="0"]')).toHaveCount(1)
  await page.keyboard.press('Enter')
  expect(await page.evaluate(() => window.mapped.opened)).toEqual([all.at(-1)])
  await expect(box(page, 'TST-35')).toHaveAccessibleName(/, step 4 of 5 of the longest chain, waits for OTH-12 and TST-34, holds up TST-36$/)
})

test('far out of sight nothing is drawn, and the arrows bring it in', async ({ page }) => {
  await open(page, { rows: '5000', lines: '1000' })
  expect(await page.locator('.map-box').count()).toBeLessThan(80)
  const first = await page.locator('.map-box[tabindex="0"]').getAttribute('data-issue')
  await box(page, first ?? '').focus()
  await page.keyboard.press('End')
  const last = String(await focused(page))
  expect(last).not.toBe(first)
  await expect(box(page, last)).toBeInViewport()
  for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowUp')
  const now = String(await focused(page))
  expect(now).toMatch(/^TST-/)
  expect(now).not.toBe(last)
  await expect(box(page, now)).toBeInViewport()
})

test('a box keeps the focus when it is moved out of sight, and comes back with the next arrow', async ({ page }) => {
  await open(page, { rows: '5000', lines: '1000' })
  const first = await page.locator('.map-box[tabindex="0"]').getAttribute('data-issue')
  await box(page, first ?? '').focus()
  await page.mouse.move(600, 650)
  await page.mouse.wheel(0, 4_000)
  await expect(box(page, first ?? '')).not.toBeInViewport()
  expect(await focused(page)).toBe(first)
  await page.keyboard.press('ArrowRight')
  const next = String(await focused(page))
  expect(next).not.toBe(first)
  await expect(box(page, next)).toBeInViewport()
})

test('when an agent finishes the issue with the focus, the next one gets it, and the keys rest', async ({ page }) => {
  await openStill(page, { only: 'map' })
  await until(page, () => expect(box(page, 'TST-21')).toBeVisible({ timeout: 50 })).catch(() => undefined)
  await expect(async () => {
    await page.clock.runFor(16)
    await expect(box(page, 'TST-14')).toBeVisible({ timeout: 100 })
  }).toPass()
  await box(page, 'TST-14').focus()
  await page.clock.runFor(1_000)
  await agent(page, 'TST-14', DONE)
  await expect(async () => {
    await page.clock.runFor(16)
    await expect(box(page, 'TST-14')).toHaveCount(0, { timeout: 100 })
    expect(await focused(page)).toMatch(/^TST-/)
  }).toPass()
  const now = await focused(page)
  // Enter was for the one that went.
  await page.keyboard.press('Enter')
  expect(await page.evaluate(() => window.mapped.opened)).toEqual([])
  await page.clock.runFor(1_000)
  await page.keyboard.press('Enter')
  expect(await page.evaluate(() => window.mapped.opened)).toEqual([now])
})

test('an issue that goes into the trash takes the focus with it, and the next key does nothing', async ({ page }) => {
  await open(page)
  await box(page, 'TST-14').focus()
  // It goes at once, before a new map is worked out. Enter comes in the same moment.
  await page.evaluate(() => { window.mapped.give({ rows: window.mapped.rows.filter(({ id }) => id !== 'TST-14') }) })
  await expect(box(page, 'TST-14')).toHaveCount(0)
  await page.keyboard.press('Enter')
  expect(await page.evaluate(() => window.mapped.opened)).toEqual([])
  await expect.poll(() => focused(page)).toMatch(/^TST-/)
})

test('one chain of 900 issues is drawn whole, although dagre can’t place it', async ({ page }) => {
  await open(page, { rows: '900', lines: '0' })
  await page.evaluate(() => {
    window.mapped.give({ rows: window.mapped.rows.map((row, i, all) => ({ ...row, status_kind: 'todo', blocked_by: i === 0 ? [] : [all[i - 1]?.id ?? ''] })) })
  })
  await expect(note(page)).toContainText('Longest chain, 900 steps')
  await page.locator('.map-box[tabindex="0"]').focus()
  await page.keyboard.press('End')
  await expect(box(page, 'TST-900')).toBeInViewport()
})

test('a new map leaves the box where it is that somebody looks at', async ({ page }) => {
  await open(page)
  await box(page, 'TST-17').focus()
  const before = await box(page, 'TST-17').boundingBox()
  // More boxes above it, so that it has another place on the map.
  const added = ['TST-40', 'TST-41', 'TST-42', 'TST-43']
  await page.evaluate((ids) => {
    window.mapped.give({ rows: window.mapped.rows.map((row) => (ids.includes(row.id) ? { ...row, blocked_by: ['TST-21'] } : row)) })
  }, added)
  await expect(note(page)).toContainText('9 other issues can follow.')
  const after = await box(page, 'TST-17').boundingBox()
  expect(Math.abs((after?.x ?? 0) - (before?.x ?? 0))).toBeLessThan(2)
  expect(Math.abs((after?.y ?? 0) - (before?.y ?? 0))).toBeLessThan(2)
  expect(await focused(page)).toBe('TST-17')
})

test('S and P change the issue with the focus, and what is sent says what was there', async ({ page }) => {
  await open(page)
  await box(page, 'TST-23').focus()
  await page.keyboard.press('p')
  await page.getByRole('menu', { name: 'Priority of TST-23' }).getByRole('menuitemradio', { name: 'Urgent' }).click()
  expect(await sent(page)).toEqual([{ edit: [{ what: { issue: 'TST-23' }, changes: [{ field: 'priority', from: 3, to: 1 }] }] }])
  await expect(box(page, 'TST-23')).toBeFocused()
  await page.keyboard.press('s')
  await expect(page.getByRole('menu', { name: 'Status of TST-23' })).toBeVisible()
  // React Flow has keys of its own. None of them does anything here.
  await page.keyboard.press('Escape')
  await page.keyboard.press('Delete')
  await page.keyboard.press('Space')
  await expect(page.locator('.map-box')).toHaveCount(13)
  expect(await sent(page)).toHaveLength(1)
})

test('more than 500 in one piece: the chain and two steps around it, "31 more" draws those, and all of it', async ({ page }) => {
  await open(page, { has: 'big' })
  await expect(note(page)).toContainText('Longest chain, 11 steps')
  await expect(note(page)).toContainText('512 issues hang together here. You see the longest chain, and two steps around it.')
  await expect(page.getByText('96 more issues wait for nothing')).toBeVisible()
  await expect(box(page, 'OTH-12')).toContainText('Team Website')
  const more = page.getByRole('button', { name: '31 more that hang on TST-16, draw them' })
  await more.click()
  await expect(more).toHaveCount(0)
  // Only those: the others that hang here still aren't drawn.
  await expect(note(page)).toContainText('512 issues hang together here.')
  await expect(box(page, 'TST-16')).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  expect(await page.evaluate(() => {
    const id = document.activeElement?.getAttribute('data-issue')
    const by = window.mapped.rows.find((row) => row.id === id)?.blocked_by?.[0]
    return window.mapped.rows.find((row) => row.id === by)?.blocked_by
  })).toEqual(['TST-16'])
  await page.getByRole('button', { name: 'Draw all of it' }).click()
  await expect(note(page)).not.toContainText('512 issues hang together here.')
  await expect(page.locator('.map-more')).toHaveCount(0)
  expect(await focused(page)).toMatch(/^TST-/)
})

test('a circle is shown as one, and a line taken away ends it', async ({ page }) => {
  // High enough to see all of it.
  await page.setViewportSize({ width: 1194, height: 1200 })
  const said = await open(page, { has: 'circle' })
  await expect(note(page)).toContainText('TST-12 and TST-23 wait for each other in a circle, so none of them can begin. Take one line away.')
  await expect(note(page)).toContainText('Longest chain, 5 steps')
  await expect(box(page, 'TST-23')).toContainText('Waits in a circle')
  await box(page, 'TST-23').focus()
  await page.getByRole('button', { name: 'Lines of TST-23' }).press('Enter')
  await page.getByRole('menuitem', { name: 'TST-12 waits for TST-23' }).click()
  await expect(note(page)).not.toContainText('TST-12 and TST-23')
  await expect(box(page, 'TST-23')).not.toContainText('Waits in a circle')
  expect(said).toEqual([])
})

test('an empty map says how an issue comes to wait for another, and helps with the first line', async ({ page }) => {
  await open(page, { has: 'none' })
  await expect(page.getByRole('heading', { name: 'Nothing waits for anything' })).toBeVisible()
  await page.getByRole('button', { name: 'Tie two issues together…' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByText('Which one has to wait?')).toBeVisible()
  await page.keyboard.type('TST-19')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(page.getByText('TST-19 is blocked by…')).toBeVisible()
  await page.keyboard.type('TST-21')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(line(page, 'TST-21', 'TST-19')).toBeVisible()
  expect(await sent(page)).toEqual([relate('TST-21', 'TST-19')])
  await expect(box(page, 'TST-19')).toBeFocused()
})

test('a filter that nothing tied fits, and a place without issues', async ({ page }) => {
  await open(page)
  await page.evaluate(() => { window.mapped.give({ view: { filter: [{ by: 'priority', is: true, any: [0] }] } }) })
  await expect(page.getByRole('heading', { name: 'No issue fits these filters' })).toBeVisible()
  await page.locator('.empty').getByRole('button', { name: 'Show all' }).click()
  await expect(box(page, 'TST-21')).toBeVisible()
  await page.evaluate(() => { window.mapped.give({ rows: [] }) })
  await expect(page.getByRole('heading', { name: 'No issues here yet' })).toBeVisible()
})

test('while the server is away nothing is changed, and it says why', async ({ page }) => {
  await open(page, { off: '1' })
  const why = 'Not while Nonlinear doesn’t answer'
  const [a, b] = [await center(box(page, 'TST-19')), await center(box(page, 'TST-14'))]
  await page.mouse.move(a.x, a.y)
  await page.mouse.down()
  await page.mouse.move(b.x, b.y, { steps: 8 })
  await expect(drawing(page)).toHaveText(why)
  await page.mouse.up()
  await expect(message(page)).toContainText(why)
  await box(page, 'TST-19').hover()
  await page.getByRole('button', { name: 'Lines of TST-19' }).click()
  await expect(page.getByRole('menuitem', { name: /^Blocks/ })).toContainText(why)
  await expect(page.getByRole('menuitem', { name: /^Blocks/ })).toHaveAttribute('aria-disabled', 'true')
  expect(await sent(page)).toEqual([])
})

test('closer and further away, and the credit leads outside of the window', async ({ page }) => {
  await open(page)
  const wide = async () => (await box(page, 'TST-21').boundingBox())?.width ?? 0
  const before = await wide()
  await page.getByRole('button', { name: 'Closer' }).click()
  await expect.poll(wide).toBeGreaterThan(before * 1.2)
  await page.getByRole('button', { name: 'Further away' }).click()
  await page.getByRole('button', { name: 'Further away' }).click()
  await expect.poll(wide).toBeLessThan(before)
  const credit = page.getByRole('link', { name: 'React Flow attribution' })
  await expect(credit).toBeVisible()
  const here = page.url()
  // By itself such a link opens another window, and that comes only later. So this asks the press.
  const isStopped = page.evaluate(() => new Promise((done) => {
    window.addEventListener('click', (event) => { done(event.defaultPrevented) }, { once: true })
  }))
  await credit.click()
  expect(await isStopped).toBe(true)
  expect((await page.evaluate(() => window.mapped.links)).join()).toMatch(/^https:\/\/reactflow\.dev/)
  expect(page.url()).toBe(here)
})

test('1,000 lines among 5,000 issues are drawn quickly, and the window never stands still', async ({ page }) => {
  await open(page)
  const next = await page.evaluate(async () => {
    // As many issues as there are, made of those that are here.
    const like = window.mapped.rows.filter(({ team }) => team === 'TST')
    const [first] = like
    if (!first) throw new Error('There is no issue.')
    const rows = Array.from({ length: 5_000 }, (_, i) => {
      const id = `TST-${String(i + 1_001)}`
      const waits = i % 5 !== 0 && i < 1_250 ? [`TST-${String(i + 1_000)}`] : []
      return { ...first, ...like[i % like.length], id, blocked_by: waits }
    })
    const tries: { drawn: number; still: number }[] = []
    for (let round = 0; round < 4; round++) {
      let [still, last, isOn] = [0, performance.now(), true]
      const look = () => {
        const now = performance.now()
        still = Math.max(still, now - last)
        last = now
        if (isOn) setTimeout(look)
      }
      setTimeout(look)
      const began = performance.now()
      // Other numbers each time, so that all of it is worked out anew.
      const its = rows.map((row) => ({ ...row, id: `TST-${String(Number(row.id.slice(4)) + round * 10_000)}`, blocked_by: row.blocked_by.map((id) => `TST-${String(Number(id.slice(4)) + round * 10_000)}`) }))
      const made = performance.now() - began
      window.mapped.give({ rows: its })
      while (!document.querySelector(`.map-box[data-issue="TST-${String(1_001 + round * 10_000)}"]`)) await new Promise((done) => setTimeout(done))
      tries.push({ drawn: Math.round(performance.now() - began - made), still: Math.round(still) })
      isOn = false
      await new Promise((done) => setTimeout(done, 50))
    }
    return tries
  })
  console.log(`    drawn after ${next.map(({ drawn }) => drawn).join(', ')} ms, standing still for ${next.map(({ still }) => still).join(', ')} ms at most`)
  // The best of four: a busy computer makes some of them slow, and never all.
  expect(Math.min(...next.map(({ drawn }) => drawn))).toBeLessThan(1_000)
  expect(Math.min(...next.map(({ still }) => still))).toBeLessThan(50)
  expect(await page.locator('.map-box').count()).toBeLessThan(80)
})

test('a map with thousands of boxes moves smoothly', async ({ page }) => {
  await open(page, { rows: '5000', lines: '3000' })
  const frames = await page.evaluate(async () => {
    const pane = document.querySelector('.react-flow__pane')
    const took: number[] = []
    let last = performance.now()
    for (let i = 0; i < 90; i++) {
      pane?.dispatchEvent(new WheelEvent('wheel', { deltaX: 12, deltaY: 60, bubbles: true, cancelable: true }))
      await new Promise(requestAnimationFrame)
      const now = performance.now()
      took.push(now - last)
      last = now
    }
    return took.sort((one, other) => one - other)
  })
  const at = (share: number) => Math.round(frames[Math.floor(frames.length * share)] ?? 0)
  console.log(`    a picture took ${String(at(0.5))} ms, 95 of 100 at most ${String(at(0.95))}, the slowest ${String(at(0.999))}`)
  // The one in the middle: a busy computer makes some of them slow, and never half of them.
  expect(at(0.5)).toBeLessThan(32)
  await expect(page.locator('.map-box').first()).toBeAttached()
  expect(await page.locator('.map-box').count()).toBeLessThan(80)
})

test('only the last question counts, however quickly they come', async ({ page }) => {
  await open(page, { rows: '5000', lines: '3000' })
  const steps = await note(page).locator('h2').textContent()
  /** Everything that the head of the map said meanwhile. */
  const seen = await page.evaluate(async () => {
    const seen = new Set<string>()
    const look = () => { seen.add(document.querySelector('.map-note h2')?.textContent ?? '') }
    const watching = new MutationObserver(look)
    watching.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true })
    const [steps, days] = document.querySelectorAll<HTMLElement>('.map-longest [role=radio]')
    for (const one of [days, steps, days, steps]) {
      one?.click()
      await new Promise((done) => setTimeout(done))
    }
    while (document.querySelector('.map-ground[aria-busy=true]')) await new Promise((done) => setTimeout(done, 10))
    watching.disconnect()
    return [...seen]
  })
  // The answer about days came in between, and nobody wanted it any more.
  expect(seen).toEqual([steps])
  await page.evaluate(() => {
    const [steps, days] = document.querySelectorAll<HTMLElement>('.map-longest [role=radio]')
    for (const one of [days, steps, days]) one?.click()
  })
  await expect(page.locator('.map-ground[aria-busy=true]')).toHaveCount(0)
  await expect(note(page).locator('h2')).toHaveText(/ days$/)
})

for (const [name, size, more] of [
  ['light', { width: 1194, height: 826 }, { mode: 'light' }],
  ['dark', { width: 1194, height: 826 }, { mode: 'dark', theme: 'black-sheep' }],
  ['in the smallest window, with the widest font', { width: 726, height: 566 }, { font: 'lexend' }],
] as const) {
  test(`it is well made: ${name}`, async ({ page }) => {
    await page.setViewportSize(size)
    await open(page, more)
    await expectNothingCutOff(page)
    // Higher for these two: a box that lies under the words at the foot or half below the edge can't
    // be scrolled to, only the map can be moved.
    await page.setViewportSize({ width: size.width, height: 1_000 })
    await expectBigEnough(page)
    await expectNoBarriers(page)
    await page.setViewportSize(size)
    await open(page, { ...more, has: 'none' })
    await expectWellMade(page)
  })
}

test('it can be read in every theme', async ({ page }) => {
  test.slow()
  // High enough that no box lies under the words at the foot: axe can't tell what is behind those.
  await page.setViewportSize({ width: 1194, height: 1300 })
  for (const { theme, mode } of palettes) {
    await open(page, { theme, mode, has: 'big' })
    await expectNoBarriers(page)
  }
})
