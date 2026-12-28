import type { Locator, Page } from '@playwright/test'
import type { NewIssue } from '../src/wire/NewIssue.ts'
import { expect, expectRefusalIsSaid, test, type Asks, type Nonlinear } from './nonlinear.ts'

// The window with its real screens, on a real server with a real database: the page that ships.

const asks = (title: string, more: Partial<NewIssue> = {}): NewIssue => ({
  team: 'TST', title, description: '', kind: 'feature', area: null, priority: 0, project: null, parent: null, labels: [],
  done_means: [], touches: [], outside: false, status: null, owners: [], due_on: null, files: [], ...more,
})
const file = (call: Asks['call'], title: string, more?: Partial<NewIssue>) => call({ create: { issue: asks(title, more), anyway: true } })
const row = (page: Page, id: string) => page.locator(`[data-issue="${id}"]`)
const column = (page: Page, name: string) => page.locator('.issue-column').filter({ has: page.getByRole('heading', { level: 2, name }) })
/** What the server has. */
const there = (nonlinear: Nonlinear, id: string) => nonlinear.call({ view: { id } })
const has = (nonlinear: Nonlinear, id: string) => ({
  toBe: (what: Partial<Awaited<ReturnType<typeof there>>>) => expect.poll(() => there(nonlinear, id)).toMatchObject(what),
})
const heading = (page: Page, name: string | RegExp) => page.getByRole('heading', { name, level: 1 })
/** In whatever menu is open. */
const choose = async (page: Page, name: string) => {
  const line = page.locator('.pop').getByRole('menuitemradio', { name }).or(page.locator('.pop').getByRole('menuitemcheckbox', { name }))
  // What has just come up under a pointer that hasn't moved takes no press.
  await page.mouse.move(3, 3)
  await line.click()
}
/** As a hand does it: the page hears of it on the way, and it is let go once the page says where
    it would land. */
async function drag(card: Locator, to: Locator, at?: { x: number; y: number }) {
  const page = card.page()
  await card.hover()
  await page.mouse.down()
  const box = await to.boundingBox()
  if (!box) throw new Error('There is nothing to drag it to')
  const [x, y] = [box.x + (at?.x ?? box.width / 2), box.y + (at?.y ?? box.height / 2)]
  await page.mouse.move(x, y + 4, { steps: 6 })
  await expect(async () => {
    await page.mouse.move(x + 1, y)
    await page.mouse.move(x, y)
    await expect(page.locator('[data-drop-target]').first()).toBeAttached({ timeout: 200 })
  }).toPass()
  await page.mouse.up()
}
const board = (page: Page) => page.getByRole('radio', { name: 'Board' }).click({ force: true })
/** Keys of a line rest for a moment after somebody else changed the list: longer than that. */
const seen = (page: Page) => page.waitForTimeout(500)
const inOrder = (its: Locator) => its.locator('[data-issue]').evaluateAll((all) => all.map((one) => (one as HTMLElement).dataset['issue']))
const statusNamed = async (nonlinear: Nonlinear, name: string) => {
  const { teams } = await nonlinear.call({ window: 'basics' })
  const found = teams[0]?.statuses.find((one) => one.name === name)?.id
  if (found === undefined) throw new Error(`There is no status ${name}`)
  return found
}
/** Two issues that somebody can take. */
async function two(nonlinear: Nonlinear) {
  const todo = await statusNamed(nonlinear, 'To do')
  const first = await file(nonlinear.call, 'Dye the wool', { status: todo })
  const second = await file(nonlinear.call, 'Card the fleece', { status: todo })
  return { first, second }
}

