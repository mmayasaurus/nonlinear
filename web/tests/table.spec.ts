import { expect, test, type Locator, type Page } from '@playwright/test'
import type { TableChoice } from '../src/screens/table/order.ts'
import type { OwnField, OwnValues } from '../src/screens/table/own.ts'
import type { View } from '../src/screens/issues/view.ts'
import type { Edit } from '../src/wire/Edit.ts'
import type { IssueRow } from '../src/wire/IssueRow.ts'
import { expectNoBarriers, isCI, MOST, openGallery, openStill, palettes, until } from './gallery.ts'
import { selectAll } from './keys.ts'
import { expectBigEnough } from './well-made.ts'

/** What the gallery page of the table keeps for the tests, see `src/gallery/table.tsx`. */
interface ForTests {
  sent: Edit[][]
  opened: string[]
  drafts: readonly string[]
  rows: readonly (IssueRow & { fields: OwnValues })[]
  table: TableChoice
  view: View
  give: (given: { rows?: readonly IssueRow[]; view?: Partial<View>; table?: TableChoice; fields?: readonly OwnField[]; off?: string | null; isTable?: boolean }) => void
}
type Given = Parameters<ForTests['give']>[0]
type Page_ = typeof globalThis & { table: ForTests }

const open = (page: Page, more: Record<string, string> = {}) => openGallery(page, { only: 'table', ...more })
/** With a clock that stands still, for what may not happen until somebody has paused. */
const still = (page: Page, more: Record<string, string> = {}) => openStill(page, { only: 'table', ...more })
const row = (page: Page, id: string) => page.locator(`[data-issue="${id}"]`)
const cell = (page: Page, id: string, column: string) => row(page, id).locator(`[data-column="${column}"]`)
const heading = (page: Page, name: string) => page.getByRole('columnheader', { name: new RegExp(`^${name}`) })
const field = (page: Page, name: string) => page.getByRole('textbox', { name })
const menu = (page: Page) => page.getByRole('menu')
const give = (page: Page, given: Given) =>
  page.evaluate((now) => {
    ;(window as unknown as Page_).table.give(now)
  }, given)
/** An agent does something meanwhile. */
const others = (page: Page, issue: string, changes: Record<string, unknown>) =>
  page.evaluate((detail) => {
    window.dispatchEvent(new CustomEvent('gallery-edit', { detail }))
  }, [{ what: { issue }, changes: Object.entries(changes).map(([name, to]) => ({ field: name, from: null, to })) }])
const takesAway = (page: Page, id: string) =>
  page.evaluate((gone) => {
    const { table } = window as unknown as Page_
    table.give({ rows: table.rows.filter((one) => one.id !== gone) })
  }, id)
/** What the table has sent, one entry for each time, as "TST-14 priority 1". */
const sent = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as Page_).table.sent.map((edits) =>
      edits.flatMap(({ what, changes }) => changes.map(({ field: name, to }) => `${'issue' in what ? what.issue : '?'} ${name} ${JSON.stringify(to)}`)),
    ),
  )
const kept = (page: Page) => page.evaluate(() => (window as unknown as Page_).table.table)
/** Where the keyboard is: "TST-14 due", "TST-14" on the row as a whole, or `null`. */
const at = (page: Page) =>
  page.evaluate(() => {
    const has = document.activeElement
    const id = has?.closest('[data-issue]')?.getAttribute('data-issue')
    const column = has?.closest('[data-column]')?.getAttribute('data-column')
    return id == null ? null : column == null ? id : `${id} ${column}`
  })
const isAt = (page: Page, where: string) => expect.poll(() => at(page)).toBe(where)
const ids = (page: Page) => page.locator('[data-issue]').evaluateAll((all) => all.map((one) => one.getAttribute('data-issue')))
/** Somebody goes to a cell and looks at it for longer than a pause. */
const goTo = async (page: Page, id: string, column: string) => {
  const its = cell(page, id, column)
  // A column that is out of sight isn't drawn.
  for (let i = 0; i < 12 && (await its.count()) === 0; i++) {
    await page.locator('.table').evaluate((box, step) => {
      box.scrollLeft = step * 300
    }, i)
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
  }
  await its.evaluate((one: HTMLElement) => {
    one.focus()
  })
  await isAt(page, `${id} ${column}`)
}
const status = (page: Page) => page.locator('.table-foot ~ [role=status]')
const top = async (one: Locator) => (await one.boundingBox())?.y ?? NaN

// As big as the window leaves it, so that all of the made-up issues are in sight.
test.use({ viewport: { width: 1202, height: 860 } })

for (const { theme, mode } of palettes) {
  test(`${theme}, ${mode}: the table and what opens in it can be read`, async ({ page }) => {
    test.slow()
    const said = await open(page, { theme, mode })
    await expect(row(page, 'TST-21')).toBeVisible()
    await expectNoBarriers(page)
    await cell(page, 'TST-15', 'own 1').click()
    await expect(menu(page)).toBeVisible()
    await expectNoBarriers(page, '.pop')
    await page.keyboard.press('Escape')
    // A row that is chosen has another ground. One of these two is late.
    for (const id of ['TST-14', 'TST-21']) {
      await row(page, id).getByRole('checkbox', { name: 'Select' }).click({ force: true })
      await expect(row(page, id)).toHaveAttribute('aria-selected', 'true')
    }
    await expect(cell(page, 'TST-21', 'due')).toContainText('overdue')
    await expectNoBarriers(page)
    await showDisplay(page)
    await expectNoBarriers(page, '.pop')
    expect(said).toEqual([])
  })
}

test('in the smallest window, with the widest font, all can be read and pressed', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 640 })
  const said = await open(page, { font: 'lexend' })
  await expect(row(page, 'TST-21')).toBeVisible()
  await expectNoBarriers(page)
  expect(await expectBigEnough(page, '.issues')).toBeGreaterThan(10)
  // What has no room ends with "…". The whole name of a heading is in its small label.
  await expect(heading(page, 'How much it helps').locator('.table-name')).toHaveAttribute('title', 'How much it helps')
  expect(said).toEqual([])
})

test('it says itself to VoiceOver: headings, groups with their sums, and each value', async ({ page }) => {
  await open(page)
  await expect(page.getByRole('grid', { name: 'Issues of Claims and status' })).toBeVisible()
  await expect(heading(page, 'Due')).toHaveAttribute('aria-sort', 'ascending')
  await expect(row(page, 'TST-21')).toMatchAriaSnapshot(`
    - row "Bring issues over from another tracker":
      - gridcell "Select Bring issues over from another tracker":
        - checkbox "Select Bring issues over from another tracker"
      - gridcell "TST-21"
      - rowheader "Bring issues over from another tracker"
      - gridcell "Stuck , In progress"
      - gridcell "agent-c"
      - gridcell /, overdue$/:
        - time
        - text: ", overdue"
      - gridcell "A lot"
      - gridcell "12"
      - gridcell "Show me first, TST-21":
        - checkbox "Show me first, TST-21" [checked]
      - gridcell
  `)
  await expect(page.getByRole('row', { name: /In progress/ }).first()).toContainText('27 hours saved')
  await expect(page.getByRole('button', { name: 'Fold In progress' })).toHaveAttribute('aria-expanded', 'true')
})

test('a person who listens hears the words of the footer hint, and only the keycaps are hidden', async ({ page }) => {
  await open(page)
  await goTo(page, 'TST-14', 'own 2')
  await page.keyboard.press('Enter')
  await expect(field(page, 'Hours saved of TST-14')).toBeVisible()
  const foot = page.locator('.table-foot')
  await expect(foot).toMatchAriaSnapshot(`
    - paragraph: Enter saves and goes down Tab saves and goes right Escape leaves it as it was 15 issues
  `)
  await expect(foot.locator('.keys')).toHaveCount(3)
  for (const key of await foot.locator('.keys').all()) await expect(key).toHaveAttribute('aria-hidden', 'true')
})

test('5,000 issues and 25 columns open within a second, and only what is in sight is drawn', async ({ page }) => {
  await open(page, { rows: '5000', all: '' })
  const drawn = page.getByRole('row')
  await expect(page.locator('[data-issue]').first()).toBeVisible()
  await expect(page.getByRole('grid')).toHaveAttribute('aria-colcount', '27')
  const took = await page.evaluate(async () => {
    const { table } = window as unknown as Page_
    const picture = () => new Promise((done) => requestAnimationFrame(() => setTimeout(done)))
    const times: number[] = []
    // Something else on a busy computer can come in between once.
    for (let i = 0; i < 3; i++) {
      table.give({ isTable: false })
      await picture()
      while (document.querySelector('.table')) await picture()
      const began = performance.now()
      table.give({ isTable: true })
      while (!document.querySelector('.table [data-issue]')) await picture()
      times.push(Math.round(performance.now() - began))
    }
    return times
  })
  test.info().annotations.push({ type: 'milliseconds to open', description: JSON.stringify(took) })
  expect(Math.min(...took)).toBeLessThan(isCI ? 3000 : 1000)
  expect(await drawn.count()).toBeLessThanOrEqual(80)
})

test('5,000 issues scroll smoothly both ways, with never more than 80 rows in the page', async ({ page }) => {
  test.slow()
  /** So many pixels with each frame. `slow`: 95 frames of 100 took no longer, in milliseconds. */
  const roll = (what: string, down: number, aside: number) => page.evaluate(async ([its, y, x]) => {
    const box = document.querySelector(its)
    if (!box) throw new Error(`There is no ${its}.`)
    const frame = () => new Promise(requestAnimationFrame)
    const gaps: number[] = []
    let most = 0
    box.scrollTop = 0
    for (let i = 0; i < 5; i++) await frame()
    let last = performance.now()
    for (let i = 0; i < 90; i++) {
      box.scrollTop += y
      box.scrollLeft += i < 45 ? x : -x
      await frame()
      const now = performance.now()
      gaps.push(now - last)
      last = now
      most = Math.max(most, box.querySelectorAll('[role=row]').length)
    }
    gaps.sort((a, b) => a - b)
    return { slow: Math.round(gaps[85] ?? 0), slowest: Math.round(gaps.at(-1) ?? 0), most }
  }, [what, down, aside] as const)
  /** Five rows with each frame, and then a column in three or four: as fast as a hand does it. */
  const rollTable = async () => [await roll('.table', 190, 0), await roll('.table', 0, 30)] as const
  // GitHub's Linux computers draw a table of any length more slowly than that. There it may only
  // not be slower than one with 600 issues, which is long enough to be rolled in the same way.
  let few = 0
  if (process.platform !== 'darwin') {
    await open(page, { rows: '600', all: '' })
    few = Math.max(...(await rollTable()).map(({ slow }) => slow))
  }
  await open(page, { rows: '5000', all: '' })
  const all: Record<string, Awaited<ReturnType<typeof roll>>>[] = []
  /** No frame of the table takes longer than 32 milliseconds. Others use this computer too, and
      then every page is slower. So the finished list, rolled right before, says what is usual
      now. A table that is slow itself is slower than that each time. */
  const isSmooth = async () => {
    await give(page, { isTable: false })
    await expect(page.locator('.issue-list [data-issue]').first()).toBeVisible()
    const list = await roll('.issue-list', 190, 0)
    await give(page, { isTable: true })
    await expect(page.locator('.table [data-issue]').first()).toBeVisible()
    const [down, aside] = await rollTable()
    all.push({ list, down, aside })
    expect(Math.max(down.most, aside.most)).toBeLessThanOrEqual(80)
    // One long stop can be somebody else's. The table's own comes back each time.
    const doesStop = Math.max(down.slowest, aside.slowest) >= MOST
    return !doesStop && Math.max(down.slow, aside.slow) <= Math.max(32, list.slow * 1.5, few * 1.5)
  }
  let was = false
  for (let i = 0; i < 6 && !was; i++) was = await isSmooth()
  test.info().annotations.push({ type: 'milliseconds for a frame', description: JSON.stringify(all) })
  expect(was, JSON.stringify({ few, all })).toBe(true)
})

