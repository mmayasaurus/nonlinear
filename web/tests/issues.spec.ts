import { expect, test, type Locator, type Page } from '@playwright/test'
import { selectAll } from './keys.ts'
import { known as usuallyKnown } from '../src/gallery/made-up.ts'
import type { Known, View } from '../src/screens/issues/view.ts'
import type { Edit } from '../src/wire/Edit.ts'
import type { IssueRow } from '../src/wire/IssueRow.ts'
import { enter, expectNoBarriers, goesOn, heldIn, openGallery, openStill, pointAt, press as pressAt, twoPalettes, until } from './gallery.ts'

/** What the gallery page of the issues keeps for the tests, see `src/gallery/issues.tsx`. */
declare global {
  var gallery: {
    sent: Edit[][]
    trashed: string[][]
    opened: string[]
    searched: string[]
    rows: readonly IssueRow[]
    give: (given: { rows?: readonly IssueRow[]; known?: Partial<Known>; view?: Partial<View>; off?: string | null }) => void
  }
}

const open = (page: Page, more: Record<string, string> = {}) => openGallery(page, { only: 'issues', ...more })
/** With a clock that stands still, for what may not happen until somebody has paused. */
const still = (page: Page, more: Record<string, string> = {}) => openStill(page, { only: 'issues', ...more })
const row = (page: Page, id: string) => page.locator(`[data-issue="${id}"]`)
const ids = (page: Page) => page.locator('[data-issue]').evaluateAll((all) => all.map((one) => one.getAttribute('data-issue')))
const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click()
/** An agent does something meanwhile. */
const others = (page: Page, issue: string, field: string, to: unknown) =>
  page.evaluate((detail) => {
    window.dispatchEvent(new CustomEvent('gallery-edit', { detail }))
  }, [{ what: { issue }, changes: [{ field, from: null, to }] }])
/** And several things at once. */
const claims = (page: Page, issue: string, crew: string, status: number) =>
  page.evaluate(([id, who, to]) => {
    const claim = { crew: who, kind: 'work', since: Date.now(), last_heard: Date.now(), running_quiet: false }
    const changes = [{ field: 'claim', from: null, to: claim }, { field: 'status', from: null, to }]
    window.dispatchEvent(new CustomEvent('gallery-edit', { detail: [{ what: { issue: id }, changes }] }))
  }, [issue, crew, status] as const)
const give = (page: Page, view: Partial<View>) =>
  page.evaluate((now) => {
    window.gallery.give({ view: now })
  }, view)
/** What the screen has sent, as "TST-14 status 5". */
const sent = (page: Page) =>
  page.evaluate(() =>
    window.gallery.sent.map((edits) =>
      edits.flatMap(({ what, changes }) => changes.map(({ field, to }) => `${'issue' in what ? what.issue : '?'} ${field} ${JSON.stringify(to)}`)),
    ),
  )
const searchFor = (page: Page) => page.getByRole('searchbox', { name: 'Search in this view' })
const column = (page: Page, name: string) => page.locator('section', { has: page.getByRole('heading', { name: new RegExp(`^${name}`) }) })
const bar = (page: Page) => page.getByRole('toolbar')
/** Until the keys are heard again after something went by itself. */
const pause = (page: Page) => page.clock.runFor(500)
/** Where the keyboard is. */
const focused = (page: Page) => page.evaluate(() => document.activeElement?.getAttribute('data-issue') ?? null)
/** For `still`: until this issue has the focus, or this shows. */
const isFocused = (page: Page, id: string) => until(page, async () => {
  expect(await focused(page)).toBe(id)
})
const isThere = (page: Page, what: Locator) => until(page, () => expect(what).toBeVisible({ timeout: 100 }))
/** Somebody goes to an issue and looks at it, for longer than a pause. Only then a key there
    is for that issue, whatever agents do around it. */
const looksAt = async (page: Page, id: string) => {
  await row(page, id).focus()
  await pause(page)
}

// High enough for all that the tests press. What is out of sight isn't drawn at all.
test.use({ viewport: { width: 1280, height: 1000 } })

for (const { theme, mode } of twoPalettes) {
  test(`${theme}, ${mode}: the list, the board and all that opens can be read`, async ({ page }) => {
    test.slow()
    const said = await open(page, { theme, mode })
    await expect(row(page, 'TST-21')).toBeVisible()
    await expectNoBarriers(page)
    for (const id of ['TST-21', 'TST-14', 'TST-15', 'TST-9']) await row(page, id).click({ modifiers: ['Meta'] })
    await expectNoBarriers(page)
    await press(page, 'Trash')
    await expectNoBarriers(page, '.pop')
    await page.keyboard.press('Escape')
    await press(page, 'Display')
    await expectNoBarriers(page, '.pop')
    await page.keyboard.press('Escape')

    await page.getByRole('radio', { name: 'Board' }).click()
    await expectNoBarriers(page)
    await press(page, '2 more, show all')
    await expectNoBarriers(page, '.pop')
    expect(said).toEqual([])
  })
}

for (const layout of ['list', 'board']) {
  test(`a ${layout} with 5,000 issues opens within a second and draws only what is in sight`, async ({ page }) => {
    await open(page, { rows: '5000', layout })
    const drawn = page.locator('[data-issue]')
    await expect(drawn.first()).toBeVisible()
    const took = await page.evaluate(async () => {
      const began = performance.now()
      const [board, list] = document.querySelectorAll<HTMLElement>('.issues-bar [role=radio]')
      const other = board?.getAttribute('aria-checked') === 'true' ? list : board
      const now = other === list ? board : list
      other?.click()
      await new Promise((done) => requestAnimationFrame(() => setTimeout(done)))
      const half = performance.now()
      now?.click()
      await new Promise((done) => requestAnimationFrame(() => setTimeout(done)))
      return { there: half - began, back: performance.now() - half }
    })
    test.info().annotations.push({ type: 'milliseconds', description: JSON.stringify(took) })
    expect(Math.max(took.there, took.back)).toBeLessThan(1000)
    expect(await drawn.count()).toBeLessThan(120)
    // The end is there too, and it is drawn when somebody comes to it.
    const [first] = await ids(page)
    await page.locator('.issue-list, .issue-cards').first().evaluate((one) => {
      one.scrollTop = one.scrollHeight
    })
    await expect.poll(async () => (await ids(page)).includes(first ?? '')).toBe(false)
    expect(await drawn.count()).toBeGreaterThan(3)
    expect(await drawn.count()).toBeLessThan(120)
  })
}

test('an issue that goes to another group of the list stays the same element, and keeps the focus', async ({ page }) => {
  await open(page)
  await row(page, 'TST-17').evaluate((one) => {
    one.setAttribute('data-same', '')
    one.focus()
  })
  await others(page, 'TST-17', 'status', 4)
  await expect.poll(() => ids(page)).toEqual(expect.arrayContaining(['TST-17']))
  await expect.poll(async () => (await ids(page)).slice(0, 5).includes('TST-17')).toBe(true)
  await expect(page.locator('[data-same]')).toHaveAttribute('data-issue', 'TST-17')
  expect(await focused(page)).toBe('TST-17')
})