test.describe('the list and the board', () => {
  test('the window opens on the issues of the last team, and what is filed shows there by itself', async ({ nonlinear, openWindow }) => {
    const page = await openWindow()
    await expect(heading(page, 'All issues')).toBeVisible()
    await expect(page.getByText('Nothing here yet')).toBeVisible()
    expect(new URL(page.url()).pathname).toBe('/team/TST/issues')
    const agent = await nonlinear.asAgent('agent-a')
    const [first, second] = [await file(agent.call, 'Dye the wool'), await file(nonlinear.call, 'Card the fleece')]
    await expect(row(page, first)).toContainText('Dye the wool')
    await expect(row(page, second)).toContainText('Card the fleece')
    await board(page)
    await expect(page.locator('.issue-card')).toHaveCount(2)
    expect(new URL(page.url()).search).toBe('?view=board')
  })

  test('without a team there is a sentence that says why', async ({ nonlinear, openWindow }) => {
    await nonlinear.call({ owner: { trash: [{ kind: 'team', id: 'TST' }] } })
    const page = await openWindow()
    await expect(heading(page, 'Nonlinear')).toBeVisible()
    await expect(page.getByText('There is no team yet')).toBeVisible()
  })

  test('status, priority, owner and labels change by keys and by mouse, and one press takes each back', async ({ nonlinear, openWindow }) => {
    await nonlinear.call({ owner: { add_label_to_team: { team: null, group: null, name: 'Urgent wool', color: null } as never } })
    const { first, second } = await two(nonlinear)
    const page = await openWindow()
    await expect(row(page, second)).toBeVisible()
    await seen(page)
    await row(page, first).focus()
    await page.keyboard.press('p')
    await choose(page, 'High')
    await has(nonlinear, first).toBe({ priority: 2 })
    await expect(row(page, first)).toBeFocused()
    await page.keyboard.press('s')
    await choose(page, 'In progress')
    await has(nonlinear, first).toBe({ status: 'In progress' })
    await expect(row(page, first)).toBeFocused()
    await page.keyboard.press('a')
    await choose(page, 'agent-b')
    await has(nonlinear, first).toBe({ owners: ['agent-b'] })
    await page.keyboard.press('Escape')
    await expect(row(page, first)).toBeFocused()
    await page.keyboard.press('l')
    await choose(page, 'Urgent wool')
    await has(nonlinear, first).toBe({ labels: ['Urgent wool'] })
    await page.keyboard.press('Escape')
    await expect(row(page, first)).toBeFocused()
    // Several at once, with the mouse, in one call.
    await row(page, first).click({ modifiers: ['Meta'] })
    await row(page, second).click({ modifiers: ['Meta'] })
    await page.getByRole('toolbar', { name: '2 issues selected' }).getByRole('button', { name: /^Priority/ }).click()
    // The messages about the changes before stand there too, and lie behind the menu.
    await expect(page.locator('.toast')).not.toHaveCount(0)
    await page.mouse.move(3, 3)
    await page.locator('.pop').getByRole('menuitemradio', { name: 'Low' }).click({ timeout: 2_000 })
    await has(nonlinear, first).toBe({ priority: 4 })
    await has(nonlinear, second).toBe({ priority: 4 })
    const message = page.locator('.toast').filter({ hasText: 'The priority of 2 issues was changed.' })
    await message.getByRole('button', { name: 'Undo' }).click()
    await has(nonlinear, first).toBe({ priority: 2 })
    await has(nonlinear, second).toBe({ priority: 0 })
  })

  test('a card goes to another column, by the pointer and by the keys, and into a folded one', async ({ nonlinear, openWindow }) => {
    const { first, second } = await two(nonlinear)
    const page = await openWindow({ path: '/team/TST/issues?view=board' })
    await expect(row(page, first)).toBeVisible()
    await drag(row(page, first), column(page, 'In progress').locator('.issue-cards'))
    await has(nonlinear, first).toBe({ status: 'In progress' })
    await expect(column(page, 'In progress').locator(`[data-issue="${first}"]`)).toBeVisible()
    // A drop chooses nothing, and the next press counts, though WebKit forgets to say that it begins.
    await expect(page.getByRole('toolbar')).toHaveCount(0)
    const filter = await page.getByRole('button', { name: 'Filter' }).boundingBox()
    if (!filter) throw new Error('There is no such button')
    // By its place: the menu opens as the press begins, and Playwright takes that for something in the way.
    await page.mouse.click(filter.x + 20, filter.y + 10)
    await expect(page.locator('.pop')).toHaveCount(1)
    await page.keyboard.press('Escape')
    await expect(page.locator('.pop')).toHaveCount(0)
    // With the keys: picked up, one to the right, above the other one, put down.
    await seen(page)
    await row(page, second).focus()
    await page.keyboard.press('Space')
    const said = page.locator('p[role=status].unseen')
    await expect(said).toContainText(`${second} is picked up. To do, 1 of 1.`)
    await page.keyboard.press('ArrowRight')
    await expect(said).toHaveText('In progress, 1 of 2')
    await page.keyboard.press('ArrowDown')
    await expect(said).toHaveText('In progress, 2 of 2')
    await has(nonlinear, second).toBe({ status: 'To do' })
    await page.keyboard.press('Space')
    await has(nonlinear, second).toBe({ status: 'In progress' })
    await expect.poll(() => inOrder(column(page, 'In progress'))).toEqual([first, second])
    await expect(row(page, second)).toBeFocused()
    // Esc leaves it where it was.
    await page.keyboard.press('Space')
    await page.keyboard.press('ArrowUp')
    await expect.poll(() => inOrder(column(page, 'In progress'))).toEqual([second, first])
    await page.keyboard.press('Escape')
    await expect.poll(() => inOrder(column(page, 'In progress'))).toEqual([first, second])
    // Its place in the column by the pointer: right above the other one.
    await drag(row(page, second), row(page, first), { x: 60, y: 3 })
    await expect.poll(() => inOrder(column(page, 'In progress'))).toEqual([second, first])
    await expect.poll(async () => {
      const { rows } = await nonlinear.call({ window: { rows: { these: [first, second] } } })
      return [...rows].sort((a, b) => a.order - b.order).map(({ id }) => id)
    }).toEqual([second, first])
    await drag(row(page, first), page.locator('.issue-strip', { hasText: 'Done' }))
    await has(nonlinear, first).toBe({ status: 'Done' })
  })

  test('a card that an agent has is asked about before its claim ends', async ({ nonlinear, openWindow }) => {
    const { first } = await two(nonlinear)
    const agent = await nonlinear.asAgent('agent-a')
    await agent.call({ claim: { id: first, anyway: false, with: [] } })
    const page = await openWindow({ path: '/team/TST/issues?view=board' })
    await expect(column(page, 'In progress').locator(`[data-issue="${first}"]`)).toBeVisible()
    // Not to In review: the claim goes on there.
    await drag(row(page, first), column(page, 'In review').locator('.issue-cards'))
    await has(nonlinear, first).toBe({ status: 'In review' })
    await drag(row(page, first), column(page, 'To do').locator('.issue-cards'))
    const ask = page.getByRole('dialog', { name: 'agent-a has this' })
    await expect(ask).toBeVisible()
    await ask.getByRole('button', { name: 'Leave it' }).click()
    await expect(ask).toHaveCount(0)
    await has(nonlinear, first).toBe({ status: 'In review' })
    await page.mouse.move(5, 5)
    await drag(row(page, first), column(page, 'To do').locator('.issue-cards'))
    await ask.getByRole('button', { name: 'Move it, end the claim' }).click()
    await has(nonlinear, first).toBe({ status: 'To do', claim: null })
  })

  test('an agent moves a card while somebody holds it: it stays in the hand', async ({ nonlinear, openWindow }) => {
    const { first } = await two(nonlinear)
    const page = await openWindow({ path: '/team/TST/issues?view=board', mayComplain: true })
    await row(page, first).hover()
    await page.mouse.down()
    const to = await column(page, 'In review').boundingBox()
    if (!to) throw new Error('There is no such column')
    await page.mouse.move(to.x + 60, to.y + 120, { steps: 8 })
    const agent = await nonlinear.asAgent('agent-a')
    await agent.call({ claim: { id: first, anyway: false, with: [] } })
    await expect(column(page, 'To do').locator(`[data-issue="${first}"]`)).toContainText('agent-a')
    await page.mouse.move(to.x + 70, to.y + 130, { steps: 3 })
    await page.mouse.up()
    // The status was another one when it was picked up, so nothing is written over.
    await expect(page.getByRole('alertdialog', { name: /agent-a (has TST-1 now|changed the status before you)/ })).toBeVisible()
    await has(nonlinear, first).toBe({ status: 'In progress' })
  })

  test('two windows have two views, a new one begins with the last, and coming back leads to the same line', async ({ nonlinear, openWindow }) => {
    const { first, second } = await two(nonlinear)
    const [one, other] = [await openWindow(), await openWindow()]
    await expect(row(one, first)).toBeVisible()
    await expect(row(other, first)).toBeVisible()
    await one.getByRole('button', { name: 'Display' }).click()
    await one.getByRole('button', { name: 'Status Group by' }).click()
    await one.getByRole('option', { name: 'Priority' }).click()
    await expect(one.getByRole('listbox')).toHaveCount(0)
    await one.keyboard.press('Escape')
    await expect(one.locator('.pop')).toHaveCount(0)
    await expect(one.locator('.issue-group')).toContainText(['No priority'])
    await expect.poll(async () => (await nonlinear.call({ window: 'basics' })).prefs).toHaveProperty(['view.team-1', 'groupBy'], 'priority')
    // The other window keeps its own.
    await expect(other.locator('.issue-group')).toContainText(['To do'])
    const third = await openWindow()
    await expect(third.locator('.issue-group')).toContainText(['No priority'])

    await seen(one)
    await row(one, second).focus()
    await one.keyboard.press('Enter')
    await expect.poll(() => new URL(one.url()).pathname).toBe(`/issue/${second}`)
    await one.keyboard.press('Meta+[')
    await expect(row(one, second)).toBeFocused()
    await expect(one.locator('.issue-group')).toContainText(['No priority'])
  })

  test('at midnight an issue that was due that day is overdue, by itself', async ({ nonlinear, openWindow }) => {
    const [year, month, day] = [2027, 2, 10]
    const last = new Date(year, month - 1, day, 23, 59, 30)
    const id = await file(nonlinear.call, 'Dye the wool', { due_on: '2027-02-10' })
    // A page that is loaded anew ends the connection that it had.
    const page = await openWindow({ mayComplain: true })
    await page.clock.install({ time: last })
    await page.reload()
    await expect(row(page, id)).toBeVisible()
    await expect(row(page, id)).not.toContainText('Overdue')
    await page.clock.runFor(45_000)
    await expect(row(page, id)).toContainText('Overdue')
  })

  test('the trash says what is about to happen, and brings it back', async ({ nonlinear, openWindow }) => {
    const { first, second } = await two(nonlinear)
    const page = await openWindow()
    await row(page, first).click({ modifiers: ['Meta'] })
    await page.getByRole('toolbar').getByRole('button', { name: 'Trash' }).click()
    await page.getByRole('button', { name: 'Put in the trash' }).click()
    await expect(row(page, first)).toHaveCount(0)
    await expect(row(page, second)).toBeVisible()
    await page.locator('.toast').getByRole('button', { name: 'Undo' }).click()
    await expect(row(page, first)).toBeVisible()
  })

  test('issues move to another team with a new number, and it is said what stays behind', async ({ nonlinear, openWindow }) => {
    await nonlinear.call({ owner: { add_team: { prefix: 'WEB', name: 'Website' } } })
    const { first } = await two(nonlinear)
    const page = await openWindow()
    await row(page, first).click({ modifiers: ['Meta'] })
    await page.getByRole('toolbar').getByRole('button', { name: 'More' }).click()
    await page.getByRole('menuitem', { name: 'Move it to another team…' }).click()
    const dialog = page.getByRole('dialog', { name: `Move ${first} to another team` })
    await dialog.getByRole('button', { name: 'Move it to Website' }).click()
    await expect(dialog).toHaveCount(0)
    await expect(page.locator('.toast')).toContainText(`${first} is WEB-1 now, in Website.`)
    await expect(row(page, first)).toHaveCount(0)
  })

  test('what the server refuses is said, and shows as it was', async ({ nonlinear, openWindow }) => {
    const { first } = await two(nonlinear)
    const page = await openWindow({ mayComplain: true })
    await expect(row(page, first)).toBeVisible()
    await seen(page)
    await row(page, first).focus()
    await expectRefusalIsSaid(page, async () => {
      await page.keyboard.press('p')
      await choose(page, 'Urgent')
    })
    await expect(row(page, first).getByRole('img', { name: 'Urgent' })).toHaveCount(0)
  })
})