test('which issue it is stays in place while the others scroll', async ({ page }) => {
  await open(page, { all: '' })
  const before = await Promise.all(['tick', 'id', 'title'].map((column) => cell(page, 'TST-14', column).boundingBox()))
  await page.locator('.table').evaluate((one) => {
    one.scrollLeft = 1500
  })
  await expect(cell(page, 'TST-14', 'status')).toHaveCount(0)
  const after = await Promise.all(['tick', 'id', 'title'].map((column) => cell(page, 'TST-14', column).boundingBox()))
  expect(after).toEqual(before)
  // What passes behind them doesn't show through, also in a row that is chosen.
  await expect.poll(() => cell(page, 'TST-14', 'title').evaluate((one) => getComputedStyle(one).backgroundColor)).toMatch(/^rgb\(/)
  // The name of a group and its sums stay in sight as well.
  await expect(page.getByText('In progress', { exact: true }).first()).toBeInViewport()
  await expect(page.getByText(/27 hours saved/)).toBeInViewport()
})

// ---------- Changing a cell ----------

/** Every column that can be changed, what is done there with the keys, and what is sent. */
const changes: { column: string; keys: string[]; sends: string | RegExp }[] = [
  { column: 'title', keys: [' now'], sends: 'TST-14 title "Two agents can’t claim the same issue now"' },
  { column: 'priority', keys: ['ArrowDown'], sends: 'TST-14 priority 2' },
  { column: 'due', keys: ['Tomorrow'], sends: /^TST-14 due_on "\d{4}-\d\d-\d\d"$/ },
  { column: 'labels', keys: ['ArrowDown'], sends: 'TST-14 labels {"add":[2],"remove":[1]}' },
  { column: 'project', keys: ['ArrowDown'], sends: 'TST-14 project 2' },
  { column: 'owners', keys: ['ArrowDown', 'ArrowDown'], sends: 'TST-14 owners {"add":["agent-b"],"remove":[]}' },
  { column: 'type', keys: ['ArrowDown'], sends: 'TST-14 type "docs"' },
  { column: 'area', keys: ['ArrowDown'], sends: 'TST-14 area "web"' },
  { column: 'own 1', keys: ['ArrowDown'], sends: 'TST-14 own {"1":11}' },
  { column: 'own 2', keys: ['7.5'], sends: 'TST-14 own {"2":7.5}' },
  { column: 'own 4', keys: ['A note'], sends: 'TST-14 own {"4":"A note"}' },
  { column: 'own 5', keys: ['Tomorrow'], sends: /^TST-14 own \{"5":"\d{4}-\d\d-\d\d"\}$/ },
  { column: 'own 6', keys: ['example.com'], sends: 'TST-14 own {"6":"https://example.com"}' },
  { column: 'own 7', keys: ['ArrowDown'], sends: 'TST-14 own {"7":{"add":[71],"remove":[]}}' },
]
const does = async (page: Page, keys: readonly string[]) => {
  for (const key of keys) {
    if (key.startsWith('Arrow')) await page.keyboard.press(key)
    else await page.keyboard.insertText(key)
  }
}
const isOpen = (page: Page, column: string) => expect(cell(page, 'TST-14', column).locator('[data-open]')).toBeVisible()

for (const { column, keys, sends } of changes) {
  test(`${column}: Enter opens it, Enter saves and goes down, Tab saves and goes right, Esc gives up`, async ({ page }) => {
    await open(page, { all: '' })
    const beside = await page.evaluate((its) => {
      const { table } = window as unknown as Page_
      const all = ['id', 'title', ...(table.table.columns ?? [])]
      return all[all.indexOf(its) + 1] ?? null
    }, column)
    const rows = await page.evaluate(() => JSON.stringify((window as unknown as Page_).table.rows))
    const change = async (ends: string) => {
      await goTo(page, 'TST-14', column)
      await page.keyboard.press('Enter')
      await isOpen(page, column)
      // What opened has the keys now.
      await expect.poll(() => page.evaluate(() => document.activeElement?.matches('input, [role^=menuitem], [role=menu]') ?? false)).toBe(true)
      await does(page, keys)
      await page.keyboard.press(ends)
    }
    await change('Escape')
    await isAt(page, `TST-14 ${column}`)
    await expect(page.locator('[data-open].table-inside')).toHaveCount(0)
    expect(await sent(page)).toEqual([])

    await change('Enter')
    await isAt(page, `TST-15 ${column}`)
    const [first] = await sent(page)
    expect(first).toHaveLength(1)
    if (typeof sends === 'string') expect(first?.[0]).toBe(sends)
    else expect(first?.[0]).toMatch(sends)

    await page.getByRole('button', { name: 'Undo it' }).first().click()
    await expect.poll(() => page.evaluate(() => JSON.stringify((window as unknown as Page_).table.rows))).toBe(rows)
    await change('Tab')
    await isAt(page, beside === null ? 'TST-15 id' : `TST-14 ${beside}`)
    expect(await sent(page)).toHaveLength(2)
    expect((await sent(page))[1]).toEqual(first)
  })
}

test('Undo puts back only what was changed and keeps what an agent changed meanwhile', async ({ page }) => {
  await open(page)
  await typeHours(page, 'TST-14', '99')
  await expect(cell(page, 'TST-14', 'own 2')).toHaveText('99')
  await others(page, 'TST-14', { title: 'Changed by an agent', own: { 1: 11 } })
  await others(page, 'TST-15', { own: { 2: 44 } })
  await expect(cell(page, 'TST-14', 'title')).toHaveText('Changed by an agent')
  await expect(cell(page, 'TST-15', 'own 2')).toHaveText('44')
  await page.getByRole('button', { name: 'Undo it' }).first().click()
  await expect(cell(page, 'TST-14', 'own 2')).toHaveText('6')
  await expect(cell(page, 'TST-14', 'title')).toHaveText('Changed by an agent')
  await expect(cell(page, 'TST-14', 'own 1')).toHaveText('Some')
  await expect(cell(page, 'TST-15', 'own 2')).toHaveText('44')
})

test('a status that would end a claim is asked about first, and nothing goes on until then', async ({ page }) => {
  await open(page)
  await goTo(page, 'TST-14', 'status')
  await page.keyboard.press('Enter')
  await expect(menu(page)).toBeVisible()
  // There are so many that they have a line to search with, and it has the keys.
  await page.keyboard.insertText('To do')
  await expect(menu(page).getByRole('menuitemradio')).toHaveCount(1)
  await page.keyboard.press('Enter')
  const question = page.getByRole('dialog', { name: /agent-a has this/ })
  await expect(question).toBeVisible()
  expect(await sent(page)).toEqual([])
  await question.getByRole('button', { name: /^Move it/ }).click()
  expect(await sent(page)).toEqual([['TST-14 status 3']])
  await isAt(page, 'TST-14 status')
})

test('the number beside a choice takes it', async ({ page }) => {
  await open(page)
  await cell(page, 'TST-15', 'own 1').click()
  await expect(menu(page)).toBeVisible()
  await expect(cell(page, 'TST-15', 'own 1')).toHaveText('Pick one')
  await page.keyboard.press('3')
  await expect(cell(page, 'TST-15', 'own 1')).toHaveText('A little')
  expect(await sent(page)).toEqual([['TST-15 own {"1":12}']])
  await isAt(page, 'TST-15 own 1')
})

test('a choice of one’s own can be taken out again', async ({ page }) => {
  await open(page)
  await cell(page, 'TST-14', 'own 1').click()
  await menu(page).getByRole('menuitemradio', { name: 'None' }).click()
  await expect(cell(page, 'TST-14', 'own 1')).toHaveText('')
  expect(await sent(page)).toEqual([['TST-14 own {"1":null}']])
})

test('None is offered for several as long as at least one has a choice to clear', async ({ page }) => {
  await open(page)
  // TST-14 has "A lot" and TST-15 has none.
  await choose(page, 'TST-14', 'TST-15')
  await cell(page, 'TST-14', 'own 1').click()
  await expect(menu(page).getByRole('menuitemradio', { name: 'None' })).toBeVisible()
  await menu(page).getByRole('menuitemradio', { name: 'None' }).click()
  await expect(asked(page, 2)).toContainText('1 of them has it already, so 1 changes.')
  await asked(page, 2).getByRole('button', { name: 'Change all 2' }).click()
  expect(await sent(page)).toEqual([['TST-14 own {"1":null}']])
  // Now both are empty, so None is not offered.
  await cell(page, 'TST-14', 'own 1').click()
  await expect(menu(page)).toBeVisible()
  await expect(menu(page).getByRole('menuitemradio', { name: 'None' })).toHaveCount(0)
})

test('type and area choices come from all issues of the place, even while filtered', async ({ page }) => {
  await open(page, { all: '' })
  // Only TST-14 has priority 1 (type "bug", area "core"). "docs" is on TST-9 and "web" is on TST-12.
  await give(page, { view: { filter: [{ by: 'priority', is: true, any: [1] }] } })
  await expect.poll(() => ids(page)).toEqual(['TST-14'])
  // Right after the list has changed the keys rest.
  await page.waitForTimeout(500)
  await goTo(page, 'TST-14', 'type')
  await page.keyboard.press('Enter')
  await expect(menu(page).getByRole('menuitemradio', { name: 'docs' })).toBeVisible()
  await page.keyboard.press('Escape')
  await goTo(page, 'TST-14', 'area')
  await page.keyboard.press('Enter')
  await expect(menu(page).getByRole('menuitemradio', { name: 'web' })).toBeVisible()
  await menu(page).getByRole('menuitemradio', { name: 'web' }).click()
  expect(await sent(page)).toEqual([['TST-14 area "web"']])
})

test('a multi-choice menu that closes because its row scrolled away saves nothing', async ({ page }) => {
  await open(page, { rows: '400', all: '' })
  const id = (await asSeen(page))[1] ?? ''
  await goTo(page, id, 'own 7')
  await page.keyboard.press('Enter')
  await expect(menu(page)).toBeVisible()
  const mac = menu(page).getByRole('menuitemcheckbox', { name: 'Mac' })
  const was = await mac.isChecked()
  await mac.click()
  await expect(mac).toBeChecked({ checked: !was })
  await page.locator('.table').evaluate((one) => {
    one.scrollTop = 4000
  })
  await expect(menu(page)).toHaveCount(0)
  expect(await sent(page)).toEqual([])
})

test('a box is ticked with a press, with Space and with Enter', async ({ page }) => {
  await open(page)
  const box = page.getByRole('checkbox', { name: 'Show me first, TST-14' })
  await box.click({ force: true })
  await expect(box).toBeChecked()
  await box.focus()
  await page.keyboard.press('Space')
  await expect(box).not.toBeChecked()
  await page.keyboard.press('Enter')
  await expect(box).toBeChecked()
  expect((await sent(page)).flat()).toEqual(['TST-14 own {"3":true}', 'TST-14 own {"3":false}', 'TST-14 own {"3":true}'])
  expect(await page.evaluate(() => (window as unknown as Page_).table.opened)).toEqual([])
})

test('Tab from a number gives Space to the box in the next cell', async ({ page }) => {
  await open(page)
  await cell(page, 'TST-14', 'own 2').click()
  await expect(field(page, 'Hours saved of TST-14')).toBeFocused()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Space')
  await expect(page.getByRole('checkbox', { name: 'Show me first, TST-14' })).toBeChecked()
  expect(await sent(page)).toEqual([['TST-14 own {"3":true}']])
})

test('in the last row Enter stays, and Tab goes from the last column to the next row and stays in the last cell', async ({ page }) => {
  await open(page)
  await goTo(page, 'TST-19', 'own 2')
  await page.keyboard.press('Enter')
  await field(page, 'Hours saved of TST-19').fill('5')
  await page.keyboard.press('Enter')
  await isAt(page, 'TST-19 own 2')
  // Hours are the last column now.
  await give(page, { table: { columns: ['own 2'], hidden: ['own 1', 'own 3'] } })
  await goTo(page, 'TST-13', 'own 2')
  await page.keyboard.press('Enter')
  await field(page, 'Hours saved of TST-13').fill('6')
  await page.keyboard.press('Tab')
  await isAt(page, 'TST-19 id')
  await goTo(page, 'TST-19', 'title')
  await page.keyboard.press('Enter')
  await field(page, 'Issue of TST-19').press('Shift+Tab')
  await isAt(page, 'TST-19 id')
  await goTo(page, 'TST-19', 'own 2')
  await page.keyboard.press('Enter')
  await field(page, 'Hours saved of TST-19').fill('8')
  await page.keyboard.press('Tab')
  await isAt(page, 'TST-19 own 2')
  expect((await sent(page)).flat()).toEqual(['TST-19 own {"2":5}', 'TST-13 own {"2":6}', 'TST-19 own {"2":8}'])
})

test('Enter goes down over the head of a group', async ({ page }) => {
  await open(page)
  await goTo(page, 'TST-33', 'own 2')
  await page.keyboard.press('Enter')
  await field(page, 'Hours saved of TST-33').fill('1')
  await page.keyboard.press('Enter')
  await isAt(page, 'TST-12 own 2')
})

test('the arrows stay in their column, also over the head of a group', async ({ page }) => {
  await open(page)
  await goTo(page, 'TST-33', 'own 2')
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('button', { name: 'Fold In review' })).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await isAt(page, 'TST-12 own 2')
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('ArrowUp')
  await isAt(page, 'TST-33 own 2')
})

test('right after something was typed the arrows lead from cell to cell again', async ({ page }) => {
  await open(page)
  await typeHours(page, 'TST-14', '7')
  await isAt(page, 'TST-15 own 2')
  await page.keyboard.press('ArrowDown')
  await isAt(page, 'TST-34 own 2')
  await page.keyboard.press('ArrowLeft')
  await isAt(page, 'TST-34 own 1')
})

