import type { Locator, Page } from '@playwright/test'
import type { NewIssue } from '../src/wire/NewIssue.ts'
import { expect, expectRefusalIsSaid, test, type Nonlinear } from './nonlinear.ts'
import { button, choose, column, fact, field, file, has, heading, part, row, statusNamed, there, two } from './real-parts.ts'

// The window with its real screens, on a real server with a real database: the page that ships.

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

test.describe('the list and the board', () => {
  test('the issues of a team show, and what is filed comes by itself', async ({ nonlinear, openWindow }) => {
    const page = await openWindow({ path: '/team/TST/issues' })
    await expect(heading(page, 'All issues')).toBeVisible()
    await expect(page.getByText('Nothing here yet')).toBeVisible()
    const agent = await nonlinear.asAgent('agent-a')
    const [first, second] = [await file(agent.call, 'Dye the wool'), await file(nonlinear.call, 'Card the fleece')]
    await expect(row(page, first)).toContainText('Dye the wool')
    await expect(row(page, second)).toContainText('Card the fleece')
    await board(page)
    await expect(page.locator('.issue-card')).toHaveCount(2)
    expect(new URL(page.url()).search).toBe('?view=board')
  })

  test('without a team there is a sentence that says why, for whoever is through the first start', async ({ nonlinear, openWindow }) => {
    await nonlinear.call({ window: { set_pref: { key: 'welcome.step', value: 'over' } } })
    await nonlinear.call({ owner: { trash: [{ kind: 'team', id: 'TST' }] } })
    const page = await openWindow()
    await expect(heading(page, 'Nonlinear')).toBeVisible()
    await expect(page.getByText('There is no team yet')).toBeVisible()
  })

  test('status, priority, owner and labels change by keys and by mouse, and one press takes each back', async ({ nonlinear, openWindow }) => {
    await nonlinear.call({ owner: { add_label_to_team: { team: null, group: null, name: 'Urgent wool', color: null } as never } })
    const { first, second } = await two(nonlinear)
    const page = await openWindow({ path: '/team/TST/issues' })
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
    const [one, other] = [await openWindow({ path: '/team/TST/issues' }), await openWindow({ path: '/team/TST/issues' })]
    await expect(row(one, first)).toBeVisible()
    await expect(row(other, first)).toBeVisible()
    await one.evaluate(() => {
      const w = window as unknown as { log: string[] }
      w.log = []
      const name = (one: unknown) => one instanceof Element ? `${one.tagName}.${one.className.toString().slice(0, 40)}[${one.getAttribute('aria-label') ?? one.textContent?.slice(0, 20) ?? ''}]` : String(one)
      const add = (line: string) => { w.log.push(`${performance.now().toFixed(0)} ${line}`) }
      for (const what of ['focusin', 'focusout', 'pointerdown', 'pointerup', 'click'] as const) window.addEventListener(what, (event) => { add(`${what} ${name(event.target)} rel ${name((event as FocusEvent).relatedTarget)}`) }, true)
      const focus = HTMLElement.prototype.focus
      HTMLElement.prototype.focus = function (this: HTMLElement, how?: FocusOptions) {
        add(`focus() ${name(this)} by ${(new Error().stack ?? '').split('\n').slice(1, 6).map((l) => l.replace(/https?:.*\//, '')).join(' < ')}`)
        focus.call(this, how)
      }
      new MutationObserver((all) => { for (const { removedNodes, addedNodes } of all) { for (const n of removedNodes) if (n instanceof Element && (n.matches('.pop') || n.querySelector('.pop'))) add(`gone ${name(n)}`); for (const n of addedNodes) if (n instanceof Element && (n.matches('.pop') || n.querySelector('.pop'))) add(`came ${name(n)}`) } }).observe(document, { childList: true, subtree: true })
    })
    await one.getByRole('button', { name: 'Display' }).click()
    await one.getByRole('button', { name: 'Status Group by' }).click()
    await one.getByRole('option', { name: 'Priority' }).click()
    await one.waitForTimeout(1500)
    const is = await one.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.tagName)
    process.stdout.write(`\nIS ${String(is)}\n`)
    if (is !== 'Group by') process.stdout.write(`\nLOG>>\n${(await one.evaluate(() => (window as unknown as { log: string[] }).log)).join('\n')}\n<<LOG\n`)
    await expect(one.getByRole('button', { name: 'Priority Group by' })).toBeFocused({ timeout: 1000 })
    await one.keyboard.press('Escape')
    await expect(one.locator('.pop')).toHaveCount(0)
    await expect(one.locator('.issue-group')).toContainText(['No priority'])
    await expect.poll(async () => (await nonlinear.call({ window: 'basics' })).prefs).toHaveProperty(['view.team-1', 'groupBy'], 'priority')
    // The other window keeps its own.
    await expect(other.locator('.issue-group')).toContainText(['To do'])
    const third = await openWindow({ path: '/team/TST/issues' })
    await expect(third.locator('.issue-group')).toContainText(['No priority'])

    await seen(one)
    await row(one, second).focus()
    await one.keyboard.press('Enter')
    // The address can change before the issue has come. Go back only once its page is there.
    await expect(heading(one, 'Card the fleece')).toBeVisible()
    expect(new URL(one.url()).pathname).toBe(`/issue/${second}`)
    await one.keyboard.press('Meta+[')
    await expect(row(one, second)).toBeFocused()
    await expect(one.locator('.issue-group')).toContainText(['No priority'])
  })

  test('at midnight an issue that was due that day is overdue, by itself', async ({ nonlinear, openWindow }) => {
    const [year, month, day] = [2027, 2, 10]
    const last = new Date(year, month - 1, day, 23, 59, 30)
    const id = await file(nonlinear.call, 'Dye the wool', { due_on: '2027-02-10' })
    // A page that is loaded anew ends the connection that it had.
    const page = await openWindow({ path: '/team/TST/issues', mayComplain: true })
    await page.clock.install({ time: last })
    await page.reload()
    await expect(row(page, id)).toBeVisible()
    await expect(row(page, id)).not.toContainText('Overdue')
    await page.clock.runFor(45_000)
    await expect(row(page, id)).toContainText('Overdue')
  })

  test('the trash says what is about to happen, and brings it back', async ({ nonlinear, openWindow }) => {
    const { first, second } = await two(nonlinear)
    const page = await openWindow({ path: '/team/TST/issues' })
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
    const page = await openWindow({ path: '/team/TST/issues' })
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
    const page = await openWindow({ path: '/team/TST/issues', mayComplain: true })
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

test.describe('the page of an issue', () => {
  /** An issue with three lines of "Done means", and its page. */
  async function opened({ nonlinear, openWindow }: { nonlinear: Nonlinear; openWindow: (how?: { path?: string; mayComplain?: boolean }) => Promise<Page> }, more: Partial<NewIssue> = {}, mayComplain = false) {
    const status = await statusNamed(nonlinear, 'To do')
    const id = await file(nonlinear.call, 'Dye the wool', { status, description: 'With indigo.', done_means: ['It is blue', 'It is dry', 'It is packed'], ...more })
    const page = await openWindow({ path: `/issue/${id}`, mayComplain })
    await expect(heading(page, 'Dye the wool')).toBeVisible()
    return { id, page }
  }
  const linesOf = async (nonlinear: Nonlinear, id: string) => (await there(nonlinear, id)).done_means.map(({ text, met_at }) => (met_at === null ? text : `${text} ✓`))
  const undo = async (page: Page) => {
    await page.locator('main').focus()
    await page.keyboard.press('Meta+z')
  }

  test('the title and the description are changed where they stand, and ⌘Z takes back one after the other', async ({ nonlinear, openWindow }) => {
    const { id, page } = await opened({ nonlinear, openWindow })
    await button(page, 'Dye the wool').click()
    await field(page, 'Title').fill('Dye the wool twice')
    await page.keyboard.press('Enter')
    await has(nonlinear, id).toBe({ title: 'Dye the wool twice' })
    await expect(page).toHaveTitle(/Dye the wool twice/)
    await page.locator('.issue-text').first().click()
    await field(page, 'Description').fill('With indigo.\n\nAnd with *madder*.')
    await page.keyboard.press('Meta+Enter')
    await has(nonlinear, id).toBe({ description: 'With indigo.\n\nAnd with *madder*.' })
    await expect(page.getByRole('emphasis').filter({ hasText: 'madder' })).toBeVisible()
    await expect.poll(async () => (await nonlinear.call({ window: 'drafts' })).length).toBe(0)
    await undo(page)
    await has(nonlinear, id).toBe({ description: 'With indigo.', title: 'Dye the wool twice' })
    await undo(page)
    await has(nonlinear, id).toBe({ title: 'Dye the wool' })
    await expect(heading(page, 'Dye the wool')).toBeVisible()
  })

  test('⌘Z asks before it takes back what isn’t on the page, or not all of it', async ({ nonlinear, openWindow }) => {
    const { first, second } = await two(nonlinear)
    const third = await file(nonlinear.call, 'Spin the yarn')
    const page = await openWindow({ path: '/team/TST/issues' })
    const changes = async (ids: string[], name: string) => {
      for (const id of ids) await row(page, id).click({ modifiers: ['Meta'] })
      await page.getByRole('toolbar').getByRole('button', { name: /^Priority/ }).click()
      await choose(page, name)
      await page.mouse.move(400, 300)
      await page.keyboard.press('Escape')
      await expect(page.getByRole('toolbar')).toHaveCount(0)
    }
    await changes([first, second], 'High')
    await has(nonlinear, second).toBe({ priority: 2 })
    await changes([third], 'Low')
    await has(nonlinear, third).toBe({ priority: 4 })
    // The messages with their Undo are over.
    await expect(page.locator('.toast')).toHaveCount(0, { timeout: 20_000 })
    await row(page, first).focus()
    await page.keyboard.press('Enter')
    await expect(heading(page, 'Dye the wool')).toBeVisible()
    await undo(page)
    const elsewhere = page.getByRole('alertdialog', { name: 'Undo a change that isn’t on this page?' })
    await expect(elsewhere).toContainText(third)
    await page.mouse.move(3, 3)
    await elsewhere.getByRole('button', { name: 'Undo it' }).click()
    await has(nonlinear, third).toBe({ priority: 0 })
    await expect(elsewhere).toHaveCount(0)
    await undo(page)
    const all = page.getByRole('alertdialog', { name: 'Undo all of these changes?' })
    await expect(all).toContainText('here, and on 1 other issue')
    await has(nonlinear, first).toBe({ priority: 2 })
    await page.mouse.move(6, 6)
    await all.getByRole('button', { name: 'Undo all' }).click()
    await has(nonlinear, first).toBe({ priority: 0 })
    await has(nonlinear, second).toBe({ priority: 0 })
  })

  test('a second change of the title before the server has the first is no conflict with oneself', async ({ nonlinear, openWindow }) => {
    const { id, page } = await opened({ nonlinear, openWindow })
    let letGo = () => {}
    const held = new Promise<void>((done) => (letGo = done))
    let calls = 0
    await page.route('**/v1/call', async (route) => {
      if (route.request().postData()?.includes('"field":"title"')) {
        calls += 1
        if (calls === 1) await held
      }
      await route.continue()
    })
    const change = async (from: string, to: string) => {
      await button(page, from).click()
      await field(page, 'Title').fill(to)
      await page.keyboard.press('Enter')
    }
    await change('Dye the wool', 'Dye it blue')
    await expect.poll(() => calls).toBe(1)
    await change('Dye it blue', 'Dye it dark blue')
    await expect(heading(page, 'Dye it dark blue')).toBeVisible()
    await has(nonlinear, id).toBe({ title: 'Dye the wool' })
    letGo()
    await has(nonlinear, id).toBe({ title: 'Dye it dark blue' })
    await expect(page.getByRole('alertdialog')).toHaveCount(0)
    await expect(heading(page, 'Dye it dark blue')).toBeVisible()
  })

  test('a line of “Done means” that was saved before a fault is there once after “Try again”', async ({ nonlinear, openWindow }) => {
    const { id, page } = await opened({ nonlinear, openWindow }, {}, true)
    const requests: string[] = []
    await page.route('**/v1/call', async (route) => {
      const call = route.request().postDataJSON() as { request_id: string }
      if (!route.request().postData()?.includes('"field":"done_means"')) return route.continue()
      requests.push(call.request_id)
      if (requests.length > 1) return route.continue()
      await route.fetch()
      await route.fulfill({ status: 500, json: { message: 'A fault.', detail: null } })
    })
    const means = part(page, 'Done means')
    await means.getByRole('button', { name: 'Add a line' }).click()
    await page.keyboard.type('It is sent')
    await page.keyboard.press('Enter')
    await expect(means.getByText('Not saved. A fault.')).toBeVisible()
    await page.mouse.move(3, 3)
    await means.getByRole('button', { name: 'Try again' }).click()
    await expect(means.locator('.issue-line-text')).toHaveText(['It is blue', 'It is dry', 'It is packed', 'It is sent'])
    await expect(means.getByText('Not saved.')).toHaveCount(0)
    expect(requests).toEqual([requests[0], requests[0]])
    expect(await linesOf(nonlinear, id)).toEqual(['It is blue', 'It is dry', 'It is packed', 'It is sent'])
    await expect.poll(async () => (await nonlinear.call({ window: 'drafts' })).length).toBe(0)
  })

  test('the lines of “Done means”: added quickly, reworded, moved, ticked with words and with a file, and taken away', async ({ nonlinear, openWindow }) => {
    const { id, page } = await opened({ nonlinear, openWindow })
    const means = part(page, 'Done means')
    // Three in a row, without waiting for the server.
    await means.getByRole('button', { name: 'Add a line' }).click()
    for (const text of ['One', 'Two', 'Three']) {
      await page.keyboard.type(text)
      await page.keyboard.press('Enter')
    }
    await page.keyboard.press('Escape')
    await expect.poll(() => linesOf(nonlinear, id)).toEqual(['It is blue', 'It is dry', 'It is packed', 'One', 'Two', 'Three'])
    await expect(means.locator('.issue-line-text')).toHaveText(['It is blue', 'It is dry', 'It is packed', 'One', 'Two', 'Three'])

    await means.getByRole('button', { name: 'It is dry' }).click()
    await field(page, 'A line of Done means').fill('It is quite dry')
    await page.keyboard.press('Enter')
    await expect.poll(async () => (await linesOf(nonlinear, id))[1]).toBe('It is quite dry')
    const does = async (line: number, name: string) => {
      await button(page, `More about line ${String(line)}`).click()
      await page.mouse.move(3, 3)
      await page.getByRole('menuitem', { name }).click()
    }
    await does(6, 'Take it away')
    await expect.poll(async () => (await linesOf(nonlinear, id)).length).toBe(5)
    await expect(means.locator('.issue-line-text')).toHaveCount(5)
    await does(1, 'Move it down')
    await expect.poll(async () => (await linesOf(nonlinear, id)).slice(0, 2)).toEqual(['It is quite dry', 'It is blue'])

    await button(page, 'Line 1 isn’t shown yet. Tick it').click()
    await field(page, 'What you saw').fill('It felt dry')
    await page.getByRole('dialog').locator('input[type=file]').setInputFiles({ name: 'dry.csv', mimeType: 'text/csv', buffer: Buffer.from('1,2') })
    await page.getByRole('button', { name: 'Tick it', exact: true }).click()
    await expect.poll(async () => {
      const [line] = (await there(nonlinear, id)).done_means
      return [line?.by, line?.proof, line?.attachment?.name]
    }).toEqual(['owner', 'It felt dry', 'dry.csv'])
    await expect(means).toContainText('1 of 5 shown to work')
    await expect(means).toContainText('Shown by you, under 1 min ago: “It felt dry”, with dry.csv')
    // Somebody else shows the next one, and it can be taken back here.
    const agent = await nonlinear.asAgent('agent-a')
    await agent.call({ claim: { id, anyway: false, with: [] } })
    // Nobody shows a line to work without having read it as it is now.
    await agent.call({ brief: { id, part: null } })
    await agent.call({ prove: { id, line: 2, text: 'Blue.', attachment: null } })
    await expect(means).toContainText('2 of 5 shown to work')
    await does(2, 'It has to be shown again')
    await expect.poll(() => linesOf(nonlinear, id)).toEqual(['It is quite dry ✓', 'It is blue', 'It is packed', 'One', 'Two'])
    await undo(page)
    await expect.poll(async () => (await linesOf(nonlinear, id))[1]).toBe('It is blue ✓')
    expect((await there(nonlinear, id)).done_means[1]).toMatchObject({ by: 'agent-a', proof: 'Blue.' })
  })

  test('what it is set to changes in the column beside it, and it is asked before a claim ends', async ({ nonlinear, openWindow }) => {
    await nonlinear.call({ owner: { add_label_to_team: { team: null, group: null, name: 'Urgent wool', color: null } as never } })
    const { id, page } = await opened({ nonlinear, openWindow })
    const pick = async (name: string, choice: string) => {
      await fact(page, name).getByRole('button').click()
      await page.mouse.move(3, 3)
      await page.getByRole('option', { name: choice }).click()
    }
    await pick('priority', 'Urgent')
    await has(nonlinear, id).toBe({ priority: 1 })
    await pick('type', 'chore')
    await has(nonlinear, id).toBe({ type: 'chore' })
    await pick('labels', 'Urgent wool')
    await has(nonlinear, id).toBe({ labels: ['Urgent wool'] })
    await page.keyboard.press('Escape')
    await pick('owners', 'You')
    await has(nonlinear, id).toBe({ owners: ['owner'] })
    await page.keyboard.press('Escape')

    const agent = await nonlinear.asAgent('agent-a')
    await agent.call({ claim: { id, anyway: true, with: [] } })
    await expect(part(page, 'agent-a has this')).toBeVisible()
    await pick('status', 'To do')
    await page.getByRole('dialog', { name: 'agent-a has this' }).getByRole('button', { name: 'Move it, end the claim' }).click()
    await has(nonlinear, id).toBe({ status: 'To do', claim: null })
    await agent.call({ claim: { id, anyway: true, with: [] } })
    await button(page, 'End claim').click()
    await page.mouse.move(3, 3)
    await button(page, 'End the claim').click()
    await has(nonlinear, id).toBe({ status: 'To do', claim: null })
    await expect(part(page, 'Nobody has it')).toBeVisible()
    // Only somebody who is on shift can be given an issue.
    await (await nonlinear.asAgent('agent-b')).call({ sign_on: { hooked: false, wrapped: false, take_over: false } })
    await button(page, 'Give it to…').click()
    await page.mouse.move(3, 3)
    await page.getByRole('menuitem', { name: /agent-b/ }).click()
    await expect.poll(async () => (await there(nonlinear, id)).claim?.crew).toBe('agent-b')
    await expect(part(page, 'agent-b has this')).toBeVisible()
  })

  test('comments: written, changed, put in the trash and brought back; older changes come when they are asked for', async ({ nonlinear, openWindow }) => {
    const { id, page } = await opened({ nonlinear, openWindow })
    await field(page, 'Comment').fill('The vat is warm.')
    await page.keyboard.press('Meta+Enter')
    const said = page.locator('.issue-said')
    await expect(said).toHaveCount(1)
    await expect(field(page, 'Comment')).toHaveValue('')
    const bodies = async () => (await there(nonlinear, id)).comments.map(({ body }) => body)
    expect(await bodies()).toEqual(['The vat is warm.'])
    const more = async (name: string) => {
      await button(page, /^More about your comment/).click()
      await page.mouse.move(3, 3)
      await page.getByRole('menuitem', { name }).click()
    }
    await more('Edit it')
    await field(page, 'Your comment').fill('The vat is hot.')
    await page.keyboard.press('Meta+Enter')
    await expect.poll(bodies).toEqual(['The vat is hot.'])
    await more('Put it in the trash')
    await expect(said).toHaveCount(0)
    await page.locator('.toast', { hasText: 'The comment is in the trash.' }).getByRole('button', { name: 'Undo' }).click()
    await expect(said).toHaveCount(1)

    for (let i = 0; i < 60; i++) await nonlinear.call({ edit: [{ what: { issue: id }, changes: [{ field: 'priority', from: i % 4, to: (i + 1) % 4 }] }] })
    await expect(page.getByText('You filed it')).toHaveCount(0)
    await button(page, 'Show older ones').click()
    await expect(page.getByText('You filed it')).toBeVisible()
  })

  test('files go on it from the button and by dropping them, one after the other, and a second one with the same name is its next version', async ({ nonlinear, openWindow }) => {
    const { id, page } = await opened({ nonlinear, openWindow }, {}, true)
    const files = part(page, 'Files')
    const buffer = Buffer.from('a,b')
    await files.locator('input[type=file]').setInputFiles([{ name: 'one.csv', mimeType: 'text/csv', buffer }, { name: 'two.txt', mimeType: 'text/plain', buffer }])
    await expect(files.getByRole('status')).toHaveText('2 of 2 attached')
    await expect(files.locator('.file-chip')).toHaveCount(2)
    const data = await page.evaluateHandle(() => {
      const all = new DataTransfer()
      all.items.add(new File(['c,d'], 'one.csv'))
      return all
    })
    await page.locator('.issue-page').dispatchEvent('drop', { dataTransfer: data })
    await expect(files.locator('.file-chip').filter({ hasText: 'one.csv' })).toContainText('Version 2')
    const { attachments } = await there(nonlinear, id)
    await page.mouse.move(3, 3)
    await files.getByRole('link', { name: /one\.csv/ }).click()
    await expect(heading(page, 'one.csv')).toBeVisible()
    expect(new URL(page.url()).pathname).toBe(`/issue/${id}/file/${String(attachments.find(({ name }) => name === 'one.csv')?.id)}`)
    expect(attachments.map(({ name, versions }) => [name, versions.length]).sort()).toEqual([['one.csv', 2], ['two.txt', 1]])
  })

  test('a question is answered, work is accepted or sent back, and what is stuck goes on', async ({ nonlinear, openWindow }) => {
    const { id, page } = await opened({ nonlinear, openWindow }, { done_means: [] })
    const agent = await nonlinear.asAgent('agent-a')
    await agent.call({ claim: { id, anyway: false, with: [] } })
    await agent.call({ ask: { issue: id, question: 'Which blue?', choices: ['Light', 'Dark'], pick: null, reason: null, meanwhile: null } })
    await expect(page.getByText('Which blue?').first()).toBeVisible()
    await field(page, 'Or say it your way').fill('The one of the sky')
    await page.keyboard.press('Meta+Enter')
    await expect.poll(async () => (await there(nonlinear, id)).asks[0]?.answer).toBe('The one of the sky')
    await agent.call({ stuck: { id, why: 'There is no indigo.' } })
    await expect(page.getByText('There is no indigo.').first()).toBeVisible()
    await part(page, 'Why it needs a look').getByRole('button').first().click()
    await has(nonlinear, id).toBe({ stuck: null })
    await nonlinear.call({ edit: [{ what: { issue: id }, changes: [{ field: 'proof_level', from: null, to: 'owner' }] }] })
    await agent.call({ done: { id, text: 'It is blue now.' } })
    await expect(page.getByText('It is blue now.').first()).toBeVisible()
    // It stays in sight, however long the page is.
    await expect(button(page, 'Send back…')).toBeInViewport()
    await button(page, 'Send back…').click()
    await page.mouse.move(3, 3)
    await field(page, 'What is missing?').fill('It isn’t dry.')
    await page.keyboard.press('Meta+Enter')
    await has(nonlinear, id).toBe({ status: 'To do' })
    await agent.call({ claim: { id, anyway: false, with: [] } })
    await agent.call({ done: { id, text: 'Now it is dry.' } })
    await page.getByRole('button', { name: 'Accept', exact: true }).click()
    await has(nonlinear, id).toBe({ status: 'Done' })
  })

  test('it is tied to another issue and to one above it, goes to another team, and its old address leads on', async ({ nonlinear, openWindow }) => {
    await nonlinear.call({ owner: { add_team: { prefix: 'WEB', name: 'Website' } } })
    const other = await file(nonlinear.call, 'Card the fleece')
    const { id, page } = await opened({ nonlinear, openWindow }, {}, true)
    const tie = async (how: string, typed: string) => {
      await button(page, /^(Tie it to another issue|Add another)$/).click()
      await page.mouse.move(3, 3)
      await page.getByRole('menuitem', { name: how }).click()
      await page.keyboard.type(typed)
      await page.getByRole('menuitem', { name: /Card the fleece/ }).click()
    }
    await tie('Is blocked by', 'fleece')
    await has(nonlinear, id).toBe({ blocked_by: [other] })
    await expect(part(page, 'Other issues')).toContainText('Card the fleece')
    await button(page, `More about ${id}`).click()
    await page.mouse.move(3, 3)
    await page.getByRole('menuitem', { name: 'Move it to another team…' }).click()
    await button(page, 'Move it to Website').click()
    await expect.poll(() => new URL(page.url()).pathname).toBe('/issue/WEB-1')
    await expect(heading(page, 'Dye the wool')).toBeVisible()
    const second = await openWindow({ path: `/issue/${id}`, mayComplain: true })
    await expect.poll(() => new URL(second.url()).pathname).toBe('/issue/WEB-1')
    // In the trash it is gone, and Undo brings it back.
    await button(page, 'More about WEB-1').click()
    await page.mouse.move(3, 3)
    await page.getByRole('menuitem', { name: 'Put it in the trash' }).click()
    await expect(heading(page, 'All issues')).toBeVisible()
    await expect(second.getByRole('heading', { name: 'WEB-1 is in the trash' })).toBeVisible()
    await page.locator('.toast', { hasText: 'is in the trash' }).getByRole('button', { name: 'Undo' }).click()
    await expect(heading(second, 'Dye the wool')).toBeVisible()
  })

  test('⌘Z takes back what it was tied to, that it was put back and that it went to another team, before anything older', async ({ nonlinear, openWindow }) => {
    await nonlinear.call({ owner: { add_team: { prefix: 'WEB', name: 'Website' } } })
    const other = await file(nonlinear.call, 'Card the fleece')
    const { id, page } = await opened({ nonlinear, openWindow }, {}, true)
    await fact(page, 'priority').getByRole('button').click()
    await page.getByRole('option', { name: 'High' }).click()
    await has(nonlinear, id).toBe({ priority: 2 })
    const tie = async (how: string) => {
      await button(page, /^(Tie it to another issue|Add another)$/).click()
      await page.mouse.move(3, 3)
      await page.getByRole('menuitem', { name: how }).click()
      await page.keyboard.type('fleece')
      await page.getByRole('menuitem', { name: /Card the fleece/ }).click()
    }
    await tie('Is blocked by')
    await has(nonlinear, id).toBe({ blocked_by: [other] })
    // It shows on this page, so nothing is asked.
    await undo(page)
    await has(nonlinear, id).toBe({ blocked_by: [], priority: 2 })
    await expect(page.getByRole('alertdialog')).toHaveCount(0)

    // Taken off, and back on.
    await tie('Is blocked by')
    await has(nonlinear, id).toBe({ blocked_by: [other] })
    await button(page, `More about the tie to ${other}`).click()
    await page.mouse.move(3, 3)
    await page.getByRole('menuitem', { name: 'Take it away' }).click()
    await has(nonlinear, id).toBe({ blocked_by: [] })
    await undo(page)
    await has(nonlinear, id).toBe({ blocked_by: [other], priority: 2 })
    await undo(page)
    await has(nonlinear, id).toBe({ blocked_by: [], priority: 2 })

    // What it belongs to, and what belongs to it: that is a change of the other issue.
    await tie('Belongs to')
    await has(nonlinear, id).toBe({ parent: other })
    await undo(page)
    await has(nonlinear, id).toBe({ parent: null, priority: 2 })
    await nonlinear.call({ edit: [{ what: { issue: other }, changes: [{ field: 'parent', from: null, to: id }] }] })
    await button(page, `More about the tie to ${other}`).click()
    await page.mouse.move(6, 6)
    await page.getByRole('menuitem', { name: 'Take it away' }).click()
    await has(nonlinear, other).toBe({ parent: null })
    await undo(page)
    await has(nonlinear, other).toBe({ parent: id })
    await has(nonlinear, id).toBe({ priority: 2 })
    await expect(page.getByRole('alertdialog')).toHaveCount(0)

    // Somebody else put it in the trash, and it is put back here.
    await nonlinear.call({ owner: { trash: [{ kind: 'issue', id, held_by: null }] } })
    await button(page, 'Put it back').click()
    await expect(heading(page, 'Dye the wool')).toBeVisible()
    await undo(page)
    await expect(page.getByRole('heading', { name: `${id} is in the trash` })).toBeVisible()
    // The button has come up under the pointer again.
    await page.mouse.move(3, 3)
    await button(page, 'Put it back').click()
    await expect(heading(page, 'Dye the wool')).toBeVisible()

    await button(page, `More about ${id}`).click()
    await page.mouse.move(3, 3)
    await page.getByRole('menuitem', { name: 'Move it to another team…' }).click()
    await button(page, 'Move it to Website').click()
    await expect.poll(() => new URL(page.url()).pathname).toBe('/issue/WEB-1')
    await expect(heading(page, 'Dye the wool')).toBeVisible()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await undo(page)
    await expect.poll(() => new URL(page.url()).pathname).toBe(`/issue/${id}`)
    await has(nonlinear, id).toBe({ priority: 2 })
  })

  test('two windows show the same, and an agent who changes the title meanwhile loses nothing and wipes nothing', async ({ nonlinear, openWindow }) => {
    const { id, page } = await opened({ nonlinear, openWindow }, {}, true)
    const second = await openWindow({ path: `/issue/${id}` })
    const agent = await nonlinear.asAgent('agent-a')
    await agent.call({ claim: { id, anyway: false, with: [] } })
    await button(page, 'Dye the wool').click()
    await field(page, 'Title').fill('Dye the wool blue')
    await agent.call({ edit_issue: { id, changes: [{ field: 'title', from: 'Dye the wool', to: 'Dye all the wool' }], blocked_by: [], not_blocked_by: [] } })
    await expect(heading(second, 'Dye all the wool')).toBeVisible()
    await expect(field(page, 'Title')).toHaveValue('Dye the wool blue')
    await page.keyboard.press('Enter')
    const both = page.getByRole('alertdialog')
    await expect(both).toContainText('Dye all the wool')
    await expect(both).toContainText('Dye the wool blue')
    await has(nonlinear, id).toBe({ title: 'Dye all the wool' })
    await page.mouse.move(3, 3)
    await both.getByRole('button', { name: /mine/i }).click()
    await has(nonlinear, id).toBe({ title: 'Dye the wool blue' })
    await expect(heading(second, 'Dye the wool blue')).toBeVisible()
    await expect(heading(page, 'Dye the wool blue')).toBeVisible()
    // A line that comes from elsewhere while another one is taken away here stays.
    const lines = (await there(nonlinear, id)).done_means.map(({ id: line }) => ({ id: line }))
    await nonlinear.call({ edit: [{ what: { issue: id }, changes: [{ field: 'done_means', from: lines, to: [...lines, { text: 'It is mothproof' }] }] }] })
    await button(page, 'More about line 1').click()
    await page.mouse.move(3, 3)
    await page.getByRole('menuitem', { name: 'Take it away' }).click()
    await expect.poll(() => linesOf(nonlinear, id)).toEqual(['It is dry', 'It is packed', 'It is mothproof'])
  })

  test('while the server is gone nothing typed is lost, and it is saved once it is back; a reload in the middle of a word keeps it too', async ({ nonlinear, openWindow }) => {
    const { id, page } = await opened({ nonlinear, openWindow }, {}, true)
    await field(page, 'Comment').fill('It smells.')
    await page.locator('.issue-text').first().click()
    await field(page, 'Description').fill('With indigo and a lot of salt.')
    // At once, before that is a draft on the server.
    await nonlinear.stop()
    await expect(page.getByText('Not while Nonlinear doesn’t answer').first()).toBeAttached()
    await field(page, 'Comment').focus()
    await nonlinear.startAgain()
    await expect(page.getByText('Not while Nonlinear doesn’t answer')).toHaveCount(0)
    const drafts = async () => (await nonlinear.call({ window: 'drafts' })).map((one) => JSON.stringify(one)).join()
    await expect.poll(drafts).toContain('a lot of salt.')
    await expect.poll(drafts).toContain('It smells.')
    await page.keyboard.press('End')
    await page.keyboard.type(' A bit')
    await page.reload()
    await expect(field(page, 'Comment')).toHaveValue('It smells. A bit')
    await field(page, 'Comment').press('Meta+Enter')
    await expect.poll(async () => (await there(nonlinear, id)).comments.map(({ body }) => body)).toEqual(['It smells. A bit'])
    await page.locator('.issue-main').getByRole('button', { name: 'Save it' }).first().click()
    await has(nonlinear, id).toBe({ description: 'With indigo and a lot of salt.' })
    await expect.poll(async () => (await nonlinear.call({ window: 'drafts' })).length).toBe(0)
  })
})