test('a card that an agent moves to another column takes the focus along', async ({ page }) => {
  await open(page, { layout: 'board' })
  await row(page, 'TST-17').focus()
  await others(page, 'TST-17', 'status', 5)
  await expect(page.locator('section', { has: page.getByRole('heading', { name: /^In review/ }) }).locator('[data-issue="TST-17"]')).toBeVisible()
  await expect.poll(() => focused(page)).toBe('TST-17')
  // And what is pressed next goes on from there.
  await page.keyboard.press('ArrowDown')
  await expect.poll(() => focused(page)).not.toBe('TST-17')
  // Somebody who is somewhere else isn't called away.
  await page.getByRole('button', { name: 'Filter', exact: true }).focus()
  await others(page, 'TST-17', 'status', 3)
  await expect(page.locator('section', { has: page.getByRole('heading', { name: /^To do/ }) }).locator('[data-issue="TST-17"]')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Filter', exact: true })).toBeFocused()
})

// Agents take issues away from under the keyboard. What is typed then may not change the
// neighbor. "s", "canceled" and Enter would cancel whatever has the focus.
for (const [layout, menu] of [['board', true], ['board', false], ['list', true], ['list', false]] as const) {
  test(`an issue that an agent finishes, on a ${layout}${menu ? ' with its menu open' : ''}: the next one isn’t changed`, async ({ page }) => {
    await still(page, { layout })
    if (layout === 'list') await give(page, { finished: 'none' })
    await looksAt(page, 'TST-17')
    if (menu) {
      await page.keyboard.press('s')
      await isThere(page, page.getByRole('menu', { name: 'Status of TST-17' }))
    }
    await others(page, 'TST-17', 'status', 7)
    await isFocused(page, 'TST-23')
    await page.keyboard.type('scanceled')
    await page.keyboard.press('Enter')
    await page.keyboard.press('x')
    await page.clock.runFor(100)
    await expect(page.getByRole('menu')).toHaveCount(0)
    await expect(bar(page)).toHaveCount(0)
    expect(await sent(page)).toEqual([])
    // After a pause it is meant for the next one.
    await pause(page)
    await page.keyboard.press('s')
    await isThere(page, page.getByRole('menu', { name: 'Status of TST-23' }))
  })
}

for (const rows of ['0', '200']) {
  test(`a menu closes when an agent claims its card, and the card keeps the focus${rows === '0' ? '' : ', also on a long board'}`, async ({ page }) => {
    await open(page, { layout: 'board', rows })
    const id = rows === '0' ? 'TST-17' : 'TST-1'
    await row(page, id).focus()
    await page.keyboard.press('s')
    await expect(page.getByRole('menu', { name: `Status of ${id}` })).toBeVisible()
    await claims(page, id, 'agent-b', 4)
    await expect(page.getByRole('menu')).toHaveCount(0)
    await expect(column(page, 'In progress').locator(`[data-issue="${id}"]`)).toBeFocused()
    // What is pressed after a pause is for this one, wherever it is now.
    await expect(async () => {
      await page.keyboard.press('s')
      await expect(page.getByRole('menu', { name: `Status of ${id}` })).toBeVisible({ timeout: 600 })
    }).toPass()
  })
}

test('on a long board, a card that an agent moves keeps the focus, also far down in its new column', async ({ page }) => {
  await open(page, { layout: 'board', rows: '1000' })
  const [first] = await column(page, 'To do').locator('[data-issue]').evaluateAll((all) => all.map((one) => one.getAttribute('data-issue')))
  const id = first ?? ''
  await row(page, id).focus()
  // Below all the others there.
  await others(page, id, 'order', 100_000)
  await expect(row(page, id)).toBeFocused()
  await others(page, id, 'status', 5)
  await expect(column(page, 'In review').locator(`[data-issue="${id}"]`)).toBeFocused()
  await expect(row(page, id)).toBeInViewport({ ratio: 0.9 })
})

test('what somebody finishes by hand lets them go on at once', async ({ page }) => {
  await still(page, { layout: 'board' })
  await row(page, 'TST-17').focus()
  await page.keyboard.press('s')
  await isThere(page, page.getByRole('menuitemradio', { name: 'Done' }))
  await page.getByRole('menuitemradio', { name: 'Done' }).click()
  await isFocused(page, 'TST-23')
  await page.keyboard.press('s')
  await isThere(page, page.getByRole('menu', { name: 'Status of TST-23' }))
})

test('what somebody changed before doesn’t make a later change of an agent their own', async ({ page }) => {
  await still(page, { layout: 'board' })
  await row(page, 'TST-17').focus()
  await page.keyboard.press('p')
  await isThere(page, page.getByRole('menuitemradio', { name: 'Low' }))
  await page.getByRole('menuitemradio', { name: 'Low' }).click()
  await isFocused(page, 'TST-17')
  await others(page, 'TST-17', 'status', 7)
  await isFocused(page, 'TST-23')
  await page.keyboard.press('x')
  await page.clock.runFor(100)
  await expect(bar(page)).toHaveCount(0)
})

test('while one’s own change is still on its way, what an agent does makes the keys rest', async ({ page }) => {
  await still(page, { layout: 'board', slow: '' })
  await row(page, 'TST-17').focus()
  await page.keyboard.press('p')
  await isThere(page, page.getByRole('menuitemradio', { name: 'Low' }))
  await page.getByRole('menuitemradio', { name: 'Low' }).click()
  await isFocused(page, 'TST-17')
  expect(await sent(page)).toEqual([['TST-17 priority 4']])
  await others(page, 'TST-17', 'status', 7)
  await isFocused(page, 'TST-23')
  await page.keyboard.press('x')
  await page.clock.runFor(100)
  await expect(bar(page)).toHaveCount(0)
})

/** An agent changes several things of an issue in one step. */
const othersAtOnce = (page: Page, issue: string, changes: Record<string, unknown>) =>
  page.evaluate((detail) => {
    window.dispatchEvent(new CustomEvent('gallery-edit', { detail }))
  }, [{ what: { issue }, changes: Object.entries(changes).map(([field, to]) => ({ field, from: null, to })) }])
/** The rest of a word for what was there before: it may change nothing, and open nothing. */
async function typesOn(page: Page) {
  const before = await sent(page)
  await page.keyboard.type('scanceled')
  await page.keyboard.press('Enter')
  await page.keyboard.press('x')
  await page.clock.runFor(100)
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect(bar(page)).toHaveCount(0)
  expect(await sent(page)).toEqual(before)
  expect(await page.evaluate(() => window.gallery.opened)).toEqual([])
}

test('a change that never came true doesn’t make what an agent does later one’s own', async ({ page }) => {
  await still(page, { layout: 'board', slow: '' })
  await row(page, 'TST-17').focus()
  await page.keyboard.press('s')
  await isThere(page, page.getByRole('menuitemradio', { name: 'Done' }))
  await page.getByRole('menuitemradio', { name: 'Done' }).click()
  await isFocused(page, 'TST-17')
  expect(await sent(page)).toEqual([['TST-17 status 7']])
  // Nothing came of it. Much later an agent finishes the issue.
  await page.clock.runFor(2_000)
  await others(page, 'TST-17', 'status', 7)
  await isFocused(page, 'TST-23')
  await typesOn(page)
})

test('one’s own change and an agent’s that come in one step aren’t one’s own', async ({ page }) => {
  await still(page, { layout: 'board', slow: '' })
  await row(page, 'TST-17').focus()
  await page.keyboard.press('p')
  await isThere(page, page.getByRole('menuitemradio', { name: 'Low' }))
  await page.getByRole('menuitemradio', { name: 'Low' }).click()
  await isFocused(page, 'TST-17')
  // The answer has the priority that was sent, and that an agent finished the issue.
  await othersAtOnce(page, 'TST-17', { priority: 4, status: 7 })
  await isFocused(page, 'TST-23')
  await typesOn(page)
})

/** TST-23 used to be next. The arrow goes on, but a word meant for it must wait. */
async function past23(page: Page) {
  await page.clock.runFor(50)
  await page.keyboard.press('ArrowDown')
  await isFocused(page, 'TST-19')
  await typesOn(page)
  await pause(page)
  await page.keyboard.press('s')
  await isThere(page, page.getByRole('menu', { name: 'Status of TST-19' }))
}

test('an agent moves a row just as another is finished by hand', async ({ page }) => {
  await still(page, { slow: '', finished: 'none' })
  await row(page, 'TST-36').focus()
  await page.keyboard.press('s')
  const done = page.getByRole('menuitemradio', { name: 'Done' })
  await isThere(page, done)
  await done.click()
  await isFocused(page, 'TST-36')
  expect(await sent(page)).toEqual([['TST-36 status 7']])
  await row(page, 'TST-17').focus()
  await page.evaluate(() => {
    const moved = { what: { issue: 'TST-23' }, changes: [{ field: 'status', from: 3, to: 4 }] }
    window.dispatchEvent(new CustomEvent('gallery-edit', { detail: [...window.gallery.sent.flat(), moved] }))
  })
  await past23(page)
})

test('a row becomes stuck just as its priority changes by hand', async ({ page }) => {
  await still(page, { slow: '' })
  await looksAt(page, 'TST-23')
  await page.keyboard.press('p')
  const low = page.getByRole('menuitemradio', { name: 'Low' })
  await isThere(page, low)
  await low.click()
  await isFocused(page, 'TST-23')
  expect(await sent(page)).toEqual([['TST-23 priority 4']])
  await row(page, 'TST-17').focus()
  await othersAtOnce(page, 'TST-23', { priority: 4, flags: ['stuck'] })
  await past23(page)
})

test('an agent adds a label that hides the row just as another label is taken off by hand', async ({ page }) => {
  await still(page, { slow: '' })
  await give(page, { filter: [{ by: 'label', is: false, any: [4] }] })
  await looksAt(page, 'TST-23')
  await page.keyboard.press('l')
  const screens = page.getByRole('menuitemcheckbox', { name: 'Screens', exact: true })
  await isThere(page, screens)
  await screens.click()
  await page.keyboard.press('Escape')
  await isFocused(page, 'TST-23')
  expect(await sent(page)).toEqual([['TST-23 labels {"add":[],"remove":[3]}']])
  await row(page, 'TST-17').focus()
  await others(page, 'TST-23', 'labels', { add: [4], remove: [3] })
  await past23(page)
})

test('two changes of one’s own on one issue, the second sent before the first is answered, are both one’s own', async ({ page }) => {
  await still(page, { layout: 'board', slow: '' })
  await row(page, 'TST-17').focus()
  await page.keyboard.press('p')
  await isThere(page, page.getByRole('menuitemradio', { name: 'Low' }))
  await page.getByRole('menuitemradio', { name: 'Low' }).click()
  await isFocused(page, 'TST-17')
  await page.keyboard.press('s')
  await isThere(page, page.getByRole('menuitemradio', { name: 'Done' }))
  await page.getByRole('menuitemradio', { name: 'Done' }).click()
  await isFocused(page, 'TST-17')
  expect(await sent(page)).toEqual([['TST-17 priority 4'], ['TST-17 status 7']])
  // The answers come one after the other, or in one step.
  await others(page, 'TST-17', 'priority', 4)
  await page.clock.runFor(50)
  await others(page, 'TST-17', 'status', 7)
  await isFocused(page, 'TST-23')
  await page.keyboard.press('s')
  await isThere(page, page.getByRole('menu', { name: 'Status of TST-23' }))
})

test('neither are they if the agent changed something else than the status', async ({ page }) => {
  await still(page, { layout: 'board', slow: '' })
  await give(page, { filter: [{ by: 'priority', is: true, any: [2] }] })
  await isThere(page, row(page, 'TST-35'))
  await looksAt(page, 'TST-17')
  await page.keyboard.press('l')
  await isThere(page, page.getByRole('menuitemcheckbox', { name: 'Screens', exact: true }))
  await page.getByRole('menuitemcheckbox', { name: 'Screens', exact: true }).click()
  await page.keyboard.press('Escape')
  await isFocused(page, 'TST-17')
  expect(await sent(page)).toEqual([['TST-17 labels {"add":[3],"remove":[]}']])
  // The label comes, and with it a priority that the filter doesn't show.
  await othersAtOnce(page, 'TST-17', { labels: { add: [3], remove: [] }, priority: 3 })
  await isFocused(page, 'TST-35')
  await typesOn(page)
})

test('a trash that never came true doesn’t make it one’s own when the issue goes later', async ({ page }) => {
  await still(page, { layout: 'board', slow: '' })
  await row(page, 'TST-17').focus()
  await page.keyboard.press('x')
  await press(page, 'Trash')
  await isThere(page, page.getByRole('button', { name: 'Put in the trash' }))
  await page.getByRole('button', { name: 'Put in the trash' }).click()
  expect(await page.evaluate(() => window.gallery.trashed)).toEqual([['TST-17']])
  // Nothing came of it, and nothing is chosen any more.
  await row(page, 'TST-17').focus()
  await page.keyboard.press('x')
  await until(page, () => expect(bar(page)).toHaveCount(0, { timeout: 100 }))
  await page.clock.runFor(2_000)
  await page.evaluate(() => {
    window.gallery.give({ rows: window.gallery.rows.filter(({ id }) => id !== 'TST-17') })
  })
  await isFocused(page, 'TST-23')
  await typesOn(page)
})

test('what somebody puts in the trash lets them go on at once', async ({ page }) => {
  await still(page, { layout: 'board' })
  await row(page, 'TST-17').focus()
  await page.keyboard.press('x')
  await press(page, 'Trash')
  await isThere(page, page.getByRole('button', { name: 'Put in the trash' }))
  await page.getByRole('button', { name: 'Put in the trash' }).click()
  await isFocused(page, 'TST-23')
  await page.keyboard.press('s')
  await isThere(page, page.getByRole('menu', { name: 'Status of TST-23' }))
})

/** Nothing has the focus: it is on its way to a card that isn't drawn yet. */
const isNowhere = (page: Page) => expect.poll(() => page.evaluate(() => document.activeElement?.tagName)).toBe('BODY')

test('a key that is lost while the focus follows a card to another column takes the rest of the word with it', async ({ page }) => {
  await still(page, { layout: 'board' })
  await row(page, 'TST-17').focus()
  await others(page, 'TST-17', 'status', 5)
  await isNowhere(page)
  // The first letter of "s", "canceled", Enter. Nothing hears it.
  await page.keyboard.press('s')
  await isFocused(page, 'TST-17')
  // Alone, "a" would open the owners, and Enter there would give the issue to somebody.
  const before = await sent(page)
  await page.keyboard.type('canceled')
  await page.keyboard.press('Enter')
  await page.keyboard.press('x')
  await page.clock.runFor(100)
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect(bar(page)).toHaveCount(0)
  expect(await sent(page)).toEqual(before)
  expect(await page.evaluate(() => window.gallery.opened)).toEqual([])
  await pause(page)
  await page.keyboard.press('s')
  await isThere(page, page.getByRole('menu', { name: 'Status of TST-17' }))
})

test('an arrow key that is lost on the way counts too: Enter after it would open another issue', async ({ page }) => {
  await still(page, { layout: 'board' })
  await row(page, 'TST-17').focus()
  await others(page, 'TST-17', 'status', 5)
  await isNowhere(page)
  await page.keyboard.press('ArrowDown')
  await isFocused(page, 'TST-17')
  await page.keyboard.press('Enter')
  await page.clock.runFor(100)
  expect(await page.evaluate(() => window.gallery.opened)).toEqual([])
})

test('without a key on the way, the card that an agent moved takes the next key at once', async ({ page }) => {
  await still(page, { layout: 'board' })
  await looksAt(page, 'TST-17')
  await others(page, 'TST-17', 'status', 5)
  await isFocused(page, 'TST-17')
  await page.keyboard.press('s')
  await isThere(page, page.getByRole('menu', { name: 'Status of TST-17' }))
})

// Somebody closes the menu of a card, and an agent finishes that card in the same moment.
// The focus is still on its way back then, and it comes to the next card.
for (const how of ['Esc', 'a choice']) {
  for (const wait of [0, 5, 10, 30]) {
    test(`a menu closed with ${how}, and ${String(wait)} ms later an agent finishes its card: the next card isn’t changed`, async ({ page }) => {
      await still(page, { layout: 'board' })
      await row(page, 'TST-17').focus()
      await page.keyboard.press('p')
      await isThere(page, page.getByRole('menuitemradio', { name: 'Low' }))
      if (how === 'Esc') await page.keyboard.press('Escape')
      else await page.getByRole('menuitemradio', { name: 'Low' }).click()
      if (wait > 0) await page.clock.runFor(wait)
      await others(page, 'TST-17', 'status', 7)
      await isFocused(page, 'TST-23')
      await typesOn(page)
      await pause(page)
      await page.keyboard.press('s')
      await isThere(page, page.getByRole('menu', { name: 'Status of TST-23' }))
    })
  }
}

for (const how of ['Esc', 'a choice']) {
  test(`a menu closed with ${how} just as an agent moves its card to another column: the card has the focus there, and the next key is for it`, async ({ page }) => {
    for (const wait of [0, 5, 10]) {
      await still(page, { layout: 'board' })
      await looksAt(page, 'TST-17')
      await page.keyboard.press('p')
      await isThere(page, page.getByRole('menuitemradio', { name: 'Low' }))
      if (how === 'Esc') await page.keyboard.press('Escape')
      else await page.getByRole('menuitemradio', { name: 'Low' }).click()
      if (wait > 0) await page.clock.runFor(wait)
      await others(page, 'TST-17', 'status', 5)
      await until(page, () => expect(column(page, 'In review').locator('[data-issue="TST-17"]')).toBeFocused({ timeout: 100 }))
      await page.keyboard.press('s')
      await isThere(page, page.getByRole('menu', { name: 'Status of TST-17' }))
    }
  })
}

test('whoever goes somewhere else by the keyboard after an agent moved their card isn’t taken back to it', async ({ page }) => {
  await still(page, { layout: 'board' })
  await row(page, 'TST-17').focus()
  // A menu that has nothing to do with the card is open while an agent moves the card.
  await page.getByRole('button', { name: 'Filter', exact: true }).focus()
  await page.keyboard.press('Enter')
  await isThere(page, page.getByRole('menu'))
  await until(page, async () => {
    expect(await page.evaluate(() => document.activeElement?.closest('.pop') !== null)).toBe(true)
  })
  await others(page, 'TST-17', 'status', 5)
  await isThere(page, column(page, 'In review').locator('[data-issue="TST-17"]'))
  await page.keyboard.press('Escape')
  await until(page, () => expect(page.getByRole('button', { name: 'Filter', exact: true })).toBeFocused({ timeout: 100 }))
  // Going there takes longer than a pause. The folded column opens, and its first card has
  // the focus. The next key is for that one.
  await pause(page)
  await enter(page, 'Done 8 issues')
  await isFocused(page, 'TST-40')
  await page.clock.runFor(300)
  expect(await focused(page)).toBe('TST-40')
  await page.keyboard.press('s')
  await isThere(page, page.getByRole('menu', { name: 'Status of TST-40' }))
})

test('a key in the moment after a menu was closed by hand, before the focus is back, takes the rest of the word with it', async ({ page }) => {
  await still(page, { layout: 'board' })
  await row(page, 'TST-17').focus()
  await page.keyboard.press('p')
  await isThere(page, page.getByRole('menuitemradio', { name: 'Low' }))
  await page.keyboard.press('Escape')
  await isNowhere(page)
  // Nothing hears this one. Without its "s", "a" would open the owners of the card.
  await page.keyboard.press('s')
  await isFocused(page, 'TST-17')
  const before = await sent(page)
  await page.keyboard.type('canceled')
  await page.keyboard.press('Enter')
  await page.clock.runFor(100)
  await expect(page.getByRole('menu')).toHaveCount(0)
  expect(await sent(page)).toEqual(before)
})

test('while nothing has the focus and it isn’t on its way, no key is held back', async ({ page }) => {
  await still(page, { rows: '200' })
  await isNowhere(page)
  // Keys for the whole window will be heard there, so they have to arrive.
  await page.evaluate(() => {
    const heard = { atWindow: [] as string[], atPage: [] as string[] }
    window.addEventListener('keydown', ({ key }) => heard.atWindow.push(key), true)
    document.addEventListener('keydown', ({ key }) => heard.atPage.push(key), true)
    Object.assign(window, { heard })
  })
  const keys = ['PageDown', 'PageDown', 'PageDown', 'PageDown', 'PageDown', 'PageDown', 'g', 'i']
  for (const key of keys) await page.keyboard.press(key)
  const heard = await page.evaluate(() => (window as unknown as { heard: { atWindow: string[]; atPage: string[] } }).heard)
  expect(heard.atWindow).toEqual(keys)
  expect(heard.atPage).toEqual(keys)
})

test('Esc twice in a row after a menu: the second one makes no key rest', async ({ page }) => {
  await still(page, { layout: 'board' })
  await row(page, 'TST-17').focus()
  await page.keyboard.press('p')
  await isThere(page, page.getByRole('menuitemradio', { name: 'Low' }))
  await page.keyboard.press('Escape')
  await isNowhere(page)
  // Nothing hears this one either, but it is no part of a word, and nothing follows from it.
  await page.keyboard.press('Escape')
  await isFocused(page, 'TST-17')
  await page.keyboard.press('s')
  await isThere(page, page.getByRole('menu', { name: 'Status of TST-17' }))
})

test('Tab from nowhere is no lost key: what is pressed after it works at once', async ({ page }) => {
  await still(page, { layout: 'board' })
  await isNowhere(page)
  for (let i = 0; i < 12 && !(await page.getByRole('button', { name: 'Search in this view' }).evaluate((one) => one === document.activeElement)); i++) await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: 'Search in this view' })).toBeFocused()
  await page.keyboard.press('Enter')
  await until(page, () => expect(searchFor(page)).toBeFocused({ timeout: 100 }))
})

test('whoever presses another card after an agent moved theirs isn’t taken back to it', async ({ page }) => {
  await open(page, { layout: 'board' })
  await row(page, 'TST-17').focus()
  // A menu that has nothing to do with the card is open while an agent moves the card.
  await press(page, 'Filter')
  await expect(page.getByRole('menu')).toBeVisible()
  await expect.poll(() => page.evaluate(() => document.activeElement?.closest('.pop') !== null)).toBe(true)
  await others(page, 'TST-17', 'status', 5)
  await expect(column(page, 'In review').locator('[data-issue="TST-17"]')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: 'Filter', exact: true })).toBeFocused()
  await row(page, 'TST-23').click({ modifiers: ['Meta'] })
  await expect(row(page, 'TST-23')).toBeFocused()
  // And it stays there, some pictures later too.
  await page.evaluate(async () => {
    for (let i = 0; i < 12; i++) await new Promise(requestAnimationFrame)
  })
  expect(await focused(page)).toBe('TST-23')
})

// An arrow key means the line that stands there. If an agent changed that a moment ago, the
// arrow still goes, but what is typed after it was for the line that stood there before.
// On the board To do has TST-17, TST-23, TST-19 and TST-35, in that order.
const between = (page: Page) => othersAtOnce(page, 'TST-9', { status: 3, order: 1.5 })
for (const layout of ['board', 'list']) {
  for (const [what, change, now] of [
    ['is finished', (page: Page) => others(page, 'TST-23', 'status', 7), 'TST-19'],
    ['gets another one before it', between, 'TST-9'],
  ] as const) {
    for (const wait of [5, 100, 350]) {
      test(`on a ${layout}, the issue below ${what}: the arrow down ${String(wait)} ms later goes on, and what is typed after it does nothing`, async ({ page }) => {
        await still(page, { layout })
        if (layout === 'list') await give(page, { finished: 'none' })
        await row(page, 'TST-17').focus()
        await change(page)
        await until(page, async () => {
          expect((await ids(page)).includes('TST-23')).toBe(what !== 'is finished')
          expect((await ids(page)).indexOf('TST-9') < (await ids(page)).indexOf('TST-23') || what === 'is finished').toBe(true)
        })
        await page.clock.runFor(wait)
        await page.keyboard.press('ArrowDown')
        // The arrow isn't held back: the focus is on what stands there now.
        await isFocused(page, now)
        await typesOn(page)
        await pause(page)
        await page.keyboard.press('s')
        await isThere(page, page.getByRole('menu', { name: `Status of ${now}` }))
      })
    }
  }
}

test('an arrow after a pause is for what stands there, and so is the next key', async ({ page }) => {
  await still(page, { layout: 'board' })
  await row(page, 'TST-17').focus()
  await others(page, 'TST-23', 'status', 7)
  await until(page, () => expect(row(page, 'TST-23')).toHaveCount(0, { timeout: 100 }))
  await pause(page)
  await page.keyboard.press('ArrowDown')
  await isFocused(page, 'TST-19')
  await page.keyboard.press('s')
  await isThere(page, page.getByRole('menu', { name: 'Status of TST-19' }))
})

test('an agent’s change in another column holds up nothing, and one in the same column does, also if it isn’t between the two lines of an arrow', async ({ page }) => {
  await still(page, { layout: 'board' })
  await looksAt(page, 'TST-17')
  await others(page, 'TST-12', 'status', 4)
  await until(page, () => expect(column(page, 'In progress').locator('[data-issue="TST-12"]')).toHaveCount(1, { timeout: 100 }))
  await page.keyboard.press('ArrowDown')
  await isFocused(page, 'TST-23')
  await page.keyboard.press('s')
  await isThere(page, page.getByRole('menu', { name: 'Status of TST-23' }))
  await page.keyboard.press('Escape')
  await isFocused(page, 'TST-23')
  await pause(page)
  // Below both. Nobody asks any more whether the arrow would have led to the same line.
  await others(page, 'TST-35', 'status', 7)
  await until(page, () => expect(row(page, 'TST-35')).toHaveCount(0, { timeout: 100 }))
  await page.keyboard.press('ArrowDown')
  await isFocused(page, 'TST-19')
  await typesOn(page)
})

test('the arrows go on while the keys rest, and each one is looked at anew', async ({ page }) => {
  await still(page, { layout: 'board' })
  await row(page, 'TST-17').focus()
  await others(page, 'TST-23', 'status', 7)
  await until(page, () => expect(row(page, 'TST-23')).toHaveCount(0, { timeout: 100 }))
  await page.keyboard.press('ArrowDown')
  await isFocused(page, 'TST-19')
  await page.keyboard.press('ArrowDown')
  await isFocused(page, 'TST-35')
  await page.keyboard.press('ArrowUp')
  await isFocused(page, 'TST-19')
  // The rest from the first arrow still lasts.
  await typesOn(page)
})