test('the arrow up from the first group leads to the heading of the same column, and down again', async ({ page }) => {
  await open(page)
  await goTo(page, 'TST-21', 'own 2')
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('ArrowUp')
  await expect(heading(page, 'Hours saved').locator('.table-name')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(heading(page, 'Hours saved')).toHaveAttribute('aria-sort', 'ascending')
  const first = (await ids(page))[0] ?? ''
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await isAt(page, `${first} own 2`)
})

for (const { how, key, size, all } of [
  { how: 'with the arrows, all 25 columns', key: 'ArrowLeft', size: { width: 1202, height: 860 }, all: true },
  { how: 'with Shift and Tab out of open cells', key: 'Shift+Tab', size: { width: 1202, height: 860 }, all: true },
  { how: 'with the arrows in a small window', key: 'ArrowLeft', size: { width: 726, height: 575 }, all: false },
]) {
  test(`going left ${how}: the cell in use is never behind those that stay`, async ({ page }) => {
    await page.setViewportSize(size)
    await open(page, all ? { all: '' } : {})
    if (!all) await give(page, { table: { columns: ['status', 'who', 'due', 'priority', 'own 1', 'own 2'], hidden: ['own 3'] } })
    if (!all) await expect.poll(() => headings(page)).toEqual(['Issue', 'Status', 'Who has it', 'Due', 'Priority', 'How much it helps', 'Hours saved'])
    await expect.poll(async () => (await kept(page)).columns?.length ?? 0).toBeGreaterThan(5)
    const columns = (await kept(page)).columns ?? []
    await goTo(page, 'TST-14', columns.at(-1) ?? '')
    const covered: string[] = []
    for (const column of [...columns].reverse().slice(1)) {
      if (key === 'Shift+Tab') {
        // In a day Tab leads to its month, a box is never open, and some can't be changed.
        const has = (await at(page))?.slice('TST-14 '.length) ?? ''
        const opens = !['due', 'who', 'own 3', 'own 5', 'updated', 'created', 'comments', 'files', 'done_means', 'parent'].includes(has)
        if (opens) {
          await page.keyboard.press('Enter')
          await isOpen(page, has)
        }
        await page.keyboard.press(opens ? key : 'ArrowLeft')
      } else await page.keyboard.press(key)
      await isAt(page, `TST-14 ${column}`)
      // All that lies on top of the cell from its left to its right edge is the cell itself.
      const isSeen = () => cell(page, 'TST-14', column).evaluate((one) => {
        const { left, right, top: y, height } = one.getBoundingClientRect()
        return [left + 3, (left + right) / 2, right - 3].every((x) => one.contains(document.elementFromPoint(x, y + height / 2)))
      })
      if (!(await expect.poll(isSeen, { timeout: 2000 }).toBe(true).then(() => true, () => false))) covered.push(column)
    }
    expect(covered).toEqual([])
  })
}

test('the arrows, Home and select-all are the field’s while somebody types, and a press beside it saves', async ({ page }) => {
  await open(page)
  await goTo(page, 'TST-14', 'title')
  await page.keyboard.press('Enter')
  const its = field(page, 'Issue of TST-14')
  await expect(its).toBeFocused()
  for (const key of ['ArrowLeft', 'ArrowUp', 'ArrowDown', 'Home', selectAll]) await page.keyboard.press(key)
  await expect(its).toBeFocused()
  await page.keyboard.insertText('Another title')
  await expect(page.getByRole('toolbar')).toHaveCount(0)
  await page.locator('.table-foot').click()
  await expect(cell(page, 'TST-14', 'title')).toHaveText('Another title')
  expect(await sent(page)).toEqual([['TST-14 title "Another title"']])
})

for (const slow of [false, true]) {
  test(`pressing another cell while typing saves the first, opens the second, and says nothing wasn’t saved${slow ? ' (slow)' : ''}`, async ({ page }) => {
    await open(page, slow ? { slow: '' } : {})
    await cell(page, 'TST-14', 'own 2').click()
    await field(page, 'Hours saved of TST-14').fill('19')
    await cell(page, 'TST-15', 'own 1').click()
    await pictures(page)
    await expect(menu(page)).toBeVisible()
    expect(await sent(page)).toEqual([['TST-14 own {"2":19}']])
    await expect(page.getByText(/wasn’t saved/)).toHaveCount(0)
    await page.keyboard.press('Escape')

    await cell(page, 'TST-15', 'own 2').click()
    await field(page, 'Hours saved of TST-15').fill('22')
    await cell(page, 'TST-34', 'own 2').click()
    await pictures(page)
    const next = field(page, 'Hours saved of TST-34')
    await expect(next).toBeVisible()
    await expect(next).toBeFocused()
    expect(await sent(page)).toEqual([['TST-14 own {"2":19}'], ['TST-15 own {"2":22}']])
    if (slow) expect(await drafts(page)).toEqual(['TST-14 own 2: 19', 'TST-15 own 2: 22'])
    await expect(page.getByText(/wasn’t saved/)).toHaveCount(0)
  })
}

test('what can’t be kept says why, and the field stays open with the words in it', async ({ page }) => {
  await open(page)
  await cell(page, 'TST-14', 'own 2').click()
  const its = field(page, 'Hours saved of TST-14')
  await its.fill('many')
  await page.keyboard.press('Enter')
  await expect(page.getByText('Write a number, such as 12 or 3.5.')).toBeVisible()
  await expect(its).toHaveValue('many')
  await expect(its).toBeFocused()
  expect(await sent(page)).toEqual([])
  await page.keyboard.press('Escape')
  await expect(cell(page, 'TST-14', 'own 2')).toHaveText('6')

  await goTo(page, 'TST-14', 'title')
  await page.keyboard.press('Enter')
  await field(page, 'Issue of TST-14').fill('')
  await page.keyboard.press('Enter')
  await expect(page.getByText('A title needs at least one word.')).toBeVisible()
  expect(await sent(page)).toEqual([])
})

const drafts = (page: Page) => page.evaluate(() => (window as unknown as Page_).table.drafts)

test('leaving an empty title restores the old title without a draft', async ({ page }) => {
  await open(page)
  const title = cell(page, 'TST-14', 'title')
  const before = await title.innerText()
  await goTo(page, 'TST-14', 'title')
  await page.keyboard.press('Enter')
  const writing = field(page, 'Issue of TST-14')
  await writing.fill('   ')
  await page.locator('.table-foot').click()
  await expect(writing).toHaveCount(0)
  await expect(page.getByText('The title of TST-14 is unchanged.')).toBeVisible()
  expect(await drafts(page)).toEqual([])
  await goTo(page, 'TST-14', 'title')
  await page.keyboard.press('Enter')
  await expect(writing).toHaveValue(before)
  expect(await sent(page)).toEqual([])
})

test('switching to List while typing leaves one draft and one notice without sending', async ({ page }) => {
  await open(page)
  await cell(page, 'TST-14', 'own 2').click()
  await field(page, 'Hours saved of TST-14').fill('9')
  await page.getByRole('radio', { name: 'List', exact: true }).click()
  await expect(page.locator('.table')).toHaveCount(0)
  await pictures(page)
  expect(await sent(page)).toEqual([])
  expect(await drafts(page)).toEqual(['TST-14 own 2: 9'])
  await expect(page.locator('.toast[data-stays]')).toHaveCount(1)
  await expect(page.getByText('It is kept as a draft. You wrote: “9”')).toBeVisible()
  await give(page, { isTable: true })
  await expect(cell(page, 'TST-14', 'own 2')).toHaveText('6')
  await expect(field(page, 'Hours saved of TST-14')).toHaveCount(0)
  // At its beginning: the message lies over the middle.
  await page.locator('.table-foot').click({ position: { x: 4, y: 8 } })
  await pictures(page)
  await expect(page.locator('.toast[data-stays]')).toHaveCount(1)
  await cell(page, 'TST-14', 'own 2').click()
  await expect(field(page, 'Hours saved of TST-14')).toHaveValue('9')
  await expect(page.locator('.toast[data-stays]')).toHaveCount(1)
  expect(await sent(page)).toEqual([])
})

test('an unfinished address stays in the cell as a draft when another issue opens', async ({ page }) => {
  await open(page, { all: '' })
  await goTo(page, 'TST-14', 'own 6')
  await page.keyboard.press('Enter')
  const link = field(page, 'Link of TST-14')
  await link.fill('https://example')
  await cell(page, 'TST-15', 'title').click()
  await expect(link).toHaveCount(0)
  await expect(page.locator('.toast[data-stays]')).toContainText('Not saved yet. Your words are kept as a draft.')
  expect(await drafts(page)).toEqual(['TST-14 own 6: https://example'])
  await goTo(page, 'TST-14', 'own 6')
  await page.keyboard.press('Enter')
  await expect(link).toHaveValue('https://example')
  await page.keyboard.press('Escape')
  await expect.poll(() => drafts(page)).toEqual([])
  expect(await sent(page)).toEqual([])
})

test('what is typed is a draft with each letter, until the server has it', async ({ page }) => {
  // Nothing answers here.
  await open(page, { slow: '' })
  await goTo(page, 'TST-14', 'title')
  await page.keyboard.press('Enter')
  await field(page, 'Issue of TST-14').fill('Typed')
  expect(await drafts(page)).toEqual(['TST-14 title: Typed'])
  await page.keyboard.press('Enter')
  await isAt(page, 'TST-15 title')
  expect(await sent(page)).toEqual([['TST-14 title "Typed"']])
  expect(await drafts(page)).toEqual(['TST-14 title: Typed'])
  // Whoever comes back finds the words, and Esc gives them up.
  await goTo(page, 'TST-14', 'title')
  await page.keyboard.press('Enter')
  await expect(field(page, 'Issue of TST-14')).toHaveValue('Typed')
  await page.keyboard.press('Escape')
  expect(await drafts(page)).toEqual([])
})

test('once the server has it, it is no draft any more, and neither if what was there stays', async ({ page }) => {
  await open(page)
  await goTo(page, 'TST-14', 'title')
  await page.keyboard.press('Enter')
  await field(page, 'Issue of TST-14').fill('Typed')
  await page.keyboard.press('Enter')
  await expect(cell(page, 'TST-14', 'title')).toHaveText('Typed')
  expect(await drafts(page)).toEqual([])
  await goTo(page, 'TST-14', 'title')
  await page.keyboard.press('Enter')
  await field(page, 'Issue of TST-14').fill('Mine')
  await others(page, 'TST-14', { title: 'Theirs' })
  await page.keyboard.press('Enter')
  // As long as nobody has answered, both are there.
  await expect(page.getByRole('alertdialog')).toBeVisible()
  expect(await drafts(page)).toEqual(['TST-14 title: Mine'])
  await page.getByRole('button', { name: 'Keep what’s there' }).click()
  await expect.poll(() => drafts(page)).toEqual([])
  // And nothing was sent for that, not even an empty change.
  expect(await sent(page)).toEqual([['TST-14 title "Typed"']])
})

test('words in an open cell are still there after somebody scrolled far away and back', async ({ page }) => {
  await open(page, { rows: '400' })
  const id = (await ids(page))[2] ?? ''
  await goTo(page, id, 'title')
  await page.keyboard.press('Enter')
  await field(page, `Issue of ${id}`).fill('Half a sent')
  for (const to of [9000, 0]) {
    await page.locator('.table').evaluate((one, y) => {
      one.scrollTop = y
    }, to)
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
  }
  await expect(field(page, `Issue of ${id}`)).toBeFocused()
  await page.keyboard.insertText('ence')
  await expect(field(page, `Issue of ${id}`)).toHaveValue('Half a sentence')
  expect(await sent(page)).toEqual([])
})

test('Enter goes down from the last row in sight, and the next one comes into sight', async ({ page }) => {
  await open(page, { rows: '400' })
  const box = await page.locator('.table').boundingBox()
  const all = (await ids(page)).map((one) => one ?? '')
  if (!box) throw new Error('There is no table.')
  // The last one that can be seen as a whole.
  let last = 0
  for (let i = 0; i < all.length; i++) {
    const its = await row(page, all[i] ?? '').boundingBox()
    if (its && its.y + its.height <= box.y + box.height) last = i
  }
  const [id = '', next = ''] = all.slice(last)
  await goTo(page, id, 'own 2')
  await page.keyboard.press('Enter')
  await field(page, `Hours saved of ${id}`).fill('99')
  await page.keyboard.press('Enter')
  await isAt(page, `${next} own 2`)
  await expect.poll(async () => {
    const its = await cell(page, next, 'own 2').boundingBox()
    return its !== null && its.y >= box.y + 30 && its.y + its.height <= box.y + box.height + 1
  }).toBe(true)
})

// ---------- Somebody else at the same time ----------

test('clearing a note to start over keeps the first comparison even after another edit', async ({ page }) => {
  await open(page, { all: '' })
  await goTo(page, 'TST-14', 'own 4')
  await page.keyboard.press('Enter')
  const note = field(page, 'Notes of TST-14')
  await note.fill('First try')
  await others(page, 'TST-14', { own: { 4: 'Another note' } })
  await pictures(page)
  await note.fill('')
  await expect(note).toHaveValue('')
  await page.keyboard.insertText('Second try')
  await page.keyboard.press('Enter')
  const both = page.getByRole('alertdialog')
  await expect(both).toContainText('Another note')
  await expect(both).toContainText('Second try')
  expect(await sent(page)).toEqual([])
})

test('a text that an agent changed while it was typed in: both are shown, and neither goes without a word', async ({ page }) => {
  await open(page)
  await goTo(page, 'TST-14', 'title')
  await page.keyboard.press('Enter')
  const its = field(page, 'Issue of TST-14')
  await its.fill('What I wrote')
  await others(page, 'TST-14', { title: 'What the agent wrote' })
  await expect(its).toHaveValue('What I wrote')
  await page.keyboard.press('Enter')
  const question = page.getByRole('alertdialog')
  await expect(question).toContainText('What the agent wrote')
  await expect(question).toContainText('What I wrote')
  expect(await sent(page)).toEqual([])
  await question.getByRole('button', { name: 'Use mine' }).click()
  await expect(cell(page, 'TST-14', 'title')).toHaveText('What I wrote')
  // The edit says what was shown in the question, so nobody is asked twice.
  expect(await page.evaluate(() => (window as unknown as Page_).table.sent[0]?.[0]?.changes)).toEqual([{ field: 'title', from: 'What the agent wrote', to: 'What I wrote' }])
  await isAt(page, 'TST-14 title')
})

test('a choice that an agent changed while the menu was open: both are shown, and the other one can stay', async ({ page }) => {
  await open(page)
  await cell(page, 'TST-14', 'own 1').click()
  await expect(menu(page)).toBeVisible()
  await others(page, 'TST-14', { own: { 1: 11 } })
  await menu(page).getByRole('menuitemradio', { name: 'A little' }).click()
  const question = page.getByRole('alertdialog')
  await expect(question).toContainText('“How much it helps” has another value by now')
  await question.getByRole('button', { name: /^Keep Some/ }).click()
  await expect(question).toHaveCount(0)
  await expect(cell(page, 'TST-14', 'own 1')).toHaveText('Some')
  expect(await sent(page)).toEqual([])
  await isAt(page, 'TST-14 own 1')
})

test('a day that an agent changed while the month was open: both are shown', async ({ page }) => {
  await open(page)
  await cell(page, 'TST-14', 'due').click()
  await expect(page.getByRole('dialog', { name: 'Due of TST-14' })).toBeVisible()
  await others(page, 'TST-14', { due_on: '2030-01-05' })
  await page.keyboard.insertText('Tomorrow')
  await page.keyboard.press('Enter')
  const question = page.getByRole('alertdialog')
  await expect(question).toContainText('The due is another one by now')
  expect(await sent(page)).toEqual([])
  await question.getByRole('button', { name: /^Keep/ }).click()
  expect(await sent(page)).toEqual([])
  expect(await page.evaluate(() => (window as unknown as Page_).table.rows.find(({ id }) => id === 'TST-14')?.due_on)).toBe('2030-01-05')
})

test('a second change begins where the first one ends, also while that is on its way', async ({ page }) => {
  // The store shows a change at once, and it is a draft until the server answers.
  await open(page, { slow: '' })
  await typeHours(page, 'TST-14', '77')
  await others(page, 'TST-14', { own: { 2: 77 } })
  await expect(cell(page, 'TST-14', 'own 2')).toHaveText('77')
  expect(await drafts(page)).toEqual(['TST-14 own 2: 77'])
  await typeHours(page, 'TST-14', '88')
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  expect(await page.evaluate(() => (window as unknown as Page_).table.sent.map(([edit]) => edit?.changes[0]))).toEqual([
    { field: 'own', from: { 2: 6 }, to: { 2: 77 } }, { field: 'own', from: { 2: 77 }, to: { 2: 88 } },
  ])
})

test('as long as nothing was typed, the open cell shows what the agent writes', async ({ page }) => {
  await open(page)
  await goTo(page, 'TST-14', 'title')
  await page.keyboard.press('Enter')
  await others(page, 'TST-14', { title: 'Now it says this' })
  await expect(field(page, 'Issue of TST-14')).toHaveValue('Now it says this')
  await page.keyboard.press('Escape')
  await expect(cell(page, 'TST-14', 'title')).toHaveText('Now it says this')
})

test('a row whose cell is open stays where it is until that is closed, whatever an agent does with it', async ({ page }) => {
  await open(page)
  const before = await ids(page)
  await goTo(page, 'TST-14', 'title')
  await page.keyboard.press('Enter')
  const its = field(page, 'Issue of TST-14')
  await its.fill('Still typing')
  await others(page, 'TST-14', { status: 5 })
  await others(page, 'TST-14', { due_on: '2020-01-01' })
  await expect(cell(page, 'TST-14', 'status')).toHaveText('In review')
  expect(await ids(page)).toEqual(before)
  await expect(its).toBeFocused()
  await expect(its).toHaveValue('Still typing')
  await page.keyboard.press('Enter')
  // It is the first of "In review" now, and the focus went on to the row that was below it.
  await expect.poll(async () => (await ids(page)).slice(4, 6)).toEqual(['TST-14', 'TST-12'])
  await isAt(page, 'TST-15 title')
})

test('an issue that is taken away while somebody types in it: the words are said, and the next row has the focus', async ({ page }) => {
  await open(page)
  await goTo(page, 'TST-14', 'title')
  await page.keyboard.press('Enter')
  await field(page, 'Issue of TST-14').fill('Words nobody may lose')
  await takesAway(page, 'TST-14')
  await expect(row(page, 'TST-14')).toHaveCount(0)
  await expect(page.getByText(/You wrote: “Words nobody may lose”/)).toBeVisible()
  await expect.poll(() => at(page)).toMatch(/^TST-(15|21) title$/)
})

// ---------- The row that somebody is in ----------

test('the row in use stays where it is on the screen when others come, go and move', async ({ page }) => {
  await open(page, { rows: '400' })
  const first = (await ids(page))[0] ?? ''
  await page.locator('.table').evaluate((one) => {
    one.scrollTop = 3000
  })
  // What was in sight before isn't drawn any more.
  await expect(row(page, first)).toHaveCount(0)
  const id = (await page.locator('[data-issue]').nth(12).getAttribute('data-issue')) ?? ''
  await goTo(page, id, 'due')
  await expect(row(page, id)).toBeInViewport()
  const before = await top(row(page, id))
  // Twelve issues from above it are taken away, so everything below comes up.
  await page.evaluate((mine) => {
    const { table } = window as unknown as Page_
    const gone = new Set(table.rows.filter((one) => one.id !== mine && one.status_kind === 'progress').slice(0, 12).map((one) => one.id))
    table.give({ rows: table.rows.filter((one) => !gone.has(one.id)) })
  }, id)
  await expect.poll(async () => Math.abs((await top(row(page, id))) - before)).toBeLessThan(2)
  await isAt(page, `${id} due`)
})

test('an issue that an agent moves to another group keeps the focus in the same cell, and it is said', async ({ page }) => {
  await open(page)
  await goTo(page, 'TST-14', 'due')
  await others(page, 'TST-14', { status: 5 })
  await expect(cell(page, 'TST-14', 'status')).toHaveText('In review')
  await isAt(page, 'TST-14 due')
  await expect(row(page, 'TST-14')).toBeInViewport()
  await expect(status(page)).toHaveText('TST-14 is in In review now.')
})

test('an issue that goes where it doesn’t show: it says where it is, and not that it is gone', async ({ page }) => {
  await open(page)
  await page.getByRole('button', { name: 'Fold To do' }).click()
  await goTo(page, 'TST-14', 'due')
  await others(page, 'TST-14', { status: 3 })
  await expect(row(page, 'TST-14')).toHaveCount(0)
  await expect(status(page)).toHaveText('TST-14 is in To do now, and that is folded.')
  await goTo(page, 'TST-15', 'due')
  await give(page, { view: { filter: [{ by: 'priority', is: true, any: [1] }] } })
  await expect(row(page, 'TST-15')).toHaveCount(0)
  await expect(status(page)).toHaveText('TST-15 doesn’t show in this table any more.')
})

test('an issue that goes away leaves the focus in the same column of the next one, and it is said', async ({ page }) => {
  await open(page)
  await goTo(page, 'TST-14', 'due')
  await takesAway(page, 'TST-14')
  await expect(row(page, 'TST-14')).toHaveCount(0)
  await isAt(page, 'TST-15 due')
  await expect(status(page)).toHaveText('TST-14 isn’t here any more.')
})

test('right after an agent changed the rows, Enter doesn’t open the cell that nobody has seen yet', async ({ page }) => {
  await still(page)
  await goTo(page, 'TST-14', 'own 2')
  await page.clock.runFor(1000)
  await takesAway(page, 'TST-14')
  await until(page, async () => {
    expect(await at(page)).toBe('TST-15 own 2')
  })
  await page.keyboard.press('Enter')
  await page.clock.runFor(100)
  await expect(page.locator('.table-inside[data-open]')).toHaveCount(0)
  // After a pause it is seen, and the same key opens it.
  await page.clock.runFor(1000)
  await page.keyboard.press('Enter')
  await until(page, () => expect(field(page, 'Hours saved of TST-15')).toBeVisible({ timeout: 100 }))
})

test('an agent changing another field of one’s own in the same step still triggers the keyboard pause', async ({ page }) => {
  await still(page, { slow: '' })
  await give(page, { table: { sort: { by: 'own 1', isDown: false } } })
  await until(page, async () => {
    expect((await ids(page)).slice(0, 3)).toEqual(['TST-21', 'TST-14', 'TST-34'])
  })
  await goTo(page, 'TST-14', 'own 2')
  await page.clock.runFor(1000)
  await page.keyboard.press('Enter')
  await until(page, () => expect(field(page, 'Hours saved of TST-14')).toBeVisible({ timeout: 100 }))
  await field(page, 'Hours saved of TST-14').fill('99')
  await page.keyboard.press('Enter')
  await until(page, async () => {
    expect(await at(page)).toBe('TST-34 own 2')
  })
  await page.clock.runFor(100)
  // The local edit (field 2 = 99) arrives together with an agent's change to field 1 (moving TST-14 below TST-34).
  await others(page, 'TST-14', { own: { 1: 12, 2: 99 } })
  await until(page, async () => {
    expect((await ids(page)).slice(0, 2)).toEqual(['TST-21', 'TST-34'])
  })
  await page.keyboard.press('ArrowUp')
  await until(page, async () => {
    expect(await at(page)).toBe('TST-21 own 2')
  })
  await page.keyboard.press('Enter')
  await page.clock.runFor(100)
  await expect(page.locator('.table-inside[data-open]')).toHaveCount(0)
  // After a pause it is seen, and Enter opens it.
  await page.clock.runFor(1000)
  await page.keyboard.press('Enter')
  await until(page, () => expect(field(page, 'Hours saved of TST-21')).toBeVisible({ timeout: 100 }))
})

// ---------- Several at once ----------

test('a cell of twenty chosen rows changes all of them: asked first, one change, one undo', async ({ page }) => {
  // So high that all twenty stay in sight, also with the bar. If Playwright has to scroll to a row,
  // the table can use its element for another row meanwhile, and the press lands on that one.
  await page.setViewportSize({ width: 1202, height: 1200 })
  await open(page, { rows: '60' })
  const twenty = (await ids(page)).slice(0, 20).map((id) => id ?? '')
  await cell(page, twenty[0] ?? '', 'title').click({ modifiers: ['Meta'] })
  await cell(page, twenty[19] ?? '', 'title').click({ modifiers: ['Shift'] })
  await expect(page.getByRole('status').filter({ hasText: '20 selected' })).toBeVisible()
  const before = await page.evaluate(() => (window as unknown as Page_).table.rows.map(({ id, fields }) => [id, fields['1'] ?? null]))
  const last = twenty.at(-1) ?? ''
  await cell(page, last, 'own 1').click()
  await expect(page.getByRole('menu', { name: 'How much it helps of 20 issues' })).toBeVisible()
  await menu(page).getByRole('menuitemradio', { name: 'A lot' }).click()
  const already = before.filter(([id, value]) => twenty.includes(String(id)) && value === 10).length
  const question = page.getByRole('dialog', { name: 'Change all 20?' })
  await expect(question).toContainText(`You picked 20 issues. They all get “A lot” here, and one Undo takes it back. ${String(already)} of them have it already, so ${String(20 - already)} change.`)
  await expect(page.getByText('20 of 60 picked')).toBeVisible()
  expect(await sent(page)).toEqual([])
  await question.getByRole('button', { name: 'Change all 20' }).click()
  const all = await sent(page)
  expect(all).toHaveLength(1)
  expect(all[0]).toHaveLength(20 - already)
  await expect.poll(() => page.evaluate(() => (window as unknown as Page_).table.rows.filter(({ fields }) => fields['1'] === 10).length)).toBeGreaterThanOrEqual(20)
  await page.getByRole('button', { name: 'Undo it' }).click()
  await expect.poll(() => page.evaluate(() => (window as unknown as Page_).table.rows.map(({ id, fields }) => [id, fields['1'] ?? null]))).toEqual(before)
})

const choose = async (page: Page, ...all: string[]) => {
  for (const id of all) await cell(page, id, 'title').click({ modifiers: ['Meta'] })
  await expect(page.getByText(`${String(all.length)} of 15 picked`)).toBeVisible()
}
const asked = (page: Page, count: number) => page.getByRole('dialog', { name: `Change all ${String(count)}?` })
/** Somebody types a number into "Hours saved" and saves it. */
const typeHours = async (page: Page, id: string, hours: string) => {
  await goTo(page, id, 'own 2')
  await page.keyboard.press('Enter')
  await field(page, `Hours saved of ${id}`).fill(hours)
  await page.keyboard.press('Enter')
}

test('while it is asked, the cell shows what it would say, and the second answer changes only that issue', async ({ page }) => {
  await open(page)
  await choose(page, 'TST-14', 'TST-15', 'TST-34')
  await cell(page, 'TST-15', 'own 1').click()
  await menu(page).getByRole('menuitemradio', { name: 'A lot' }).click()
  await expect(asked(page, 3)).toContainText('You picked 3 issues. They all get “A lot” here, and one Undo takes it back. 1 of them has it already, so 2 change.')
  await expect(cell(page, 'TST-15', 'own 1')).toHaveText('A lot')
  await expect(cell(page, 'TST-15', 'own 1').locator('[data-open]')).toBeVisible()
  await expect(cell(page, 'TST-34', 'own 1')).toHaveText('Some')
  await expect(page.getByText('leaves it as it was')).toBeVisible()
  expect(await sent(page)).toEqual([])
  await asked(page, 3).getByRole('button', { name: 'Only TST-15' }).click()
  expect(await sent(page)).toEqual([['TST-15 own {"1":10}']])
  await isAt(page, 'TST-15 own 1')
  await expect(page.getByText('Drag the edge of a heading to make a column wider.')).toBeVisible()
})

async function openStatusForAll(page: Page, claim: 'far' | 'covered' | 'partly covered') {
  const far = claim === 'far'
  await open(page, { rows: '200' })
  await page.evaluate(() => {
    const { table } = window as unknown as Page_
    const claim = table.rows.find((one) => one.claim)?.claim
    if (!claim) throw new Error('This needs a claim.')
    table.give({ rows: table.rows.map((one, i) => ({
      ...one, status: 4, status_kind: 'progress', finished_at: null, flags: [],
      claim: i === 0 ? claim : null, due_on: i === 0 ? '2020-01-01' : null,
    })) })
  })
  await expect(row(page, 'TST-1')).toBeInViewport()
  if (far) await page.locator('.table').evaluate((box) => { box.scrollTop = box.scrollHeight })
  else if (claim === 'partly covered') {
    const edge = await heading(page, 'Status').boundingBox()
    if (!edge) throw new Error('There is no status heading.')
    const y = await top(cell(page, 'TST-1', 'status'))
    await page.locator('.table').evaluate((box, by) => { box.scrollTop += by }, y - edge.y - edge.height + 6)
  } else {
    // As far as the heading just covers its cell, which is still drawn then.
    const isCovered = () => cell(page, 'TST-1', 'status').evaluate((its) => {
      const heading = its.closest('.table')?.querySelector('[data-heading="status"]')
      return its.getBoundingClientRect().bottom <= (heading?.getBoundingClientRect().bottom ?? 0)
    })
    for (let y = 4; !(await isCovered()); y += 4) {
      await page.locator('.table').evaluate((box, y) => { box.scrollTop = y }, y)
      await pictures(page)
    }
  }
  await pictures(page)
  await expect(row(page, 'TST-1')).toHaveCount(far ? 0 : 1)
  const edited = (await asSeen(page)).at(far ? -1 : 14) ?? ''
  await goTo(page, edited, 'status')
  await page.keyboard.press(selectAll)
  await expect(page.getByText('200 of 200 picked')).toBeVisible()
  await cell(page, edited, 'status').click()
  await expect(menu(page)).toBeVisible()
  return edited
}

async function askAboutOneClaim(page: Page, claim: 'far' | 'covered' | 'partly covered') {
  const edited = await openStatusForAll(page, claim)
  await menu(page).getByRole('menuitemradio', { name: 'Done', exact: true }).click()
  await pictures(page)
  const question = page.getByRole('dialog', { name: /has one of these 200/ })
  await expect(question).toBeInViewport()
  await expect(question).toContainText('TST-1,')
  expect(await sent(page)).toEqual([])
  return { question, edited }
}

test('the claim question stays open when the only claimed row is far above the table', async ({ page }) => {
  const { question } = await askAboutOneClaim(page, 'far')
  await question.getByRole('button', { name: 'Move all 200, end the claim' }).click()
  expect((await sent(page))[0]).toHaveLength(200)
})

test('the claim question stays open when an issue set aside for comparison goes', async ({ page }) => {
  const edited = await openStatusForAll(page, 'far')
  await others(page, edited, { status: 5 })
  await expect(cell(page, edited, 'status')).toHaveText('In review')
  await menu(page).getByRole('menuitemradio', { name: 'Done', exact: true }).click()
  await asked(page, 200).getByRole('button', { name: 'Change all 200' }).click()
  const question = page.getByRole('dialog', { name: /has one of these 199/ })
  await expect(question).toBeInViewport()
  await takesAway(page, edited)
  await pictures(page)
  await expect(question).toBeInViewport()
  expect(await sent(page)).toEqual([])
  await question.getByRole('button', { name: 'Move all 199, end the claim' }).click()
  expect((await sent(page))[0]).toHaveLength(199)
})

test('the claim question stays by a partly covered cell whose middle is in sight', async ({ page }) => {
  const { question } = await askAboutOneClaim(page, 'partly covered')
  const first = await cell(page, 'TST-1', 'status').boundingBox()
  const edge = await page.locator('.table-heading:has([data-heading="status"])').boundingBox()
  if (!first || !edge) throw new Error('There is no status cell or heading.')
  expect(first.y).toBeLessThan(edge.y + edge.height)
  expect(first.y + first.height / 2).toBeGreaterThan(edge.y + edge.height)
  expect(Math.abs(await top(question) - first.y - first.height)).toBeLessThan(20)
})

test('the claim question stays at the heading when the edited issue goes and comes back', async ({ page }) => {
  const { question, edited } = await askAboutOneClaim(page, 'covered')
  const box = await question.boundingBox()
  if (!box) throw new Error('There is no question.')
  expect(Math.abs(box.y + box.height - await top(cell(page, edited, 'status')))).toBeLessThan(40)
  const rows = await page.evaluate(() => (window as unknown as Page_).table.rows)
  await takesAway(page, edited)
  const rest = page.getByRole('dialog', { name: /has one of these 199/ })
  await expect(rest).toBeVisible()
  await pictures(page)
  await expect(rest).toBeInViewport()
  const after = await rest.boundingBox()
  if (!after) throw new Error('There is no question about the remaining issues.')
  const y = await top(page.locator('[data-heading="status"]'))
  expect(Math.min(Math.abs(after.y - y), Math.abs(after.y + after.height - y))).toBeLessThan(50)
  await give(page, { rows })
  await expect(cell(page, edited, 'status')).toBeVisible()
  await pictures(page)
  await expect(rest).toBeInViewport()
  expect(Math.abs(await top(rest) - after.y)).toBeLessThan(2)
  expect(await sent(page)).toEqual([])
  await rest.getByRole('button', { name: 'Move all 199, end the claim' }).click()
  expect((await sent(page))[0]).toHaveLength(199)
})

test('a status changed meanwhile leaves each question with its own issue', async ({ page }) => {
  await open(page)
  await choose(page, 'TST-14', 'TST-15')
  await cell(page, 'TST-14', 'status').click()
  await expect(menu(page)).toBeVisible()
  await others(page, 'TST-14', { status: 5 })
  await expect(cell(page, 'TST-14', 'status')).toHaveText('In review')
  await menu(page).getByRole('menuitemradio', { name: 'Done', exact: true }).click()
  await expect(asked(page, 2)).toBeVisible()
  expect(await sent(page)).toEqual([])
  await asked(page, 2).getByRole('button', { name: 'Change all 2' }).click()
  const claim = page.getByRole('dialog', { name: /has this/ })
  await expect(claim).toContainText('TST-15')
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await claim.getByRole('button', { name: 'Leave it' }).click()
  const both = page.getByRole('alertdialog')
  await expect(both).toContainText('TST-14')
  await both.getByRole('button', { name: /Keep In review/ }).click()
  expect(await sent(page)).toEqual([])
})

test('the answer for one issue alone shows both values, if an agent changed that one meanwhile', async ({ page }) => {
  await open(page)
  await choose(page, 'TST-14', 'TST-15')
  await goTo(page, 'TST-14', 'own 2')
  await page.keyboard.press('Enter')
  await field(page, 'Hours saved of TST-14').fill('33')
  await others(page, 'TST-14', { own: { 2: 7 } })
  await page.keyboard.press('Enter')
  await asked(page, 2).getByRole('button', { name: 'Only TST-14' }).click()
  await expect(page.getByRole('alertdialog')).toContainText('“Hours saved” has another value by now')
  expect(await sent(page)).toEqual([])
  await page.getByRole('button', { name: /^Keep 7/ }).click()
  expect(await sent(page)).toEqual([])
  await expect(cell(page, 'TST-14', 'own 2')).toHaveText('7')
})

test('an agent changing the edited issue while the question for several is open still shows both values for Only this one', async ({ page }) => {
  await open(page)
  await choose(page, 'TST-14', 'TST-15')
  await typeHours(page, 'TST-14', '33')
  await expect(asked(page, 2)).toBeVisible()
  await others(page, 'TST-14', { own: { 2: 7 } })
  await asked(page, 2).getByRole('button', { name: 'Only TST-14' }).click()
  const question = page.getByRole('alertdialog')
  await expect(question).toContainText('“Hours saved” has another value by now')
  await expect(question).toContainText('TST-14')
  expect(await sent(page)).toEqual([])
  await question.getByRole('button', { name: /^Keep 7/ }).click()
  expect(await sent(page)).toEqual([])
  await expect(cell(page, 'TST-14', 'own 2')).toHaveText('7')
})

test('Change all sends what stayed as seen and asks with both values for whatever an agent changed meanwhile', async ({ page }) => {
  await open(page)
  await choose(page, 'TST-14', 'TST-15', 'TST-34')
  await goTo(page, 'TST-14', 'own 2')
  await page.keyboard.press('Enter')
  await field(page, 'Hours saved of TST-14').fill('33')
  // An agent changes TST-15 after typing began, and TST-34 while the question is open.
  await others(page, 'TST-15', { own: { 2: 9 } })
  await page.keyboard.press('Enter')
  await expect(asked(page, 3)).toBeVisible()
  await others(page, 'TST-34', { own: { 2: 11 } })
  await asked(page, 3).getByRole('button', { name: 'Change all 3' }).click()
  expect(await sent(page)).toEqual([['TST-14 own {"2":33}']])
  const question = page.getByRole('alertdialog')
  await expect(question).toContainText('TST-15')
  await question.getByRole('button', { name: /^Keep 9/ }).click()
  await expect(question).toContainText('TST-34')
  await question.getByRole('button', { name: /^Change (it )?to 33/ }).click()
  await expect(question).toHaveCount(0)
  expect(await sent(page)).toEqual([['TST-14 own {"2":33}'], ['TST-34 own {"2":33}']])
  await expect(cell(page, 'TST-15', 'own 2')).toHaveText('9')
  await expect(cell(page, 'TST-34', 'own 2')).toHaveText('33')
})

test('when the edited issue already has the wanted value, its draft is cleared even if another issue conflicts', async ({ page }) => {
  await open(page)
  await choose(page, 'TST-14', 'TST-15')
  await typeHours(page, 'TST-14', '33')
  await expect(asked(page, 2)).toBeVisible()
  expect(await drafts(page)).toEqual(['TST-14 own 2: 33'])
  // While the question is open, an agent sets TST-14 to 33 (already wanted) and TST-15 to 9 (conflict).
  await others(page, 'TST-14', { own: { 2: 33 } })
  await others(page, 'TST-15', { own: { 2: 9 } })
  await asked(page, 2).getByRole('button', { name: 'Change all 2' }).click()
  const question = page.getByRole('alertdialog')
  await expect(question).toContainText('TST-15')
  await expect.poll(() => drafts(page)).toEqual([])
  expect(await sent(page)).toEqual([])
  await question.getByRole('button', { name: /^Keep 9/ }).click()
  await expect(question).toHaveCount(0)
  expect(await drafts(page)).toEqual([])
})

test('labels of several: it says what they get and what they lose', async ({ page }) => {
  await open(page, { all: '' })
  await choose(page, 'TST-14', 'TST-15')
  await goTo(page, 'TST-14', 'own 7')
  await page.keyboard.press('Enter')
  for (const name of ['Mac', 'Phone']) await menu(page).getByRole('menuitemcheckbox', { name }).click()
  await page.keyboard.press('Tab')
  await expect(asked(page, 2)).toContainText('They all get “Mac” and “Phone” here')
  await asked(page, 2).getByRole('button', { name: 'Change all 2' }).click()
  expect(await sent(page)).toEqual([['TST-14 own {"7":{"add":[70,71],"remove":[]}}', 'TST-15 own {"7":{"add":[70,71],"remove":[]}}']])
})

test('Esc after something was ticked for several gives all of it up', async ({ page }) => {
  await open(page, { all: '' })
  await choose(page, 'TST-14', 'TST-15')
  await goTo(page, 'TST-14', 'own 7')
  await page.keyboard.press('Enter')
  const mac = menu(page).getByRole('menuitemcheckbox', { name: 'Mac' })
  await mac.click()
  await expect(mac).toBeChecked()
  await page.keyboard.press('Escape')
  await expect(menu(page)).toHaveCount(0)
  await isAt(page, 'TST-14 own 7')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(await sent(page)).toEqual([])
})

for (const leaves of ['Esc', 'a press beside it']) {
  test(`a number for several that nobody said yes to is never saved later: ${leaves}`, async ({ page }) => {
    await open(page)
    await choose(page, 'TST-14', 'TST-15')
    await typeHours(page, 'TST-14', '33')
    await expect(asked(page, 2)).toBeVisible()
    if (leaves === 'Esc') await page.keyboard.press('Escape')
    else await page.mouse.click(600, 20)
    await expect(asked(page, 2)).toHaveCount(0)
    await expect(page.getByText('You wrote: “33”')).toBeVisible()
    await expect(cell(page, 'TST-14', 'own 2')).toHaveText('6')
    expect(await drafts(page)).toEqual([])
    // Whoever comes back finds what is there, and looking at it sends nothing.
    await goTo(page, 'TST-14', 'own 2')
    await page.keyboard.press('Enter')
    await expect(field(page, 'Hours saved of TST-14')).toHaveValue('6')
    await page.keyboard.press('Tab')
    expect(await sent(page)).toEqual([])
  })
}

test('an older draft is saved by Enter, and not by somebody who only looks at it', async ({ page }) => {
  await open(page)
  await goTo(page, 'TST-14', 'own 2')
  await page.keyboard.press('Enter')
  await field(page, 'Hours saved of TST-14').fill('33')
  await others(page, 'TST-14', { own: { 2: 7 } })
  await page.keyboard.press('Enter')
  await expect(page.getByRole('alertdialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await expect(page.getByText('It is kept as a draft. You wrote: “33”')).toBeVisible()
  for (const leave of [() => page.keyboard.press('Tab'), () => page.mouse.click(600, 20)]) {
    await goTo(page, 'TST-14', 'own 2')
    await page.keyboard.press('Enter')
    await expect(field(page, 'Hours saved of TST-14')).toHaveValue('33')
    await leave()
    await expect(field(page, 'Hours saved of TST-14')).toHaveCount(0)
    expect(await sent(page)).toEqual([])
    expect(await drafts(page)).toEqual(['TST-14 own 2: 33'])
  }
  await goTo(page, 'TST-14', 'own 2')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: /^Change (it )?to 33/ }).click()
  expect(await sent(page)).toEqual([['TST-14 own {"2":33}']])
})

test('one of several changes and one goes while it is asked: only what is left and still differs is changed', async ({ page }) => {
  await open(page)
  await choose(page, 'TST-14', 'TST-15', 'TST-34', 'TST-33')
  await typeHours(page, 'TST-14', '33')
  await expect(asked(page, 4)).toBeVisible()
  await others(page, 'TST-15', { own: { 2: 33 } })
  await takesAway(page, 'TST-34')
  await expect(asked(page, 3)).toContainText('1 of them has it already, so 2 change.')
  await asked(page, 3).getByRole('button', { name: 'Change all 3' }).click()
  expect(await sent(page)).toEqual([['TST-14 own {"2":33}', 'TST-33 own {"2":33}']])
})

test('the question stays for the others when the issue goes in whose cell it was asked', async ({ page }) => {
  await open(page)
  await choose(page, 'TST-14', 'TST-15', 'TST-34')
  await typeHours(page, 'TST-14', '33')
  await expect(asked(page, 3)).toBeVisible()
  await takesAway(page, 'TST-14')
  await expect(asked(page, 2)).toContainText('TST-14 isn’t here any more. The other 2 are left. They all get “33” here')
  await expect(asked(page, 2).getByRole('button', { name: /^Only/ })).toHaveCount(0)
  await takesAway(page, 'TST-15')
  const last = page.getByRole('dialog', { name: 'Change TST-34?' })
  await expect(last).toContainText('Only TST-34 is left. It gets “33” here')
  expect(await sent(page)).toEqual([])
  // The keys rest for a moment, because the question changed by itself.
  await expect(async () => {
    await last.getByRole('button', { name: 'Change TST-34' }).press('Enter', { timeout: 500 })
    await expect(last).toHaveCount(0, { timeout: 700 })
  }).toPass()
  expect(await sent(page)).toEqual([['TST-34 own {"2":33}']])
  await isAt(page, 'TST-34 own 2')
})

test('when all of them go while it is asked, it says that nothing was changed, and the words', async ({ page }) => {
  await open(page)
  await choose(page, 'TST-14', 'TST-15')
  await typeHours(page, 'TST-14', '33')
  await expect(asked(page, 2)).toBeVisible()
  await page.evaluate(() => {
    const { table } = window as unknown as Page_
    table.give({ rows: table.rows.filter(({ id }) => id !== 'TST-14' && id !== 'TST-15') })
  })
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByText('None of these issues is here any more. Nothing was changed.')).toBeVisible()
  await expect(page.getByText('You wrote: “33”')).toBeVisible()
  expect(await sent(page)).toEqual([])
})