test('an arrow that goes on while the keys rest begins the pause again: a key after it is still part of the same run', async ({ page }) => {
  // The issue with the focus goes, and the next one has it. Somebody who hasn't seen that
  // presses the arrow down for TST-23, and S.
  await still(page, { layout: 'board' })
  await row(page, 'TST-17').focus()
  await others(page, 'TST-17', 'status', 7)
  await isFocused(page, 'TST-23')
  await page.clock.runFor(200)
  await page.keyboard.press('ArrowDown')
  await isFocused(page, 'TST-19')
  await page.clock.runFor(250)
  await typesOn(page)

  // The same after an arrow that led elsewhere: each arrow after it keeps the keys at rest.
  await still(page, { layout: 'board' })
  await row(page, 'TST-17').focus()
  await others(page, 'TST-23', 'status', 7)
  await until(page, () => expect(row(page, 'TST-23')).toHaveCount(0, { timeout: 100 }))
  await page.keyboard.press('ArrowDown')
  await isFocused(page, 'TST-19')
  await page.clock.runFor(250)
  await page.keyboard.press('ArrowDown')
  await isFocused(page, 'TST-35')
  await page.clock.runFor(250)
  await typesOn(page)
})

test('two arrows more than 0.3 seconds apart after an agent’s change are still one run: the second one begins the pause again', async ({ page }) => {
  await still(page, { layout: 'board' })
  await looksAt(page, 'TST-17')
  await others(page, 'TST-23', 'status', 7)
  await until(page, () => expect(row(page, 'TST-23')).toHaveCount(0, { timeout: 100 }))
  await page.clock.runFor(60)
  await page.keyboard.press('ArrowDown')
  await isFocused(page, 'TST-19')
  // By now the change is older than a pause. The arrows were counted from where the list stood before it.
  await page.clock.runFor(350)
  await page.keyboard.press('ArrowDown')
  await isFocused(page, 'TST-35')
  await page.clock.runFor(40)
  await typesOn(page)
})

test('a second change a quarter of a second after the first doesn’t make the first one forgotten', async ({ page }) => {
  await still(page, { layout: 'board' })
  await looksAt(page, 'TST-17')
  // An agent finishes the card below. Then another one moves a card between two other columns.
  await others(page, 'TST-23', 'status', 7)
  await until(page, () => expect(row(page, 'TST-23')).toHaveCount(0, { timeout: 100 }))
  await page.clock.runFor(250)
  await others(page, 'TST-12', 'status', 4)
  await until(page, () => expect(column(page, 'In progress').locator('[data-issue="TST-12"]')).toHaveCount(1, { timeout: 100 }))
  await page.clock.runFor(30)
  // The arrow was for TST-23. The first change is still younger than a pause.
  await page.keyboard.press('ArrowDown')
  await isFocused(page, 'TST-19')
  await typesOn(page)
})

test('the arrow to the side, where the column between has just gone with its last card: what is typed after it does nothing', async ({ page }) => {
  await still(page, { layout: 'board' })
  await give(page, { groupBy: 'priority' })
  const columns = () => page.locator('[data-column]').evaluateAll((all) => all.map((one) => [...one.querySelectorAll('[data-issue]')].map((card) => card.getAttribute('data-issue') ?? '')))
  await until(page, async () => {
    expect((await columns()).length).toBeGreaterThan(2)
  })
  const all = await columns()
  expect(all.length).toBeGreaterThan(3)
  const [first = [], second = []] = all
  // All cards of the second column but one get the priority of the last column, far from
  // the two that the arrow is about. After a pause that is how the board stands.
  const last = await page.evaluate((id) => window.gallery.rows.find((row) => row.id === id)?.priority ?? 0, all.at(-1)?.[0] ?? '')
  const urgent = (id: string) => others(page, id, 'priority', last)
  for (const id of second.slice(1)) await urgent(id)
  await until(page, async () => {
    expect((await columns())[1]).toEqual(second.slice(0, 1))
  })
  await pause(page)
  await row(page, first[0] ?? '').focus()
  const before = (await columns()).length
  await urgent(second[0] ?? '')
  await until(page, async () => {
    expect((await columns()).length).toBe(before - 1)
  })
  // It would have led to the card that was alone in its column. Now it leads past where that was.
  await page.keyboard.press('ArrowRight')
  await until(page, async () => {
    expect(first.includes((await focused(page)) ?? '')).toBe(false)
  })
  await typesOn(page)
})

test('the arrow down at the end of a column, where an agent has just finished the last one: what is typed isn’t for the one that still has the focus', async ({ page }) => {
  await still(page, { layout: 'board' })
  const cards = await column(page, 'To do').locator('[data-issue]').evaluateAll((all) => all.map((one) => one.getAttribute('data-issue') ?? ''))
  const [before, last] = [cards.at(-2) ?? '', cards.at(-1) ?? '']
  await row(page, before).focus()
  await others(page, last, 'status', 7)
  await until(page, () => expect(row(page, last)).toHaveCount(0, { timeout: 100 }))
  await page.keyboard.press('ArrowDown')
  await page.clock.runFor(50)
  expect(await focused(page)).toBe(before)
  await typesOn(page)
})

test('the arrow to the column beside, where an agent has just finished the card at the top: what is typed after it does nothing', async ({ page }) => {
  await still(page, { layout: 'board' })
  const top = await column(page, 'In review').locator('[data-issue]').first().getAttribute('data-issue')
  await row(page, 'TST-14').focus()
  await others(page, top ?? '', 'status', 7)
  await until(page, () => expect(row(page, top ?? '')).toHaveCount(0, { timeout: 100 }))
  await page.keyboard.press('ArrowRight')
  await until(page, async () => {
    expect(await page.evaluate(() => document.activeElement?.closest('[data-column]')?.getAttribute('data-column'))).toMatch(/review/)
  })
  await typesOn(page)
})

test('the arrow to the column beside, where a label has just got a longer name: what is typed after it does nothing', async ({ page }) => {
  await still(page, { layout: 'board' })
  await give(page, { show: ['number', 'labels'] })
  await isThere(page, row(page, 'TST-14').getByText(usuallyKnown.labels[0]?.name ?? '', { exact: true }))
  await looksAt(page, 'TST-14')
  const height = () => row(page, 'TST-14').evaluate((one) => one.getBoundingClientRect().height)
  const before = await height()
  // Another window gives it that name. No issue changes by it, but the cards that have it get higher.
  const labels = usuallyKnown.labels.map((one) => ({ ...one, name: `${one.name}, and whatever else belongs to it` }))
  await page.evaluate((now) => {
    window.gallery.give({ known: { labels: now } })
  }, labels)
  await until(page, async () => {
    expect(await height()).toBeGreaterThan(before)
  })
  await page.keyboard.press('ArrowRight')
  await until(page, async () => {
    expect(await page.evaluate(() => document.activeElement?.closest('[data-column]')?.getAttribute('data-column'))).toMatch(/review/)
  })
  await typesOn(page)
})

test('Home, where an agent has just put another card at the top: what is typed after it does nothing', async ({ page }) => {
  await still(page, { layout: 'board' })
  await row(page, 'TST-35').focus()
  await othersAtOnce(page, 'TST-9', { status: 3, order: 0.5 })
  await until(page, async () => {
    expect((await column(page, 'To do').locator('[data-issue]').evaluateAll((all) => all.map((one) => one.getAttribute('data-issue'))))[0]).toBe('TST-9')
  })
  await page.keyboard.press('Home')
  await isFocused(page, 'TST-9')
  await typesOn(page)
})

test('Home and End, where an agent has just finished the first or the last card: what is typed after them does nothing', async ({ page }) => {
  for (const key of ['Home', 'End']) {
    await still(page, { layout: 'board' })
    const cards = await column(page, 'To do').locator('[data-issue]').evaluateAll((all) => all.map((one) => one.getAttribute('data-issue') ?? ''))
    // The card at that end goes. The one beside it is the first or the last one now.
    const [gone, now] = key === 'Home' ? [cards[0] ?? '', cards[1] ?? ''] : [cards.at(-1) ?? '', cards.at(-2) ?? '']
    await row(page, cards[2] ?? '').focus()
    await others(page, gone, 'status', 7)
    await until(page, () => expect(row(page, gone)).toHaveCount(0, { timeout: 100 }))
    await page.keyboard.press(key)
    await isFocused(page, now)
    await typesOn(page)
  }
})

test('Shift and the arrow down choose what stands there now, and the key after them rests', async ({ page }) => {
  await still(page, { layout: 'board' })
  await row(page, 'TST-17').focus()
  await others(page, 'TST-23', 'status', 7)
  await until(page, () => expect(row(page, 'TST-23')).toHaveCount(0, { timeout: 100 }))
  await page.keyboard.press('Shift+ArrowDown')
  await isFocused(page, 'TST-19')
  await isThere(page, bar(page))
  await expect(bar(page)).toHaveAccessibleName('2 issues selected')
  // "s" would open the menu for both. One of them isn't the one that was meant.
  await page.keyboard.type('scanceled')
  await page.keyboard.press('Enter')
  await page.clock.runFor(100)
  await expect(page.getByRole('menu')).toHaveCount(0)
  expect(await sent(page)).toEqual([])
})

test('what somebody changed here doesn’t make the arrows rest: a change of one’s own, and a search', async ({ page }) => {
  await still(page, { layout: 'board' })
  await row(page, 'TST-23').focus()
  await page.keyboard.press('s')
  await isThere(page, page.getByRole('menuitemradio', { name: 'In review' }))
  await page.getByRole('menuitemradio', { name: 'In review' }).click()
  // The card went to another column by hand, and has the focus there.
  await until(page, () => expect(column(page, 'In review').locator('[data-issue="TST-23"]')).toBeFocused({ timeout: 100 }))
  await page.keyboard.press('ArrowLeft')
  await until(page, async () => {
    expect(await page.evaluate(() => document.activeElement?.closest('[data-column]')?.getAttribute('data-column'))).toMatch(/progress/)
  })
  const at = await focused(page)
  await page.keyboard.press('s')
  await isThere(page, page.getByRole('menu', { name: `Status of ${at ?? ''}` }))
  await page.keyboard.press('Escape')

  // Each letter of a search changes what shows. That was done here.
  await still(page, {})
  await page.keyboard.press('Meta+f')
  await until(page, () => expect(searchFor(page)).toBeFocused({ timeout: 100 }))
  await page.keyboard.type('claim')
  await page.keyboard.press('ArrowDown')
  await isFocused(page, 'TST-14')
  await page.keyboard.press('ArrowDown')
  await until(page, async () => {
    expect(await focused(page)).not.toBe('TST-14')
  })
  const hit = await focused(page)
  await page.keyboard.press('s')
  await isThere(page, page.getByRole('menu', { name: `Status of ${hit ?? ''}` }))
})

test('whoever moves a card by hand just after an agent changed something beside it goes on with the arrows at once', async ({ page }) => {
  await still(page, { layout: 'board' })
  await looksAt(page, 'TST-23')
  // An agent finishes the card below it. Then the card itself goes to another column, by hand.
  await others(page, 'TST-19', 'status', 7)
  await until(page, () => expect(row(page, 'TST-19')).toHaveCount(0, { timeout: 100 }))
  await page.keyboard.press('s')
  await isThere(page, page.getByRole('menuitemradio', { name: 'In review' }))
  await page.getByRole('menuitemradio', { name: 'In review' }).click()
  await until(page, () => expect(column(page, 'In review').locator('[data-issue="TST-23"]')).toBeFocused({ timeout: 100 }))
  // What stood below it in To do says nothing about where an arrow leads from here. It is
  // the first card of its new column.
  await page.keyboard.press('ArrowDown')
  await until(page, async () => {
    expect(await focused(page)).not.toBe('TST-23')
  })
  const at = await focused(page)
  await page.keyboard.press('s')
  await isThere(page, page.getByRole('menu', { name: `Status of ${at ?? ''}` }))
})

test('in a list, a row that somebody moves to another group by hand takes the arrows and the next key at once', async ({ page }) => {
  await still(page, {})
  await row(page, 'TST-23').focus()
  await page.keyboard.press('s')
  await isThere(page, page.getByRole('menuitemradio', { name: 'In review' }))
  await page.getByRole('menuitemradio', { name: 'In review' }).click()
  await isFocused(page, 'TST-23')
  // It stands among other rows now, in the same list. Nobody else did that.
  await page.keyboard.press('ArrowDown')
  await until(page, async () => {
    expect(await focused(page)).not.toBe('TST-23')
  })
  const at = await focused(page)
  await page.keyboard.press('s')
  await isThere(page, page.getByRole('menu', { name: `Status of ${at ?? ''}` }))
})

test('lines that somebody moved by hand don’t count for an arrow past them, but an agent’s change beside them still does', async ({ page }) => {
  await still(page, { layout: 'board' })
  await row(page, 'TST-23').click({ modifiers: ['Meta'] })
  await looksAt(page, 'TST-17')
  // An agent finishes TST-19. Then TST-23, which is chosen, is finished from here.
  await others(page, 'TST-19', 'status', 7)
  await until(page, () => expect(row(page, 'TST-19')).toHaveCount(0, { timeout: 100 }))
  await page.keyboard.press('s')
  await isThere(page, page.getByRole('menuitemradio', { name: 'Done' }))
  await page.getByRole('menuitemradio', { name: 'Done' }).click()
  await until(page, () => expect(row(page, 'TST-23')).toHaveCount(0, { timeout: 100 }))
  await isFocused(page, 'TST-17')
  // Without the agent, the arrow would lead to TST-19 now. It leads to TST-35.
  await page.keyboard.press('ArrowDown')
  await isFocused(page, 'TST-35')
  await typesOn(page)
})

test('Enter in the search leads to the first hit: if an agent has just taken that one away, the next Enter opens nothing', async ({ page }) => {
  await still(page, {})
  await page.keyboard.press('Meta+f')
  await until(page, () => expect(searchFor(page)).toBeFocused({ timeout: 100 }))
  await page.keyboard.type('claim')
  await until(page, async () => {
    expect((await ids(page))[0]).toBe('TST-14')
  })
  await page.clock.runFor(500)
  await page.evaluate(() => {
    window.gallery.give({ rows: window.gallery.rows.filter(({ id }) => id !== 'TST-14') })
  })
  await until(page, () => expect(row(page, 'TST-14')).toHaveCount(0, { timeout: 100 }))
  // It waits for a pause in a field of one line while the keys rest, and they don't yet.
  await page.keyboard.press('Enter')
  await until(page, async () => {
    expect(await focused(page)).not.toBeNull()
  })
  await page.keyboard.press('Enter')
  await page.clock.runFor(100)
  expect(await page.evaluate(() => window.gallery.opened)).toEqual([])
  await typesOn(page)
})

// Somebody leaves an issue for something else on the screen, and an agent finishes that issue
// meanwhile. However long ago that was: they weren't on the lists, and with a word in the
// search the issue was out of sight already. When they come back, the focus is on the next
// one, and what they type at once was for the one that went.
for (const how of ['the search', 'the search with a word in it', 'the bar for several', 'a filter', 'Tab'] as const) {
  for (const layout of how === 'the search' ? ['board', 'list'] : ['board']) {
    test(`an agent finishes the issue that somebody left for ${how}, on a ${layout}: when they come back a second later, what they type isn’t for the next one`, async ({ page }) => {
      await still(page, { layout, ...(layout === 'list' && { finished: 'none' }) })
      if (how === 'the bar for several') {
        await row(page, 'TST-23').click({ modifiers: ['Meta'] })
        await row(page, 'TST-17').click({ modifiers: ['Meta'] })
        await page.getByRole('button', { name: 'Trash', exact: true }).focus()
      } else {
        await looksAt(page, 'TST-17')
      }
      if (how.startsWith('the search')) {
        await page.keyboard.press('Meta+f')
        await until(page, () => expect(searchFor(page)).toBeFocused({ timeout: 100 }))
        // A word that the issue doesn't have: it is out of sight before the agent comes.
        if (how.endsWith('word in it')) await page.keyboard.type('pull')
      }
      if (how === 'a filter') {
        await page.getByRole('button', { name: 'Filter', exact: true }).focus()
        await page.keyboard.press('Enter')
        await isThere(page, page.getByRole('menu'))
      }
      if (how === 'Tab') await page.getByRole('button', { name: 'Display', exact: true }).focus()
      await pause(page)
      await others(page, 'TST-17', 'status', 7)
      await page.clock.runFor(1000)
      await expect(row(page, 'TST-17')).toHaveCount(0)

      // Back to the lists, as somebody does who thinks that the issue is still there.
      if (how === 'the search with a word in it') await page.keyboard.press('Escape')
      if (how !== 'Tab') await page.keyboard.press('Escape')
      if (how === 'a filter') await until(page, () => expect(page.getByRole('button', { name: 'Filter', exact: true })).toBeFocused({ timeout: 100 }))
      if (how === 'a filter') await page.keyboard.press('Tab')
      if (how === 'a filter' || how === 'Tab') await page.keyboard.press('Tab')
      await until(page, async () => {
        expect(await focused(page)).toMatch(/^TST-/)
      })
      const next = (await focused(page)) ?? ''
      expect(next).not.toBe('TST-17')
      await typesOn(page)
      await pause(page)
      await page.keyboard.press('s')
      await isThere(page, page.getByRole('menu', { name: `Status of ${next}` }))
    })
  }
}