/** The issues from the top down. While the table scrolls, that isn't their order in the page. */
const asSeen = (page: Page) => page.locator('[data-issue]').evaluateAll((all) =>
  all.map((one) => ({ id: one.getAttribute('data-issue') ?? '', y: one.getBoundingClientRect().y })).sort((a, b) => a.y - b.y).map(({ id }) => id))
/** Longer than anything needs to close that hangs on what went away. */
const pictures = (page: Page) => page.evaluate(async () => {
  for (let i = 0; i < 12; i++) await new Promise(requestAnimationFrame)
})
const newOnes = (page: Page, count: number) => page.evaluate((many) => {
  const { table } = window as unknown as Page_
  const [like] = table.rows
  if (!like) return
  const made = Array.from({ length: many }, (_, i) => ({ ...like, id: `TST-${String(9000 + i)}`, title: 'Just made', status: 4, status_kind: 'progress', due_on: '2020-01-01', flags: [] }))
  table.give({ rows: [...made, ...table.rows] })
}, count)
const meanwhile: { what: string; rows: string; does: (page: Page, id: string) => Promise<unknown>; shows: (page: Page, id: string) => Promise<unknown> }[] = [
  { what: 'gives it another status', rows: '200', does: (page, id) => others(page, id, { status: 5 }), shows: (page, id) => expect(cell(page, id, 'status')).toHaveText('In review') },
  { what: 'gives it a much later day', rows: '200', does: (page, id) => others(page, id, { due_on: '2031-01-01' }), shows: (page, id) => expect(cell(page, id, 'due')).toContainText('2031') },
  { what: 'makes thirty new ones above it', rows: '200', does: (page) => newOnes(page, 30), shows: (page) => expect(page.getByText(/of 230 picked/)).toBeVisible() },
  { what: 'makes thirty new ones where all had room before', rows: '0', does: (page) => newOnes(page, 30), shows: (page) => expect(page.getByText(/of 45 picked/)).toBeVisible() },
]
for (const { what, rows, does: agent, shows } of meanwhile) {
  test(`the question about several stays, and its row stays in place, when an agent ${what}`, async ({ page }) => {
    await open(page, rows === '0' ? {} : { rows })
    const four = (await ids(page)).slice(0, 4).map((id) => id ?? '')
    const own = four[1] ?? ''
    for (const id of four) await cell(page, id, 'title').click({ modifiers: ['Meta'] })
    await typeHours(page, own, '33')
    await expect(asked(page, 4)).toBeVisible()
    const before = await top(row(page, own))
    await agent(page, own)
    await shows(page, own)
    await pictures(page)
    await expect(asked(page, 4)).toBeVisible()
    expect(Math.abs((await top(row(page, own))) - before)).toBeLessThan(2)
    // It stands between the same two, and the table didn't only scroll after it.
    const now = await asSeen(page)
    expect(now.slice(now.indexOf(own) - 1, now.indexOf(own) + 2)).toEqual(four.slice(0, 3))
    await asked(page, 4).getByRole('button', { name: 'Change all 4' }).click()
    expect((await sent(page)).map((edits) => edits.length)).toEqual([4])
    await expect(asked(page, 4)).toHaveCount(0)
  })
}