test('the first hit of a search can be the issue that had the focus before: if an agent has just taken the one before it away, the next Enter opens nothing either', async ({ page }) => {
  await still(page, {})
  await looksAt(page, 'TST-17')
  await page.keyboard.press('Meta+f')
  await until(page, () => expect(searchFor(page)).toBeFocused({ timeout: 100 }))
  await page.keyboard.type('claim')
  await until(page, async () => {
    expect((await ids(page)).slice(0, 2)).toEqual(['TST-14', 'TST-17'])
  })
  await pause(page)
  await page.evaluate(() => {
    window.gallery.give({ rows: window.gallery.rows.filter(({ id }) => id !== 'TST-14') })
  })
  await until(page, () => expect(row(page, 'TST-14')).toHaveCount(0, { timeout: 100 }))
  // Enter was for TST-14. It leads to the line that somebody saw a while ago, but not as the first hit.
  await page.keyboard.press('Enter')
  await isFocused(page, 'TST-17')
  await page.keyboard.press('Enter')
  await page.clock.runFor(100)
  expect(await page.evaluate(() => window.gallery.opened)).toEqual([])
  await typesOn(page)
})

// While something is chosen, S, P, L and A are for that, and the bar says so. When the last
// chosen one goes by itself, they would be for the issue with the focus: another one.
for (const layout of ['board', 'list']) {
  for (const wait of [5, 100, 350]) {
    test(`the only chosen issue goes, on a ${layout}: a key ${String(wait)} ms later isn’t for the one with the focus`, async ({ page }) => {
      await still(page, { layout })
      if (layout === 'list') await give(page, { finished: 'none' })
      await looksAt(page, 'TST-17')
      await page.keyboard.press('x')
      await page.keyboard.press('ArrowDown')
      await isFocused(page, 'TST-23')
      await expect(bar(page)).toHaveAccessibleName('1 issue selected')
      await others(page, 'TST-17', 'status', 7)
      await expect(bar(page)).toHaveCount(0)
      await page.clock.runFor(wait)
      await typesOn(page)
      // After a pause it is for the one that has the focus, as the screen shows it.
      await pause(page)
      await page.keyboard.press('s')
      await isThere(page, page.getByRole('menu', { name: 'Status of TST-23' }))
    })
  }
}

test('the only chosen issue goes while it has the focus itself, and the next one isn’t changed', async ({ page }) => {
  await still(page, { layout: 'board' })
  await row(page, 'TST-17').focus()
  await page.keyboard.press('x')
  await others(page, 'TST-17', 'status', 7)
  await isFocused(page, 'TST-23')
  await typesOn(page)
})

for (const wait of [5, 100, 350]) {
  test(`the only chosen issue goes while the focus is in the bar: Enter ${String(wait)} ms later opens nothing`, async ({ page }) => {
    await still(page, { layout: 'board' })
    await row(page, 'TST-17').focus()
    await page.keyboard.press('x')
    await page.keyboard.press('ArrowDown')
    await isFocused(page, 'TST-23')
    await page.getByRole('button', { name: 'Trash', exact: true }).focus()
    await others(page, 'TST-17', 'status', 7)
    await expect(bar(page)).toHaveCount(0)
    await page.clock.runFor(wait)
    // Enter was for "Trash". The focus is on a card by now, and there it would open that one.
    await page.keyboard.press('Enter')
    await typesOn(page)
    await expect(page.getByRole('dialog')).toHaveCount(0)
    expect(await page.evaluate(() => window.gallery.trashed)).toEqual([])
  })
}

test('the only chosen issue goes while the question about the trash is open: it closes, and nothing is put there', async ({ page }) => {
  await still(page, { layout: 'board' })
  await row(page, 'TST-17').focus()
  await page.keyboard.press('x')
  await press(page, 'Trash')
  await isThere(page, page.getByRole('button', { name: 'Put in the trash' }))
  await others(page, 'TST-17', 'status', 7)
  await until(page, () => expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 100 }))
  await page.keyboard.press('Enter')
  await page.keyboard.press('Space')
  await typesOn(page)
  await expect(page.locator('.look')).toHaveCount(0)
  expect(await page.evaluate(() => window.gallery.trashed)).toEqual([])
})

test('the last chosen issue goes by a filter that came from outside, or by a window that got narrow: the keys rest', async ({ page }) => {
  await still(page, { layout: 'board' })
  await row(page, 'TST-17').focus()
  await page.keyboard.press('x')
  await page.keyboard.press('ArrowDown')
  await isFocused(page, 'TST-23')
  // Another window keeps another filter for this place: TST-17 has priority 2, TST-23 has 3.
  await give(page, { filter: [{ by: 'priority', is: true, any: [3] }] })
  await expect(row(page, 'TST-17')).toHaveCount(0)
  await expect(bar(page)).toHaveCount(0)
  await typesOn(page)

  // In a narrow window the column Needs a check is folded.
  await still(page, { layout: 'board' })
  await row(page, 'TST-6').click({ modifiers: ['Meta'] })
  await row(page, 'TST-17').focus()
  await expect(bar(page)).toHaveAccessibleName('1 issue selected')
  await page.setViewportSize({ width: 900, height: 1000 })
  await until(page, () => expect(row(page, 'TST-6')).toHaveCount(0, { timeout: 100 }))
  await expect(bar(page)).toHaveCount(0)
  await isFocused(page, 'TST-17')
  await typesOn(page)
})

test('the issue with the focus goes by a filter that came from outside, or by a window that got narrow: the keys rest', async ({ page }) => {
  await still(page, { layout: 'board' })
  await row(page, 'TST-17').focus()
  await give(page, { filter: [{ by: 'priority', is: true, any: [3] }] })
  await isFocused(page, 'TST-23')
  await typesOn(page)

  await still(page, { layout: 'board' })
  await row(page, 'TST-6').focus()
  await page.setViewportSize({ width: 900, height: 1000 })
  await until(page, async () => {
    expect(await focused(page)).toMatch(/^TST-(?!6$)/)
  })
  await expect(row(page, 'TST-6')).toHaveCount(0)
  await typesOn(page)
})

test('a team hides a status: the issue with the focus there, or the last chosen one, goes, and the keys rest', async ({ page }) => {
  const hide = () =>
    page.evaluate((teams) => {
      window.gallery.give({ known: { teams } })
    }, usuallyKnown.teams.map((team) => ({ ...team, statuses: team.statuses.map((status) => (status.kind === 'todo' ? { ...status, hidden: true } : status)) })))
  await still(page, { layout: 'board' })
  await row(page, 'TST-17').focus()
  await hide()
  await expect(row(page, 'TST-17')).toHaveCount(0)
  await until(page, async () => {
    expect(await focused(page)).not.toBeNull()
  })
  await typesOn(page)

  await still(page, { layout: 'board' })
  await row(page, 'TST-17').click({ modifiers: ['Meta'] })
  await row(page, 'TST-14').focus()
  await expect(bar(page)).toHaveAccessibleName('1 issue selected')
  await hide()
  await expect(bar(page)).toHaveCount(0)
  await isFocused(page, 'TST-14')
  await typesOn(page)
})

test('an agent who changes the card with the focus without moving it doesn’t hold up the next key', async ({ page }) => {
  await still(page, { layout: 'board' })
  await row(page, 'TST-17').focus()
  await others(page, 'TST-17', 'priority', 1)
  await until(page, () => expect(row(page, 'TST-17')).toHaveAccessibleName(/Urgent priority/, { timeout: 100 }))
  await page.keyboard.press('s')
  await isThere(page, page.getByRole('menu', { name: 'Status of TST-17' }))
})

test('the only chosen issue goes while the question about its claim is open: it closes, and Enter moves nothing', async ({ page }) => {
  await still(page, { layout: 'board' })
  await row(page, 'TST-14').focus()
  await page.keyboard.press('x')
  await page.keyboard.press('s')
  await isThere(page, page.getByRole('menuitemradio', { name: 'To do', exact: true }))
  await page.getByRole('menuitemradio', { name: 'To do', exact: true }).click()
  await isThere(page, page.getByRole('button', { name: 'Move it, end the claim' }))
  await others(page, 'TST-14', 'status', 7)
  await until(page, () => expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 100 }))
  await page.keyboard.press('Enter')
  await page.keyboard.press('Space')
  await typesOn(page)
  await expect(page.locator('.look')).toHaveCount(0)
})

test('a trash of the chosen issue that never came true: when an agent takes it away later, the keys rest', async ({ page }) => {
  await still(page, { layout: 'board', slow: '' })
  await row(page, 'TST-17').focus()
  await page.keyboard.press('x')
  await press(page, 'Trash')
  await isThere(page, page.getByRole('button', { name: 'Put in the trash' }))
  await page.getByRole('button', { name: 'Put in the trash' }).click()
  expect(await page.evaluate(() => window.gallery.trashed)).toEqual([['TST-17']])
  await row(page, 'TST-23').focus()
  await expect(bar(page)).toHaveAccessibleName('1 issue selected')
  await page.clock.runFor(2_000)
  await page.evaluate(() => {
    window.gallery.give({ rows: window.gallery.rows.filter(({ id }) => id !== 'TST-17') })
  })
  await expect(bar(page)).toHaveCount(0)
  await typesOn(page)
})

test('if only one of several chosen issues goes, a key is still for the others, at once', async ({ page }) => {
  await still(page, { layout: 'board' })
  for (const id of ['TST-17', 'TST-23']) await row(page, id).click({ modifiers: ['Meta'] })
  await looksAt(page, 'TST-19')
  await others(page, 'TST-17', 'status', 7)
  await expect(bar(page)).toHaveAccessibleName('1 issue selected')
  await page.keyboard.press('p')
  // The menu of the bar, for the one that is left.
  await isThere(page, page.getByRole('menuitemradio', { name: 'Urgent' }))
  await page.getByRole('menuitemradio', { name: 'Urgent' }).click()
  expect(await sent(page)).toEqual([['TST-23 priority 1']])
})

test('whoever finishes all that is chosen goes on at once, with the issue that has the focus then', async ({ page }) => {
  await still(page, { layout: 'board' })
  await row(page, 'TST-17').focus()
  await page.keyboard.press('x')
  await page.keyboard.press('s')
  await isThere(page, page.getByRole('menuitemradio', { name: 'Done' }))
  await page.getByRole('menuitemradio', { name: 'Done' }).click()
  await expect(bar(page)).toHaveCount(0)
  await isFocused(page, 'TST-23')
  await page.keyboard.press('s')
  await isThere(page, page.getByRole('menu', { name: 'Status of TST-23' }))
})

test('whoever lets go of the last chosen issue by searching can go on typing, and to the first hit', async ({ page }) => {
  await still(page, { layout: 'board' })
  await row(page, 'TST-17').focus()
  await page.keyboard.press('x')
  await page.keyboard.press('Meta+f')
  await until(page, () => expect(searchFor(page)).toBeFocused({ timeout: 100 }))
  // TST-17 has no "pull" in it.
  await page.keyboard.type('pull request')
  await expect(searchFor(page)).toHaveValue('pull request')
  await expect(bar(page)).toHaveCount(0)
  await page.keyboard.press('ArrowDown')
  await isFocused(page, 'TST-23')
})

test('a chosen card that an agent finishes goes into the folded column, and isn’t chosen there', async ({ page }) => {
  await open(page, { layout: 'board' })
  for (const id of ['TST-9', 'TST-14', 'TST-15']) await row(page, id).click({ modifiers: ['Meta'] })
  await expect(bar(page)).toHaveAccessibleName('3 issues selected')
  await others(page, 'TST-14', 'status', 7)
  await expect(bar(page)).toHaveAccessibleName('2 issues selected')
  // Also when it comes back.
  await others(page, 'TST-14', 'status', 4)
  await expect(row(page, 'TST-14')).toHaveAttribute('aria-selected', 'false')
  await page.keyboard.press('Shift')
  await press(page, 'Priority')
  await page.getByRole('menuitemradio', { name: 'Urgent' }).click()
  await expect.poll(() => sent(page)).toEqual([['TST-15 priority 1', 'TST-9 priority 1']])
})

test('several are chosen with X, Shift and ⌘, and one Esc lets go of them', async ({ page }) => {
  await open(page)
  await row(page, 'TST-14').focus()
  await page.keyboard.press('x')
  await expect(bar(page)).toHaveAccessibleName('1 issue selected')
  await expect(bar(page)).toContainText('agent-a has TST-14. You’re asked before its claim ends.')
  await row(page, 'TST-9').click({ modifiers: ['Shift'] })
  await expect(bar(page)).toHaveAccessibleName('4 issues selected')
  await row(page, 'TST-15').click({ modifiers: ['Meta'] })
  await expect(bar(page)).toHaveAccessibleName('3 issues selected')
  await expect(row(page, 'TST-15')).toHaveAttribute('aria-selected', 'false')
  await page.keyboard.press(selectAll)
  await expect(bar(page)).toHaveAccessibleName('22 issues selected')
  await page.keyboard.press('Escape')
  await expect(bar(page)).toHaveCount(0)

  // Nothing is chosen, so ⌘ chooses the first one, and nothing is opened.
  await row(page, 'TST-17').click({ modifiers: ['Meta'] })
  await expect(bar(page)).toHaveAccessibleName('1 issue selected')
  await expect(page.locator('.toasts')).not.toContainText('open')
  // From the bar it goes back to the list.
  await press(page, 'Select none')
  await expect(bar(page)).toHaveCount(0)
  await expect.poll(() => focused(page)).toBe('TST-17')
  // And without a key a press opens it.
  await row(page, 'TST-17').click()
  await expect(page.locator('.toasts')).toContainText('This would open TST-17')
})

test('Tab from a row to the bar for several, and Esc there: the focus is back on the row that it came from', async ({ page }) => {
  await open(page)
  // The last row with a button in it is far from these two. To leave the list, React Aria
  // puts the focus there for a moment.
  await row(page, 'TST-21').focus()
  await page.keyboard.press('x')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('x')
  await expect(row(page, 'TST-14')).toBeFocused()
  await page.keyboard.press('Tab')
  await expect.poll(() => page.evaluate(() => document.activeElement?.closest('[role=toolbar]') !== null)).toBe(true)
  await page.keyboard.press('Escape')
  await expect(bar(page)).toHaveCount(0)
  await expect(row(page, 'TST-14')).toBeFocused()
  // And a key is for that row.
  await page.keyboard.press('s')
  await expect(page.getByRole('menu', { name: 'Status of TST-14' })).toBeVisible()
})

test('a press where an agent has just finished a card, with ⌘ or without: the card that came up there is neither chosen nor opened', async ({ page }) => {
  const said = await still(page, { layout: 'board' })
  await pointAt(page, row(page, 'TST-17'))
  await others(page, 'TST-17', 'status', 7)
  await until(page, () => expect(row(page, 'TST-17')).toHaveCount(0, { timeout: 100 }))
  // The pointer hasn't moved, and TST-23 lies under it now.
  await page.clock.runFor(200)
  await page.keyboard.down('Meta')
  await pressAt(page)
  await page.keyboard.up('Meta')
  await page.clock.runFor(200)
  await pressAt(page)
  await page.clock.runFor(100)
  await expect(bar(page)).toHaveCount(0)
  expect(await page.evaluate(() => window.gallery.opened)).toEqual([])
  expect(heldIn(said)).toHaveLength(2)
  // Whoever has looked for a moment presses what is there.
  await page.clock.runFor(1500)
  await page.keyboard.down('Meta')
  await pressAt(page)
  await page.keyboard.up('Meta')
  await expect(bar(page)).toHaveAccessibleName('1 issue selected')
  await expect(row(page, 'TST-23')).toHaveAttribute('aria-selected', 'true')
})

test('Shift on a board goes over one column', async ({ page }) => {
  await open(page, { layout: 'board' })
  await row(page, 'TST-14').click({ modifiers: ['Meta'] })
  await row(page, 'TST-34').click({ modifiers: ['Shift'] })
  await expect(page.getByRole('toolbar')).toHaveAccessibleName('3 issues selected')
  // From another column it is only that card, and not all that is between.
  await row(page, 'TST-6').click({ modifiers: ['Shift'] })
  await expect(page.getByRole('toolbar')).toHaveAccessibleName('4 issues selected')
})