for (const rows of ['0', '200']) {
  test(`thirty new issues above don’t disturb who types or picks: ${rows === '0' ? 'all had room before' : 'a long table'}`, async ({ page }) => {
    await open(page, rows === '0' ? {} : { rows })
    const id = (await ids(page))[1] ?? ''
    await goTo(page, id, 'own 2')
    await page.keyboard.press('Enter')
    await field(page, `Hours saved of ${id}`).fill('33')
    await newOnes(page, 30)
    await expect(page.getByText(rows === '0' ? '45 issues' : '230 issues')).toBeVisible()
    await pictures(page)
    await expect(field(page, `Hours saved of ${id}`)).toBeFocused()
    await expect(row(page, id)).toBeInViewport({ ratio: 1 })
    await expect(page.getByText(/wasn’t saved/)).toHaveCount(0)
    // Tab saves: it is still the same writing, and not an older draft that somebody looks at.
    await page.keyboard.press('Tab')
    expect(await sent(page)).toEqual([[`${id} own {"2":33}`]])

    await cell(page, id, 'own 1').click()
    await expect(menu(page)).toBeVisible()
    await page.evaluate(() => {
      const { table } = window as unknown as Page_
      table.give({ rows: table.rows.filter((one) => one.title !== 'Just made') })
    })
    await expect(page.getByText(rows === '0' ? '15 issues' : '200 issues')).toBeVisible()
    await newOnes(page, 25)
    await expect(page.getByText(rows === '0' ? '40 issues' : '225 issues')).toBeVisible()
    await pictures(page)
    await expect(menu(page)).toBeVisible()
  })
}

test('a row stays in place as well while it is asked about its claim', async ({ page }) => {
  await open(page, { rows: '200' })
  const all = await page.evaluate(() => (window as unknown as Page_).table.rows.filter(({ claim, status_kind }) => claim && status_kind === 'progress').map(({ id }) => id))
  const id = (await ids(page)).find((one) => one !== null && all.includes(one)) ?? ''
  await goTo(page, id, 'status')
  await page.keyboard.press('Enter')
  await expect(menu(page)).toBeVisible()
  await page.keyboard.insertText('To do')
  await expect(menu(page).getByRole('menuitemradio')).toHaveCount(1)
  await page.keyboard.press('Enter')
  const question = page.getByRole('dialog', { name: / has this/ })
  await expect(question).toBeVisible()
  const before = await top(row(page, id))
  const below = async () => {
    const now = await ids(page)
    return now[now.indexOf(id) + 1]
  }
  const next = await below()
  await others(page, id, { status: 5 })
  await expect(cell(page, id, 'status')).toHaveText('In review')
  await pictures(page)
  await expect(question).toBeVisible()
  expect(Math.abs((await top(row(page, id))) - before)).toBeLessThan(2)
  expect(await below()).toBe(next)
  // Once it is answered, the row goes where it belongs.
  await page.keyboard.press('Escape')
  await expect(question).toHaveCount(0)
  await expect.poll(below).not.toBe(next)
})

test('a question that has to close by itself says so, what it was about, and that nothing was changed', async ({ page }) => {
  await open(page)
  await choose(page, 'TST-14', 'TST-15')
  await cell(page, 'TST-14', 'own 1').click()
  await menu(page).getByRole('menuitemradio', { name: 'A little' }).click()
  await expect(asked(page, 2)).toBeVisible()
  // Another window hides the column.
  await give(page, { table: { columns: ['status', 'due'], hidden: ['own 1', 'own 2', 'own 3'] } })
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const said = page.getByRole('status').filter({ hasText: 'Nothing was changed.' })
  await expect(said).toContainText('The question closed by itself.')
  await expect(said).toContainText('It was about “How much it helps”: 2 issues get “A little”.')
  expect(await sent(page)).toEqual([])
})

test('the issue that is asked about counts and stays when it goes to a group that is folded', async ({ page }) => {
  await open(page)
  await page.getByRole('button', { name: 'Fold To do' }).click()
  await choose(page, 'TST-14', 'TST-15', 'TST-34')
  await typeHours(page, 'TST-14', '33')
  await expect(asked(page, 3)).toBeVisible()
  await others(page, 'TST-14', { status: 3 })
  await expect(cell(page, 'TST-14', 'status')).toHaveText('To do')
  await pictures(page)
  await expect(asked(page, 3)).toContainText('You picked 3 issues. They all get “33” here')
  await expect(page.getByText(/isn’t here any more/)).toHaveCount(0)
  // Another one of them isn't in sight now. It isn't changed, and the question counts right.
  await others(page, 'TST-15', { status: 3 })
  await expect(asked(page, 2)).toContainText('You picked 3 issues, and 2 of them are left.')
  await asked(page, 2).getByRole('button', { name: 'Change all 2' }).click()
  expect(await sent(page)).toEqual([['TST-14 own {"2":33}', 'TST-34 own {"2":33}']])
})

test('while nothing can be saved, the answers are off and send nothing', async ({ page }) => {
  await open(page)
  await choose(page, 'TST-14', 'TST-15')
  await typeHours(page, 'TST-14', '33')
  await expect(asked(page, 2)).toBeVisible()
  await give(page, { off: 'Not while Nonlinear doesn’t answer' })
  for (const name of ['Change all 2', 'Only TST-14']) {
    const answer = asked(page, 2).getByRole('button', { name })
    await expect(answer).toHaveAttribute('aria-disabled', 'true')
    await answer.focus()
    await page.keyboard.press('Enter')
    await pictures(page)
    await expect(asked(page, 2)).toBeVisible()
  }
  expect(await sent(page)).toEqual([])
})

test('when all have the value already, or have it by now, it says so', async ({ page }) => {
  await open(page)
  // Both have 3 hours, and that is what "3.0" says too.
  await choose(page, 'TST-34', 'TST-9')
  await typeHours(page, 'TST-34', '3.0')
  await expect(page.getByRole('status').filter({ hasText: 'All 2 have that already.' })).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)

  await typeHours(page, 'TST-34', '33')
  await expect(asked(page, 2)).toBeVisible()
  for (const id of ['TST-34', 'TST-9']) await others(page, id, { own: { 2: 33 } })
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('status').filter({ hasText: 'All 2 have that by now.' })).toBeVisible()
  expect(await sent(page)).toEqual([])
  expect(await drafts(page)).toEqual([])
})

test('a title is only ever that of one issue', async ({ page }) => {
  await open(page)
  await choose(page, 'TST-14', 'TST-15')
  await goTo(page, 'TST-14', 'title')
  await page.keyboard.press('Enter')
  await field(page, 'Issue of TST-14').fill('Only this one')
  await page.keyboard.press('Enter')
  expect(await sent(page)).toEqual([['TST-14 title "Only this one"']])
})

// ---------- Columns, order and groups ----------

const showDisplay = async (page: Page) => {
  await page.getByRole('button', { name: 'Display' }).click()
  await expect(page.getByRole('dialog', { name: 'Display' })).toBeVisible()
}
/** The columns in "Display", from the first to the last. */
const shownList = (page: Page) => page.getByRole('grid', { name: 'Columns, after the name of the issue' })
const listed = (page: Page) => shownList(page).getByRole('row').allTextContents()
const headings = (page: Page) => page.locator('.table-name').allTextContents()
const usual = ['Status', 'Who has it', 'Due', 'How much it helps', 'Hours saved', 'Show me first']

const toLine = async (page: Page, name: string) => {
  await shownList(page).getByRole('row').first().focus()
  const line = shownList(page).getByRole('row', { name })
  for (let i = 0; i < 12 && !(await line.evaluate((one) => one === document.activeElement)); i++) await page.keyboard.press('ArrowDown')
  await expect(line).toBeFocused()
}

test('columns are shown and hidden in "Display", also by keyboard, and it stays so in the view', async ({ page }) => {
  await open(page)
  await showDisplay(page)
  expect(await listed(page)).toEqual(usual)
  await shownList(page).getByRole('button', { name: 'Hide Status' }).click()
  await expect(heading(page, 'Status')).toHaveCount(0)
  // What was hidden can be shown again, and the ID is never a question.
  const others = page.getByRole('list', { name: 'Not in the table' })
  await expect(others.getByRole('button', { name: 'Show Status' })).toBeVisible()
  await expect(others.getByRole('button', { name: /^Show (ID|Issue)$/ })).toHaveCount(0)
  await others.getByRole('button', { name: 'Show Priority' }).focus()
  await page.keyboard.press('Enter')
  await expect(heading(page, 'Priority')).toBeVisible()
  // The one that was pressed is gone, and the focus is on the next one.
  await expect(others.locator('[data-key="labels"]')).toBeFocused()
  expect(await kept(page)).toEqual({ columns: ['who', 'due', 'priority', 'own 1', 'own 2', 'own 3'], hidden: [] })

  // With the keys: the arrows lead to a line, and Tab to its grip and to "Hide".
  await toLine(page, 'Due')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  await expect(shownList(page).getByRole('button', { name: 'Hide Due' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(heading(page, 'Due')).toHaveCount(0)
  await expect(shownList(page).getByRole('row', { name: 'Priority' })).toBeFocused()

  await page.getByRole('button', { name: 'Back to the usual' }).click()
  await expect(heading(page, 'Status')).toBeVisible()
  expect(await kept(page)).toEqual({})
})

test('a column is moved by its grip, with the pointer and with the keys, and Esc leaves it', async ({ page }) => {
  await open(page)
  await showDisplay(page)
  const grip = (name: string) => shownList(page).getByRole('button', { name: `Move ${name}` })
  await toLine(page, 'Hours saved')
  await page.keyboard.press('Tab')
  await expect(grip('Hours saved')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: 'Insert between Hours saved and Show me first' })).toBeFocused()
  // Only the move is given up. "Display" stays open.
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: /^Insert/ })).toHaveCount(0)
  await expect(shownList(page)).toBeVisible()
  expect(await listed(page)).toEqual(usual)
  expect(await kept(page)).toEqual({})

  await toLine(page, 'Hours saved')
  await page.keyboard.press('Tab')
  await expect(grip('Hours saved')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: 'Insert between Hours saved and Show me first' })).toBeFocused()
  for (let i = 0; i < 2; i++) await page.keyboard.press('ArrowUp')
  await page.keyboard.press('Enter')
  await expect.poll(() => listed(page)).toEqual(['Status', 'Who has it', 'Due', 'Hours saved', 'How much it helps', 'Show me first'])
  await expect.poll(() => headings(page)).toEqual(['ID', 'Issue', 'Status', 'Who has it', 'Due', 'Hours saved', 'How much it helps', 'Show me first'])

  const [from, to] = [await grip('Show me first').boundingBox(), await shownList(page).getByRole('row', { name: 'Status' }).boundingBox()]
  if (!from || !to) throw new Error('There is no line.')
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(to.x + 60, to.y + 12, { steps: 6 })
  await page.mouse.move(to.x + 60, to.y + 2, { steps: 3 })
  // It is let go where a line shows that it would come.
  await expect(shownList(page).locator('[data-drop-target]')).toHaveCount(1)
  await page.mouse.up()
  await expect.poll(() => listed(page)).toEqual(['Show me first', 'Status', 'Who has it', 'Due', 'Hours saved', 'How much it helps'])
  expect((await kept(page)).columns).toEqual(['own 3', 'status', 'who', 'due', 'own 2', 'own 1'])
})