test('⌘A on a board means what stands in the open columns', async ({ page }) => {
  await open(page, { layout: 'board' })
  const drawn = (await ids(page)).length
  await row(page, 'TST-14').focus()
  await page.keyboard.press(selectAll)
  await expect(bar(page)).toHaveAccessibleName(`${String(drawn)} issues selected`)
  await press(page, 'Trash')
  await page.getByRole('button', { name: 'Put in the trash' }).click()
  // The 8 that are done are still there.
  await expect(page.getByRole('button', { name: 'Done 8 issues' })).toBeVisible()
  expect(await page.evaluate(() => window.gallery.trashed.map((all) => all.length))).toEqual([drawn])
})

test('in a small window ⌘A leaves out the column that is folded there', async ({ page }) => {
  await page.setViewportSize({ width: 726, height: 1000 })
  await open(page, { layout: 'board' })
  await expect(page.getByRole('button', { name: /^Needs a check/ })).toBeVisible()
  await row(page, 'TST-14').focus()
  await page.keyboard.press(selectAll)
  await expect(bar(page)).toHaveAccessibleName(`${String((await ids(page)).length)} issues selected`)
})

/** Longer than the screen puts a row into sight again. */
const pictures = (page: Page) =>
  page.evaluate(async () => {
    for (let i = 0; i < 8; i++) await new Promise(requestAnimationFrame)
  })
/** As somebody does it with the wheel, but by exactly so much. */
async function scroll(page: Page, id: string, by: number) {
  await row(page, id).evaluate((one, deltaY) => {
    const box = one.closest('.issue-cards')
    box?.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY }))
    if (box) box.scrollTop += deltaY
  }, by)
}

test('folding a column lets go of what was chosen in it, and scrolling doesn’t', async ({ page }) => {
  await open(page, { layout: 'board' })
  await press(page, 'Done 8 issues')
  await row(page, 'TST-40').click({ modifiers: ['Meta'] })
  await row(page, 'TST-9').click({ modifiers: ['Meta'] })
  await expect(bar(page)).toHaveAccessibleName('2 issues selected')
  await press(page, 'Fold Done')
  await expect(bar(page)).toHaveAccessibleName('1 issue selected')
  await press(page, 'Done 8 issues')
  await expect(row(page, 'TST-40')).toHaveAttribute('aria-selected', 'false')

  await open(page, { layout: 'board', rows: '200' })
  const [first = '', second = ''] = await column(page, 'To do').locator('[data-issue]').evaluateAll((all) => all.map((one) => one.getAttribute('data-issue') ?? ''))
  for (const id of [first, second]) await row(page, id).click({ modifiers: ['Meta'] })
  await scroll(page, first, 3000)
  // The second one has the focus, so it is always drawn.
  await expect(row(page, first)).toHaveCount(0)
  await expect(bar(page)).toHaveAccessibleName('2 issues selected')
})

test('whoever scrolls away right after choosing isn’t taken back', async ({ page }) => {
  await still(page, { layout: 'board', rows: '200' })
  const [first = ''] = await column(page, 'To do').locator('[data-issue]').evaluateAll((all) => all.map((one) => one.getAttribute('data-issue') ?? ''))
  await row(page, first).click({ modifiers: ['Meta'] })
  await scroll(page, first, 3000)
  await page.clock.runFor(300)
  expect(await row(page, first).evaluate((one) => one.closest('.issue-cards')?.scrollTop)).toBeGreaterThan(2500)
})

test('after issues went into the trash, the next one that is left has the focus', async ({ page }) => {
  for (const layout of ['list', 'board']) {
    await open(page, { layout })
    await row(page, 'TST-14').click({ modifiers: ['Meta'] })
    await row(page, 'TST-15').click({ modifiers: ['Meta'] })
    // By keys alone from here.
    await page.getByRole('button', { name: 'Trash', exact: true }).focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('dialog', { name: 'Put 2 issues in the trash?' })).toBeFocused()
    await page.keyboard.press('Tab')
    await page.keyboard.press('Enter')
    await expect(row(page, 'TST-34')).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await expect(row(page, 'TST-34')).not.toBeFocused()
    await expect.poll(() => focused(page)).not.toBeNull()
  }
})

test('a column that is opened gives the focus to its first card, and its strip has it when it is folded', async ({ page }) => {
  await open(page, { layout: 'board' })
  await enter(page, 'Done 8 issues')
  await expect(row(page, 'TST-40')).toBeFocused()
  await enter(page, 'Fold Done')
  await expect(page.getByRole('button', { name: 'Done 8 issues' })).toBeFocused()
  // Also while agents change something all the time, faster than the pictures.
  await page.evaluate(() => {
    let left = 400
    setTimeout(function change() {
      const detail = [{ what: { issue: 'TST-9' }, changes: [{ field: 'comments', from: null, to: left }] }]
      window.dispatchEvent(new CustomEvent('gallery-edit', { detail }))
      if (--left > 0) setTimeout(change)
    })
  })
  await page.keyboard.press('Enter')
  await expect(row(page, 'TST-40')).toBeFocused()

  // One without a card has the button that folds it. The focus is somewhere else when its
  // cards go, or the keys would rest first.
  await page.getByRole('button', { name: 'Filter', exact: true }).focus()
  await page.evaluate(() => {
    window.gallery.give({ rows: window.gallery.rows.filter(({ status_kind }) => status_kind !== 'done') })
  })
  await enter(page, 'Fold Done')
  await enter(page, 'Done 0 issues')
  await expect(page.getByRole('button', { name: 'Fold Done' })).toBeFocused()
})

test('several change together, and what isn’t shown any more isn’t chosen', async ({ page }) => {
  await open(page)
  for (const id of ['TST-14', 'TST-17', 'TST-23']) await row(page, id).click({ modifiers: ['Meta'] })
  await page.keyboard.press('p')
  await page.getByRole('menuitemradio', { name: 'Low' }).click()
  await expect(page.locator('.toasts')).toContainText('3 changed in one step')
  await expect(row(page, 'TST-14').getByRole('img', { name: 'Low priority' })).toBeVisible()
  await expect(page.getByRole('toolbar')).toHaveAccessibleName('3 issues selected')

  await press(page, 'Trash')
  const question = page.getByRole('dialog', { name: 'Put 3 issues in the trash?' })
  await expect(question).toContainText('agent-a has TST-14. Its claim ends, and agent-a is told at its next step.')
  await question.getByRole('button', { name: 'Put in the trash' }).click()
  await expect(page.getByRole('toolbar')).toHaveCount(0)
  await expect(row(page, 'TST-14')).toHaveCount(0)
})

test('a key changes one issue, and before a claim ends it asks', async ({ page }) => {
  await open(page)
  await row(page, 'TST-14').focus()
  await page.keyboard.press('s')
  const menu = page.getByRole('menu', { name: 'Status of TST-14' })
  await expect(menu.getByRole('menuitemradio', { name: 'In progress' })).toBeChecked()
  // Nobody has seen Triage: the team hides it.
  await expect(menu.getByRole('menuitemradio', { name: 'Triage' })).toHaveCount(0)
  await menu.getByRole('menuitemradio', { name: 'To do' }).click()
  const question = page.getByRole('dialog', { name: 'agent-a has this' })
  await expect(question).toContainText('In To do nobody works on it, so the claim of agent-a ends.')
  await question.getByRole('button', { name: 'Leave it' }).click()
  await expect(page.locator('.toasts')).not.toContainText('changed')
  await expect.poll(() => focused(page)).toBe('TST-14')

  // It keeps it on the way to review, so nothing is asked.
  await page.keyboard.press('s')
  await page.getByRole('menuitemradio', { name: 'In review' }).click()
  await expect(page.locator('.toasts')).toContainText('1 changed in one step')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect.poll(() => focused(page)).toBe('TST-14')
})

/** Chooses these and gives them a status, by the bar. */
async function moveAll(page: Page, status: string, ...chosen: string[]) {
  for (const id of chosen) await row(page, id).click({ modifiers: ['Meta'] })
  await page.keyboard.press('s')
  await page.getByRole('menuitemradio', { name: status, exact: true }).click()
}
const question = (page: Page, name: string | RegExp) => page.getByRole('dialog', { name })

test('the question sends what was asked about, and only if the answer is yes', async ({ page }) => {
  await open(page)
  await row(page, 'TST-14').focus()
  for (const [answer, sends] of [['Leave it', []], ['Move it, end the claim', [['TST-14 status 3']]]] as const) {
    await page.keyboard.press('s')
    await page.getByRole('menuitemradio', { name: 'To do', exact: true }).click()
    await expect(question(page, /^agent-a has this/)).toContainText('TST-14, Two agents can’t claim the same issue')
    expect(await sent(page)).toEqual([])
    await question(page, /^agent-a has this/).getByRole('button', { name: answer }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    expect(await sent(page)).toEqual(sends)
    await expect(row(page, 'TST-14')).toBeFocused()
  }
})

test('one claim among several: the question says how many it is about, and so do the answers', async ({ page }) => {
  await open(page)
  await moveAll(page, 'To do', 'TST-14', 'TST-9', 'TST-6')
  const ask = question(page, /^agent-a has one of these 3/)
  await expect(ask).toContainText('TST-14, Two agents can’t claim the same issue')
  await expect(ask).toContainText('In To do nobody works on it, so the claim of agent-a ends.')
  expect(await sent(page)).toEqual([])
  await ask.getByRole('button', { name: 'Leave all 3' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(row(page, 'TST-6')).toBeFocused()
  expect(await sent(page)).toEqual([])

  await page.keyboard.press('s')
  await page.getByRole('menuitemradio', { name: 'To do', exact: true }).click()
  await ask.getByRole('button', { name: 'Move all 3, end the claim' }).click()
  await expect.poll(() => sent(page)).toEqual([['TST-14 status 3', 'TST-9 status 3', 'TST-6 status 3']])
})

test('claims of two agents, and of more than two', async ({ page }) => {
  await open(page)
  await moveAll(page, 'To do', 'TST-14', 'TST-15', 'TST-9', 'TST-6')
  await expect(question(page, /^agent-a and agent-b have 2 of these 4/)).toContainText('TST-14 and TST-15')
  await expect(question(page, /^agent-a and agent-b/)).toContainText('In To do nobody works on them, so the claims of agent-a and agent-b end.')
  await expect(page.getByRole('button', { name: 'Move all 4, end the claims' })).toBeVisible()
  await page.keyboard.press('Escape')
  // Three and more are only counted, and of the issues the first three have their number.
  for (const id of ['TST-9', 'TST-6', 'TST-12']) await claims(page, id, 'agent-c', 5)
  await row(page, 'TST-12').click({ modifiers: ['Meta'] })
  await page.keyboard.press('s')
  await page.getByRole('menuitemradio', { name: 'To do', exact: true }).click()
  await expect(question(page, /^3 agents have all 5 of these/)).toContainText(/TST-\d+, TST-\d+, TST-\d+ and 2 more/)
})

test('the question says why the claim ends, and only what is true', async ({ page }) => {
  await open(page)
  await claims(page, 'TST-3', 'agent-d', 6)
  for (const [id, to, why] of [
    ['TST-3', 'In progress', 'Out of Needs a check nobody checks it any more, so the claim of agent-d ends.'],
    ['TST-3', 'Done', 'In Done the work on it is over, so the claim of agent-d ends.'],
    ['TST-14', 'Needs a check', 'In Needs a check somebody else has to look at it, so the claim of agent-a ends.'],
    ['TST-14', 'Backlog', 'In Backlog nobody works on it, so the claim of agent-a ends.'],
  ] as const) {
    await row(page, id).focus()
    await page.keyboard.press('s')
    await page.getByRole('menuitemradio', { name: to, exact: true }).click()
    await expect(page.getByRole('dialog'), `${id} to ${to}`).toContainText(why)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(row(page, id)).toBeFocused()
  }
})

/** Asks before TST-14 goes to To do. agent-a has it. */
async function asks(page: Page, layout = 'list') {
  await still(page, { layout })
  await row(page, 'TST-14').focus()
  await page.keyboard.press('s')
  await isThere(page, page.getByRole('menuitemradio', { name: 'To do', exact: true }))
  await page.getByRole('menuitemradio', { name: 'To do', exact: true }).click()
  await until(page, () => expect(question(page, /^agent-a has this/)).toBeFocused({ timeout: 100 }))
}

test('Enter on the question itself is no answer when an agent moves the card', async ({ page }) => {
  await asks(page, 'board')
  await pause(page)
  // In review the claim stays. Only the card that the question hung on goes away.
  await page.evaluate(() => {
    window.addEventListener('keydown', () => {
      const moved = { what: { issue: 'TST-14' }, changes: [{ field: 'status', from: 4, to: 5 }] }
      window.dispatchEvent(new CustomEvent('gallery-edit', { detail: [moved] }))
    }, { capture: true, once: true })
  })
  await page.keyboard.press('Enter')
  await isFocused(page, 'TST-14')
  await expect(column(page, 'In review').locator('[data-issue="TST-14"]')).toBeFocused()
  expect(await sent(page)).toEqual([])
  await typesOn(page)
})

test('if somebody else has it by now, it is asked anew, and the keys rest', async ({ page }) => {
  await asks(page)
  await page.keyboard.press('Tab')
  await claims(page, 'TST-14', 'agent-b', 4)
  await until(page, () => expect(question(page, /^agent-b has this/)).toBeFocused({ timeout: 100 }))
  await expect(page.getByRole('dialog')).toHaveCount(1)
  // That was meant for the question before.
  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  await page.clock.runFor(100)
  await expect(page.getByRole('dialog')).toHaveCount(1)
  expect(await sent(page)).toEqual([])
  await pause(page)
  await page.keyboard.press('Enter')
  await expect.poll(() => sent(page)).toEqual([['TST-14 status 3']])
})

test('if nobody has it any more, the question goes, says so, and the keys rest', async ({ page }) => {
  await asks(page)
  await others(page, 'TST-14', 'claim', null)
  await isFocused(page, 'TST-14')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('.toasts')).toContainText('Nobody has TST-14 any more, so nothing was changed.')
  // Enter would open the issue, and X would choose it.
  await page.keyboard.press('Enter')
  await page.keyboard.press('x')
  await page.clock.runFor(100)
  await expect(bar(page)).toHaveCount(0)
  expect(await page.evaluate(() => window.gallery.opened)).toEqual([])
  expect(await sent(page)).toEqual([])
})

test('the question about several lets go of an issue that goes out of sight, asks anew, and doesn’t send it', async ({ page }) => {
  for (const how of ['an agent finishes it', 'it doesn’t fit the filter any more']) {
    await open(page, { layout: 'board' })
    if (how !== 'an agent finishes it') await give(page, { filter: [{ by: 'due', is: false, any: ['overdue'] }] })
    await moveAll(page, 'To do', 'TST-14', 'TST-15', 'TST-9')
    await expect(question(page, /^agent-a and agent-b have 2 of these 3/), how).toBeVisible()
    if (how === 'an agent finishes it') await others(page, 'TST-9', 'status', 7)
    else await others(page, 'TST-9', 'due_on', '2020-01-02')
    await expect(row(page, 'TST-9'), how).toHaveCount(0)
    await expect(bar(page), how).toHaveAccessibleName('2 issues selected')
    // It speaks of what the bar speaks of, and that is all it sends.
    const ask = question(page, /^agent-a and agent-b have both of these/)
    await expect(ask, how).toBeVisible()
    await expect(page.getByRole('dialog')).toHaveCount(1)
    await ask.getByRole('button', { name: 'Move all 2, end the claims' }).click()
    await expect.poll(() => sent(page), how).toEqual([['TST-14 status 3', 'TST-15 status 3']])
  }
})

test('if the only issue that somebody has goes out of sight, the question goes, and nothing is sent', async ({ page }) => {
  await open(page, { layout: 'board' })
  await moveAll(page, 'To do', 'TST-14', 'TST-9', 'TST-6')
  await expect(question(page, /^agent-a has one of these 3/)).toBeVisible()
  await others(page, 'TST-14', 'status', 7)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(bar(page)).toHaveAccessibleName('2 issues selected')
  await expect(page.locator('.toasts')).toContainText('so nothing was changed')
  expect(await sent(page)).toEqual([])
})

test('if nobody has any of several any more, that is said too', async ({ page }) => {
  await open(page)
  await moveAll(page, 'To do', 'TST-15', 'TST-21', 'TST-6')
  await expect(question(page, /of these 3/)).toBeVisible()
  for (const id of ['TST-15', 'TST-21']) await others(page, id, 'claim', null)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('.toasts')).toContainText('Nobody has these any more, so nothing was changed.')
  expect(await sent(page)).toEqual([])
})

test('a menu goes with its row, and doesn’t come back with it', async ({ page }) => {
  await open(page)
  await row(page, 'TST-9').focus()
  await page.keyboard.press('p')
  await expect(page.getByRole('menu', { name: 'Priority of TST-9' })).toBeVisible()
  // Hidden from the view by its team, and back again.
  await others(page, 'TST-9', 'finished_at', 1)
  await others(page, 'TST-9', 'status_kind', 'done')
  await expect(page.getByRole('menu')).toHaveCount(0)
  await others(page, 'TST-9', 'status_kind', 'review')
  await expect(row(page, 'TST-9')).toBeVisible()
  await expect(page.getByRole('menu')).toHaveCount(0)
})

test('choosing a pick-one label sends what each row showed', async ({ page }) => {
  await open(page, { slow: '' })
  for (const id of ['TST-14', 'TST-17']) await row(page, id).click({ modifiers: ['Meta'] })
  await page.keyboard.press('l')
  await page.getByRole('menuitemcheckbox', { name: 'Idea', exact: true }).click()
  expect(await page.evaluate(() => window.gallery.sent)).toEqual([[
    { what: { issue: 'TST-14' }, changes: [{ field: 'labels', from: { add: [1, 4], remove: [] }, to: { add: [2], remove: [1] } }] },
    { what: { issue: 'TST-17' }, changes: [{ field: 'labels', from: { add: [], remove: [] }, to: { add: [2], remove: [] } }] },
  ]])
})

test('an issue can have several owners: a press adds one or takes one off, and nobody else goes', async ({ page }) => {
  await open(page)
  await row(page, 'TST-14').focus()
  await page.keyboard.press('a')
  const menu = page.getByRole('menu', { name: 'Owners of TST-14' })
  const line = (name: string) => menu.getByRole('menuitemcheckbox', { name, exact: true })
  await expect(line('You')).toBeChecked()
  await expect(line('agent-a')).toBeChecked()
  await expect(line('agent-b')).not.toBeChecked()
  await line('agent-b').click()
  await expect(line('agent-b')).toBeChecked()
  await line('agent-a').click()
  await expect(line('agent-a')).not.toBeChecked()
  await expect(line('You')).toBeChecked()
  expect(await page.evaluate(() => window.gallery.sent.map((edits) => edits[0]?.changes[0]?.from))).toEqual([
    { add: ['owner', 'agent-a'], remove: [] },
    { add: ['owner', 'agent-a', 'agent-b'], remove: [] },
  ])
  expect(await sent(page)).toEqual([
    ['TST-14 owners {"add":["agent-b"],"remove":[]}'],
    ['TST-14 owners {"add":[],"remove":["agent-a"]}'],
  ])
})

test('of several issues an owner or a label can be on some only, and a press gives it to all', async ({ page }) => {
  await open(page)
  // TST-14 has the owner and agent-a, and "Database". TST-9 has nobody, and no label.
  for (const id of ['TST-14', 'TST-9']) await row(page, id).click({ modifiers: ['Meta'] })
  for (const [key, name, gives] of [
    ['a', 'agent-a', 'TST-9 owners {"add":["agent-a"],"remove":[]}'],
    ['l', 'Database', 'TST-9 labels {"add":[4],"remove":[]}'],
  ] as const) {
    await page.keyboard.press(key)
    const some = page.getByRole('menuitemcheckbox', { name: new RegExp(`^${name} ?, only some of them$`) })
    await expect(some.locator('.tick-some')).toBeVisible()
    await some.click()
    const all = page.getByRole('menuitemcheckbox', { name, exact: true })
    await expect(all).toBeChecked()
    await expect(all.locator('.tick-some')).toHaveCount(0)
    expect((await sent(page)).at(-1)).toEqual([gives])
    await page.keyboard.press('Escape')
    await expect(page.locator('.pop')).toHaveCount(0)
    await expect(row(page, 'TST-9')).toBeFocused()
    await expect(bar(page)).toHaveAccessibleName('2 issues selected')
  }
})

test('in a long list a menu or a question goes when an agent moves its row out of sight', async ({ page }) => {
  for (const asks of [false, true]) {
    await open(page, { rows: '200' })
    // One that somebody has, so that it is asked.
    const id = await page.evaluate(() => window.gallery.rows.find(({ id, claim, flags }) => claim && !flags.includes('stuck') && document.querySelector(`[data-issue="${id}"]`))?.id ?? '')
    await row(page, id).focus()
    await page.keyboard.press('s')
    if (asks) await page.getByRole('menuitemradio', { name: 'To do', exact: true }).click()
    await expect(page.locator('.pop')).toHaveCount(1)
    await others(page, id, 'status', 2)
    await expect(page.locator('.pop')).toHaveCount(0)
    await expect(row(page, id)).toBeFocused()
    await expect(row(page, id)).toBeInViewport()
    expect(await sent(page)).toEqual([])
  }
})

test('a menu of the bar goes with the last chosen issue, and isn’t open for the next one', async ({ page }) => {
  await open(page, { layout: 'board' })
  await row(page, 'TST-9').click({ modifiers: ['Meta'] })
  await page.keyboard.press('p')
  await expect(page.getByRole('menu')).toBeVisible()
  await others(page, 'TST-9', 'status', 7)
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect(bar(page)).toHaveCount(0)
  await row(page, 'TST-14').click({ modifiers: ['Meta'] })
  await expect(bar(page)).toBeVisible()
  await expect(page.getByRole('menu')).toHaveCount(0)
})

test('a flag taken off by hand lets one go on at once, also if the issue goes with it', async ({ page }) => {
  await still(page, { layout: 'board' })
  await give(page, { filter: [{ by: 'flag', is: true, any: ['flagged'] }] })
  await until(page, async () => {
    expect(await ids(page)).toEqual(['TST-17', 'TST-21'])
  })
  // The filter came from outside. Somebody looks at what it left.
  await pause(page)
  await press(page, '2 more, show all')
  await isThere(page, page.getByRole('button', { name: 'Take it off' }))
  await page.getByRole('button', { name: 'Take it off' }).click()
  await isFocused(page, 'TST-17')
  await page.keyboard.press('x')
  await expect(bar(page)).toHaveAccessibleName('1 issue selected')
})

test('what is behind “…” is for all that are chosen', async ({ page }) => {
  await open(page)
  for (const id of ['TST-14', 'TST-9']) await row(page, id).click({ modifiers: ['Meta'] })
  for (const [name, says] of [
    ['Move them to another team…', 'This would ask where to move TST-14, TST-9'],
    ['Copy as Markdown', 'This would copy TST-14, TST-9'],
  ] as const) {
    await press(page, 'More')
    await page.getByRole('menuitem', { name }).click()
    await expect(page.locator('.toasts')).toContainText(says)
  }
  await press(page, 'More')
  await page.getByRole('menuitem', { name: 'Put your flag on them' }).click()
  await expect.poll(() => sent(page)).toEqual([['TST-14 flagged true', 'TST-9 flagged true']])
})

test('all flags of a card open beside it, one can be taken off, and what is typed there is not for the card', async ({ page }) => {
  await open(page, { layout: 'board' })
  // Nor what is pressed on the button that opens them.
  await row(page, 'TST-21').focus()
  const allFlags = page.getByRole('button', { name: '2 more, show all' })
  // Tab through the card’s selection box, menu and owner.
  for (let i = 0; i < 4 && !await allFlags.evaluate((button) => button === document.activeElement); i++) await page.keyboard.press('Tab')
  await expect(allFlags).toBeFocused()
  for (const key of ['s', 'x']) await page.keyboard.press(key)
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect(bar(page)).toHaveCount(0)
  await press(page, '2 more, show all')
  const why = page.getByRole('dialog', { name: 'Why TST-21 needs a look' })
  const off = why.getByRole('button', { name: 'Take it off' })
  await off.focus()
  for (const key of ['s', 'p', 'x']) await page.keyboard.press(key)
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect(bar(page)).toHaveCount(0)
  await off.click()
  await expect.poll(() => sent(page)).toEqual([['TST-21 flagged false']])
  await expect(off).toHaveCount(0)
})

test('the flags of a card don’t stay open over another one', async ({ page }) => {
  await open(page, { layout: 'board', rows: '200' })
  // All have many flags, so whichever gets the element of this one could show them too.
  await page.evaluate(() => {
    window.gallery.give({ rows: window.gallery.rows.map((one) => ({ ...one, flags: ['waiting_on_you', 'needs_owner', 'flagged'] })) })
  })
  const [id = ''] = await column(page, 'To do').locator('[data-issue]').evaluateAll((all) => all.map((one) => one.getAttribute('data-issue') ?? ''))
  await row(page, id).getByRole('button', { name: /more, show all/ }).click()
  await expect(page.getByRole('dialog', { name: `Why ${id} needs a look` })).toBeVisible()
  await others(page, id, 'status', 7)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(row(page, id)).toHaveCount(0)
})

test('while the server is away everything can be read, and nothing changed', async ({ page }) => {
  await open(page, { off: '' })
  await row(page, 'TST-14').focus()
  await page.keyboard.press('p')
  const low = page.getByRole('menuitemradio', { name: /^Low/ })
  await expect(low).toContainText('Unavailable while Nonlinear isn’t responding')
  await low.click({ force: true })
  await page.keyboard.press('Escape')
  await row(page, 'TST-14').click({ modifiers: ['Meta'] })
  for (const name of ['Status', 'Priority', 'Label', 'Project', 'Owner']) {
    await page.getByRole('button', { name, exact: true }).click({ force: true })
    await expect(page.getByRole('tooltip'), name).toHaveText('Unavailable while Nonlinear isn’t responding')
    await expect(page.locator('.pop'), name).toHaveCount(0)
  }
  await page.getByRole('button', { name: 'Trash', exact: true }).click({ force: true })
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('tooltip')).toHaveText('Unavailable while Nonlinear isn’t responding')
  await expect(page.locator('.toasts')).not.toContainText('changed')
})

/** What the page says of a search or of what is hidden. */
const says = (page: Page, text: string | RegExp) => page.getByRole('status').filter({ hasText: text })

for (const layout of ['list', 'board']) {
  test(`searching inside a ${layout} leaves only the hits, marks them, and Esc goes back in two steps`, async ({ page }) => {
    await open(page, { layout })
    const all = await ids(page)
    for (const id of ['TST-9', 'TST-14']) await row(page, id).click({ modifiers: ['Meta'] })
    await press(page, 'Search in this view')
    await expect(searchFor(page)).toBeFocused()
    await page.keyboard.type('CLAIM')
    await expect(says(page, 'of 22 issues')).toContainText('Matches for “CLAIM” in 5 of 22 issues.')
    await expect(row(page, 'TST-14').locator('mark')).toHaveText('claim')
    await expect(row(page, 'TST-9')).toHaveCount(0)
    // What went out of sight isn't chosen any more, also when it is back.
    await expect(bar(page)).toHaveAccessibleName('1 issue selected')
    await page.keyboard.press('Escape')
    await expect(searchFor(page)).toHaveValue('')
    await expect(searchFor(page)).toBeFocused()
    await expect.poll(() => ids(page)).toEqual(all)
    await expect(bar(page)).toHaveAccessibleName('1 issue selected')
    await page.keyboard.press('Escape')
    await expect(searchFor(page)).toHaveCount(0)
    // Back to where the keyboard was before.
    await expect(row(page, 'TST-14')).toBeFocused()
  })
}

test('⌘F opens the search, and the arrow down leads to the first hit', async ({ page }) => {
  await open(page)
  await page.keyboard.press('Meta+f')
  await expect(searchFor(page)).toBeFocused()
  await page.keyboard.type('tst-14')
  await expect.poll(() => ids(page)).toEqual(['TST-14'])
  await expect(says(page, 'Matches for “tst-14” in 1 of 22 issues.')).toBeVisible()
  await expect(row(page, 'TST-14').locator('.issue-number mark').first()).toBeVisible()
  await page.keyboard.press('ArrowDown')
  await expect(row(page, 'TST-14')).toBeFocused()
  await page.keyboard.press('Meta+f')
  await expect(searchFor(page)).toBeFocused()
  await expect(searchFor(page)).toHaveValue('tst-14')
  // The same two steps on the button beside it.
  const close = page.getByRole('button', { name: 'Close the search' })
  await close.focus()
  await page.keyboard.press('Escape')
  await expect(searchFor(page)).toHaveValue('')
  await page.keyboard.press('Meta+f')
  await page.keyboard.type('tst-14')
  await expect.poll(() => ids(page)).toEqual(['TST-14'])
  await close.click()
  await expect(searchFor(page)).toHaveCount(0)
  expect((await ids(page)).length).toBe(22)

  // Nobody has been in the list yet, so its own button has the focus again.
  await open(page)
  await page.keyboard.press('Meta+f')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: 'Search in this view' })).toBeFocused()
})

for (const how of ['⌘F', 'a press']) {
  test(`whoever goes to the search by ${how} while the keys rest loses no letter there`, async ({ page }) => {
    await still(page, { layout: 'board' })
    await row(page, 'TST-17').focus()
    await others(page, 'TST-17', 'status', 7)
    await isFocused(page, 'TST-23')
    if (how === '⌘F') await page.keyboard.press('Meta+f')
    else await page.getByRole('button', { name: 'Search in this view' }).click()
    await until(page, () => expect(searchFor(page)).toBeFocused({ timeout: 100 }))
    await page.keyboard.type('claim the same issue')
    await expect(searchFor(page)).toHaveValue('claim the same issue')
    // Enter there would lead to a card. That is no letter, so it waits for the pause.
    await page.keyboard.press('Enter')
    await page.clock.runFor(100)
    await expect(searchFor(page)).toBeFocused()
    await pause(page)
    await page.keyboard.press('Enter')
    await isFocused(page, 'TST-14')
  })
}

test('a hit in a folded column: the page says where it is, and Enter opens that column and goes to it', async ({ page }) => {
  await open(page, { layout: 'board' })
  await page.keyboard.press('Meta+f')
  await page.keyboard.type('tst-40')
  // Without this it says "1 of 22", and shows only empty columns.
  await expect(says(page, 'of 22 issues')).toHaveText('Matches for “tst-40” in 1 of 22 issues. It is in Done.')
  await expect(page.locator('[data-issue]')).toHaveCount(0)
  await page.keyboard.press('Enter')
  await expect(column(page, 'Done').locator('[data-issue="TST-40"]')).toBeFocused()
  await expect(says(page, 'of 22 issues')).toHaveText('Matches for “tst-40” in 1 of 22 issues.')

  // The arrow down does the same. With hits in sight as well, it leads to the first of those.
  await open(page, { layout: 'board' })
  await page.keyboard.press('Meta+f')
  await page.keyboard.type('claim')
  const inSight = await page.locator('[data-issue]').count()
  expect(inSight).toBeGreaterThan(0)
  await expect(says(page, 'of 22 issues')).toHaveText(`Matches for “claim” in 5 of 22 issues. ${String(5 - inSight)} of them are in Done.`)
  // The board begins with To do, and TST-17 is the hit there.
  await page.keyboard.press('ArrowDown')
  await expect(row(page, 'TST-17')).toBeFocused()
  await expect(page.locator('.issue-strip', { hasText: 'Done' })).toHaveAttribute('aria-expanded', 'false')
  await searchFor(page).fill('tst-41')
  await expect(says(page, 'of 22 issues')).toContainText('It is in Done.')
  await page.keyboard.press('ArrowDown')
  await expect(column(page, 'Done').locator('[data-issue="TST-41"]')).toBeFocused()

  // A list has no folded columns.
  await open(page)
  await page.keyboard.press('Meta+f')
  await page.keyboard.type('tst-40')
  await expect(says(page, 'of 22 issues')).toHaveText('Matches for “tst-40” in 1 of 22 issues.')
})

test('a search without a hit doesn’t look like a place without issues, and leads to the big search', async ({ page }) => {
  for (const layout of ['list', 'board']) {
    await open(page, { layout })
    await press(page, 'Search in this view')
    await expect(page.getByRole('button', { name: 'Search in this view' })).toHaveCount(0)
    await page.keyboard.type('zebra (')
    await expect(page.getByRole('heading', { name: 'No matches for “zebra (” in this view' })).toBeVisible()
    await expect(page.getByText('There is nothing here yet')).toHaveCount(0)
    await page.locator('.empty').getByRole('button', { name: 'Search everything' }).click()
    expect(await page.evaluate(() => window.gallery.searched)).toEqual(['zebra ('])
    // With a hit it stands beside what was found.
    await searchFor(page).fill('claim')
    await page.getByRole('button', { name: 'Search everything' }).click()
    expect(await page.evaluate(() => window.gallery.searched)).toEqual(['zebra (', 'claim'])
  }
})

test('if everything is finished, the page says so and shows it on request', async ({ page }) => {
  for (const [layout, groupBy] of [['list', 'status'], ['list', 'who'], ['board', 'who']] as const) {
    await open(page, { layout })
    await page.evaluate((by) => {
      const rows = window.gallery.rows.filter(({ status_kind }) => status_kind === 'done').map((one) => ({ ...one, finished_at: 1 }))
      window.gallery.give({ rows, view: { groupBy: by } })
    }, groupBy)
    await expect(page.getByRole('heading', { name: 'Everything here is finished' })).toBeVisible()
    await expect(page.locator('.empty')).toBeInViewport()
    // In the middle of the page, as all pages with nothing on them.
    const { left, right } = await page.locator('.empty').evaluate((one) => {
      const [me, around] = [one.getBoundingClientRect(), document.documentElement]
      return { left: me.left, right: around.clientWidth - me.right }
    })
    expect(Math.abs(left - right)).toBeLessThanOrEqual(1)
    await press(page, 'Show what is finished')
    await expect(row(page, 'TST-40')).toBeVisible()
    // And without any issue it is something else.
    await page.evaluate(() => {
      window.gallery.give({ rows: [] })
    })
    await expect(page.getByRole('heading', { name: 'There is nothing here yet' })).toBeVisible()
  }
})