for (const place of ['Move Status', 'Hide Status', 'Show Priority']) {
  test(`Esc closes "Display" from "${place}"`, async ({ page }) => {
    await open(page)
    await showDisplay(page)
    await page.getByRole('button', { name: place }).focus()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog', { name: 'Display' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Display' })).toBeFocused()
  })
}

test('Esc gives up a move first, and closes "Display" after that', async ({ page }) => {
  await open(page)
  await showDisplay(page)
  await toLine(page, 'Due')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: 'Insert between Due and How much it helps' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(shownList(page).getByRole('button', { name: 'Move Due' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog', { name: 'Display' })).toHaveCount(0)
})

for (const { gone, next } of [{ gone: 'Hours saved', next: 'Show me first' }, { gone: 'Show me first', next: 'Hours saved' }]) {
  test(`a column that goes away while it is moved leaves the focus on the nearest line: ${gone}`, async ({ page }) => {
    await open(page)
    await showDisplay(page)
    await toLine(page, gone)
    await page.keyboard.press('Tab')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('button', { name: /^Insert/ }).first()).toBeAttached()
    await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? '')).toMatch(/^Insert/)
    // Another window takes the field away.
    await page.evaluate((name) => {
      const { table } = window as unknown as Page_
      const all = ['How much it helps', 'Hours saved', 'Show me first'].map((one, i) => ({ id: i + 1, team: null, name: one, kind: 'text' as const, choices: [], agents_may_set: true, position: i }))
      table.give({ fields: all.filter((one) => one.name !== name) })
    }, gone)
    await expect(shownList(page).getByRole('row', { name: gone })).toHaveCount(0)
    await expect(shownList(page).getByRole('row', { name: next })).toBeFocused()
    // The keys do what they always do, once they have rested.
    await expect(async () => {
      await page.keyboard.press('Home')
      await expect(shownList(page).getByRole('row', { name: 'Status' })).toBeFocused({ timeout: 700 })
    }).toPass()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog', { name: 'Display' })).toHaveCount(0)
  })
}

test('"Back to the usual" takes back the widths too', async ({ page }) => {
  await open(page)
  await give(page, { table: { widths: { due: 200 } } })
  const width = async () => Math.round((await heading(page, 'Due').boundingBox())?.width ?? 0)
  await expect.poll(width).toBe(200)
  await showDisplay(page)
  await page.getByRole('button', { name: 'Back to the usual' }).click()
  await expect.poll(width).toBe(80)
  expect(await kept(page)).toEqual({})
})

test('a wide title leaves room for the others in a small window, and stays as wide as it was chosen', async ({ page }) => {
  await open(page)
  await give(page, { table: { widths: { title: 750 } } })
  const right = async () => {
    const [box, title] = [await page.locator('.table').boundingBox(), await heading(page, 'Issue').boundingBox()]
    return box && title ? Math.round(box.x + box.width - title.x - title.width) : NaN
  }
  const wide = async () => Math.round((await heading(page, 'Issue').boundingBox())?.width ?? 0)
  await expect.poll(wide).toBe(750)
  await page.setViewportSize({ width: 726, height: 575 })
  await expect.poll(right).toBe(160)
  // The others come into sight, one after the other.
  await goTo(page, 'TST-14', 'own 2')
  await expect(cell(page, 'TST-14', 'own 2')).toBeInViewport({ ratio: 1 })
  // Somebody makes another column wider there. That says nothing about the title.
  await widen(page)
  await expect.poll(async () => (await kept(page)).widths?.['due']).toBeGreaterThan(76)
  expect((await kept(page)).widths?.['title']).toBe(750)
  await page.setViewportSize({ width: 1202, height: 860 })
  await expect.poll(wide).toBe(750)
})

test('going left, no cell is covered after a small window became big either', async ({ page }) => {
  await page.setViewportSize({ width: 726, height: 575 })
  await open(page, { all: '' })
  await expect(heading(page, 'ID')).toHaveCount(0)
  await page.setViewportSize({ width: 1202, height: 860 })
  await expect(heading(page, 'ID')).toBeVisible()
  const stays = () => page.locator('.table').evaluate((one) => {
    const edge = one.querySelector('[data-heading="title"]')?.closest('.table-heading')?.getBoundingClientRect().right ?? 0
    return Math.round(parseFloat(getComputedStyle(one).scrollPaddingLeft) - (edge - one.getBoundingClientRect().left))
  })
  await expect.poll(stays).toBe(0)
})

test('a small window has fewer columns until somebody chooses, and "Display" says so', async ({ page }) => {
  await page.setViewportSize({ width: 726, height: 575 })
  await open(page)
  // As it is drawn, and nothing pushes the button for another field out of sight.
  await expect.poll(() => headings(page)).toEqual(['Issue', 'Who has it', 'Due', 'How much it helps', 'Hours saved'])
  await expect(page.getByRole('button', { name: 'Add a field' })).toBeInViewport({ ratio: 1 })
  await showDisplay(page)
  expect(await listed(page)).toEqual(['Who has it', 'Due', 'How much it helps', 'Hours saved'])
  await page.getByRole('button', { name: 'Show Status' }).click()
  await expect(heading(page, 'Status')).toBeVisible()
  expect(await kept(page)).toEqual({ columns: ['status', 'who', 'due', 'own 1', 'own 2', 'own 3'], hidden: [] })
})

test('showing or moving a column in a small window doesn’t hide what the small window left out', async ({ page }) => {
  await page.setViewportSize({ width: 726, height: 575 })
  await open(page)
  await expect.poll(() => headings(page)).toEqual(['Issue', 'Who has it', 'Due', 'How much it helps', 'Hours saved'])
  await showDisplay(page)
  await page.getByRole('button', { name: 'Show Priority' }).click()
  expect(await kept(page)).toEqual({ columns: ['status', 'who', 'due', 'priority', 'own 1', 'own 2', 'own 3'], hidden: [] })
  await page.keyboard.press('Escape')
  await page.setViewportSize({ width: 1202, height: 860 })
  for (const name of ['Status', 'Priority', 'Show me first']) await expect(heading(page, name)).toBeVisible()

  await showDisplay(page)
  await page.getByRole('button', { name: 'Back to the usual' }).click()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog', { name: 'Display' })).toHaveCount(0)
  await page.setViewportSize({ width: 726, height: 575 })
  await expect.poll(() => headings(page)).toEqual(['Issue', 'Who has it', 'Due', 'How much it helps', 'Hours saved'])
  await showDisplay(page)
  await toLine(page, 'Due')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: 'Insert between Due and How much it helps' })).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('button', { name: 'Insert between How much it helps and Hours saved' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect.poll(() => kept(page)).toEqual({ columns: ['status', 'who', 'own 1', 'due', 'own 2', 'own 3'], hidden: [] })
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog', { name: 'Display' })).toHaveCount(0)
  await page.setViewportSize({ width: 1202, height: 860 })
  for (const name of ['Status', 'Show me first']) await expect(heading(page, name)).toBeVisible()
})

test('the columns stand in the order that the view has', async ({ page }) => {
  await open(page)
  await give(page, { table: { columns: ['own 2', 'due', 'status'], hidden: ['own 1', 'own 3'] } })
  await expect.poll(() => page.getByRole('columnheader').allTextContents()).toEqual(['Select', 'ID', 'Issue', 'Hours saved', 'Due', 'Status', ''])
})

test('Space and an arrow on the edge of a column do not resize it before Enter', async ({ page }) => {
  await open(page)
  const due = heading(page, 'Due')
  const width = async () => Math.round((await due.boundingBox())?.width ?? 0)
  const was = await width()
  for (const key of ['Space', 'ArrowRight']) {
    await page.getByRole('slider', { name: 'Width of Due' }).focus()
    await page.keyboard.press(key)
    await pictures(page)
    expect(await width()).toBe(was)
    expect((await kept(page)).widths).toBeUndefined()
  }
})

test('a column is made wider with the pointer and with the keys, and stays so in the view', async ({ page }) => {
  await open(page)
  const due = heading(page, 'Due')
  const width = async () => Math.round((await due.boundingBox())?.width ?? 0)
  const was = await width()
  const edge = await due.boundingBox()
  if (!edge) throw new Error('There is no heading.')
  await page.mouse.move(edge.x + edge.width - 4, edge.y + 18)
  await page.mouse.down()
  await page.mouse.move(edge.x + edge.width + 36, edge.y + 18, { steps: 5 })
  await page.mouse.up()
  await expect.poll(width).toBe(was + 40)
  // Nothing else has a width of its own now, so the title still takes what is left. And nothing
  // says which columns show.
  expect(await kept(page)).toEqual({ widths: { due: was + 40 } })

  await page.getByRole('slider', { name: 'Width of Due' }).focus()
  await page.keyboard.press('Enter')
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Enter')
  await expect.poll(width).toBe(was + 70)
  expect(await kept(page)).toEqual({ widths: { due: was + 70 } })
})

test('dragging a column saves only that column, even when the title width shifts during the drag', async ({ page }) => {
  await page.setViewportSize({ width: 1160, height: 640 })
  await open(page)
  await give(page, { table: { columns: ['due'], hidden: ['own 1', 'own 2', 'own 3'] } })
  await expect(heading(page, 'Status')).toHaveCount(0)
  const title = heading(page, 'Issue')
  const due = heading(page, 'Due')
  const widthOf = async (one: Locator) => Math.round((await one.boundingBox())?.width ?? 0)
  await expect.poll(() => widthOf(title)).toBeGreaterThan(800)
  const titleBefore = await widthOf(title)
  const was = await widthOf(due)
  const edge = await due.boundingBox()
  if (!edge) throw new Error('There is no heading.')
  await page.mouse.move(edge.x + edge.width - 4, edge.y + 18)
  await page.mouse.down()
  await page.mouse.move(edge.x + edge.width + 12, edge.y + 18, { steps: 3 })
  // Narrowing the window mid-drag clamps the title width, which must not hijack the save.
  await page.setViewportSize({ width: 1120, height: 640 })
  await expect.poll(() => widthOf(title)).toBeLessThan(titleBefore - 20)
  await page.mouse.move(edge.x + edge.width + 26, edge.y + 18, { steps: 3 })
  await page.mouse.up()
  await expect.poll(() => widthOf(due)).toBe(was + 30)
  expect((await kept(page)).widths).toEqual({ due: was + 30 })
  // The title was not saved and still takes what is left when the window widens.
  await page.setViewportSize({ width: 1202, height: 640 })
  await expect.poll(() => widthOf(title)).toBeGreaterThan(titleBefore)
})

test('the edge between two columns is 24 px wide, its line stays 2 px, and it never covers sorting', async ({ page }) => {
  await open(page)
  const metrics = await page.locator('.table-heading:has(.table-resizer)').evaluateAll((all) =>
    all.map((one) => {
      const name = one.querySelector<HTMLElement>('.table-name')
      const resizer = one.querySelector<HTMLElement>('.table-resizer')
      if (!name || !resizer) throw new Error('Heading is missing its label or resizer.')
      const [nameBox, resizerBox] = [name.getBoundingClientRect(), resizer.getBoundingClientRect()]
      const lineWidth = parseFloat(getComputedStyle(resizer, '::after').width)
      const hitName = document.elementFromPoint(nameBox.right - 2, nameBox.top + nameBox.height / 2)
      const hitResizer = document.elementFromPoint(resizerBox.left + 2, resizerBox.top + resizerBox.height / 2)
      return {
        resizerWidth: Math.round(resizerBox.width),
        lineWidth,
        overlaps: nameBox.right > resizerBox.left + 0.5,
        nameHit: hitName !== null && name.contains(hitName),
        resizerHit: hitResizer !== null && resizer.contains(hitResizer),
      }
    }),
  )
  expect(metrics.length).toBeGreaterThan(4)
  for (const one of metrics) {
    expect(one).toEqual({ resizerWidth: 24, lineWidth: 2, overlaps: false, nameHit: true, resizerHit: true })
  }
  // Clicking the right edge of a heading label sorts, while dragging the left edge of the 24 px resizer widens.
  const due = heading(page, 'Due')
  const nameBox = await due.locator('.table-name').boundingBox()
  if (!nameBox) throw new Error('There is no heading label.')
  await page.mouse.click(nameBox.x + nameBox.width - 3, nameBox.y + nameBox.height / 2)
  await expect(due).toHaveAttribute('aria-sort', 'descending')

  const hours = heading(page, 'Hours saved')
  const was = Math.round((await hours.boundingBox())?.width ?? 0)
  const resizerBox = await hours.locator('.table-resizer').boundingBox()
  if (!resizerBox) throw new Error('There is no resizer.')
  await page.mouse.move(resizerBox.x + 3, resizerBox.y + resizerBox.height / 2)
  await page.mouse.down()
  await page.mouse.move(resizerBox.x + 33, resizerBox.y + resizerBox.height / 2, { steps: 4 })
  await page.mouse.up()
  await expect.poll(async () => Math.round((await hours.boundingBox())?.width ?? 0)).toBe(was + 30)
  expect((await kept(page)).widths).toEqual({ 'own 2': was + 30 })
})

/** With the keys alone: up from a cell to the heading of its column, and on to the edge. */
const widen = async (page: Page) => {
  await goTo(page, 'TST-21', 'due')
  for (const key of ['ArrowUp', 'ArrowUp', 'ArrowRight']) await page.keyboard.press(key)
  await expect(page.getByRole('slider', { name: 'Width of Due' })).toBeFocused()
  for (const key of ['Enter', 'ArrowRight', 'Enter']) await page.keyboard.press(key)
}

test('a column made wider in a small window changes nothing else in a big one', async ({ page }) => {
  await page.setViewportSize({ width: 726, height: 575 })
  await open(page)
  await expect(heading(page, 'ID')).toHaveCount(0)
  await widen(page)
  await expect.poll(async () => (await kept(page)).widths?.['due']).toBeGreaterThan(76)
  await expect(heading(page, 'ID')).toHaveCount(0)
  await page.setViewportSize({ width: 1202, height: 860 })
  for (const name of ['ID', 'Status']) await expect(heading(page, name)).toBeVisible()
})

for (const before of ['a column was made wider', 'a column was hidden']) {
  test(`a new field is a column at once, also after ${before}`, async ({ page }) => {
    await open(page)
    if (before.includes('wider')) {
      await widen(page)
      await expect.poll(async () => (await kept(page)).widths?.['due']).toBeGreaterThan(80)
    } else {
      await showDisplay(page)
      await shownList(page).getByRole('button', { name: 'Hide Status' }).click()
      // The line went with its button, so the focus is on the next one, and Esc is heard there.
      await expect(shownList(page).getByRole('row', { name: 'Who has it' })).toBeFocused()
      await page.keyboard.press('Escape')
    }
    await page.getByRole('button', { name: 'Add a field' }).click()
    await field(page, 'What is it called?').fill('Size')
    await dialog(page).getByRole('button', { name: 'Add the field' }).click()
    await expect(heading(page, 'Size')).toBeVisible()
  })
}

test('a heading sorts, a field of one’s own too, and what is empty stays last', async ({ page }) => {
  await open(page)
  const hours = () => page.locator('[data-issue]').evaluateAll((all) => all.slice(0, 5).map((one) => one.querySelector('[data-column="own 2"]')?.textContent))
  await heading(page, 'Hours saved').click()
  await expect(heading(page, 'Hours saved')).toHaveAttribute('aria-sort', 'ascending')
  await expect.poll(hours).toEqual(['2', '3', '4', '6', '12'])
  await heading(page, 'Hours saved').locator('.table-name').focus()
  await page.keyboard.press('Enter')
  await expect(heading(page, 'Hours saved')).toHaveAttribute('aria-sort', 'descending')
  await expect.poll(hours).toEqual(['12', '6', '4', '3', '2'])
  expect((await kept(page)).sort).toEqual({ by: 'own 2', isDown: true })
  // "Display" says so, and leads back to an order that a list has.
  await page.getByRole('button', { name: 'Display' }).click()
  await expect(page.getByRole('button', { name: /Sort by/ })).toContainText('Hours saved')
  await page.keyboard.press('Escape')
  await heading(page, 'Due').click()
  expect((await kept(page)).sort).toBeUndefined()
  expect(await page.evaluate(() => (window as unknown as Page_).table.view.sortBy)).toBe('due')

  await heading(page, 'How much it helps').click()
  // Of the five in progress, one has nothing there.
  await expect.poll(async () => (await ids(page))[4]).toBe('TST-15')
  await heading(page, 'How much it helps').locator('.table-name').press('Enter')
  await expect.poll(async () => (await ids(page))[4]).toBe('TST-15')
})

test('groups fold with a press and with the keys, and what is folded isn’t changed', async ({ page }) => {
  await open(page)
  const fold = page.getByRole('button', { name: 'Fold In progress' })
  await fold.click()
  await expect(row(page, 'TST-14')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Open In progress' })).toHaveAttribute('aria-expanded', 'false')
  // Its sum still stands there.
  await expect(page.getByText('27 hours saved')).toBeVisible()
  await goTo(page, 'TST-12', 'title')
  await page.keyboard.press(selectAll)
  await expect(page.getByRole('status').filter({ hasText: '10 selected' })).toBeVisible()
  await page.keyboard.press('Escape')
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('Enter')
  await expect(row(page, 'TST-12')).toHaveCount(0)
  await page.keyboard.press('Enter')
  await expect(row(page, 'TST-12')).toBeVisible()
})

// ---------- The rest ----------

test('another field is another entry in the list of columns, and nothing else', async ({ page }) => {
  await open(page)
  await page.evaluate(() => {
    const { table } = window as unknown as Page_
    const made: OwnField = { id: 9, team: null, name: 'Made up just now', kind: 'number', choices: [], agents_may_set: false, position: 9 }
    table.give({ fields: [made] })
  })
  await expect(heading(page, 'Made up just now')).toBeVisible()
  await cell(page, 'TST-14', 'own 9').click()
  await field(page, 'Made up just now of TST-14').fill('3')
  await page.keyboard.press('Enter')
  await expect(page.getByText('3 made up just now')).toBeVisible()
  expect(await sent(page)).toEqual([['TST-14 own {"9":3}']])
})

test('a letter is a shortcut, and leads to no row that begins with it', async ({ page }) => {
  await open(page)
  await goTo(page, 'TST-14', 'due')
  await page.evaluate(() => {
    const heard: string[] = []
    Object.assign(window, { heard })
    window.addEventListener('keydown', ({ key, defaultPrevented }) => heard.push(`${key}${defaultPrevented ? ' used' : ''}`))
  })
  // S, P, L, A and X are for the issue itself.
  const letters = [...Array.from('bcdefghijkmnoqrtuvwyz'), '/', '?']
  for (const letter of letters) await page.keyboard.press(letter)
  expect(await at(page)).toBe('TST-14 due')
  expect(await page.evaluate(() => (window as unknown as { heard: string[] }).heard)).toEqual(letters)
  // X and the letters of an issue count on a cell, as on a row of the list.
  await page.keyboard.press('x')
  await expect(row(page, 'TST-14')).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('x')
  await page.keyboard.press('p')
  await expect(page.getByRole('menu', { name: 'Priority of TST-14' })).toBeVisible()
  await page.keyboard.press('Escape')
  await isAt(page, 'TST-14 due')
})

test('a press on the ID, the title or who has it opens the issue, and so does Enter on the row', async ({ page }) => {
  await open(page)
  const opened = () => page.evaluate(() => (window as unknown as Page_).table.opened)
  await cell(page, 'TST-14', 'title').click()
  await cell(page, 'TST-15', 'id').click()
  await cell(page, 'TST-34', 'who').click()
  expect(await opened()).toEqual(['TST-14', 'TST-15', 'TST-34'])
  await goTo(page, 'TST-12', 'id')
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('ArrowLeft')
  await isAt(page, 'TST-12')
  await page.keyboard.press('Enter')
  expect(await opened()).toEqual(['TST-14', 'TST-15', 'TST-34', 'TST-12'])
})

test('when the server goes away, other issues and the arrows still work and the draft comes back', async ({ page }) => {
  await open(page)
  await cell(page, 'TST-14', 'own 2').click()
  const hours = field(page, 'Hours saved of TST-14')
  await hours.fill('9')
  await give(page, { off: 'Not while Nonlinear doesn’t answer' })
  await pictures(page)
  // A field goes on taking letters then, and only saving waits.
  await page.keyboard.type('5')
  await expect(hours).toHaveValue('95')
  await cell(page, 'TST-15', 'title').click()
  await expect(hours).toHaveCount(0)
  expect(await page.evaluate(() => (window as unknown as Page_).table.opened)).toEqual(['TST-15'])
  await expect(page.getByText('It is kept as a draft. You wrote: “95”')).toBeVisible()
  await goTo(page, 'TST-15', 'own 2')
  await page.keyboard.press('ArrowUp')
  await isAt(page, 'TST-14 own 2')
  await give(page, { off: null })
  await pictures(page)
  await page.keyboard.press('Enter')
  await expect(hours).toHaveValue('95')
  await page.keyboard.press('Escape')
  await expect.poll(() => drafts(page)).toEqual([])
  expect(await sent(page)).toEqual([])
})

test('while nothing can be changed, a cell says why and stays closed, and words that were typed stay', async ({ page }) => {
  await open(page)
  await cell(page, 'TST-14', 'own 2').click()
  await field(page, 'Hours saved of TST-14').fill('9')
  await give(page, { off: 'Not while Nonlinear doesn’t answer' })
  await page.keyboard.press('Enter')
  await expect(field(page, 'Hours saved of TST-14')).toHaveValue('9')
  expect(await sent(page)).toEqual([])
  await give(page, { off: null })
  await page.keyboard.press('Enter')
  expect(await sent(page)).toEqual([['TST-14 own {"2":9}']])
  await give(page, { off: 'Not while Nonlinear doesn’t answer' })
  await cell(page, 'TST-14', 'own 1').click()
  await expect(page.getByText('Not while Nonlinear doesn’t answer').filter({ visible: true }).first()).toBeVisible()
  await expect(menu(page)).toHaveCount(0)
})

test('while there is no issue at all, it says what to do', async ({ page }) => {
  await open(page, { empty: '' })
  await expect(page.getByRole('heading', { name: 'No issues here yet' })).toBeVisible()
  await expect(page.getByText('Write down one thing that needs doing. You or an agent can pick it up.')).toBeVisible()
  await expectNoBarriers(page)
  await page.getByRole('button', { name: 'New issue' }).click()
  await expect(page.getByText('This would open “New issue”')).toBeVisible()
})

// ---------- "A field of your own" ----------

const dialog = (page: Page) => page.getByRole('dialog', { name: 'A field of your own' })
const choices = (page: Page) => dialog(page).getByRole('textbox', { name: 'Name of the choice' })
const named = (page: Page) => choices(page).evaluateAll((all) => all.map((one) => (one as HTMLInputElement).value))

for (const mode of ['light', 'dark']) {
  test(`a field of one’s own can be read, ${mode}`, async ({ page }) => {
    const said = await open(page, { field: '', mode })
    await dialog(page).getByRole('radio', { name: 'One choice' }).click()
    await expectNoBarriers(page, '.dialog-frame')
    await dialog(page).getByRole('button', { name: /^Color of/ }).click()
    await expect(menu(page)).toBeVisible()
    await expectNoBarriers(page, '.pop')
    expect(said).toEqual([])
  })
}

test('a field with choices is made with the keys alone, and it is a column at once', async ({ page }) => {
  await open(page)
  // Up over the head of the first group to the headings, and the last one is the button.
  await goTo(page, 'TST-21', 'due')
  for (const key of ['ArrowUp', 'ArrowUp', 'End']) await page.keyboard.press(key)
  await expect(page.getByRole('button', { name: 'Add a field' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(field(page, 'What is it called?')).toBeFocused()
  const add = dialog(page).getByRole('button', { name: 'Add the field' })
  await expect(add).toBeDisabled()
  await page.keyboard.insertText('Size')
  await dialog(page).getByRole('radio', { name: 'One choice' }).focus()
  await page.keyboard.press('Space')
  // It still has no choice.
  await expect(add).toBeDisabled()
  await choices(page).first().focus()
  await page.keyboard.insertText('Small')
  await page.keyboard.press('Enter')
  await expect(choices(page)).toHaveCount(2)
  await expect(choices(page).last()).toBeFocused()
  await page.keyboard.insertText('Big')
  expect(await named(page)).toEqual(['Small', 'Big'])
  // The second one goes above the first with the keys of its grip.
  await dialog(page).getByRole('button', { name: 'Move Big' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: 'Insert between Small and Big' })).toBeFocused()
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('Enter')
  await expect.poll(() => named(page)).toEqual(['Big', 'Small'])
  // React Aria gives the focus to the list once more, a twentieth of a second after the move. No hand
  // is at the button by then, but a test is.
  await expect(async () => {
    await add.focus()
    await page.keyboard.press('Enter')
    await expect(dialog(page)).toHaveCount(0, { timeout: 500 })
  }).toPass()
  await expect(heading(page, 'Size')).toHaveCount(1)
  await cell(page, 'TST-14', 'own 4').click()
  await expect(menu(page).getByRole('menuitemradio')).toHaveText([/^Big/, /^Small/])
})

for (const place of ['Move Small', 'Color of Small: Moss', 'Take Small away', 'its name']) {
  test(`Esc closes "A field of your own" from every place of a choice: ${place}`, async ({ page }) => {
    await open(page, { field: '' })
    await dialog(page).getByRole('radio', { name: 'One choice' }).click()
    await choices(page).first().fill('Small')
    const there = place === 'its name' ? choices(page).first() : dialog(page).getByRole('button', { name: place.startsWith('Color') ? /^Color of Small/ : place })
    await there.focus()
    if (place.startsWith('Color')) {
      // What is open in it closes first.
      await page.keyboard.press('Enter')
      await expect(menu(page)).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(menu(page)).toHaveCount(0)
      await expect(dialog(page)).toBeVisible()
      await expect(there).toBeFocused()
    }
    await page.keyboard.press('Escape')
    await expect(dialog(page)).toHaveCount(0)
    // What was written stays.
    await page.getByRole('button', { name: 'Add a field' }).click()
    await expect.poll(() => named(page)).toEqual(['Small'])
  })
}

test('"Cancel" keeps what was written, and a name that is taken says so', async ({ page }) => {
  await open(page)
  const plus = page.getByRole('button', { name: 'Add a field' })
  await plus.click()
  await field(page, 'What is it called?').fill('hours SAVED')
  await expect(dialog(page).getByText('There is a field with this name already. Give it another one.')).toBeVisible()
  await expect(dialog(page).getByRole('button', { name: 'Add the field' })).toBeDisabled()
  await dialog(page).getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog(page)).toHaveCount(0)
  await expect(plus).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(field(page, 'What is it called?')).toHaveValue('hours SAVED')
})