test('the bar for several covers no row, and the one with the focus stays in sight', async ({ page }) => {
  await page.setViewportSize({ width: 1194, height: 826 })
  for (const layout of ['list', 'board']) {
    await open(page, { layout, rows: '200' })
    const list = page.locator(layout === 'list' ? '.issue-list' : '.issue-cards').first()
    // One that stands where the bar comes.
    const last = await list.evaluate((one) => {
      const { bottom } = one.getBoundingClientRect()
      return [...one.querySelectorAll<HTMLElement>('[data-issue]')].filter((it) => it.getBoundingClientRect().bottom < bottom).at(-1)?.dataset['issue'] ?? ''
    })
    await row(page, last).focus()
    // Until the list has put it in sight. What comes after X is for X alone.
    await pictures(page)
    await page.keyboard.press('x')
    const isClear = async () => {
      const [its, over] = [await page.locator('[data-issue]:focus').boundingBox(), await bar(page).boundingBox()]
      return its !== null && over !== null && its.y + its.height <= over.y
    }
    await expect.poll(isClear, layout).toBe(true)
    for (let i = 0; i < 25; i++) await page.keyboard.press('ArrowDown')
    await expect.poll(() => focused(page), layout).not.toBe(last)
    await expect.poll(isClear, layout).toBe(true)
    const end = await list.evaluate((one) => one.getBoundingClientRect().bottom)
    expect(end, layout).toBeLessThanOrEqual((await bar(page).boundingBox())?.y ?? 0)
  }
})

/** Where the keyboard is in its list or column, counted from 1, and how many lines that has. */
const place = (page: Page) =>
  page.evaluate(() => {
    const has = document.activeElement
    return { at: Number(has?.getAttribute('aria-rowindex')), of: Number(has?.closest('[role=grid]')?.getAttribute('aria-rowcount')) }
  })
/** Scrolls there as somebody does it, bit by bit, and gives the focus to the last one in sight. */
const goDown = (page: Page, list: Locator, share: number) =>
  list.evaluate(async (one, to) => {
    const picture = () => new Promise(requestAnimationFrame)
    for (let step = 1; step <= 12; step++) {
      one.scrollTop = ((one.scrollHeight - one.clientHeight) * to * step) / 12
      await picture()
      await picture()
    }
    const { bottom } = one.getBoundingClientRect()
    const seen = [...one.querySelectorAll<HTMLElement>('[data-issue]')].filter((it) => it.getBoundingClientRect().bottom <= bottom)
    seen.sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top).at(-1)?.focus()
  }, share).then(() => pictures(page))

for (const layout of ['list', 'board']) {
  // A list of React Aria took itself for wholly laid out from about three quarters on. What came
  // below that was never drawn, and couldn't get the focus. See `src/parts/list-layout.ts`.
  test(`far down in a long ${layout}, End leads to the last one`, async ({ page }) => {
    await open(page, { layout, rows: '200' })
    await goDown(page, page.locator(layout === 'list' ? '.issue-list' : '.issue-cards').first(), 0.8)
    const { at, of } = await place(page)
    expect(at).toBeGreaterThan(0)
    expect(at).toBeLessThan(of - 1)
    await page.keyboard.press('End')
    await expect.poll(() => place(page)).toEqual({ at: of, of })
    await pictures(page)
    expect(await place(page)).toEqual({ at: of, of })
  })

  // The old line went, the next one wasn't there, and nothing had the focus.
  test(`in a long ${layout}, arrows that come faster than the pictures lose nothing`, async ({ page }) => {
    await open(page, { layout, rows: '200' })
    const list = page.locator(layout === 'list' ? '.issue-list' : '.issue-cards').first()
    await goDown(page, list, 0.8)
    await goDown(page, list, 0.4)
    const { at, of } = await place(page)
    expect(at).toBeGreaterThan(0)
    expect(at).toBeLessThan(of - 3)
    // All between two pictures, so that the list can't scroll after them. A slow computer does the same.
    const end = await page.evaluate(async (last) => {
      const now = () => Number(document.activeElement?.getAttribute('aria-rowindex'))
      for (let before = 0; now() > before && now() < last; ) {
        before = now()
        document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', code: 'ArrowDown', bubbles: true, cancelable: true }))
        // React draws what a key changes right after it, before anything else.
        for (let turn = 0; turn < 20; turn++) await Promise.resolve()
      }
      return document.activeElement === document.body ? 'nothing has the focus' : now()
    }, of)
    expect(end).toBe(of)
    await pictures(page)
    expect(await place(page)).toEqual({ at: of, of })
  })
}

for (const [layout, rows] of [['list', '22'], ['board', '62']] as const) {
  test(`at the end of a short ${layout} that got lower, Home leads to the first one`, async ({ page }) => {
    await page.setViewportSize({ width: 1194, height: 826 })
    await open(page, { layout, rows })
    const list = page.locator(layout === 'list' ? '.issue-list' : '.issue-cards').first()
    const first = Number(await list.locator('[data-issue]').first().getAttribute('aria-rowindex'))
    await goDown(page, list, 1)
    // The bar takes some of the room.
    await page.keyboard.press('x')
    await expect(bar(page)).toBeVisible()
    await pictures(page)
    const { at, of } = await place(page)
    expect(at).toBeGreaterThan(first)
    await page.keyboard.press('Home')
    await expect.poll(() => place(page)).toEqual({ at: first, of })
  })
}

/** Agents make so many new issues at once. They come first in the first column, or in the list. */
const comeInAbove = (page: Page, many: number) =>
  page.evaluate((count) => {
    const { rows, give } = window.gallery
    const like = rows.find(({ status_kind }) => status_kind === 'backlog')
    if (!like) throw new Error('No issue is in the first column.')
    give({ rows: [...Array.from({ length: count }, (_, i) => ({ ...like, id: `NEW-${String(i)}`, order: -1000 - i, claim: null, flags: [] })), ...rows] })
  }, many)
/** So many arrows between two pictures, so that the list can't scroll after them. */
const manyArrows = (page: Page, key: 'ArrowDown' | 'ArrowUp', many: number) =>
  page.evaluate(async ([key, count]) => {
    for (let i = 0; i < count; i++) {
      document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key, code: key, repeat: i > 0, bubbles: true, cancelable: true }))
      for (let turn = 0; turn < 20; turn++) await Promise.resolve()
    }
  }, [key, many] as const)

for (const layout of ['list', 'board']) {
  const first = (page: Page) => page.locator(layout === 'list' ? '.issue-list' : '.issue-cards').first()

  test(`${layout}: End leads to the last one also after issues came in above`, async ({ page }) => {
    await open(page, { layout, rows: '200' })
    await first(page).locator('[data-issue]').first().focus()
    // Somebody has been down there, so the list knows the last one from then.
    for (const key of ['End', 'Home']) {
      await page.keyboard.press(key)
      await pictures(page)
    }
    const { of } = await place(page)
    await comeInAbove(page, 15)
    await expect(first(page)).toHaveAttribute('aria-rowcount', String(of + 15))
    await page.keyboard.press('End')
    await expect.poll(() => place(page)).toEqual({ at: of + 15, of: of + 15 })
  })

  test(`${layout}: issues that come in above leave the focus on its issue, and that in sight`, async ({ page }) => {
    await open(page, { layout, rows: '200' })
    await first(page).locator('[data-issue]').first().focus()
    await page.keyboard.press('End')
    await pictures(page)
    for (let i = 0; i < 8; i++) {
      await page.keyboard.press('ArrowUp')
      await pictures(page)
    }
    const [id, { at, of }] = [await focused(page), await place(page)]
    await comeInAbove(page, 15)
    await expect(first(page)).toHaveAttribute('aria-rowcount', String(of + 15))
    await pictures(page)
    expect([await focused(page), await place(page)]).toEqual([id, { at: at + 15, of: of + 15 }])
    await expect(row(page, id ?? '')).toBeInViewport()
  })

  test(`${layout}: whoever has scrolled away from the focus stays there when issues come in, and it stays on its issue`, async ({ page }) => {
    await open(page, { layout, rows: '200' })
    await goDown(page, first(page), 0.8)
    const [id, { of }] = [await focused(page), await place(page)]
    await first(page).evaluate((one) => {
      one.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: -5000 }))
      one.scrollTop = 0
    })
    await expect(row(page, id ?? '')).not.toBeInViewport()
    await pictures(page)
    await comeInAbove(page, 15)
    await expect(first(page)).toHaveAttribute('aria-rowcount', String(of + 15))
    await pictures(page)
    expect(await focused(page)).toBe(id)
    expect(await first(page).evaluate((one) => one.scrollTop)).toBe(0)
  })
}

for (const layout of ['list', 'board']) {
  test(`${layout}: whoever scrolls away from the focus just as React puts the lines into their order isn’t taken back`, async ({ page }) => {
    await open(page, { layout, rows: '200' })
    const list = page.locator(layout === 'list' ? '.issue-list' : '.issue-cards').first()
    await goDown(page, list, 0.8)
    const id = await focused(page)
    await list.evaluate((one) => {
      const has = document.activeElement as HTMLElement
      // While React moves elements it hears of no focus itself, and it leaves the lists where they are.
      const hush = (event: Event) => { event.stopPropagation() }
      const main = document.querySelector('main')
      for (const what of ['focusin', 'focusout']) main?.addEventListener(what, hush)
      one.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: -5000 }))
      one.scrollTop = 0
      has.blur()
      has.focus({ preventScroll: true })
      for (const what of ['focusin', 'focusout']) main?.removeEventListener(what, hush)
    })
    await pictures(page)
    expect(await focused(page)).toBe(id)
    expect(await list.evaluate((one) => one.scrollTop)).toBe(0)
  })
}

/** All issues of a list or a column, from the first to the last. It draws only what is in sight. */
const inOrder = (list: Locator) =>
  list.evaluate(async (one) => {
    const all = new Map<number, string>()
    for (let top = 0; top < one.scrollHeight; top += 300) {
      one.scrollTop = top
      for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame)
      for (const it of one.querySelectorAll<HTMLElement>('[data-issue]')) all.set(Number(it.getAttribute('aria-rowindex')), it.dataset['issue'] ?? '')
    }
    return [...all].sort(([a], [b]) => a - b).map(([, id]) => id)
  })

// The next one wasn't drawn yet, and gets the element of the one that had the focus.
for (const [layout, at, many] of [['board', 0, 9], ['board', 5, 5], ['list', 5, 20]] as const) {
  test(`${layout}: ${String(many)} issues go at once from number ${String(at + 1)} on, which has the focus: the page goes on, at the next one`, async ({ page }) => {
    test.setTimeout(30_000)
    // How many cards are drawn goes by this, and so does whose element the next one gets.
    await page.setViewportSize({ width: 1194, height: 826 })
    const list = page.locator(layout === 'list' ? '.issue-list' : '.issue-cards').first()
    await open(page, { layout, rows: '200' })
    const order = await inOrder(list)
    await open(page, { layout, rows: '200' })
    await list.locator('[data-issue]').first().focus()
    for (let i = 0; i < at; i++) await page.keyboard.press('ArrowDown')
    expect(await focused(page)).toBe(order[at])
    await pictures(page)
    // In a turn of its own: a page that goes round wouldn't answer here either.
    await page.evaluate((go) => {
      const { rows, give } = window.gallery
      setTimeout(() => {
        give({ rows: rows.filter(({ id }) => !go.includes(id)) })
      })
    }, order.slice(at, at + many))
    expect(await goesOn(page), 'the page still draws').toBe(true)
    await expect(row(page, order[at + many] ?? '')).toBeFocused()
    await expect(row(page, order[at] ?? '')).toHaveCount(0)
  })
}

test('after many fast arrows, S is for the card that they led to, the first time', async ({ page }) => {
  await open(page, { layout: 'board', rows: '200' })
  await page.locator('.issue-cards [data-issue]').first().focus()
  await pictures(page)
  await manyArrows(page, 'ArrowDown', 20)
  await pictures(page)
  const id = await focused(page)
  expect((await place(page)).at).toBe(21)
  await page.keyboard.press('s')
  await expect(page.getByRole('menu', { name: `Status of ${id ?? ''}` })).toBeVisible()
})

test('after many fast arrows, the focus that comes back to a card stays on it', async ({ page }) => {
  await open(page, { layout: 'board', rows: '200' })
  await page.locator('.issue-cards [data-issue]').first().focus()
  await pictures(page)
  await manyArrows(page, 'ArrowDown', 20)
  await pictures(page)
  const id = await focused(page)
  // When a list has scrolled, React Aria puts its cards into their order. The one with the focus
  // can lose it by that, and React gives it back in the same moment. This does the same, for sure.
  await page.evaluate(() => {
    const has = document.activeElement as HTMLElement
    has.blur()
    has.focus()
  })
  await pictures(page)
  expect([await focused(page), (await place(page)).at]).toEqual([id, 21])
})

test('a press doesn’t move the list, also on a row that is cut by its edge', async ({ page }) => {
  await open(page, { rows: '200' })
  const list = page.locator('.issue-list')
  // A part of the last one that shows is below the edge.
  const { cut, top } = await list.evaluate((one) => {
    const { bottom } = one.getBoundingClientRect()
    for (let top = 0; top < 80; top += 4) {
      one.scrollTop = top
      for (const it of one.querySelectorAll<HTMLElement>('[data-issue]')) {
        const box = it.getBoundingClientRect()
        if (box.top + 12 < bottom && box.bottom > bottom + 12) return { cut: it.dataset['issue'] ?? '', top }
      }
    }
    return { cut: '', top: 0 }
  })
  await row(page, cut).evaluate((one) => {
    one.setAttribute('data-cut', '')
  })
  const box = await page.locator('[data-cut]').boundingBox()
  const y = (box?.y ?? 0) + 5
  // React Aria takes no press while a list scrolls, and hears of that a picture later.
  await pictures(page)
  await expect.poll(() => page.evaluate((at) => document.elementFromPoint(400, at)?.closest('[data-issue]')?.getAttribute('data-issue'), y)).toBe(cut)
  await page.mouse.move(400, y)
  const stays = async () => {
    await pictures(page)
    expect(await list.evaluate((one) => one.scrollTop)).toBe(top)
  }
  await page.mouse.down()
  await stays()
  await page.mouse.up()
  await expect(row(page, cut)).toBeFocused()
  await stays()
  // A short one, because React Aria lets go of a press after half a second.
  await page.mouse.click(400, y)
  await expect.poll(() => page.evaluate(() => window.gallery.opened)).toContain(cut)
})

test('Shift begins where the keyboard is, and Esc forgets the place', async ({ page }) => {
  await open(page, { folds: '' })
  const order = await ids(page)
  const chosen = async () => (await page.locator('[data-issue][aria-selected=true]').evaluateAll((all) => all.map((one) => one.getAttribute('data-issue'))))
  const at = (i: number) => row(page, order[i] ?? '')
  // The arrow keys went on from the one that was pressed last.
  await at(1).click({ modifiers: ['Meta'] })
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await at(5).click({ modifiers: ['Shift'] })
  expect(await chosen()).toEqual([order[1], order[3], order[4], order[5]])
  // After Esc nothing is left of it.
  await page.keyboard.press('Escape')
  await expect(bar(page)).toHaveCount(0)
  await at(8).click({ modifiers: ['Shift'] })
  expect(await chosen()).toEqual([order[8]])
  await page.keyboard.press('Escape')

  // With the arrow keys the row where it began is in it, and going back lets go again.
  await at(2).focus()
  for (const [key, are, to] of [['ArrowDown', [2, 3], 3], ['ArrowDown', [2, 3, 4], 4], ['ArrowUp', [2, 3], 3], ['ArrowUp', [2], 2], ['ArrowUp', [1, 2], 1]] as const) {
    await page.keyboard.press(`Shift+${key}`)
    await expect.poll(chosen, `${key} ${are.join()}`).toEqual(are.map((i) => order[i]))
    await expect(at(to)).toBeFocused()
  }
  // Without Shift it only walks on, and the next time it begins from there.
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await expect(page.locator('.issue-group').nth(2)).toBeFocused()
  await page.keyboard.press('Shift+ArrowDown')
  await expect(at(4)).toBeFocused()
  await page.keyboard.press('Shift+ArrowDown')
  await expect.poll(chosen).toEqual([1, 2, 4, 5].map((i) => order[i]))

  await page.keyboard.press('Escape')
  await press(page, 'Fold In review')
  await at(3).focus()
  await page.keyboard.press('Shift+ArrowDown')
  await expect(at(7)).toBeFocused()
  await expect.poll(chosen).toEqual([order[3], order[7]])
})

test('an agent who takes away the row where Shift began doesn’t make it choose others', async ({ page }) => {
  await open(page)
  const order = await ids(page)
  await row(page, order[1] ?? '').click({ modifiers: ['Meta'] })
  await others(page, order[1] ?? '', 'status', 2)
  // It is far below now, and the focus with it.
  await expect.poll(async () => (await ids(page)).indexOf(order[1] ?? '')).toBeGreaterThan(8)
  await press(page, 'Select none')
  await row(page, order[3] ?? '').click({ modifiers: ['Shift'] })
  await expect(bar(page)).toHaveAccessibleName('1 issue selected')
})

test('Enter opens the issue with the focus, also while others are chosen', async ({ page }) => {
  await open(page)
  await row(page, 'TST-14').focus()
  await page.keyboard.press('x')
  await page.keyboard.press('ArrowDown')
  await expect(row(page, 'TST-15')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect.poll(() => page.evaluate(() => window.gallery.opened)).toEqual(['TST-15'])
  await expect(bar(page)).toHaveAccessibleName('1 issue selected')
  await page.keyboard.press('x')
  await expect(bar(page)).toHaveAccessibleName('2 issues selected')
})

test('while the server is away a key says why, also with several chosen, and Esc closes only that', async ({ page }) => {
  await open(page, { off: '' })
  for (const id of ['TST-14', 'TST-9']) await row(page, id).click({ modifiers: ['Meta'] })
  for (const [key, name] of [['s', 'Status'], ['p', 'Priority'], ['l', 'Labels'], ['a', 'Owners']] as const) {
    await page.keyboard.press(key)
    const menu = page.getByRole('menu', { name: `${name} of 2 issues` })
    await expect(menu).toContainText('Unavailable while Nonlinear isn’t responding')
    await page.keyboard.press('Escape')
    await expect(menu).toHaveCount(0)
    await expect(bar(page)).toHaveAccessibleName('2 issues selected')
    await expect(row(page, 'TST-9')).toBeFocused()
  }
  expect(await sent(page)).toEqual([])
})

test('a board says how many issues are in a hidden column, and shows them on request', async ({ page }) => {
  await open(page, { layout: 'board' })
  await expect(page.getByText('on this board')).toHaveCount(0)
  await others(page, 'TST-19', 'status', 1)
  await others(page, 'TST-19', 'status_kind', 'triage')
  await expect(row(page, 'TST-19')).toHaveCount(0)
  const says = page.locator('.issue-board-hidden')
  await expect(says).toHaveText(/^1 issue isn’t on this board, because its column is hidden\. ?Show it$/)
  await enter(page, 'Show it')
  await expect(column(page, 'Triage').locator('[data-issue="TST-19"]')).toBeFocused()
  await expect(says).toHaveCount(0)
  await enter(page, 'Fold Triage')
  await expect(says).toContainText('1 issue isn’t')
  await expect(page.getByRole('button', { name: 'Show it' })).toBeFocused()
})

test('a long title is cut after two lines, or three on a card, and many labels are counted', async ({ page }) => {
  const title = 'Nobody can say in one line what this is about, so they went on and on. '.repeat(8).trim()
  await open(page)
  await page.evaluate((long) => {
    const rows = window.gallery.rows.map((one) => (one.id === 'TST-14' ? { ...one, title: long, labels: Array.from({ length: 39 }, (_, i) => i + 1) } : one))
    const labels = Array.from({ length: 39 }, (_, i) => ({ id: i + 1, team: null, group: null, pick_one: false, name: `Label ${String(i + 1)}`, color: 'done' }))
    window.gallery.give({ rows, known: { labels }, view: { show: ['number', 'priority', 'who', 'labels'] } })
  }, title)
  for (const [layout, lines] of [['list', 2], ['board', 3]] as const) {
    await give(page, { layout })
    const words = row(page, 'TST-14').locator('.title')
    // Of 560 letters, which are many more lines.
    const tall = await words.evaluate((one) => one.clientHeight / parseFloat(getComputedStyle(one).lineHeight))
    expect(Math.round(tall), layout).toBe(lines)
    // The whole of it for VoiceOver, and for whoever points at it.
    await expect(row(page, 'TST-14')).toHaveAccessibleName(new RegExp(`^TST-14, ${title.slice(0, 60)}.*${title.slice(-40).replace('.', '\\.')}`))
    await words.hover()
    await expect(words).toHaveAttribute('title', title)
    await expect(row(page, 'TST-14')).toContainText('Label 2')
    await expect(row(page, 'TST-14')).not.toContainText('Label 3')
    await expect(row(page, 'TST-14').getByText('+37')).toBeVisible()
    await row(page, 'TST-15').locator('.title').hover()
    await expect(row(page, 'TST-15').locator('.title')).not.toHaveAttribute('title')
  }
})

test('a filter narrows what shows, says so, and one press takes it off', async ({ page }) => {
  await open(page)
  await enter(page, 'Filter')
  await expect(page.getByRole('searchbox', { name: 'Filter by' })).toHaveAttribute('aria-activedescendant')
  await page.keyboard.press('ArrowRight')
  await page.getByRole('menuitemcheckbox', { name: 'Stuck' }).click()
  await page.getByRole('menuitemcheckbox', { name: 'Needs your review' }).click()
  // One Esc for each of them. The second one is lost if it comes before the first menu has
  // the focus again, and that is a picture after the other one is gone.
  await page.keyboard.press('Escape')
  await expect(page.getByRole('menuitemcheckbox')).toHaveCount(0)
  await expect(page.getByRole('searchbox', { name: 'Filter by' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.locator('.pop')).toHaveCount(0)
  await expect.poll(() => ids(page)).toEqual(['TST-21', 'TST-6'])
  const filters = page.getByRole('group', { name: 'Filters' })
  await expect(filters).toContainText('2 of 22 issues')
  await filters.getByRole('button', { name: 'Flag is Stuck or Needs your review' }).click()
  await page.getByRole('radio', { name: 'is not' }).click()
  await page.keyboard.press('Escape')
  await expect(filters).toContainText('20 of 22 issues')
  await filters.getByRole('button', { name: 'Show all' }).click()
  await expect(filters).toHaveCount(0)
})

test('the wait on rows and cards and its filter count on at midnight', { tag: '@clock' }, async ({ page }) => {
  const late = await page.evaluate(() => new Date(2026, 11, 26, 23, 58).getTime())
  await page.clock.install({ time: late })
  await open(page)
  await expect(row(page, 'TST-14')).toBeVisible()
  await page.evaluate(() => {
    const rows = window.gallery.rows.filter(({ id }) => id === 'TST-14' || id === 'TST-40')
    window.gallery.give({ rows: rows.map((one) => ({
      ...one, status_since: one.id === 'TST-14' ? Date.now() : new Date(2026, 11, 23, 12).getTime(),
    })) })
  })
  const issue = row(page, 'TST-14')
  const today = issue.getByRole('img', { name: 'In this status since today' })
  await expect(today).toHaveCount(0)
  await press(page, 'Display')
  await press(page, 'Time in status')
  await page.keyboard.press('Escape')
  await expect(today).toHaveText('Today')
  await expect(issue).toHaveAccessibleName(/, in this status since today$/)
  await expect(row(page, 'TST-40').getByRole('img', { name: 'In this status for 3 days' })).toBeVisible()
  await page.getByRole('radio', { name: 'Board' }).click()
  await expect(issue.locator('.issue-card-top')).toContainText('Today')
  await expect(issue).toHaveAccessibleName(/, in this status since today$/)
  await page.getByRole('radio', { name: 'List' }).click()
  await page.setViewportSize({ width: 400, height: 800 })
  await expect(issue.locator('.issue-row-who + .issue-waited')).toBeVisible()
  await press(page, 'Filter')
  await page.getByRole('menuitem', { name: 'In this status for more than … days' }).click()
  await page.getByRole('textbox', { name: 'Days', exact: true }).fill('0')
  await press(page, 'Apply filter')
  await expect.poll(() => ids(page)).toEqual(['TST-40'])
  await page.clock.fastForward('03:00')
  await expect(issue.getByRole('img', { name: 'In this status for 1 day' })).toBeVisible()
})

test('Display groups, sorts and says what each row shows', async ({ page }) => {
  await open(page)
  await press(page, 'Display')
  const display = page.getByRole('dialog', { name: 'Display' })
  await display.getByRole('button', { name: /Group by/ }).click()
  await page.getByRole('option', { name: 'Claimed by' }).click()
  await display.getByRole('button', { name: 'Labels', exact: true }).click()
  await display.getByRole('button', { name: 'Number', exact: true }).click()
  await page.keyboard.press('Escape')
  await expect(page.locator('.issue-group').nth(1)).toContainText('agent-a')
  await expect(row(page, 'TST-14')).toContainText('Database')
  await expect(row(page, 'TST-14')).not.toContainText('TST-14')
  await press(page, 'Display')
  await display.getByRole('button', { name: 'Reset display' }).click()
  await expect(page.locator('.issue-group').nth(1)).toContainText('In progress')
})

test('a list that closes just as its window gets the focus again gives it back to its button', async ({ page }) => {
  // React Aria puts the focus on a window half a second after it has opened, if nothing has it
  // then. That is so for a moment after a list in it has closed. Here it happens in that moment.
  await page.addInitScript(() => {
    const [later, late] = [window.setTimeout.bind(window), [] as (() => void)[]]
    window.setTimeout = ((run: () => void, wait?: number) => (wait === 500 ? late.push(run) : later(run, wait))) as typeof setTimeout
    new MutationObserver((changes) => {
      const isGone = changes.some(({ removedNodes }) => [...removedNodes].some((one) => one instanceof Element && one.querySelector('[role=listbox]')))
      if (isGone) for (const run of late.splice(0)) run()
      if (isGone) document.documentElement.dataset['late'] = document.activeElement?.role ?? 'none'
    }).observe(document, { childList: true, subtree: true })
  })
  await open(page)
  await press(page, 'Display')
  const display = page.getByRole('dialog', { name: 'Display' })
  const by = display.getByRole('button', { name: /Group by/ })
  for (const way of ['pointer', 'keys']) {
    if (way === 'pointer') {
      await by.click()
      await page.getByRole('option', { name: 'Claimed by' }).click()
      await expect(page.locator('html')).toHaveAttribute('data-late', 'dialog')
    } else {
      await page.keyboard.press('Enter')
      await expect(page.getByRole('option', { name: 'Claimed by' })).toBeFocused()
      await page.keyboard.press('Escape')
    }
    await expect(page.getByRole('listbox')).toHaveCount(0)
    await expect(by).toBeFocused()
  }
})

test('the arrow keys go over the board, and a folded column opens', async ({ page }) => {
  await open(page, { layout: 'board' })
  await row(page, 'TST-17').focus()
  await page.keyboard.press('ArrowRight')
  await expect.poll(() => focused(page)).toBe('TST-14')
  await page.keyboard.press('ArrowDown')
  await expect.poll(() => focused(page)).toBe('TST-15')
  await page.keyboard.press('ArrowLeft')
  await expect.poll(async () => ['TST-17', 'TST-23', 'TST-19'].includes((await focused(page)) ?? '')).toBe(true)
  await expect(page.getByRole('heading', { name: /^Done/ })).toHaveCount(0)
  await press(page, 'Done 8 issues')
  await expect(page.getByRole('heading', { name: /^Done/ })).toBeVisible()
  await expect(row(page, 'TST-40')).toBeVisible()
  await press(page, 'Fold Done')
  await expect(row(page, 'TST-40')).toHaveCount(0)
})

for (const layout of ['list', 'board']) {
  test(`the smallest window, ${layout}: nothing is cut off, and all can be pressed`, async ({ page }) => {
    await page.setViewportSize({ width: 726, height: 574 })
    await open(page, { layout, font: 'lexend' })
    await expect(row(page, 'TST-14')).toBeVisible()
    if (layout === 'board') await give(page, { show: ['number', 'who', 'priority', 'in_status'] })
    await row(page, 'TST-14').click({ modifiers: ['Meta'] })
    const wrong = await page.evaluate(() => {
      const found: string[] = []
      for (const one of document.querySelectorAll('main *')) {
        if (one.closest('.unseen, svg, [aria-hidden=true]') || one.clientWidth <= 1) continue
        const { overflowX } = getComputedStyle(one)
        if (one.scrollWidth - one.clientWidth > 1 && overflowX !== 'auto') found.push(`too wide: ${one.outerHTML.slice(0, 140)}`)
      }
      for (const one of document.querySelectorAll('main button')) {
        if (!one.checkVisibility()) continue
        const { x, y, width, height } = one.getBoundingClientRect()
        // Only what is in sight, and not cut in two by the end of its list.
        const list = one.closest('.issue-list, .issue-cards')?.getBoundingClientRect()
        if (list && (y - 4 < list.top || y + height + 4 > list.bottom)) continue
        const middle = document.elementFromPoint(x + width / 2, y + height / 2)
        if (!middle || !one.contains(middle)) continue
        const hits = [[-11.5, 0], [11.5, 0], [0, -11.5], [0, 11.5]].every(([dx = 0, dy = 0]) => {
          const hit = document.elementFromPoint(x + width / 2 + dx, y + height / 2 + dy)
          return hit && one.contains(hit)
        })
        if (!hits) found.push(`too small: ${one.outerHTML.slice(0, 140)}`)
      }
      return found
    })
    expect(wrong).toEqual([])
  })
}

test('the only match is in a hidden column, both when filtering and when searching', async ({ page }) => {
  await open(page, { layout: 'board' })
  await others(page, 'TST-19', 'status', 1)
  await give(page, { filter: [{ by: 'status', is: true, any: [1] }] })
  const show = page.getByRole('button', { name: 'Show it' })
  await expect(page.getByRole('group', { name: 'Filters' })).toContainText('1 of 22 issues')
  await expect(show).toBeVisible()
  await expect(page.getByText('No issue fits these filters')).toHaveCount(0)
  await press(page, 'Search in this view')
  await searchFor(page).fill('TST-19')
  await expect(says(page, 'Matches for “TST-19” in 1 of 1 issue.')).toBeVisible()
  await enter(page, 'Show it')
  await expect(row(page, 'TST-19')).toBeFocused()
})

test('an infinite row count leaves the usual issues', async ({ page }) => {
  await open(page, { rows: 'Infinity' })
  await expect(row(page, 'TST-14')).toBeVisible()
  expect(await page.evaluate(() => window.gallery.rows.length)).toBe(22)
})

test('in the least room, one column opens by default: the first todo, else the first with cards, also when grouped by priority', async ({ page }) => {
  await page.setViewportSize({ width: 400, height: 800 })
  await open(page, { layout: 'board' })
  await expect(page.locator('.issue-board')).toHaveAttribute('data-least')
  const columns = page.locator('.issue-column')
  await expect(columns).toHaveCount(1)
  await expect(columns).toContainText('To do')

  // Keep the whole fixture for the reset. Playwright only needs to infer the team fields here.
  const fixture: Pick<Known, 'teams'> = usuallyKnown
  // A second team with another todo status name still leaves only the first todo column open.
  await page.evaluate((base) => {
    const first = base.teams[0]
    if (!first) return
    const second = { ...first, id: 2, prefix: 'OTH', name: 'OTH', statuses: [{ id: 24, name: 'Next', kind: 'todo', hidden: false }] }
    window.gallery.give({ known: { teams: [...base.teams, second] } })
  }, fixture)
  await expect(page.locator('.issue-strip').filter({ hasText: 'Next' })).toBeVisible()
  await expect(columns).toHaveCount(1)
  await expect(columns).toContainText('To do')

  // Without a todo column, the first column that has cards opens instead of folding everything.
  await page.evaluate((base) => {
    const teams = base.teams.map((team) => ({
      ...team,
      statuses: team.statuses.map((status) => (status.kind === 'todo' ? { ...status, hidden: true } : status)),
    }))
    const rows = window.gallery.rows.filter(({ status_kind }) => status_kind !== 'progress')
    window.gallery.give({ known: { teams }, rows })
  }, fixture)
  await expect(columns).toHaveCount(1)
  await expect(columns).toContainText('In review')

  // Grouping by another field follows the same rule, and opening another column by hand counts more.
  await page.evaluate((base) => {
    window.gallery.give({ known: base, view: { groupBy: 'priority' } })
  }, fixture)
  await expect(columns).toHaveCount(1)
  await expect(columns).toContainText('Urgent')
  await page.locator('.issue-strip').filter({ hasText: 'High' }).focus()
  await page.keyboard.press('Enter')
  await expect(columns).toHaveCount(2)
  await expect(page.getByRole('button', { name: 'Fold High' })).toBeVisible()
})
