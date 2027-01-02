import type { Locator, Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
import { dayInWords } from '../src/parts/ago.tsx'
import { dayAt, later } from '../src/parts/days.ts'
import { tone } from '../src/gallery/samples.ts'
import { worktreeSamples } from '../src/gallery/crew-samples.ts'
import type { PullView } from '../src/wire/PullView.ts'
import type { TrashKind } from '../src/wire/TrashKind.ts'
import type { NewIssue } from '../src/wire/NewIssue.ts'
import { attach, column, hold, inThePast, moveTo } from './real-parts.ts'
import { expect, expectBigEnough, expectNoBarriers, expectNothingCutOff, expectRefusalIsSaid, expectWellMade, looks, test, type Asks, type Nonlinear } from './nonlinear.ts'
import { selectAll, toEndOfLine } from './keys.ts'

// Teams, projects, the shared brain, "Waiting on you" and "My issues": the page that ships, on a
// real server with a real database.

const asks = (title: string, more: Partial<NewIssue> = {}): NewIssue => ({
  team: 'TST', title, description: '', kind: 'feature', area: null, priority: 0, project: null, parent: null, labels: [],
  done_means: [], touches: [], outside: false, status: null, owners: [], due_on: null, files: [], ...more,
})
const file = (call: Asks['call'], title: string, more?: Partial<NewIssue>) => call({ create: { issue: asks(title, more), anyway: true } })
const heading = (page: Page, name: string | RegExp) => page.getByRole('heading', { name, level: 1 })
const basics = (nonlinear: Nonlinear) => nonlinear.call({ window: 'basics' })
/** The pointer goes somewhere else: what has just come up under one that rests takes no press. */
const away = (page: Page) => page.mouse.move(3, 3)
const message = (page: Page, text: string | RegExp) => page.locator('.toast').filter({ hasText: text })

test('an open issue stops showing a clean pull request when GitHub stops answering', { tag: '@clock' }, async ({ nonlinear, openWindow }) => {
  const id = await file(nonlinear.call, 'Review the change')
  const page = await openWindow({ path: `/issue/${id}`, size: 'least', colorScheme: 'dark', mayComplain: true })
  await page.clock.install()
  const looked_at = await page.evaluate(() => Date.now())
  const pull: PullView = {
    repo: 'a/b', number: 7, state: 'open', title: '', branch: '', from_outside: false, url: '/pull/7',
    status: { looked_at, valid_until: looked_at + 600_000, verdict: 'clean', running: 0, failed: 0, checks_complete: true, passed: 1, total: 1, reasons: [] },
    details: { checks: [{ name: 'Build', result: 'passed', duration: 2_000 }], threads: [], requested_by: [], other_comments: 0, last_comment_at: null },
  }
  await page.route('**/v1/call', async (route) => {
    const { op } = route.request().postDataJSON() as { op: { view?: { id: string } } }
    if (op.view?.id !== id) return route.fallback()
    const response = await route.fetch()
    const answer = await response.json() as { ok: object }
    await route.fulfill({ response, json: { ...answer, ok: { ...answer.ok, pulls: [pull] } } })
  })
  await page.reload()
  const report = page.getByRole('region', { name: 'Pull request 7 in a/b' })
  await expect(report).toContainText('Ready to merge')
  await expect(report).toContainText('Build')
  await page.clock.fastForward(660_000)
  await expect(report).toContainText('Last checked 11 min ago')
  await expect(report).not.toContainText('Ready to merge')
})

test('a cycle assignment and the projects in an initiative survive a reload', async ({ nonlinear, openWindow }) => {
  const page = await openWindow({ path: '/team/TST/issues', causes: [/^failed: \/v1\/(changes|call)$/, /ResizeObserver loop completed with undelivered notifications/] })
  const cycles = page.locator('#sidebar a[href="/team/TST/cycles"]')
  await expect(page.locator('#sidebar')).toBeVisible()
  await expect(cycles).toHaveCount(0)
  await page.getByRole('button', { name: 'Test, go to another team' }).click()
  await away(page)
  await page.getByRole('menuitem', { name: 'Team settings' }).click()
  await page.locator('#sidebar').getByRole('link', { name: 'Planning', exact: true }).click()
  await page.getByRole('switch', { name: 'Plan work in cycles' }).press('Space')
  // A mistyped number is seen before it is saved, and the field opens empty the next time.
  for (const i of [0, 1]) {
    await page.getByRole('button', { name: /Cycles to plan ahead$/ }).press('Enter')
    // The list has a search field, which keeps the focus.
    await expect(page.getByRole('listbox')).toBeVisible()
    await page.keyboard.type('Other')
    await page.keyboard.press('Enter')
    const ahead = page.getByRole('textbox', { name: 'Cycles ahead' })
    await expect(ahead).toHaveValue('')
    await ahead.fill('40000')
    await expect(page.getByText(/^Plans cycles through .+, \d{4}\.$/)).toBeVisible()
    if (i === 0) await page.getByRole('button', { name: 'Cancel' }).click()
    else await page.keyboard.press('Escape')
  }
  await page.getByRole('button', { name: 'Back to app' }).click()
  await expect(cycles).toBeVisible()
  // The link is there before the answer is.
  await expect.poll(async () => (await nonlinear.call({ cycles: { team: 'TST' } })).length).toBeGreaterThan(0)
  const [current, next, planned] = await nonlinear.call({ cycles: { team: 'TST' } })
  if (!current) throw new Error('No current cycle.')
  const id = await file(nonlinear.call, 'Check the dates', { cycle: current.id })
  if (!next || !planned) throw new Error('Expected two planned cycles.')
  await file(nonlinear.call, 'Later work', { cycle: planned.id })
  await cycles.click()
  await page.getByRole('link', { name: /Cycle \d+, next/ }).press('Enter')
  await page.getByRole('button', { name: /Planned cycle/ }).press('Enter')
  await page.getByRole('option', { name: new RegExp(`Cycle ${String(planned.number)}\\b`) }).press('Enter')
  await expect(page.getByRole('main')).toContainText('Later work')
  await expect(page.getByRole('button', { name: 'Start now…' })).toHaveCount(0)
  const firstDay = later(planned.starts_on, { days: -1 })
  const dates = page.getByRole('region', { name: 'Cycle dates' })
  const question = page.getByRole('dialog', { name: /Change dates for cycle/ })
  // The calendar goes when the question comes, and the focus is back on the day afterwards.
  for (const [name, day] of [['First day', firstDay], ['Last day', later(planned.ends_on, { days: 1 })]] as const) {
    const button = dates.getByRole('button', { name: new RegExp(`^${name}`) })
    await button.press('Enter')
    await page.keyboard.type(day)
    await page.keyboard.press('Enter')
    // By key: a second press with the pointer in the same place would be held back.
    await question.getByRole('button', { name: 'Cancel', exact: true }).press('Enter')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(button).toBeFocused()
  }
  const first = dates.getByRole('button', { name: /^First day/ })
  await first.press('Enter')
  await page.keyboard.type(firstDay)
  await page.keyboard.press('Enter')
  await question.getByRole('button', { name: 'Change dates', exact: true }).press('Enter')
  await expect.poll(async () => (await nonlinear.call({ cycles: { team: 'TST' } }))[1]?.ends_on).toBe(later(firstDay, { days: -1 }))
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(first).toBeFocused()
  await page.getByRole('radio', { name: 'Board' }).press('Space')
  await page.getByRole('button', { name: 'New issue with status In progress' }).press('Enter')
  await page.getByRole('dialog', { name: 'New issue' }).getByRole('textbox', { name: 'Title' }).fill('Check the outline')
  await page.keyboard.press('Meta+Enter')
  await expect(column(page, 'In progress').getByText('Check the outline')).toBeVisible()
  await page.getByRole('link', { name: 'Finished', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'No finished cycles yet' })).toBeVisible()
  await page.getByRole('link', { name: /Cycle \d+, now/ }).click()
  await expect(page.getByRole('main')).toContainText('Check the dates')
  await page.reload()
  await expect(page.getByRole('main')).toContainText('Check the dates')
  await project(nonlinear, 'First project')
  await page.locator('#sidebar a[href="/roadmap"]').click()
  await page.getByRole('button', { name: 'New initiative' }).click()
  const dialog = page.getByRole('dialog', { name: 'New initiative' })
  await dialog.getByRole('textbox', { name: 'Name' }).fill('First goal')
  await dialog.getByRole('button', { name: /Projects$/ }).press('Enter')
  await page.getByRole('option', { name: 'First project' }).click()
  await page.keyboard.press('Escape')
  await dialog.getByRole('button', { name: 'Save initiative' }).click()
  await expect(page.getByRole('button', { name: 'First goal', exact: true })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('list', { name: 'Roadmap' }).getByRole('link', { name: 'First project' })).toBeVisible()
  const [from] = (await nonlinear.call('roadmap')).initiatives
  if (!from) throw new Error('No saved initiative.')
  expect(from.projects).toHaveLength(1)
  expect((await nonlinear.call({ view: { id } })).cycle).toBe(current.id)

  const edit = page.getByRole('dialog', { name: 'Edit initiative' })
  const open = page.getByRole('button', { name: 'First goal', exact: true })
  await open.click()
  await edit.getByRole('textbox', { name: 'Goal' }).fill('Keep these changes')
  await nonlinear.call({ owner: { save_initiative: { from, to: { ...from, goal: 'Another version' } } } })
  const review = edit.getByRole('button', { name: 'Review changes…' })
  await review.click()
  // Whoever takes the saved version can still take that back.
  const undo = message(page, 'Draft discarded').getByRole('button', { name: 'Undo' })
  await page.getByRole('button', { name: 'Keep current' }).click()
  await expect(edit.getByRole('textbox', { name: 'Goal' })).toHaveValue('Another version')
  await undo.click()
  await expect(edit.getByRole('textbox', { name: 'Goal' })).toHaveValue('Keep these changes')
  await review.click()
  await page.getByRole('button', { name: 'Use mine' }).click()
  await expect(edit).toBeHidden()
  expect((await nonlinear.call('roadmap')).initiatives[0]?.goal).toBe('Keep these changes')
  await open.click()
  await edit.getByRole('textbox', { name: 'Goal' }).fill('Copy these words')
  await nonlinear.call({ owner: { trash: [{ kind: 'initiative', id: String(from.id) }] } })
  const unsent = page.getByRole('region', { name: 'Unsent draft' })
  await expect(unsent).toContainText('Copy these words')
  // The last words go, and the way back stays.
  await unsent.getByRole('button', { name: 'Discard my draft' }).click()
  await expect(unsent).toHaveCount(0)
  await undo.click()
  await expect(unsent).toContainText('Copy these words')
})

test('Triage reviews a manual filing and Undo puts it back in the queue', async ({ nonlinear, openWindow }) => {
  const page = await openWindow({ path: '/triage' })
  await page.getByRole('link', { name: 'Open team settings' }).click()
  const toggle = page.getByRole('switch', { name: 'Use Triage' })
  await toggle.press('Space')
  await expect(toggle).toBeChecked()
  await page.getByRole('button', { name: 'Back to app' }).click()
  const queue = page.locator('#sidebar a[href="/triage"]')
  await expect(queue).toBeVisible()
  await expect.poll(async () => (await basics(nonlinear)).teams[0]?.statuses.find((one) => one.kind === 'triage')?.hidden).toBe(false)
  const status = (await basics(nonlinear)).teams[0]?.statuses.find((one) => one.kind === 'triage')
  if (!status) throw new Error('The team needs a Triage status.')
  const id = await file(nonlinear.call, 'Review a finding', { status: status.id })
  await expect(queue).toContainText('1')
  await queue.click()
  await expect(page.getByRole('group', { name: 'Your answer' })).toBeVisible()
  // Let the keys settle on the first issue in the queue.
  await page.waitForTimeout(500)
  await page.keyboard.press('1')
  const current = async () => (await nonlinear.call({ view: { id } })).status_kind
  await expect.poll(current).toBe('todo')
  await page.locator('.toast').getByRole('button', { name: 'Undo' }).last().click()
  await expect.poll(current).toBe('triage')
  await expect(queue).toContainText('1')
})

test('an issue becomes a template without overwriting a new draft', async ({ nonlinear, openWindow }) => {
  const id = await file(nonlinear.call, 'Original title', { description: 'Steps to follow', area: 'Core' })
  const page = await openWindow({ path: `/issue/${id}` })
  await page.getByRole('button', { name: `More about ${id}` }).click()
  await page.getByRole('menuitem', { name: 'Save as a template…' }).click()
  const name = page.getByRole('dialog', { name: 'Save as a template' })
  await name.getByRole('textbox', { name: 'Name' }).fill('Checklist')
  const save = name.getByRole('button', { name: 'Save template' })
  await expect(save).toBeEnabled()
  await away(page)
  await save.click()
  await expect(name).toBeHidden()
  await expect.poll(async () => (await nonlinear.call({ templates: { team: 'TST' } }))[0]?.name).toBe('Checklist')
  await page.waitForTimeout(500)
  await page.keyboard.press('c')
  const draft = page.getByRole('dialog', { name: 'New issue' })
  const title = draft.getByRole('textbox', { name: 'Title' })
  await title.fill('My draft')
  await draft.getByRole('button', { name: /Use a template/ }).click()
  await page.getByRole('option', { name: /Checklist/ }).click()
  await expect(title).toHaveValue('My draft')
  await expect(draft.getByRole('textbox', { name: 'Description' })).toHaveValue('Steps to follow')
  await expect(draft.getByRole('button', { name: 'Clear type Feature' })).toBeVisible()
  const more = draft.getByRole('button', { name: 'More', exact: true })
  await page.waitForTimeout(500)
  await more.press('Enter')
  await page.getByRole('menuitem', { name: 'Area' }).press('ArrowRight')
  await page.getByRole('menuitemradio', { name: 'Core' }).press('Enter')
  await expect(draft.getByRole('button', { name: 'Clear area Core' })).toBeVisible()
  await draft.getByRole('button', { name: 'Clear type Feature' }).press('Enter')
  await expect(more).toBeFocused()
  await expect(title).toHaveValue('My draft')
})

test('an open issue follows new mentions and the choice of its team', async ({ nonlinear, openWindow }) => {
  const id = await file(nonlinear.call, 'Dye the wool')
  const page = await openWindow({ path: `/issue/${id}`, mayComplain: true })
  const named = page.getByRole('region', { name: 'Mentioned in' })
  await expect(heading(page, /Dye the wool/)).toBeVisible()
  await expect(named).toHaveCount(0)
  const from = await file(nonlinear.call, 'Wash the wool', { description: id })
  await expect(named).toContainText(from)
  await nonlinear.call({ comment: { id: from, body: `${id} and ${id}` } })
  await expect(named).toContainText('3 times')
  const issues = Array.from({ length: 50 }, (_, i) => asks(`Batch ${String(i)}`, { description: id }))
  await nonlinear.call({ create_many: { issues, under: issues.map(() => null), anyway: true } })
  await expect(named.getByRole('listitem')).toHaveCount(5)
  await button(page, 'Show all 51').press('Enter')
  await expect(named.getByRole('link').nth(5)).toBeFocused()
  await expect(named.getByRole('listitem')).toHaveCount(51)
  // The keys rest for a moment if the line they are on goes away.
  await page.getByRole('heading', { name: 'Mentioned in' }).click()
  const settings = await openWindow({ path: '/team/TST/settings', mayComplain: true })
  const choice = settings.getByRole('switch', { name: 'Treat issue mentions as links' })
  await expectRefusalIsSaid(settings, () => choice.press('Space'))
  await choice.press('Space')
  const other = page.getByRole('region', { name: 'Linked issues' })
  await expect(other).toContainText('Related to')
  await expect(named).toHaveCount(0)
  await expect(other.getByRole('listitem')).toHaveCount(5)
  await other.getByRole('button', { name: 'Show all 51' }).press('Enter')
  await expect(other).toContainText('named there 3 times')
  const menu = page.getByRole('button', { name: `More about the mention in ${from}`, exact: true })
  // A menu goes as soon as the page scrolls under it.
  await menu.scrollIntoViewIfNeeded()
  await menu.press('Enter')
  await inMenu(page, 'Remove link').press('Enter')
  await expect(named).toContainText(from)
  await menu.press('Enter')
  await expect(inMenu(page, 'Open')).toBeVisible()
  await inMenu(page, 'Link to this issue').press('Enter')
  await expect(named).toHaveCount(0)
  await expect(other).toContainText(from)
})

test.describe('My issues', () => {
  for (const late of [true, false]) {
    const when = late ? 'while the answer is on its way' : 'after the message goes'
    test(`⌘Z puts the flag back ${when}`, async ({ nonlinear, openWindow }) => {
      const agent = await nonlinear.asAgent('agent-a')
      // Three flags put "Take it off" in the list behind "+1".
      const id = await file(agent.call, 'Dye the wool', { due_on: '2020-01-01' })
      await agent.call({ ask: { issue: id, question: 'Which dye?', choices: [], pick: null, reason: null, meanwhile: null } })
      await nonlinear.call({ edit: [{ what: { issue: id }, changes: [{ field: 'flagged', from: false, to: true }] }] })
      const page = await openWindow({ path: '/mine', mayComplain: !late })
      if (!late) {
        await page.clock.install()
        await page.reload()
      }
      const row = page.locator(`[data-issue="${id}"]`)
      await row.getByRole('button', { name: /more, show all/ }).click()
      const release = late ? await holdAnswer(page, '"field":"flagged"') : undefined
      await button(page, 'Take it off').press('Enter')
      await expect(row).toHaveCount(0)
      await expect(page.locator('.pop')).toHaveCount(0)
      if (!late) {
        await expect(button(page, 'Undo')).toBeVisible()
        await page.clock.runFor(13_000)
        await expect(button(page, 'Undo')).toHaveCount(0)
      }
      await page.locator('main').focus()
      await page.keyboard.press('Meta+z')
      release?.()
      await expect(row).toBeVisible()
      await expect(message(page, `Undid the change to the flag of ${id}.`)).toBeVisible()
    })
  }

  test('what the owner owns, flagged and filed, each once, and an agent’s work shows by itself', async ({ nonlinear, openWindow }) => {
    const agent = await nonlinear.asAgent('agent-a')
    const own = await file(agent.call, 'Dye the wool')
    await nonlinear.call({ edit: [{ what: { issue: own }, changes: [{ field: 'owners', from: null, to: { add: ['owner'], remove: [] } }] }] })
    const flagged = await file(agent.call, 'Card the fleece')
    await nonlinear.call({ edit: [{ what: { issue: flagged }, changes: [{ field: 'flagged', from: false, to: true }] }] })
    const filed = await file(nonlinear.call, 'Wind the skeins')
    const other = await file(agent.call, 'Sweep the floor')
    const page = await openWindow({ path: '/mine' })
    await expect(heading(page, 'My issues')).toBeVisible()
    const lines = page.getByRole('grid', { name: 'My issues' }).getByRole('row')
    await expect(lines).toHaveText([/Owned by you 1/, /Dye the wool/, /Flagged by you 1/, /Card the fleece/, /Created by you 1/, /Wind the skeins/])
    await expect(page.getByText('Sweep the floor')).toHaveCount(0)
    expect(other).not.toBe(filed)

    // An agent claims it, and it goes to "Done" under its own head.
    await agent.call({ claim: { id: filed, anyway: false, with: [] } })
    await expect(page.locator(`[data-issue="${filed}"]`)).toContainText('agent-a')
    await nonlinear.call({ owner: { mark_done: { id: filed, text: 'I saw it.', had: await hadOf(nonlinear, filed) } } })
    await expect(lines).toContainText(['Owned by you', 'Dye the wool', 'Flagged by you', 'Card the fleece', 'Completed in the last 2 weeks', 'Wind the skeins'])
  })

  test('the filter is kept, says how much it lets through, and one press shows all again', async ({ nonlinear, openWindow }) => {
    const first = await file(nonlinear.call, 'Dye the wool', { priority: 1 })
    const second = await file(nonlinear.call, 'Card the fleece')
    const page = await openWindow({ path: '/mine' })
    await page.getByRole('button', { name: 'Filter' }).click()
    await page.getByRole('menuitem', { name: 'Priority' }).click()
    await away(page)
    await page.getByRole('menuitemcheckbox', { name: /Urgent/ }).click()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('menu')).toHaveCount(1)
    await expect(page.getByRole('searchbox', { name: 'Filter by' })).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('menu')).toHaveCount(0)
    await expect(page.getByText('1 of 2 issues')).toBeVisible()
    await expect(page.locator('[data-issue]')).toHaveCount(1)
    const another = await openWindow({ path: '/mine' })
    await expect(another.getByText('1 of 2 issues')).toBeVisible()
    await page.getByRole('button', { name: 'Show all' }).click()
    await expect(page.locator('[data-issue]')).toHaveCount(2)
    for (const id of [first, second]) {
      // The keys rest for a moment after lines came or went.
      await page.waitForTimeout(500)
      await page.locator(`[data-issue="${id}"]`).press('h')
      await page.getByRole('menuitem', { name: /No date/ }).press('Enter')
      await expect(page.locator(`[data-issue="${id}"]`)).toHaveCount(0)
    }
    await page.getByRole('button', { name: 'Show snoozed issues' }).press('Enter')
    await expect(page.locator('[data-issue]')).toHaveCount(2)
    // The page takes the focus from the button that has gone.
    await expect(page.getByRole('main')).toBeFocused()
    await page.getByRole('button', { name: `Unsnooze ${first}` }).click()
    await expect(page.locator('[data-issue]')).toHaveCount(1)
  })
})

/** Holds back the answer to the next call that has this in it, and gives what lets it go: the
    server has it by then, and the window doesn't know. */
async function holdAnswer(page: Page, has: string) {
  let letGo = () => {}
  const free = new Promise<void>((done) => (letGo = done))
  let isHeld = false
  await page.route('**/v1/call', async (route) => {
    if (isHeld || !(route.request().postData() ?? '').includes(has)) return route.fallback()
    isHeld = true
    const response = await route.fetch()
    await free
    await route.fulfill({ response })
  })
  return letGo
}
/** Says no to the next call that has this in it, once it is let go: a no that comes late. */
async function refuseLate(page: Page, has: string, says: string) {
  let letGo = () => {}
  const free = new Promise<void>((done) => (letGo = done))
  let isDone = false
  await page.route('**/v1/call', async (route) => {
    if (isDone || !(route.request().postData() ?? '').includes(has)) return route.fallback()
    isDone = true
    await free
    await route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ stand_down: null, message: says, detail: null, notice: null }) })
  })
  return letGo
}
const project = (nonlinear: Nonlinear, name: string) =>
  nonlinear.call({ owner: { add_project: { team: 'TST', name, goal: '', color: null, state: null, priority: 0, lead: null, starts_on: null, due_on: null } } })
const projectNow = async (nonlinear: Nonlinear, id: number) => (await basics(nonlinear)).projects.find((one) => one.id === id)
const field = (page: Page, name: string) => page.getByRole('textbox', { name })
const ELSE = 'Exceptions'
/** "Who checks an agent's work" on the page "Proof": the team's own choice, and the lines below it. */
const whoChecks = (page: Page) => page.getByRole('radiogroup', { name: 'Who checks an agent’s work' })
const elseList = (page: Page) => page.getByRole('list', { name: ELSE })
/** Picks one of a list that a button opens. The pointer goes away first: see `away`. */
async function pickIn(page: Page, opens: string, choice: string) {
  await away(page)
  await page.getByRole('dialog').getByRole('button', { name: new RegExp(`${opens}$`) }).click()
  await expect(page.getByRole('option', { name: choice, exact: true })).toBeVisible()
  await away(page)
  await page.getByRole('option', { name: choice, exact: true }).click()
}
/** Keeps the next call that has this in it from the server until it is let go. */
async function holdRequest(page: Page, has: string) {
  let letGo = () => {}
  const free = new Promise<void>((done) => (letGo = done))
  let isHeld = false
  await page.route('**/v1/call', async (route) => {
    if (isHeld || !(route.request().postData() ?? '').includes(has)) return route.fallback()
    isHeld = true
    await free
    await route.fallback()
  })
  return letGo
}
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name })
const inMenu = (page: Page, name: string | RegExp) => page.getByRole('menuitem', { name })

test.describe('projects', () => {
  test('a list of projects that is refused after its window was left says so, and the list is still there', async ({ nonlinear, openWindow }) => {
    const page = await openWindow({ path: '/team/TST/issues', mayComplain: true })
    const add = page.getByRole('link', { name: 'Add a project' })
    await add.click()
    await page.getByRole('textbox', { name: 'Name', exact: true }).evaluate((field) => {
      const data = new DataTransfer()
      data.setData('text/plain', 'Alpha\nBeta\nGamma')
      field.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
    })
    const second = await hold(page, '"name":"Beta"')
    await page.getByRole('button', { name: 'Add 3 projects' }).click()
    await second.isHeld()
    await page.keyboard.press('Meta+[')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    second.go('no')
    await expect(page.getByText('Not all projects were added.')).toBeVisible()
    await add.click()
    await page.getByRole('button', { name: 'Add 2 projects' }).click()
    await expect.poll(async () => (await basics(nonlinear)).projects.map(({ name }) => name).sort()).toEqual(['Alpha', 'Beta', 'Gamma'])
  })

  test('the first one is made by keys, a second at the plus, and closing keeps what was begun', async ({ nonlinear, openWindow }) => {
    const page = await openWindow({ path: '/mine', mayComplain: true })
    await page.getByRole('link', { name: 'Add a project' }).click()
    await expect(field(page, 'Name')).toBeFocused()
    await page.keyboard.type('Night shift')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(heading(page, 'My issues')).toBeVisible()
    await away(page)
    await page.getByRole('link', { name: 'Add a project' }).click()
    await expect(field(page, 'Name')).toHaveValue('Night shift')
    // Nothing of it is lost with the window.
    await expect.poll(async () => (await nonlinear.call({ window: 'drafts' })).length).toBe(1)
    await page.reload()
    await expect(field(page, 'Name')).toHaveValue('Night shift')
    await field(page, 'Description').fill('In the morning I see what they did.')
    await page.getByRole('radio', { name: 'Moss' }).click()
    await page.getByRole('dialog').getByRole('button', { name: /Lead/ }).click()
    await page.getByRole('option', { name: 'agent-b' }).click()
    await field(page, 'Name').press('Enter')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.getByRole('link', { name: 'Night shift' })).toBeVisible()
    const [made] = (await basics(nonlinear)).projects
    expect(made).toMatchObject({ name: 'Night shift', goal: 'In the morning I see what they did.', color: 'done', lead: 'agent-b', team: 'TST' })
    await expect.poll(async () => (await nonlinear.call({ window: 'drafts' })).length).toBe(0)
    await away(page)
    await page.getByRole('link', { name: 'Add a project' }).click()
    await expect(field(page, 'Name')).toHaveValue('')
  })

  test('closed while it is on its way: it is made once, and a no that comes late is said', async ({ nonlinear, openWindow }) => {
    const page = await openWindow({ path: '/projects/new', mayComplain: true })
    const letGo = await holdAnswer(page, 'add_project')
    await field(page, 'Name').fill('Night shift')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('button', { name: 'Close', exact: true })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    letGo()
    await expect(page.getByRole('link', { name: 'Night shift' })).toBeVisible()
    expect((await basics(nonlinear)).projects).toHaveLength(1)
    await expect.poll(async () => (await nonlinear.call({ window: 'drafts' })).length).toBe(0)

    const refuse = await refuseLate(page, 'add_project', 'The test said no.')
    await page.getByRole('link', { name: 'Add a project' }).click()
    await field(page, 'Name').fill('Day shift')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Escape')
    refuse()
    // The window has gone, so the bar at the edge says it, and the words are still a draft.
    await button(page, 'Review change').click()
    await expect(page.getByText('The test said no.')).toBeVisible()
    await expect.poll(async () => JSON.stringify(await nonlinear.call({ window: 'drafts' }))).toContain('Day shift')
  })

  test('its settings are saved one by one, a second window follows, and two at once are asked about', async ({ nonlinear, openWindow }) => {
    const id = await project(nonlinear, 'Look and feel')
    const path = `/project/${String(id)}/settings`
    const [page, other] = [await openWindow({ path, mayComplain: true }), await openWindow({ path, mayComplain: true })]
    await expect(heading(page, 'Look and feel settings')).toBeVisible()
    await page.getByRole('radio', { name: 'Started' }).click()
    await expect.poll(async () => (await projectNow(nonlinear, id))?.state).toBe('started')
    await expect(other.getByRole('radio', { name: 'Started' })).toBeChecked()
    await field(page, 'Name').fill('Look')
    await page.keyboard.press('Enter')
    await expect.poll(async () => (await projectNow(nonlinear, id))?.name).toBe('Look')
    await expect(heading(other, 'Look settings')).toBeVisible()
    await expect(page.getByRole('status').filter({ hasText: 'Everything is saved' })).toBeVisible()
    // Somebody else changes the text while it is being written. Nothing is written over.
    await field(other, 'Description').fill('Calm at night.')
    await nonlinear.call({ edit: [{ what: { project: id }, changes: [{ field: 'goal', from: '', to: 'Pleasant all day.' }] }] })
    await field(other, 'Name').focus()
    await button(other, 'Review change').click()
    const both = other.getByRole('alertdialog')
    await expect(both).toContainText('Pleasant all day.')
    await expect(both).toContainText('Calm at night.')
    expect((await projectNow(nonlinear, id))?.goal).toBe('Pleasant all day.')
  })

  test('⌘Z takes back what was changed in its settings, before anything older, and names it on the page of an issue', async ({ nonlinear, openWindow }) => {
    const id = await project(nonlinear, 'Look and feel')
    const issue = await file(nonlinear.call, 'Dye the wool', { project: id })
    const priority = async () => (await nonlinear.call({ view: { id: issue } })).priority
    const undo = async () => {
      await page.locator('main').focus()
      await page.keyboard.press('Meta+z')
    }
    const page = await openWindow({ path: `/issue/${issue}` })
    await page.locator('[data-fact=priority]').getByRole('button').click()
    await page.getByRole('option', { name: 'High' }).click()
    await expect.poll(priority).toBe(2)
    await page.getByRole('link', { name: 'Look and feel' }).first().click()
    await heading(page, 'Look and feel').getByRole('button').click()
    await inMenu(page, 'Project settings').click()
    await expect(heading(page, 'Look and feel settings')).toBeVisible()
    await page.getByRole('radio', { name: 'Paused' }).click()
    await expect.poll(async () => (await projectNow(nonlinear, id))?.state).toBe('paused')
    await field(page, 'Name').fill('Look')
    // The answer to this one is still on its way when somebody presses ⌘Z.
    const letGo = await holdAnswer(page, '"field":"name"')
    await page.keyboard.press('Enter')
    await expect.poll(async () => (await projectNow(nonlinear, id))?.name).toBe('Look')
    await page.getByRole('link', { name: 'All issues' }).first().click()
    await expect(heading(page, 'All issues')).toBeVisible()
    await undo()
    letGo()
    await expect.poll(async () => (await projectNow(nonlinear, id))?.name).toBe('Look and feel')
    expect(await projectNow(nonlinear, id)).toMatchObject({ state: 'paused' })

    await page.locator(`[data-issue="${issue}"]`).focus()
    await page.keyboard.press('Enter')
    await expect(heading(page, 'Dye the wool')).toBeVisible()
    await undo()
    const elsewhere = page.getByRole('alertdialog', { name: 'Undo a change that isn’t on this page?' })
    await expect(elsewhere).toContainText('The last change of this window was on no issue: The state of Look and feel was changed.')
    await away(page)
    await elsewhere.getByRole('button', { name: 'Undo', exact: true }).click()
    await expect.poll(async () => (await projectNow(nonlinear, id))?.state).toBe('planned')
    await expect(elsewhere).toHaveCount(0)
    expect(await priority()).toBe(2)
    // Then the one before it, which is on this page.
    await undo()
    await expect.poll(priority).toBe(0)
  })

  test('what a reload finds half written is still there, and each refusal is said', async ({ nonlinear, openWindow }) => {
    const id = await project(nonlinear, 'Look and feel')
    const page = await openWindow({ path: `/project/${String(id)}/settings`, mayComplain: true })
    await field(page, 'Description').fill('Half a sen')
    await expect.poll(async () => JSON.stringify(await nonlinear.call({ window: 'drafts' }))).toContain('Half a sen')
    await page.reload()
    await expect(field(page, 'Description')).toHaveValue('Half a sen')
    expect((await projectNow(nonlinear, id))?.goal).toBe('')
    await button(page, 'Save').click()
    await expect.poll(async () => (await projectNow(nonlinear, id))?.goal).toBe('Half a sen')
    await expectRefusalIsSaid(page, () => page.getByRole('radio', { name: 'Paused' }).click())
    await button(page, /^More options/).click()
    await expectRefusalIsSaid(page, () => page.getByRole('radio', { name: 'Plum' }).click())
    expect(await projectNow(nonlinear, id)).toMatchObject({ state: 'planned', color: null })
    // The server is gone for a moment: nothing can be changed, and it goes on by itself.
    await nonlinear.kill()
    await expect(page.getByRole('status', { name: 'Nonlinear isn’t responding' })).toBeVisible()
    await nonlinear.startAgain()
    await expect(page.getByRole('status', { name: 'Nonlinear isn’t responding' })).toHaveCount(0)
    await page.getByRole('radio', { name: 'Paused' }).click()
    await expect.poll(async () => (await projectNow(nonlinear, id))?.state).toBe('paused')
  })

  test('the trash shows the claims it ends and Undo brings the project back without restarting them', async ({ nonlinear, openWindow }) => {
    const id = await project(nonlinear, 'Look and feel')
    const agent = await nonlinear.asAgent('agent-a')
    const issue = await file(nonlinear.call, 'Dye the wool', { project: id })
    await nonlinear.call({ learn: { kind: 'rule', text: 'Keep it calm.', source: null, project: id } })
    await agent.call({ claim: { id: issue, anyway: false, with: [] } })
    // What goes along is asked once more in the moment when it is gone already.
    const page = await openWindow({ path: `/project/${String(id)}/settings`, mayComplain: true })
    await button(page, 'Move project to Trash…').click()
    const ask = page.getByRole('dialog', { name: 'Move Look and feel to Trash?' })
    await expect(ask).toContainText('agent-a')
    await expect(ask).toContainText(issue)
    await expect(ask).toContainText('1 issue: open')
    await expect(ask).toContainText('1 decision, rule or thing that an agent learned')
    await away(page)
    await ask.getByRole('button', { name: 'End claims and move to Trash' }).click()
    await expect(ask).toHaveCount(0)
    await expect(page.getByRole('link', { name: 'Look and feel' })).toHaveCount(0)
    expect((await basics(nonlinear)).projects).toHaveLength(0)
    await message(page, 'Moved Look and feel to Trash.').getByRole('button', { name: 'Undo' }).click()
    await expect(page.getByRole('link', { name: 'Look and feel' })).toBeVisible()
    expect(await nonlinear.call({ view: { id: issue } })).toMatchObject({ project: id, claim: null })
  })

  test('its page has only its own issues, leads to its shared brain and back, and its trash leaves the page', async ({ nonlinear, openWindow }) => {
    const id = await project(nonlinear, 'Look and feel')
    const own = await file(nonlinear.call, 'Dye the wool', { project: id })
    await file(nonlinear.call, 'Sweep the floor')
    const page = await openWindow({ path: '/mine', mayComplain: true })
    await page.getByRole('link', { name: 'Look and feel' }).click()
    await expect(heading(page, 'Look and feel')).toBeVisible()
    // It opens with its plan. Its issues are the tab beside that.
    await page.getByRole('link', { name: 'Issues', exact: true }).click()
    await expect(page.locator(`[data-issue="${own}"]`)).toBeVisible()
    await expect(page.locator('[data-issue]')).toHaveCount(1)
    await page.getByRole('main').getByRole('button', { name: 'New issue', exact: true }).click()
    await expect(page.getByRole('dialog', { name: 'New issue' }).getByRole('button', { name: /Project/ })).toContainText('Look and feel')
    await page.keyboard.press('Escape')
    // What an agent files in it comes by itself, and what goes somewhere else goes from here.
    const agent = await nonlinear.asAgent('agent-a')
    await file(agent.call, 'Card the fleece', { project: id })
    await expect(page.locator('[data-issue]')).toHaveCount(2)
    await page.getByRole('link', { name: 'Shared brain' }).click()
    await expect(page.getByText('How to work here')).toBeVisible()
    expect(new URL(page.url()).pathname).toBe(`/project/${String(id)}/brain`)
    await page.getByRole('link', { name: 'Issues', exact: true }).click()
    await expect(page.locator('[data-issue]')).toHaveCount(2)
    await heading(page, 'Look and feel').getByRole('button').click()
    await inMenu(page, 'Move to Trash…').click()
    const ask = page.getByRole('dialog', { name: 'Move Look and feel to Trash?' })
    await expect(ask).toContainText('2 issues: open')
    await away(page)
    await ask.getByRole('button', { name: 'Move to Trash' }).click()
    await expect(ask).toHaveCount(0)
    await expect(heading(page, 'Look and feel')).toHaveCount(0)
    await expect.poll(() => new URL(page.url()).pathname).not.toContain('/project/')
    expect((await basics(nonlinear)).projects).toHaveLength(0)
  })
})

test.describe('the shared brain', () => {
  const lines = (page: Page) => page.locator('.brain-lines').getByRole('listitem')

  test('how to work here, a rule and a decision are written, and what an agent learned comes by itself', async ({ nonlinear, openWindow }) => {
    const id = await project(nonlinear, 'Look and feel')
    const page = await openWindow({ path: `/project/${String(id)}/brain` })
    await expect(page.getByText('No instructions yet.')).toBeVisible()
    await button(page, 'Write').click()
    await page.keyboard.type('Write in plain English.')
    await page.keyboard.press('Meta+Enter')
    await expect(page.locator('.agreement')).toHaveText('Write in plain English.')
    await expect.poll(async () => (await projectNow(nonlinear, id))?.agreement).toBe('Write in plain English.')
    await button(page, 'Add a rule').click()
    await page.keyboard.type('Claim before you code.')
    await page.keyboard.press('Meta+Enter')
    await expect(lines(page)).toContainText(['Claim before you code.'])
    await expect(page.getByRole('textbox')).toHaveCount(0)
    const agent = await nonlinear.asAgent('agent-a')
    await button(page, 'Add a fact').press('Enter')
    await field(page, 'Add a fact').fill('The sample is dry.')
    await page.keyboard.press('Meta+Enter')
    await expect(lines(page).filter({ hasText: 'The sample is dry.' })).toBeVisible()
    await expect(button(page, 'Add a fact')).toBeVisible()
    // Its source is in words of its own, and leads nowhere.
    await agent.call({ learn: { kind: 'learned', text: 'The dye needs an hour.', source: 'a talk about TST-1 / dyes', project: id } })
    const learned = lines(page).filter({ hasText: 'The dye needs an hour.' })
    await expect(learned).toContainText('agent-a, from a talk about TST-1 / dyes. Not used yet')

    // Its words, a check, the day of the next one, and the trash with an Undo.
    const more = learned.getByRole('button', { name: /^More about/ })
    await more.click()
    await inMenu(page, 'Confirm still accurate').click()
    await expect(learned).toContainText('Checked by you, today')
    await away(page)
    await more.click()
    await inMenu(page, 'Edit text').click()
    await field(page, 'What was learned').fill('The dye needs two hours.')
    await page.keyboard.press('Meta+Enter')
    await expect(lines(page).filter({ hasText: 'The dye needs two hours.' })).toBeVisible()
    await lines(page).filter({ hasText: 'two hours' }).getByRole('button', { name: /^More about/ }).click()
    await inMenu(page, 'Move to Trash').click()
    await expect(lines(page).filter({ hasText: 'two hours' })).toHaveCount(0)
    await message(page, 'Moved a shared brain entry to Trash.').getByRole('button', { name: 'Undo' }).click()
    await expect(lines(page).filter({ hasText: 'two hours' })).toBeVisible()

    // Whoever leaves the page from one of its lines goes on at once: no key rests for that.
    await page.waitForTimeout(500)
    await lines(page).getByRole('button', { name: /^More about/ }).first().focus()
    await page.keyboard.type('gac')
    await expect(page.getByRole('dialog', { name: 'New issue' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(heading(page, 'All issues')).toBeVisible()
  })

  test('two write at once: nothing is written over without a word, and a reload keeps the words', async ({ nonlinear, openWindow }) => {
    const id = await project(nonlinear, 'Look and feel')
    const path = `/project/${String(id)}/brain`
    const page = await openWindow({ path, mayComplain: true })
    await button(page, 'Write').click()
    await page.keyboard.type('Mine.')
    await expect.poll(async () => JSON.stringify(await nonlinear.call({ window: 'drafts' }))).toContain('Mine.')
    await nonlinear.call({ edit: [{ what: { project: id }, changes: [{ field: 'agreement', from: '', to: 'Theirs.' }] }] })
    await page.reload()
    await expect(page.locator('.agreement')).toHaveText('Theirs.')
    await button(page, 'Resume draft').click()
    await expect(field(page, 'How to work here')).toHaveValue('Mine.')
    await page.keyboard.press('Meta+Enter')
    const both = page.getByRole('alertdialog')
    await expect(both).toContainText('Mine.')
    await expect(both).toContainText('Theirs.')
    expect((await projectNow(nonlinear, id))?.agreement).toBe('Theirs.')
  })

  const undo = async (page: Page) => {
    await page.locator('main').focus()
    await page.keyboard.press('Meta+z')
  }
  const priorityOf = async (nonlinear: Nonlinear, issue: string) => (await nonlinear.call({ view: { id: issue } })).priority
  const linesNow = async (nonlinear: Nonlinear, id: number) => (await nonlinear.call({ window: { brain: { project: id, before: null, limit: 50 } } })).lines

  test('⌘Z takes back what was changed there, one after the other, before anything older', async ({ nonlinear, openWindow }) => {
    const id = await project(nonlinear, 'Look and feel')
    const issue = await file(nonlinear.call, 'Dye the wool', { project: id })
    await nonlinear.call({ learn: { kind: 'rule', text: 'Keep it calm.', source: null, project: id } })
    const lineNow = async () => (await linesNow(nonlinear, id))[0]
    const page = await openWindow({ path: `/issue/${issue}` })
    await page.locator('[data-fact=priority]').getByRole('button').click()
    await page.getByRole('option', { name: 'High' }).click()
    await expect.poll(() => priorityOf(nonlinear, issue)).toBe(2)
    await page.getByRole('link', { name: 'Look and feel' }).first().click()
    await page.getByRole('link', { name: 'Shared brain' }).click()

    await button(page, 'Write').click()
    await page.keyboard.type('Write in plain English.')
    await page.keyboard.press('Meta+Enter')
    await expect.poll(async () => (await projectNow(nonlinear, id))?.agreement).toBe('Write in plain English.')
    const more = lines(page).getByRole('button', { name: /^More about/ })
    await more.click()
    await inMenu(page, 'Edit text').click()
    await field(page, 'This rule').fill('Keep it very calm.')
    await page.keyboard.press('Meta+Enter')
    await expect.poll(async () => (await lineNow())?.text).toBe('Keep it very calm.')
    await away(page)
    await more.click()
    await inMenu(page, 'Confirm still accurate').click()
    await expect.poll(async () => (await lineNow())?.checked_by).toBe('owner')
    await away(page)
    // The answer to this one is still on its way when somebody presses ⌘Z.
    const letGo = await holdAnswer(page, '"field":"check_again_on"')
    await more.click()
    await inMenu(page, 'Check again by…').click()
    await field(page, 'Enter a date').fill('2099-12-31')
    await page.keyboard.press('Enter')
    await expect.poll(async () => (await lineNow())?.check_again_on).toBe('2099-12-31')
    // The core can take back each of them, and the history offers it.
    const past = await nonlinear.call({ window: { history: { by: 'everyone', issue: null, before: null, limit: 20 } } })
    const ofIt = past.filter(({ what }) => /^brain\.(?!add)|^project\.agreement$/.test(what))
    expect(ofIt.map(({ what, can_undo, why_not }) => [what, can_undo, why_not])).toEqual(
      ['brain.check_again_on', 'brain.checked_by', 'brain.text', 'project.agreement'].map((what) => [what, true, null]),
    )

    await page.getByRole('link', { name: 'All issues' }).first().click()
    await expect(heading(page, 'All issues')).toBeVisible()
    await undo(page)
    letGo()
    await expect.poll(async () => (await lineNow())?.check_again_on).toBe(null)
    expect(await lineNow()).toMatchObject({ checked_by: 'owner', text: 'Keep it very calm.' })
    await page.locator(`[data-issue="${issue}"]`).focus()
    await page.keyboard.press('Enter')
    await expect(heading(page, 'Dye the wool')).toBeVisible()
    const elsewhere = page.getByRole('alertdialog', { name: 'Undo a change that isn’t on this page?' })
    for (const [says, isBack] of [
      ['The last check of a line of the shared brain was changed.', async () => (await lineNow())?.checked_by === null],
      ['The text of a line of the shared brain was changed.', async () => (await lineNow())?.text === 'Keep it calm.'],
      ['The text “How to work here” of Look and feel was changed.', async () => (await projectNow(nonlinear, id))?.agreement === ''],
    ] as const) {
      await undo(page)
      await expect(elsewhere).toContainText(`The last change of this window was on no issue: ${says}`)
      await away(page)
      await elsewhere.getByRole('button', { name: 'Undo', exact: true }).click()
      await expect.poll(isBack).toBe(true)
      await expect(elsewhere).toHaveCount(0)
    }
    expect(await priorityOf(nonlinear, issue)).toBe(2)
    await undo(page)
    await expect.poll(() => priorityOf(nonlinear, issue)).toBe(0)
  })

  test('⌘Z says that a new line can’t be taken back, and waits for one that goes to the trash', async ({ nonlinear, openWindow }) => {
    const id = await project(nonlinear, 'Look and feel')
    const issue = await file(nonlinear.call, 'Dye the wool', { project: id })
    const page = await openWindow({ path: `/project/${String(id)}/issues` })
    const line = page.locator(`[data-issue="${issue}"]`)
    await expect(line).toBeVisible()
    // Keys of a line rest for a moment after it has come.
    await page.waitForTimeout(500)
    await line.focus()
    await page.keyboard.press('p')
    await away(page)
    await page.locator('.pop').getByRole('menuitemradio', { name: 'High' }).click()
    await expect.poll(() => priorityOf(nonlinear, issue)).toBe(2)
    const changed = message(page, `The priority of ${issue} was changed.`)
    await expect(changed).toBeVisible()
    // The message about the older change is still there all the time.
    await page.getByRole('link', { name: 'Shared brain' }).click()
    await button(page, 'Add a rule').click()
    await page.keyboard.type('Keep it calm.')
    await page.keyboard.press('Meta+Enter')
    await expect(lines(page)).toContainText(['Keep it calm.'])
    await page.getByRole('link', { name: 'Issues', exact: true }).click()
    await expect(line).toBeVisible()
    await undo(page)
    const no = message(page, 'Couldn’t undo this change.')
    await expect(no).toContainText('A new line of the shared brain was added last. You can’t undo creating it. Move it to Trash instead.')
    expect(await priorityOf(nonlinear, issue)).toBe(2)
    expect(await linesNow(nonlinear, id)).toHaveLength(1)

    await page.getByRole('link', { name: 'Shared brain' }).click()
    const letGo = await holdAnswer(page, '"trash":[{"kind":"fact"')
    await lines(page).getByRole('button', { name: /^More about/ }).click()
    await inMenu(page, 'Move to Trash').click()
    await expect.poll(async () => (await linesNow(nonlinear, id)).length).toBe(0)
    await page.getByRole('link', { name: 'Issues', exact: true }).click()
    await expect(line).toBeVisible()
    await undo(page)
    letGo()
    await expect.poll(async () => (await linesNow(nonlinear, id)).length).toBe(1)
    expect(await priorityOf(nonlinear, issue)).toBe(2)
    await expect(message(page, 'Moved a shared brain entry to Trash.')).toHaveCount(0)
    // Done again, it is the last change once more.
    await button(page, 'Redo').click()
    await expect.poll(async () => (await linesNow(nonlinear, id)).length).toBe(0)
    await undo(page)
    await expect.poll(async () => (await linesNow(nonlinear, id)).length).toBe(1)
    await undo(page)
    await expect.poll(() => priorityOf(nonlinear, issue)).toBe(0)
    await expect(changed).toHaveCount(0)
  })

  test('a line that can’t go to the trash says why beside it', async ({ nonlinear, openWindow }) => {
    const id = await project(nonlinear, 'Look and feel')
    await nonlinear.call({ learn: { kind: 'rule', text: 'Keep it calm.', source: null, project: id } })
    const page = await openWindow({ path: `/project/${String(id)}/brain`, mayComplain: true })
    await expectRefusalIsSaid(page, async () => {
      await lines(page).getByRole('button', { name: /^More about/ }).click()
      await inMenu(page, 'Move to Trash').click()
    })
    await expect(lines(page)).toContainText('It is still here.')
    await expect(page.getByText('Not saved', { exact: true })).toHaveCount(0)
  })
})

test.describe('⌘Z after adding something or answering', () => {
  const said = (page: Page) => message(page, 'Couldn’t undo this change.')
  const line = (page: Page, issue: string) => page.locator(`[data-issue="${issue}"]`)
  const priorityOf = async (nonlinear: Nonlinear, issue: string) => (await nonlinear.call({ view: { id: issue } })).priority
  const toList = async (page: Page) => {
    const back = button(page, 'Back to app')
    if (await back.count() > 0) await back.click()
    await page.getByRole('link', { name: 'All issues' }).first().click()
    await expect(heading(page, 'All issues')).toBeVisible()
  }
  const undo = async (page: Page) => {
    await expect(page.locator('.dialog-frame')).toHaveCount(0)
    // Keys rest for a moment after something took the place of something else.
    await page.waitForTimeout(500)
    await page.locator('main').focus()
    await page.keyboard.press('Meta+z')
  }
  const inSettings = async (page: Page, name: string) => {
    await button(page, 'Test, go to another team').click()
    await away(page)
    await inMenu(page, 'Team settings').click()
    await page.getByRole('link', { name, exact: true }).click()
  }
  const things: [string, string | { kind: TrashKind }, (page: Page, nonlinear: Nonlinear, issue: string) => Promise<void>][] = [
    ['a comment', { kind: 'comment' }, async (page, nonlinear, issue) => {
      await line(page, issue).focus()
      await page.keyboard.press('Enter')
      await field(page, 'Comment').fill('The vat is warm.')
      await page.keyboard.press('Meta+Enter')
      await expect.poll(async () => (await nonlinear.call({ view: { id: issue } })).comments.length).toBe(1)
      await toList(page)
    }],
    ['a page', { kind: 'page' }, async (page) => {
      await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Docs', exact: true }).click()
      await page.getByRole('main').getByRole('button', { name: 'New page', exact: true }).click()
      await field(page, 'Page name').press('Escape')
      await toList(page)
    }],
    ['two files', { kind: 'file' }, async (page, nonlinear, issue) => {
      await line(page, issue).focus()
      await page.keyboard.press('Enter')
      const both = ['warp.txt', 'weft.txt'].map((name) => ({ name, mimeType: 'text/plain', buffer: Buffer.from(name) }))
      await page.getByRole('region', { name: 'Files' }).locator('input[type=file]').setInputFiles(both)
      await expect.poll(async () => (await nonlinear.call({ view: { id: issue } })).attachments.length).toBe(2)
      await toList(page)
    }],
    ['a label', 'A new label was added last. You can’t undo creating it. Move it to Trash instead.', async (page, nonlinear) => {
      await inSettings(page, 'Issue fields')
      await button(page, 'Add a label').first().click()
      await page.locator('.dialog-frame').getByRole('textbox').first().fill('Wool')
      await page.keyboard.press('Enter')
      await expect.poll(async () => (await basics(nonlinear)).labels.map(({ name }) => name)).toContain('Wool')
      await toList(page)
    }],
    ['a status', { kind: 'status' }, async (page, nonlinear) => {
      await inSettings(page, 'Issue fields')
      await button(page, 'Add a status').click()
      await field(page, 'Name').fill('Drying')
      await page.locator('.choice-line').filter({ hasText: 'In review' }).click()
      await button(page, 'Add status').click()
      await expect.poll(async () => (await basics(nonlinear)).teams[0]?.statuses.map(({ name }) => name)).toContain('Drying')
      await toList(page)
    }],
    ['a team', { kind: 'team' }, async (page, nonlinear) => {
      await button(page, 'Test, go to another team').click()
      await away(page)
      await inMenu(page, 'Add a team').click()
      await field(page, 'Team name').fill('Garden')
      await page.keyboard.press('Enter')
      await expect.poll(async () => (await basics(nonlinear)).teams.length).toBe(2)
      await expect(page).toHaveURL(/\/team\/(?!TST)[A-Z]+\/issues/)
    }],
    ['a project', { kind: 'project' }, async (page, nonlinear) => {
      await page.getByRole('link', { name: 'Add a project' }).click()
      await field(page, 'Name').fill('Garden')
      await page.keyboard.press('Enter')
      await expect.poll(async () => (await basics(nonlinear)).projects.map(({ name }) => name)).toContain('Garden')
      await toList(page)
    }],
    ['an answer', 'Your answer to question 2 came last. You can’t undo this change because an agent has already continued the work. Leave a comment if something else is right.', async (page, nonlinear, issue) => {
      const agent = await nonlinear.asAgent('agent-a')
      const ask = await agent.call({ ask: { issue, question: 'Blue or green?', choices: ['Blue', 'Green'], pick: 'Blue', reason: null, meanwhile: null } })
      expect(ask).toBe(2)
      await page.getByRole('link', { name: /^Waiting on you/ }).click()
      await page.getByRole('option', { name: /Blue or green/ }).click()
      await away(page)
      await page.getByRole('region', { name: 'Selected item' }).getByRole('button', { name: /^Green/ }).click()
      await expect.poll(async () => (await nonlinear.call({ view: { id: issue } })).asks[0]?.answer).toBe('Green')
      await toList(page)
    }],
    ['a notice that was closed', 'Your last action was closing a notice. There’s nothing to undo.', async (page, nonlinear) => {
      await page.getByRole('link', { name: /^Waiting on you/ }).click()
      await button(page, 'Close for now').click()
      await expect.poll(() => nonlinear.call('ask_list')).toEqual([])
      await toList(page)
    }],
  ]
  for (const [what, result, make] of things) {
    test(`${what}: the change before it stays until the next undo`, async ({ nonlinear, openWindow }) => {
      const issue = await file(nonlinear.call, 'Dye the wool')
      const page = await openWindow({ path: '/team/TST/issues', mayComplain: true })
      await expect(line(page, issue)).toBeVisible()
      await page.waitForTimeout(500)
      await line(page, issue).focus()
      await page.keyboard.press('p')
      await away(page)
      await page.locator('.pop').getByRole('menuitemradio', { name: 'High' }).click()
      await expect.poll(() => priorityOf(nonlinear, issue)).toBe(2)
      await make(page, nonlinear, issue)
      await undo(page)
      if (typeof result === 'string') await expect(said(page)).toContainText(result)
      else {
        const moved = async () => (await nonlinear.call({ window: 'trash' })).items.filter(({ kind }) => kind === result.kind)
        await expect.poll(moved).toHaveLength(1)
        if (result.kind === 'file') {
          await undo(page)
          await expect.poll(moved).toHaveLength(2)
        }
      }
      expect(await priorityOf(nonlinear, issue)).toBe(2)
      // Said once. The next one goes on to the change before.
      await undo(page)
      await expect.poll(() => priorityOf(nonlinear, issue)).toBe(0)
    })
  }

  test('a change of another window before it stays too', async ({ nonlinear, openWindow }) => {
    const issue = await file(nonlinear.call, 'Dye the wool')
    await nonlinear.call({ edit: [{ what: { issue }, changes: [{ field: 'priority', from: 0, to: 2 }] }] })
    const page = await openWindow({ path: '/team/TST/issues', mayComplain: true })
    await expect(line(page, issue)).toBeVisible()
    await things.find(([what]) => what === 'a label')?.[2](page, nonlinear, issue)
    await undo(page)
    await expect(said(page)).toContainText('A new label was added last.')
    expect(await priorityOf(nonlinear, issue)).toBe(2)
  })
})

test.describe('Waiting on you', () => {
  const list = (page: Page) => page.getByRole('listbox', { name: 'Items waiting for you' })
  const opened = (page: Page) => page.getByRole('region', { name: 'Selected item' })
  const number = (page: Page) => page.getByRole('link', { name: /^Waiting on you/ }).locator('.side-count')
  const ask = (agent: Asks, issue: string, question: string, choices: string[] = []) =>
    agent.call({ ask: { issue, question, choices, pick: choices[0] ?? null, reason: null, meanwhile: null } })
  const answerOf = async (nonlinear: Nonlinear, issue: string, id: number) => (await nonlinear.call({ view: { id: issue } })).asks.find((one) => one.id === id)
  // A new copy begins with a notice of Nonlinear's own. Only one test is about that.
  test.beforeEach(async ({ nonlinear }, { title }) => {
    if (title.includes('notice')) return
    for (const { id } of await nonlinear.call('ask_list')) await nonlinear.call({ owner: { answer: { ask: id, answer: 'You closed it.' } } })
  })
  /** Work that only the owner can accept. */
  async function toCheck(nonlinear: Nonlinear, agent: Asks, title: string, name: string, bytes: Buffer) {
    const id = await file(nonlinear.call, title, { labels: ['I want to see it'], done_means: ['It is blue'] })
    await agent.call({ claim: { id, anyway: false, with: [] } })
    const proof = await attach(nonlinear, id, name, bytes, agent)
    const attachment = { id: proof.id, version: 1 }
    await agent.call({ prove: { id, line: 1, text: 'I held it to the light.', attachment } })
    await agent.call({ prove: { id, line: null, text: 'See the first try.', attachment } })
    await attach(nonlinear, id, name, 'A newer version that cannot play.', agent)
    await agent.call({ done: { id, text: 'It is dyed.' } })
    return id
  }

  test('a notice of Nonlinear’s own has its advice and no field, and one press closes it', async ({ nonlinear, openWindow }) => {
    const page = await openWindow({ path: '/waiting' })
    await expect(number(page)).toHaveText('1')
    await expect(opened(page)).toContainText('There’s no second backup folder yet')
    await expect(opened(page).getByRole('button', { name: 'Choose a folder…' })).toBeVisible()
    await expect(opened(page).getByRole('link', { name: 'View backups' })).toBeVisible()
    await expect(opened(page).getByRole('textbox')).toHaveCount(0)
    await expect(button(page, 'Choose a folder…')).toBeVisible()
    await button(page, 'Close for now').click()
    await expect(page.getByText('Nothing needs your attention')).toBeVisible()
    expect(await nonlinear.call('ask_list')).toEqual([])
    await page.locator('main').focus()
    await page.keyboard.press('Meta+z')
    await expect(message(page, 'Couldn’t undo this change.')).toContainText('Your last action was closing a notice.')
  })

  test('a folder stays under Over after an answer and can be answered again', async ({ nonlinear, openWindow }) => {
    const agent = await nonlinear.asAgent('agent-b')
    expect(await agent.call({ name_in_folder: { name: 'agent-a', folder: nonlinear.folder } })).toBe('asked')
    const page = await openWindow({ path: '/waiting' })
    await expect(number(page)).toHaveText('1')
    await expect(opened(page)).toContainText('Is this one of your agents?')
    await opened(page).getByRole('button', { name: /^Yes, that is them/ }).click()
    await expect(number(page)).toHaveCount(0)
    await expect(opened(page)).toContainText('You answered')
    await expect(list(page)).toContainText('Closed')
    await away(page)
    await button(page, 'Change answer').click()
    await away(page)
    await opened(page).getByRole('button', { name: /^No/ }).click()
    await expect.poll(() => nonlinear.call({ window: 'name_folders' })).toMatchObject({ folders: [{ counts: false }] })
    await expect(opened(page)).toContainText('“No”')
  })

  test('the limit follows questions and shifts, and ⌘Z puts it back after it is lifted', async ({ nonlinear, openWindow }) => {
    const issue = await file(nonlinear.call, 'Dye the wool')
    const agent = await nonlinear.asAgent('agent-a')
    const other = await nonlinear.asAgent('agent-b')
    const signOn = { sign_on: { hooked: false, wrapped: false, take_over: false } }
    await agent.call(signOn)
    await other.call('sign_off')
    const page = await openWindow({ path: '/waiting', mayComplain: true, size: 'least', font: 'lexend' })
    const top = page.locator('.screen-sub')
    const limit = button(page, /^New work/)
    const input = field(page, 'How many pending items should pause new work?')
    const save = button(page, 'Set limit')
    const saved = async () => (await nonlinear.call({ window: 'waiting_on_you' })).waits_for_me

    await expect(page.getByText('Nothing needs your attention')).toBeVisible()
    await limit.press('Enter')
    await input.fill('')
    await button(page, 'Cancel').press('Enter')
    await expect(limit).toContainText('No limit')
    await limit.press('Enter')
    await expect(input).not.toHaveValue('')
    await input.fill('2')
    await expectRefusalIsSaid(page, () => save.press('Enter'))
    expect(await saved()).toBeNull()
    await expect(input).toHaveValue('2')
    const release = await holdAnswer(page, 'set_waits_for_me')
    await save.press('Enter')
    await expect(save).toHaveAttribute('data-pending', 'true')
    await input.fill('1')
    release()
    await expect(save).not.toHaveAttribute('data-pending', 'true')
    await expect(input).toBeFocused()
    await save.press('Enter')
    await expect(limit).toContainText('Limit of 1')
    const id = await ask(agent, issue, 'Which dye?')
    await expect(number(page)).toHaveText('1')
    await expect(top).toContainText('1 agent is on hold')
    await other.call(signOn)
    await expect(top).toContainText('2 agents are on hold')
    await expectWellMade(page)

    const refuse = await refuseLate(page, 'set_waits_for_me', 'The test said no.')
    await limit.press('Enter')
    await button(page, 'No limit').press('Enter')
    await page.keyboard.press('Escape')
    const status = page.locator('.page-head').getByRole('status')
    await expect(status).toBeEmpty()
    refuse()
    await expect(status).toContainText('The test said no.')
    await expectWellMade(page)

    await nonlinear.call({ owner: { answer: { ask: id, answer: 'Blue.' } } })
    await expect(number(page)).toHaveCount(0)
    await expect(top).not.toContainText('on hold')

    await limit.press('Enter')
    await input.fill('0')
    await input.press('Enter')
    await expect(top).toContainText('2 agents are on hold')
    await limit.press('Enter')
    await button(page, 'No limit').press('Enter')
    await expect(limit).toContainText('No limit')
    expect(await saved()).toBeNull()
    // No shortcut counts while the small window goes.
    await expect(input).toHaveCount(0)
    await page.locator('main').focus()
    await page.keyboard.press('Meta+z')
    await expect(top).toContainText('2 agents are on hold')
    expect(await saved()).toBe(0)

    await limit.press('Enter')
    await button(page, 'No limit').focus()
    await nonlinear.call({ owner: { set_waits_for_me: { limit: null } } })
    await expect(input).toBeFocused()
  })

  test('a question is answered by a press and by keys, and the number goes down in every window', async ({ nonlinear, openWindow }) => {
    const agent = await nonlinear.asAgent('agent-a')
    const issue = await file(nonlinear.call, 'Dye the wool')
    const page = await openWindow({ path: '/waiting' })
    await expect(page.getByText('Nothing needs your attention')).toBeVisible()
    await expect(number(page)).toHaveCount(0)
    const first = await ask(agent, issue, 'Blue or green?', ['Blue', 'Green'])
    await expect(number(page)).toHaveText('1')
    await expect(opened(page)).toContainText('Blue or green?')
    await expect(opened(page).getByRole('link', { name: 'What agent-a is working on' })).toHaveAttribute('href', /^\/crew\?agent=\d+$/)
    const other = await openWindow({ path: '/waiting' })
    await expect(opened(other)).toContainText('Blue or green?')
    await away(page)
    await opened(page).getByRole('button', { name: /^Green/ }).click()
    await expect.poll(async () => (await answerOf(nonlinear, issue, first))?.answer).toBe('Green')
    // Both windows say that it is over, and what was said.
    for (const one of [page, other]) {
      await expect(opened(one)).toContainText('You answered')
      await expect(opened(one)).toContainText('Green')
      await expect(number(one)).toHaveCount(0)
    }
    const second = await ask(agent, issue, 'How long?')
    await list(page).getByRole('option', { name: /How long/ }).click()
    await opened(page).getByRole('textbox').fill('One hour.')
    await page.keyboard.press('Meta+Enter')
    await expect.poll(async () => (await answerOf(nonlinear, issue, second))?.answer).toBe('One hour.')
  })

  test('a draft stays with its question over a reload, and when it is answered elsewhere it says so', async ({ nonlinear, openWindow }) => {
    const agent = await nonlinear.asAgent('agent-a')
    const issue = await file(nonlinear.call, 'Dye the wool')
    const [first, second] = [await ask(agent, issue, 'Blue or green?'), await ask(agent, issue, 'How long?')]
    const page = await openWindow({ path: `/waiting?open=ask-${String(first)}`, mayComplain: true })
    await expect(opened(page)).toContainText('Blue or green?')
    await opened(page).getByRole('textbox').fill('Rather a dark b')
    await expect.poll(async () => JSON.stringify(await nonlinear.call({ window: 'drafts' }))).toContain('Rather a dark b')
    await page.reload()
    await expect(opened(page).getByRole('textbox')).toHaveValue('Rather a dark b')
    // The other question has a field of its own, with nothing in it.
    await list(page).getByRole('option', { name: /How long/ }).click()
    await expect(opened(page)).toContainText('How long?')
    await expect(opened(page).getByRole('textbox')).toHaveValue('')
    await expect(page.getByText('Unsent draft')).toHaveCount(0)
    // The agent heard the answer in chat, and passes it on.
    await agent.call({ ask_answered: { issue: String(first), answer: 'Blue, please.' } })
    await expect(page.getByText('Unsent draft')).toBeVisible()
    await expect(page.getByText('Rather a dark b')).toBeVisible()
    await expect(opened(page)).toContainText('How long?')
    await list(page).getByRole('option', { name: /Blue or green/ }).click()
    await expect(opened(page)).toContainText('agent-a passed on an answer of yours')
    await opened(page).getByRole('button', { name: 'That’s not what I said' }).click()
    // It is open again, and its words are in its field.
    await expect(opened(page).getByRole('textbox')).toHaveValue('Rather a dark b')
    expect((await answerOf(nonlinear, issue, second))?.answer).toBeNull()
    await expect(number(page)).toHaveText('2')
  })

  test('an answer that is refused stays with its words, and the no comes to its own question', async ({ nonlinear, openWindow }) => {
    const agent = await nonlinear.asAgent('agent-a')
    const issue = await file(nonlinear.call, 'Dye the wool')
    const [first, second] = [await ask(agent, issue, 'Blue or green?'), await ask(agent, issue, 'How long?')]
    const page = await openWindow({ path: `/waiting?open=ask-${String(first)}`, mayComplain: true })
    const refuse = await refuseLate(page, '"answer":{"ask"', 'The test said no.')
    await opened(page).getByRole('textbox').fill('Blue.')
    await page.keyboard.press('Meta+Enter')
    await list(page).getByRole('option', { name: /How long/ }).click()
    refuse()
    // Whoever looks at something else hears it at the edge, and not at the question that is open.
    await expect(button(page, 'Review change')).toBeVisible()
    await expect(opened(page)).not.toContainText('The test said no.')
    await list(page).getByRole('option', { name: /Blue or green/ }).click()
    await expect(opened(page).getByRole('textbox')).toHaveValue('Blue.')
    await opened(page).getByRole('textbox').focus()
    await page.keyboard.press('Meta+Enter')
    await expect.poll(async () => (await answerOf(nonlinear, issue, first))?.answer).toBe('Blue.')
    expect((await answerOf(nonlinear, issue, second))?.answer).toBeNull()
  })

  test('work is accepted without words and sent back with them', async ({ nonlinear, openWindow }) => {
    // The newest version of each file can't play. And out of sight, the player lets go of a film.
    const unplayable = /^failed: http:\/\/127\.0\.0\.1:\d+\/[0-9a-f-]{36}$/
    const agent = await nonlinear.asAgent('agent-a')
    const good = await toCheck(nonlinear, agent, 'Dye the wool', 'dye.mp4', readFileSync(new URL('../src/gallery/film.mp4', import.meta.url)))
    const bad = await toCheck(nonlinear, agent, 'Card the fleece', 'card.wav', Buffer.from(await (await tone()).arrayBuffer()))
    const player = async (where: Page, kind: 'video' | 'audio') => {
      // An issue has two: its newest version among its files, which can't play here, and below, the
      // one that was named as proof.
      await where.locator('.file-player').last().scrollIntoViewIfNeeded()
      const media = where.locator('.file-player').last().locator(kind)
      await expect.poll(() => media.evaluate((one: HTMLMediaElement) => one.duration)).toBeGreaterThan(0)
      expect(await media.evaluate((one: HTMLMediaElement) => one.paused && one.controls && !one.autoplay)).toBe(true)
      return media.elementHandle()
    }
    const issue = await openWindow({ path: `/issue/${good}`, causes: [unplayable] })
    const before = await player(issue, 'video')
    await before.evaluate((one) => { (one as HTMLVideoElement).currentTime = 2 })
    await issue.locator('.issue-top').evaluate((top: HTMLElement) => {
      top.style.minHeight = '200vh'
      top.closest('.issue-page')?.scrollTo(0, 0)
    })
    await expect.poll(() => before.getAttribute('src')).toBeNull()
    const back = await player(issue, 'video')
    await expect.poll(() => back.evaluate((one) => (one as HTMLVideoElement).currentTime)).toBeCloseTo(2, 1)
    await back.focus()
    await back.dispatchEvent('error')
    await expect(issue.getByRole('main')).toBeFocused()
    await player(await openWindow({ path: `/issue/${bad}`, causes: [unplayable] }), 'audio')
    const page = await openWindow({ path: `/waiting?open=check-${good}` })
    await expect(number(page)).toHaveText('2')
    await expect(opened(page)).toContainText('agent-a finished this')
    await expect(opened(page)).toContainText('I held it to the light.')
    const film = await player(page, 'video')
    await button(page, 'Accept').click()
    await expect.poll(async () => (await nonlinear.call({ view: { id: good } })).status_kind).toBe('done')
    await expect(number(page)).toHaveText('1')
    await list(page).getByRole('option', { name: /Card the fleece/ }).click()
    await expect(opened(page)).toContainText('Card the fleece')
    expect(await film.getAttribute('src')).toBeNull()
    const sound = await player(page, 'audio')
    await opened(page).getByRole('button', { name: /Send (it )?back/ }).click()
    await page.keyboard.type('It is green.')
    await opened(page).getByRole('button', { name: 'Send back', exact: true }).click()
    await expect.poll(async () => (await nonlinear.call({ view: { id: bad } })).status_kind).not.toBe('needs_check')
    expect(JSON.stringify((await nonlinear.call({ view: { id: bad } })).comments)).toContain('It is green.')
    await expect(number(page)).toHaveCount(0)
    expect(await sound.getAttribute('src')).toBeNull()
  })

  test('the server is gone while an answer is written, and has it after it is back', async ({ nonlinear, openWindow }) => {
    const agent = await nonlinear.asAgent('agent-a')
    const issue = await file(nonlinear.call, 'Dye the wool')
    const first = await ask(agent, issue, 'Blue or green?')
    const page = await openWindow({ path: '/waiting', mayComplain: true })
    await opened(page).getByRole('textbox').fill('Bl')
    await expect(page.locator('.screen-sub')).toContainText('1 item')
    await nonlinear.kill()
    await expect(page.getByRole('status', { name: 'Nonlinear isn’t responding' })).toBeVisible()
    await expect(page.locator('.screen-sub')).toContainText('1 item')
    await opened(page).getByRole('textbox').fill('Blue.')
    await nonlinear.startAgain()
    await expect(page.getByRole('status', { name: 'Nonlinear isn’t responding' })).toHaveCount(0)
    await expect(opened(page).getByRole('textbox')).toHaveValue('Blue.')
    await opened(page).getByRole('textbox').focus()
    await page.keyboard.press('Meta+Enter')
    await expect.poll(async () => (await answerOf(nonlinear, issue, first))?.answer).toBe('Blue.')
  })

  test('a question on an issue finished 15 days ago still shows its title, link and team-only note', async ({ nonlinear, openWindow }) => {
    const agent = await nonlinear.asAgent('agent-a')
    const issue = await file(nonlinear.call, 'Dye the wool')
    await ask(agent, issue, 'Blue or green?')
    const statuses = (await basics(nonlinear)).teams.find(({ prefix }) => prefix === 'TST')?.statuses ?? []
    const [todo, done] = ['todo', 'done'].map((kind) => statuses.find((one) => one.kind === kind)?.id ?? 0)
    await nonlinear.call({ edit: [{ what: { issue }, changes: [{ field: 'status', from: todo ?? 0, to: done ?? 0 }] }] })
    await nonlinear.stop()
    const database = new DatabaseSync(join(nonlinear.folder, 'nonlinear.db'), { timeout: 5_000 })
    database.prepare('UPDATE issues SET finished_at = finished_at - ?').run(15 * 24 * 60 * 60_000)
    database.close()
    await nonlinear.startAgain()
    expect((await nonlinear.call({ window: { rows: { current: { team: null } } } })).rows.map(({ id }) => id)).not.toContain(issue)

    const page = await openWindow({ path: '/waiting', mayComplain: true })
    await expect(opened(page).getByRole('link', { name: `${issue}, Dye the wool` })).toBeVisible()
    await expect(opened(page)).toContainText('It’s also saved in this team’s decisions, where every agent can find it.')
  })
})

/** Takes a line at its handle and lets go of it at the lower edge of another one, as a hand does. */
async function drag(page: Page, line: Locator, below: Locator) {
  const [from, to] = [await line.boundingBox(), await below.boundingBox()]
  if (!from || !to) throw new Error('There is no such line')
  await page.mouse.move(from.x + 18, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(to.x + 100, to.y + to.height / 2, { steps: 5 })
  await page.mouse.move(to.x + 200, to.y + to.height - 3, { steps: 5 })
  await expect.poll(() => below.evaluate((row) => row.nextElementSibling?.hasAttribute('data-drop-target'))).toBe(true)
  await page.mouse.up()
}

test.describe('teams', () => {
  const team = async (nonlinear: Nonlinear, prefix = 'TST') => (await basics(nonlinear)).teams.find((one) => one.prefix === prefix)
  const line = (page: Page, name: string) => page.locator('.team-line').filter({ has: page.getByText(name, { exact: true }) }).first()
  const label = (nonlinear: Nonlinear, name: string, group: string | null = null) =>
    nonlinear.call({ owner: { add_label_to_team: { team: 'TST', group, name, color: null } } })
  const labelNow = async (nonlinear: Nonlinear, id: number) => (await basics(nonlinear)).labels.find((one) => one.id === id)

  test('a team is added from the switcher, with a prefix that nobody has, and the window goes there', async ({ nonlinear, openWindow }) => {
    const page = await openWindow({ path: '/mine' })
    await button(page, 'Test, go to another team').click()
    await inMenu(page, 'Add a team').click()
    await field(page, 'Team name').fill('Test garden')
    await expect(field(page, 'Issue ID prefix')).toHaveValue('TES')
    await field(page, 'Issue ID prefix').fill('tst')
    await expect(page.getByText('Another team uses TST. Choose a different prefix.')).toBeVisible()
    await expect(button(page, 'Add Test garden')).toBeDisabled()
    await field(page, 'Issue ID prefix').fill('gar')
    await expect(page.getByText('Your first issue will be GAR-1.')).toBeVisible()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(button(page, 'Test garden, go to another team')).toBeVisible()
    expect(new URL(page.url()).pathname).toContain('/team/GAR/')
    expect(await team(nonlinear, 'GAR')).toMatchObject({ name: 'Test garden' })
    await expect(heading(page, 'All issues')).toBeVisible()
    // The switcher says what each team has, and leads back.
    await file(nonlinear.call, 'Dye the wool')
    await away(page)
    await button(page, 'Test garden, go to another team').click()
    await expect(page.getByRole('menu').getByText('1 open')).toBeVisible()
    await inMenu(page, 'Team settings').click()
    await expect(page.getByRole('region', { name: 'Test garden settings' })).toBeVisible()
  })

  test('its name is changed, and in the trash it takes all along until one press brings it back', async ({ nonlinear, openWindow }) => {
    await project(nonlinear, 'Look and feel')
    await file(nonlinear.call, 'Dye the wool')
    const page = await openWindow({ path: '/team/TST/settings', mayComplain: true })
    await field(page, 'Name').fill('Wool')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('region', { name: 'Wool settings' })).toBeVisible()
    await expect.poll(async () => (await team(nonlinear))?.name).toBe('Wool')
    await button(page, 'Move team to Trash…').click()
    const ask = page.getByRole('dialog', { name: 'Move Wool to Trash?' })
    await expect(ask).toContainText('1 project')
    await expect(ask).toContainText('1 issue: open')
    await away(page)
    await ask.getByRole('button', { name: 'Move to Trash' }).click()
    // It was the only one. The window leads to its first page, and says how to add another.
    // The first start isn't for whoever had one: it would hide the way back.
    await expect(page.getByRole('link', { name: 'Add a team' }).first()).toBeVisible()
    await expect.poll(() => new URL(page.url()).pathname).not.toContain('/team/')
    expect(new URL(page.url()).pathname).not.toBe('/welcome')
    await message(page, 'Moved Wool to Trash.').getByRole('button', { name: 'Undo' }).click()
    await expect(button(page, 'Wool, go to another team')).toBeVisible()
    expect((await basics(nonlinear)).projects).toHaveLength(1)
  })

  test('settings counts open just those issues, across teams for a shared label', async ({ nonlinear, openWindow }) => {
    await nonlinear.call({ owner: { add_team: { prefix: 'TST2', name: 'Second' } } })
    await nonlinear.call({ owner: { add_label_to_team: { team: null, group: null, name: 'Tools', color: null } } })
    const statuses = (await team(nonlinear))?.statuses
    const todo = statuses?.find((one) => one.kind === 'todo')
    const backlog = statuses?.find((one) => one.kind === 'backlog')
    if (!todo || !backlog) throw new Error('The team needs To do and Backlog.')
    const one = await file(nonlinear.call, 'First tool', { labels: ['Tools'], status: todo.id })
    const two = await file(nonlinear.call, 'Second tool', { team: 'TST2', labels: ['Tools'] })
    await file(nonlinear.call, 'Another issue', { status: backlog.id })
    await nonlinear.call({ owner: { save_field: {
      id: 0, revision: 0, team: null, name: 'Size', kind: 'number', choices: [], position: 1, agents_may_set: false,
    } } })
    await nonlinear.call({ set_field: { id: two, field: 'Size', value: '12' } })
    const page = await openWindow({ path: '/team/TST/settings/issue-fields' })
    await button(page, '2 issues with Tools: show the issues').press('Enter')
    const list = page.getByRole('dialog', { name: 'Issues with Tools' })
    await expect(list.getByRole('link')).toHaveCount(2)
    await expect(list).toContainText(two)
    await page.keyboard.press('Escape')
    // The grid is one Tab stop. Enter it at the row, then Tab along its controls.
    const size = button(page, '1 issue with Size: show the issues')
    await expect(size).toBeVisible()
    await page.getByRole('row', { name: /Size/ }).focus()
    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab')
    await expect(size).toBeFocused()
    await page.keyboard.press('Space')
    await expect(page.getByRole('dialog', { name: 'Issues with Size' }).getByRole('link')).toContainText(two)
    await page.keyboard.press('Escape')
    const count = button(page, '1 issue with To do: show the issues')
    await expect(count).toBeVisible()
    await line(page, 'To do').focus()
    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab')
    await expect(count).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page.locator('.table-row[data-issue]')).toHaveCount(1)
    await expect(page.locator(`.table-row[data-issue="${one}"]`)).toBeVisible()
  })

  test('statuses are renamed, hidden, ordered by mouse and by keys, and added', async ({ nonlinear, openWindow }) => {
    const names = async () => (await team(nonlinear))?.statuses.map(({ name }) => name)
    await file(nonlinear.call, 'Dye the wool')
    const page = await openWindow({ path: '/team/TST/settings/issue-fields' })
    await expect(line(page, 'To do')).toContainText('Always shown')
    await expect(page.locator('.team-line').filter({ hasText: '1 issue' })).toHaveCount(1)
    await button(page, 'Backlog, change its name').click()
    await field(page, 'Name of Backlog').press(selectAll)
    await page.keyboard.type('Some day, maybe')
    await page.keyboard.press('Enter')
    await expect(button(page, 'Some day, maybe, change its name')).toBeFocused()
    await expect.poll(names).toContain('Some day, maybe')
    // Esc leaves it as it was.
    await page.keyboard.press('Enter')
    await page.keyboard.type('x y')
    await page.keyboard.press('Escape')
    await expect(button(page, 'Some day, maybe, change its name')).toBeFocused()
    await line(page, 'In review').locator('.switch').click()
    await expect(line(page, 'In review')).toContainText('Hidden')
    await expect.poll(async () => (await team(nonlinear))?.statuses.find(({ name }) => name === 'In review')?.hidden).toBe(true)
    // By mouse, to the end.
    await drag(page, line(page, 'Canceled'), line(page, 'Duplicate'))
    await expect.poll(async () => (await names())?.slice(-2)).toEqual(['Duplicate', 'Canceled'])
    // By keys: picked up at its handle, one place up, put down. The focus goes along.
    await line(page, 'Canceled').focus()
    await page.keyboard.press('Tab')
    await expect(button(page, 'Move Canceled')).toBeFocused()
    await page.keyboard.press('Enter')
    // It is in the hand from the next frame on, and shows where it would go.
    await expect(page.locator('.team-list [data-drop-target]')).toHaveCount(1)
    await page.keyboard.press('ArrowUp')
    await page.keyboard.press('ArrowUp')
    await page.keyboard.press('Enter')
    await expect.poll(async () => (await names())?.slice(-2)).toEqual(['Canceled', 'Duplicate'])
    await expect(line(page, 'Canceled')).toBeFocused()
    // Downwards it is this line that the page puts somewhere else.
    await page.keyboard.press('Tab')
    await page.keyboard.press('Enter')
    await expect(page.locator('.team-list [data-drop-target]')).toHaveCount(1)
    await page.keyboard.press('ArrowDown')
    // On a slow Mac the focus can be lost a moment after the drop: that is made to happen here.
    await page.evaluate(() => {
      const lose = () => {
        ;(document.activeElement as HTMLElement).blur()
      }
      addEventListener('keyup', () => setTimeout(lose, 70), { capture: true, once: true })
    })
    await page.keyboard.press('Enter')
    await expect.poll(async () => (await names())?.slice(-2)).toEqual(['Duplicate', 'Canceled'])
    await expect(line(page, 'Canceled')).toBeFocused()

    await button(page, 'Add a status').click()
    await field(page, 'Name').fill('Trying it out')
    await page.locator('.choice-line').filter({ hasText: 'In review' }).click()
    await button(page, 'Add status').click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(line(page, 'Trying it out')).toContainText('Its pull request is open')
    expect((await team(nonlinear))?.statuses.find(({ name }) => name === 'Trying it out')?.kind).toBe('review')
    await button(page, 'More about Trying it out').click()
    await inMenu(page, 'Change type').click()
    await away(page)
    await page.getByRole('menuitemradio', { name: 'To do', exact: true }).click()
    await expect(line(page, 'Trying it out')).toContainText('Available to claim')
    await button(page, 'More about Trying it out').click()
    await inMenu(page, 'Move to Trash…').click()
    const ask = page.getByRole('dialog', { name: 'Move Trying it out to Trash?' })
    await ask.getByRole('button', { name: 'Move to Trash' }).click()
    await expect(line(page, 'Trying it out')).toHaveCount(0)
    await message(page, 'Moved Trying it out to Trash.').getByRole('button', { name: 'Undo' }).click()
    await expect(line(page, 'Trying it out')).toContainText('Available to claim')
  })

  test('a new status that is refused stays with its words, and the no goes with the next letter', async ({ openWindow }) => {
    const page = await openWindow({ path: '/team/TST/settings/issue-fields', mayComplain: true })
    await button(page, 'Add a status').click()
    await field(page, 'Name').fill('to do')
    await page.locator('.choice-line').filter({ hasText: 'To do' }).click()
    await button(page, 'Add status').click()
    const no = page.getByText('This team has a status called "To do" already.')
    await expect(no).toBeVisible()
    await field(page, 'Name').press(toEndOfLine)
    await page.keyboard.type(' later')
    await expect(no).toHaveCount(0)
    await expect(field(page, 'Name')).toHaveValue('to do later')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(line(page, 'to do later')).toBeVisible()
  })

  test('labels get names, colors and groups, and an agent’s new one comes by itself', async ({ nonlinear, openWindow }) => {
    const [idea, small] = [await label(nonlinear, 'Old idea'), await label(nonlinear, 'Small', 'Size')]
    await label(nonlinear, 'Big', 'Size')
    const page = await openWindow({ path: '/team/TST/settings/issue-fields', mayComplain: true })
    await expect(line(page, 'Old idea')).toBeVisible()
    await button(page, 'More about Old idea').click()
    await inMenu(page, 'Change color').click()
    await away(page)
    await page.getByRole('menuitemradio', { name: 'Moss' }).click()
    await expect.poll(async () => (await labelNow(nonlinear, idea))?.color).toBe('done')
    await button(page, 'More about Old idea').click()
    await inMenu(page, 'Move to group').click()
    await away(page)
    await page.getByRole('menuitemradio', { name: 'Size' }).click()
    await expect.poll(async () => (await labelNow(nonlinear, idea))?.group).toBe('Size')
    await button(page, 'More about Old idea').click()
    await inMenu(page, 'Rename').click()
    await field(page, 'Name of Old idea').fill('Middle')
    await page.keyboard.press('Enter')
    await expect.poll(async () => (await labelNow(nonlinear, idea))?.name).toBe('Middle')
    // The group as a whole: how many of it, and its name.
    await page.locator('.team-group').filter({ hasText: 'Size' }).locator('.switch').click()
    await expect.poll(async () => (await labelNow(nonlinear, small))?.pick_one).toBe(false)
    await button(page, 'More about the group Size').click()
    await inMenu(page, 'Rename…').click()
    await field(page, 'Name').fill('How big')
    await page.keyboard.press('Enter')
    await expect.poll(async () => (await basics(nonlinear)).labels.map(({ group, pick_one }) => [group, pick_one])).toEqual([['How big', false], ['How big', false], ['How big', false]])

    const agent = await nonlinear.asAgent('agent-a')
    await file(agent.call, 'Dye the wool', { labels: ['I want to see it', 'Wool'] })
    await expect(line(page, 'Wool')).toContainText('1 issue')
    await expect(line(page, 'I want to see it')).toContainText('Only you can say that such an issue is done')
    await button(page, 'More about I want to see it').click()
    await expect(inMenu(page, 'Change color')).toBeVisible()
    await expect(inMenu(page, 'Rename')).toHaveCount(0)
    await page.keyboard.press('Escape')

    await button(page, 'Add a label').click()
    await field(page, 'Name').fill('Good to start with')
    await page.keyboard.press('Enter')
    await expect(line(page, 'Good to start with')).toBeVisible()
    await button(page, 'Add a group').click()
    await field(page, 'Group name').fill('Area')
    await field(page, 'First label').fill('Screens')
    await page.keyboard.press('Enter')
    await expect(page.locator('.team-group').filter({ hasText: 'Area' })).toBeVisible()
    expect((await basics(nonlinear)).labels.find(({ name }) => name === 'Screens')).toMatchObject({ group: 'Area', pick_one: true })
    const shared = await nonlinear.call({ owner: { add_label_to_team: { team: null, group: 'Area', name: 'Tools', color: null } } })
    await page.locator('.team-group', { hasText: 'For every team' }).locator('.switch').click()
    await expect.poll(async () => (await labelNow(nonlinear, shared))?.pick_one).toBe(false)
  })

  test('two labels are joined, and one goes into the trash, and both come back', async ({ nonlinear, openWindow }) => {
    const [idea, start] = [await label(nonlinear, 'Old idea'), await label(nonlinear, 'Good to start with')]
    const one = await file(nonlinear.call, 'Dye the wool', { labels: ['Old idea'] })
    await file(nonlinear.call, 'Card the fleece', { labels: ['Old idea', 'Good to start with'] })
    const page = await openWindow({ path: '/team/TST/settings/issue-fields', mayComplain: true })
    await expect(line(page, 'Old idea')).toContainText('2 issues')
    await button(page, 'More about Old idea').click()
    await inMenu(page, 'Merge labels…').click()
    const ask = page.getByRole('dialog', { name: 'Merge Old idea with another label' })
    await expect(ask).toContainText('All 2 issues labeled Old idea get the other label. Then Old idea is gone.')
    await away(page)
    await ask.locator('.choice-line').filter({ hasText: 'Good to start with' }).click()
    await expect(ask).toContainText('1 issue gets Good to start with.')
    await ask.getByRole('button', { name: 'Merge labels' }).click()
    await expect(ask).toHaveCount(0)
    await expect(line(page, 'Good to start with')).toContainText('2 issues')
    expect((await nonlinear.call({ view: { id: one } })).labels).toEqual(['Good to start with'])
    await message(page, 'Merged Old idea into Good to start with.').getByRole('button', { name: 'Undo' }).click()
    await expect(line(page, 'Old idea')).toContainText('2 issues')
    expect(await labelNow(nonlinear, idea)).toBeDefined()

    await button(page, 'More about Good to start with').click()
    await inMenu(page, 'Move to Trash…').click()
    const question = page.getByRole('dialog', { name: 'Move Good to start with to Trash?' })
    await expect(question).toContainText('It comes off these:')
    await away(page)
    await question.getByRole('button', { name: 'Move to Trash' }).click()
    await expect(line(page, 'Good to start with')).toHaveCount(0)
    expect(await labelNow(nonlinear, start)).toBeUndefined()
    await message(page, 'Moved Good to start with to Trash.').getByRole('button', { name: 'Undo' }).click()
    await expect(line(page, 'Good to start with')).toContainText('1 issue')
  })

  test('⌘Z takes back what was changed in its settings, one after the other, before anything older', async ({ nonlinear, openWindow }) => {
    const issue = await file(nonlinear.call, 'Dye the wool')
    const priority = async () => (await nonlinear.call({ view: { id: issue } })).priority
    const status = async (name: string) => (await team(nonlinear))?.statuses.find((one) => one.name === name)
    const wool = await label(nonlinear, 'Wool')
    const page = await openWindow({ path: `/issue/${issue}` })
    await page.locator('[data-fact=priority]').getByRole('button').click()
    await page.getByRole('option', { name: 'High' }).click()
    await expect.poll(priority).toBe(2)
    await away(page)
    await button(page, 'Test, go to another team').click()
    await inMenu(page, 'Team settings').click()
    await field(page, 'Name').fill('Garden')
    await page.keyboard.press('Enter')
    await expect.poll(async () => (await team(nonlinear))?.name).toBe('Garden')
    const open = (name: string) => page.locator('#sidebar').getByRole('link', { name, exact: true })
    await open('Issue fields').click()
    await line(page, 'In review').locator('.switch').click()
    await expect.poll(async () => (await status('In review'))?.hidden).toBe(true)
    await button(page, 'Wool, change its name').click()
    await field(page, 'Name of Wool').press(selectAll)
    await page.keyboard.type('Fleece')
    await page.keyboard.press('Enter')
    await expect.poll(async () => (await labelNow(nonlinear, wool))?.name).toBe('Fleece')
    await open('Reviews').click()
    await whoChecks(page).getByRole('radio', { name: 'Only me' }).click()
    await expect.poll(async () => (await team(nonlinear))?.who_checks[0]?.issues).toBe('owner')

    await button(page, 'Back to app').click()
    await page.getByRole('link', { name: 'All issues' }).first().click()
    await expect(heading(page, 'All issues')).toBeVisible()
    const undo = async () => {
      await page.locator('main').focus()
      await page.keyboard.press('Meta+z')
    }
    await undo()
    await expect.poll(async () => (await team(nonlinear))?.who_checks[0]?.issues).toBe('other_kind')
    await undo()
    await expect.poll(async () => (await labelNow(nonlinear, wool))?.name).toBe('Wool')
    await undo()
    await expect.poll(async () => (await status('In review'))?.hidden).toBe(false)
    await undo()
    await expect.poll(async () => (await team(nonlinear))?.name).toBe('Test')
    expect(await priority()).toBe(2)
    await undo()
    await expect.poll(priority).toBe(0)
  })

  test('how much proof each type needs, and who checks, follow in a second window', async ({ nonlinear, openWindow }) => {
    const path = '/team/TST/settings/reviews'
    const [page, other] = [await openWindow({ path, mayComplain: true }), await openWindow({ path })]
    const kind = (of: Page, name: string) => of.getByRole('radiogroup', { name: `Review requirement for ${name}` })
    const bugs = (of: Page) => kind(of, 'Bugs')
    await expect(kind(page, 'Docs').getByRole('radio', { name: 'Checks' })).toBeChecked()
    await bugs(page).getByRole('radio', { name: 'You' }).click()
    await kind(page, 'Features').getByRole('radio', { name: 'Checks' }).click()
    await expect.poll(async () => (await team(nonlinear))?.proof_rules).toEqual({ '*': 'agent', chore: 'checks', docs: 'checks', bug: 'owner', feature: 'checks' })
    await expect(bugs(other).getByRole('radio', { name: 'You' })).toBeChecked()
    await whoChecks(page).getByRole('radio', { name: 'Only me' }).click()
    await expect.poll(async () => (await team(nonlinear))?.who_checks[0]?.issues).toBe('owner')
    await expect(whoChecks(other).getByRole('radio', { name: 'Only me' })).toBeChecked()
    const reviews = (of: Page) => of.getByRole('switch', { name: 'Require a review before opening a pull request' })
    await expect(reviews(page)).not.toBeChecked()
    await reviews(page).press('Space')
    await expect(reviews(other)).toBeChecked()
    await page.getByRole('button', { name: 'Add reviewer…' }).click()
    const picker = page.getByRole('dialog')
    await picker.getByRole('button', { name: /Find a reviewer/ }).click()
    await page.getByRole('option', { name: /agent-b/ }).click()
    await picker.getByRole('button', { name: 'Add reviewer', exact: true }).click()
    const list = (of: Page) => of.getByRole('grid', { name: 'Reviewers' })
    await expect(list(other)).toContainText('agent-b')
    await expect(list(other)).toContainText('1st review')
    // The same agent once more: with one review it only steps in, and with two it does both.
    await page.getByRole('button', { name: 'Add reviewer…' }).click()
    await picker.getByRole('button', { name: /Find a reviewer/ }).click()
    await page.getByRole('option', { name: /agent-b/ }).click()
    await expect(picker).toContainText('This AI is also reviewer 1.')
    await picker.getByRole('button', { name: 'Add reviewer', exact: true }).click()
    await expect(list(other).getByRole('row').nth(1)).toContainText('Only if an earlier reviewer is unavailable')
    await page.getByRole('radiogroup', { name: 'Number of reviews' }).getByRole('radio', { name: '2', exact: true }).click()
    await expect.poll(async () => (await team(nonlinear))?.reviewers?.rules[0]?.count).toBe(2)
    await expect(list(other).getByRole('row').nth(1)).toContainText('2nd review · Also assigned to the 1st review')
    const skips = (of: Page) => of.getByRole('switch', { name: 'Skip the AI that wrote it' })
    await expect(skips(page)).toBeChecked()
    await expect(page.getByText(/only if no other reviewer is available/)).toBeVisible()
    await skips(page).press('Space')
    await expect(skips(other)).not.toBeChecked()
    await skips(page).press('Space')
    await expect(skips(other)).toBeChecked()
    await expect.poll(async () => (await team(nonlinear))?.reviewers?.rules[0]?.same_maker).toBe(false)
    await expect(other.getByText(/If no one else is available, the review waits/)).toBeVisible()
    await expectRefusalIsSaid(page, () => kind(page, 'Chores').getByRole('radio', { name: 'You' }).click())
    await expect(kind(page, 'Chores').getByRole('radio', { name: 'Checks' })).toBeChecked()
    await away(page)
    await expectRefusalIsSaid(page, () => whoChecks(page).getByRole('radio', { name: 'No review' }).click())
    await expect(whoChecks(page).getByRole('radio', { name: 'Only me' })).toBeChecked()
  })

  test('who checks an agent’s work: a project gets another choice, an agent reads it, a second window follows, and ⌘Z takes it back', async ({ nonlinear, openWindow }) => {
    // A project brought in from outside can belong to this team while another leads it.
    await nonlinear.call({ owner: { add_team: { prefix: 'TST2', name: 'Second' } } })
    const project = await nonlinear.call({ owner: { add_project: { team: 'TST2', name: 'Website', goal: '', color: null, state: null, priority: 0, lead: null, starts_on: null, due_on: null } } })
    const database = new DatabaseSync(join(nonlinear.folder, 'nonlinear.db'), { timeout: 5_000 })
    try {
      database.prepare('INSERT INTO project_teams(project_id, team_id) SELECT ?, id FROM teams WHERE prefix = ?').run(project, 'TST')
    } finally {
      database.close()
    }
    const issue = await file(nonlinear.call, 'Dye the wool', { project, kind: 'docs' })
    const agent = await nonlinear.asAgent('agent-a')
    const reads = async () => (await agent.call({ view: { id: issue } })).who_checks
    expect(await reads()).toEqual({ who: 'other_kind', from: 'team', set_for: 'the team TST' })
    const path = '/team/TST/settings/reviews'
    // The reload near the end cuts what the first window has open.
    const [page, other] = [await openWindow({ path, mayComplain: true }), await openWindow({ path })]
    const lines = async () => (await team(nonlinear))?.who_checks
    const own = { project: null, type: null, issues: 'other_kind', pulls: null }
    await expect(elseList(page)).toContainText('No exceptions yet.')

    // A type that an issue of the team has is offered, and the page says what counts there now.
    await button(page, 'Add an exception').click()
    const dialog = page.getByRole('dialog', { name: ELSE })
    await pickIn(page, 'Project', 'Website')
    await expect(dialog.getByRole('status')).toHaveText('Now: Different model if available (set for all of Test).')
    await pickIn(page, 'Who checks an agent’s work', 'Only me')
    await dialog.getByRole('button', { name: 'Add exception' }).click()
    await expect.poll(lines).toEqual([own, { project, type: null, issues: 'owner', pulls: null }])
    await expect(elseList(page).getByRole('listitem')).toContainText(['Website'])
    await expect(elseList(other).getByRole('listitem')).toContainText(['Website'])
    expect(await reads()).toEqual({ who: 'owner', from: 'project', set_for: 'the project Website' })

    // The nearest counts: the type in this project, set in the second window.
    await button(other, 'Add an exception').click()
    await pickIn(other, 'Project', 'Website')
    await pickIn(other, 'Type of work', 'Docs')
    await expect(other.getByRole('dialog', { name: ELSE }).getByRole('status')).toHaveText('Now: Only me (set for the whole project).')
    await pickIn(other, 'Who checks an agent’s work', 'No review')
    await other.getByRole('dialog', { name: ELSE }).getByRole('button', { name: 'Add exception' }).click()
    await expect.poll(async () => (await lines())?.length).toBe(3)
    expect(await reads()).toEqual({ who: 'nobody', from: 'type_in_project', set_for: 'the type docs in the project Website' })
    await expect(elseList(page).getByRole('listitem')).toHaveCount(2)
    await expect(elseList(page).getByRole('listitem').last()).toContainText('Docs in Website')
    // Docs are at "Checks" in this team, and the line says when it counts there.
    await expect(elseList(page).getByRole('listitem').last()).toContainText('This type is at “Checks”. Another agent reviews the work if any requirement isn’t marked as met.')

    // Each window takes back its own change, and the history has both in words.
    await page.locator('main').focus()
    await page.keyboard.press('Meta+z')
    await expect.poll(async () => (await lines())?.map((one) => one.type)).toEqual([null, 'docs'])
    await other.locator('main').focus()
    await other.keyboard.press('Meta+z')
    await expect.poll(lines).toEqual([own])
    await expect(elseList(page)).toContainText('No exceptions yet.')
    expect(await reads()).toEqual({ who: 'other_kind', from: 'team', set_for: 'the team TST' })
    const history = await nonlinear.call({ window: { history: { by: 'everyone', issue: null, before: null, limit: 20 } } })
    const said = history.filter(({ what }) => what === 'team.who_checks').map(({ before, after }) => [before, after])
    expect(said).toEqual([[`docs in Website: No review`, null], ['Website: Only me', null], [null, 'docs in Website: No review'], [null, 'Website: Only me']])

    // From the project one comes to its own reviews. A setting that is found on that page stays with the project.
    await page.goto(`${nonlinear.address}${path}?project=${String(project)}&setting=team-review-first`)
    const first = page.getByRole('region', { name: 'Review before pull requests' })
    const requires = first.getByRole('switch', { name: 'Require a review before opening a pull request' })
    await expect(first).toContainText('override the team default for this project')
    const search = page.getByRole('searchbox', { name: 'Find a setting' })
    await search.fill('What counts as done')
    await search.press('Enter')
    await expect.poll(() => new URL(page.url()).search).toBe(`?setting=team-done&project=${String(project)}`)
    await requires.press('Space')
    await expect.poll(async () => (await team(nonlinear))?.reviewers?.rules.map((one) => [one.project, one.on])).toEqual([[project, true]])

    // An import took the team off the project. Its old line can still be found and removed.
    const from = { project, type: null, issues: null, pulls: null }
    await nonlinear.call({ edit: [{ what: { team: 'TST' }, changes: [{ field: 'who_checks', from, to: { ...from, issues: 'owner' } }] }] })
    const changed = new DatabaseSync(join(nonlinear.folder, 'nonlinear.db'), { timeout: 5_000 })
    try {
      changed.prepare('DELETE FROM project_teams WHERE project_id = ? AND team_id = (SELECT id FROM teams WHERE prefix = ?)').run(project, 'TST')
    } finally {
      changed.close()
    }
    await page.reload()
    await expect(button(page, /Who checks: Website$/)).toBeDisabled()
    await button(page, 'Remove: Website').click()
    await expect.poll(lines).toEqual([own])
    // Its link offers nothing that would be refused, or would count for the whole team.
    await expect(requires).toHaveCount(0)
    await button(page, 'Remove project settings').click()
    await expect(first).toContainText('Website doesn’t belong to Test.')
    await expect(requires).toHaveCount(0)
    await expect(first.getByRole('link', { name: 'Open review settings for Second' })).toHaveAttribute('href', new RegExp(`^/team/TST2/settings/reviews\\?project=${String(project)}`))
  })

  test('who checks an agent’s work: a change that crosses one of another window is asked about, and nothing is written over', async ({ nonlinear, openWindow }) => {
    const page = await openWindow({ path: '/team/TST/settings/reviews', mayComplain: true })
    const now = async () => (await team(nonlinear))?.who_checks[0]?.issues
    // This window's change is on its way when another one changes the same line.
    const send = await holdRequest(page, '"who_checks"')
    await whoChecks(page).getByRole('radio', { name: 'No review' }).click()
    const own = (issues: string) => ({ project: null, type: null, issues, pulls: null })
    await nonlinear.call({ edit: [{ what: { team: 'TST' }, changes: [{ field: 'who_checks', from: own('other_kind'), to: own('owner') }] }] })
    send()
    // Nothing is written over. The window asks, and shows what is there.
    await expect(page.getByText('The choice of who checks has changed')).toBeVisible()
    expect(await now()).toBe('owner')
    await expect(whoChecks(page).getByRole('radio', { name: 'Only me' })).toBeChecked()
    await expect(button(page, 'Keep Only me')).toBeVisible()
    // The owner's answer decides. It expects to find what the question showed.
    await button(page, 'Change it to No review').click()
    await expect.poll(now).toBe('nobody')
    await expect(whoChecks(page).getByRole('radio', { name: 'No review' })).toBeChecked()
    await expect(page.getByText('The choice of who checks has changed')).toHaveCount(0)
  })
})

/** Who has an issue now, as a window would say it. */
async function hadOf(nonlinear: Nonlinear, id: string) {
  const { claim } = await nonlinear.call({ view: { id } })
  return claim && { crew: claim.crew, since: claim.since }
}

/** The same for what stands over the page: what is below can't be pressed then. */
async function expectOverWellMade(page: Page) {
  await expectNoBarriers(page)
  await expectNothingCutOff(page)
  await expectBigEnough(page, '.dialog')
}

test.describe('cycles', () => {
  const DAY = 24 * 60 * 60_000
  const form = (page: Page) => page.getByRole('dialog', { name: 'New issue' })
  const issueRow = (page: Page, id: string) => page.locator(`[data-issue="${id}"]`)
  /** What has just opened or closed rests the keys for a moment. */
  const settled = (page: Page) => page.waitForTimeout(500)
  const begin = (nonlinear: Nonlinear) =>
    nonlinear.call({ edit: [{ what: { team: 'TST' }, changes: [{ field: 'cycles', from: null, to: { weeks: 2, weekday: 1, ahead: 2, carry: true } }] }] })

  test('on the board of a cycle the key, the sidebar and the command menu do what the button there does', async ({ nonlinear, openWindow }) => {
    await begin(nonlinear)
    const page = await openWindow({ path: '/team/TST/cycles?view=board' })
    await expect(page.getByText('Nothing here yet')).toBeVisible()
    const viaButton = page.getByRole('main').getByRole('button', { name: 'New issue', exact: true }).last()
    const inCycle = form(page).getByRole('button', { name: /Cycle 1/ }).first()
    await settled(page)
    await viaButton.click()
    await expect(inCycle).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(form(page)).toHaveCount(0)
    await settled(page)
    await page.keyboard.press('c')
    await expect(form(page).getByRole('textbox', { name: 'Title' })).toBeVisible()
    await expect(inCycle).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(form(page)).toHaveCount(0)
    await settled(page)
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'New issue', exact: true }).press('Enter')
    await expect(inCycle).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(form(page)).toHaveCount(0)
    await settled(page)
    await page.keyboard.press('Meta+k')
    await page.keyboard.type('Dye the wool')
    await page.getByRole('dialog', { name: 'Command menu' }).getByRole('menuitem', { name: /New issue called/ }).click()
    await expect(form(page).getByRole('textbox', { name: 'Title' })).toHaveValue('Dye the wool')
    await expect(inCycle).toBeVisible()
  })

  test('a finished cycle goes on saying on which day an issue was reopened', async ({ nonlinear, openWindow }) => {
    const today = dayAt(Date.now())
    const reopened = later(today, { days: -3 })
    await begin(nonlinear)
    const [first, second] = await nonlinear.call({ cycles: { team: 'TST' } })
    if (!first || !second) throw new Error('Expected two cycles.')
    const id = await file(nonlinear.call, 'Dye the wool', { cycle: first.id })
    await moveTo(nonlinear, id, 'done')
    await inThePast(nonlinear, (database) => { database.prepare('UPDATE cycles SET starts_on = ? WHERE id = ?').run(later(today, { days: -5 }), first.id) })
    await nonlinear.call({ owner: { cycle_dates: { cycle: second.id, from: [second.starts_on, second.ends_on], starts_on: today, ends_on: second.ends_on } } })
    await moveTo(nonlinear, id, 'todo')
    // Three days go by after that. Nothing can change the history, so its guard goes for a moment.
    await inThePast(nonlinear, (database) => {
      const guard = database.prepare("SELECT sql FROM sqlite_master WHERE name = 'events_no_update'").get()?.['sql'] as string
      database.exec('DROP TRIGGER events_no_update')
      database.prepare("UPDATE events SET at = at - ? WHERE id = (SELECT MAX(id) FROM events WHERE kind = 'issue.status')").run(3 * DAY)
      database.exec(guard)
      database.prepare('UPDATE issues SET status_since = status_since - ?').run(3 * DAY)
    })
    const page = await openWindow({ path: `/team/TST/cycles?cycle=${String(first.id)}`, mayComplain: true })
    const says = page.getByText(`${id} was reopened on ${dayInWords(reopened, today, 'plain')}.`)
    await expect(says).toBeVisible()
    // Somebody begins it again. It was reopened on the same day as before.
    await moveTo(nonlinear, id, 'progress')
    await expect.poll(async () => (await nonlinear.call({ view: { id } })).status_kind).toBe('progress')
    await settled(page)
    await expect(says).toBeVisible()
  })

  test('“Reset” in Display brings back what the page of a cycle began with', async ({ nonlinear, openWindow }) => {
    const today = dayAt(Date.now())
    await begin(nonlinear)
    const [first] = await nonlinear.call({ cycles: { team: 'TST' } })
    if (!first) throw new Error('Expected a cycle.')
    const id = await file(nonlinear.call, 'Dye the wool', { cycle: first.id })
    await moveTo(nonlinear, id, 'done')
    // A cycle of four weeks, and the issue was finished in its first one.
    await inThePast(nonlinear, (database) => {
      database.prepare('UPDATE cycles SET starts_on = ? WHERE id = ?').run(later(today, { days: -17 }), first.id)
      database.prepare('UPDATE issues SET finished_at = finished_at - ?').run(15 * DAY)
    })
    const page = await openWindow({ path: '/team/TST/cycles?view=list', mayComplain: true })
    await expect(issueRow(page, id)).toBeVisible()
    await settled(page)
    await page.getByRole('button', { name: 'Display', exact: true }).click()
    await page.mouse.move(3, 3)
    await page.getByRole('dialog', { name: 'Display' }).getByRole('button', { name: /^Reset/ }).click()
    await page.keyboard.press('Escape')
    await settled(page)
    await expect(issueRow(page, id)).toBeVisible()
  })
})

test.describe('how they look', () => {
  for (const { name, ...look } of looks) {
    test(`My issues: ${name}`, async ({ nonlinear, openWindow }) => {
      await file(nonlinear.call, 'Dye the wool')
      const page = await openWindow({ path: '/mine', ...look })
      await expect(page.locator('[data-issue]')).toHaveCount(1)
      await expectWellMade(page)
    })

    test(`a project, its settings and its shared brain: ${name}`, async ({ nonlinear, openWindow }) => {
      const id = await project(nonlinear, 'Look and feel')
      await nonlinear.call({ learn: { kind: 'rule', text: 'Keep it calm.', source: null, project: id } })
      await file(nonlinear.call, 'Dye the wool', { project: id })
      for (const [path, sees] of [['', 'Look and feel settings'], ['issues', 'Dye the wool'], ['brain', 'Keep it calm.'], ['new', 'Description']] as const) {
        const page = await openWindow({ path: path === 'new' ? '/projects/new' : `/project/${String(id)}/${path || 'settings'}`, ...look })
        await expect(page.getByText(sees).first()).toBeVisible()
        await (path.endsWith('new') ? expectOverWellMade(page) : expectWellMade(page))
      }
    })

    test(`the settings of a team: ${name}`, async ({ nonlinear, openWindow }) => {
      await file(nonlinear.call, 'Dye the wool', { labels: ['I want to see it', 'Size › Big'] })
      for (const [path, sees] of [['', 'Issue ID prefix'], ['/planning', 'Use Triage'], ['/issue-fields', '1 issue'], ['/reviews', 'Another agent'], ['/github', 'GitHub is unavailable in this copy']] as const) {
        const page = await openWindow({ path: `/team/TST/settings${path}`, ...look })
        await expect(page.getByText(sees).first()).toBeVisible()
        await expectNoBarriers(page)
        await expectNothingCutOff(page)
        // The whole line can be dragged, and its handle takes no press of its own from a pointer.
        await expectBigEnough(page, ':is(.page-head, .side, .team-line-name, .team-line-shown, .team-label-name, .team-line:not(:has(.team-grip)), .team-list-more, .settings-line)')
      }
    })

    test(`what waits, and a new team: ${name}`, async ({ openWindow }) => {
      for (const [path, sees] of [['/waiting', 'Close for now'], ['/teams/new', 'Issue ID prefix']] as const) {
        const page = await openWindow({ path, ...look })
        await expect(page.getByText(sees).first()).toBeVisible()
        await (path.endsWith('new') ? expectOverWellMade(page) : expectWellMade(page))
      }
    })
  }
})

function linkedRepo(database: DatabaseSync, repo: string) {
  const { lastInsertRowid } = database.prepare("INSERT INTO repos(name,github_id,private,default_branch) VALUES(?,7,0,'main')").run(repo)
  database.prepare("INSERT INTO repo_teams(team_id,repo_id,linked_at) SELECT id,?,1 FROM teams WHERE prefix='TST'").run(lastInsertRowid)
  return lastInsertRowid
}

test('the issue shows the findings and the owner can go ahead for just that commit', async ({ nonlinear, openWindow }) => {
  const id = await file(nonlinear.call, 'Review the change')
  const writer = await nonlinear.asAgent('agent-a')
  const reader = await nonlinear.asAgent('agent-b')
  for (const agent of [writer, reader]) await agent.call({ sign_on: { hooked: false, wrapped: false, take_over: false } })
  const reviewer = (await basics(nonlinear)).crew.find((one) => one.name === 'agent-b')
  if (!reviewer) throw new Error('Missing reviewer')
  const repo = 'a/b'
  await nonlinear.call({ edit: [{ what: { team: 'TST' }, changes: [
    { field: 'repos', from: [], to: [repo] },
    { field: 'reviewers', from: null, to: { rules: [{ project: null, on: true, count: 1, take_next: true, order: [{ agent: reviewer.id }] }] } },
  ] }] })
  const database = new DatabaseSync(join(nonlinear.folder, 'nonlinear.db'), { timeout: 5_000 })
  try {
    linkedRepo(database, repo)
  } finally {
    database.close()
  }
  await writer.call({ claim: { id, anyway: false, with: [] } })
  const page = await openWindow({ path: `/issue/${id}`, size: 'least' })
  const card = page.getByRole('region', { name: 'Review before pull requests' })
  const waiting = await openWindow({ path: '/waiting' })
  const patch = 'diff --git a/file b/file\n--- a/file\n+++ b/file\n@@ -1 +1 @@\n-old\n+new'
  const target = { repo, branch: id, commit: 'a'.repeat(40) }
  await writer.call({ review: { id, change: { request: { target, patch } } } })
  await expect(card).toContainText('agent-b')
  const { revision } = await reader.call({ reviews: { id } })
  await reader.call({ review: { id, change: { hand_in: { revision, findings: [
    { what: 'Drops a line', place: 'file:1', why: 'The last line goes missing', confidence: 'high', weight: 'must', example: null },
  ] } } } })
  await expect(card).toContainText('agent-b found 1 problem. agent-a is fixing it.')
  await expect(card).toContainText('Next: Open or update the pull request if the review passes.')
  await expect(card).toContainText('Drops a line')
  await expect(card).toContainText('file:1')
  await card.getByRole('button', { name: 'Skip remaining reviews…' }).click()
  const ask = page.getByRole('dialog', { name: 'Skip the remaining reviews for this commit?' })
  await expect(ask).toContainText(target.commit.slice(0, 10))
  await ask.getByRole('button', { name: 'Skip remaining reviews' }).click()
  await expect(card).toContainText('You skipped the remaining reviews')
  await writer.call({ review: { id, change: { request: { target: { ...target, commit: 'b'.repeat(40) }, patch } } } })
  await expect(card).toContainText('Reading the change')
  await expect(card).toContainText('Drops a line')
  // With nobody left the owner hears it, and gets to the issue from there.
  await expect(waiting.getByText('No reviewer is available for')).toHaveCount(0)
  const now = await reader.call({ reviews: { id } })
  await reader.call({ review: { id, change: { stop: { revision: now.revision } } } })
  await waiting.getByText(`No reviewer is available for ${id}`).first().click()
  await expect(waiting.getByRole('link', { name: `Open ${id}` })).toHaveAttribute('href', new RegExp(`/issue/${id}$`))
})

test('a team asks for approval, an issue links a pull request, and the yes belongs to one commit', async ({ nonlinear, openWindow }) => {
  const id = await file(nonlinear.call, 'Review the branch')
  const other = await file(nonlinear.call, 'Another change to the same file')
  const agent = await nonlinear.asAgent('agent-a')
  await agent.call({ sign_on: { hooked: false, wrapped: false, take_over: false } })
  const repo = 'a/b'
  const first = 'a'.repeat(40)
  const next = 'b'.repeat(40)
  await nonlinear.call({ edit: [{ what: { team: 'TST' }, changes: [{ field: 'repos', from: [], to: [repo] }] }] })
  // The server for tests never contacts GitHub. Put its first answer in the test copy.
  const database = new DatabaseSync(join(nonlinear.folder, 'nonlinear.db'), { timeout: 5_000 })
  try {
    const lastInsertRowid = linkedRepo(database, repo)
    database.prepare(`INSERT INTO pull_requests(repo_id,number,title,branch,state,into_default,commit_id,updated_at,counts_here,viewer,author_id)
      VALUES(?,7,'The change to review','tst-1','open',1,?,1,1,1,'7')`).run(lastInsertRowid, first)
    database.prepare("INSERT INTO pull_requests(repo_id,number,title,branch,state,into_default,commit_id,updated_at,counts_here,viewer,author_id) VALUES(?,8,'Another change','tst-2','draft',1,?,1,1,1,'7')").run(lastInsertRowid, first)
    database.prepare('UPDATE pull_requests SET changed_files=? WHERE repo_id=?').run(JSON.stringify(['source.txt']), lastInsertRowid)
    database.prepare(`WITH RECURSIVE more(n) AS (VALUES(100) UNION ALL SELECT n+1 FROM more WHERE n<199)
      INSERT INTO pull_requests(repo_id,number,title,branch,state,into_default,commit_id,updated_at,counts_here,viewer,author_id)
      SELECT ?,n,'Draft','branch-' || n,'draft',1,?,1,1,1,'7' FROM more`).run(lastInsertRowid, first)
    await nonlinear.call({ owner: { link_pull: { issue: other, repo, number: 8, kind: 'finishes' } } })
    const page = await openWindow({ path: '/team/TST/settings/github', size: 'least', mayComplain: true, causes: [/ResizeObserver loop completed with undelivered notifications/] })
    const settings = () => nonlinear.call({ window: { git_work: { team: 'TST' } } })
    await page.getByRole('link', { name: 'Merging' }).click()
    await page.getByRole('radio', { name: /That agent, after I approve/ }).press('Space')
    await expect.poll(async () => (await settings()).rules.who).toBe('after_yes')
    // The choices rest while the one before is being saved.
    await expect(async () => {
      await page.getByRole('radiogroup', { name: 'In draft' }).getByRole('radio', { name: 'In progress' }).press('Space')
      await expect.poll(async () => (await settings()).rules.on_pull.draft, { timeout: 2_000 }).toBe('progress')
    }).toPass()
    await expect(async () => {
      await page.getByRole('radio', { name: 'Until they finish' }).press('Space')
      await expect.poll(async () => (await settings()).rules.wait_hours, { timeout: 1000 }).toBeNull()
    }).toPass()
    const hours = page.getByRole('textbox', { name: 'Hours' })
    await expect(async () => {
      await page.getByRole('radio', { name: 'Other…' }).press('Space')
      await expect(hours).toBeVisible({ timeout: 500 })
    }).toPass()
    await hours.fill('12')
    const from = (await settings()).rules
    await nonlinear.call({ owner: { merge_rules: { team: 'TST', from, rules: { ...from, wait_hours: 12 } } } })
    await expect(page.getByRole('radio', { name: '12 hours' })).toBeVisible()
    await expect(hours).toHaveValue('12')
    await page.getByRole('button', { name: 'Save', exact: true }).press('Space')
    await expect(page.getByRole('radio', { name: '12 hours' })).toBeFocused()
    await page.getByRole('radio', { name: 'Other…' }).press('Space')
    await hours.fill('6')
    await page.getByRole('button', { name: 'Save', exact: true }).press('Space')
    await expect.poll(async () => (await settings()).rules.wait_hours).toBe(6)
    await expect(page.getByRole('radio', { name: '6 hours' })).toBeFocused()
    await page.goto(nonlinear.withKey('/team/TST/settings/github'))
    await page.getByRole('link', { name: 'Settings for a/b' }).click()
    await page.getByRole('radio', { name: 'Also the title' }).press('Space')
    await expect.poll(async () => (await settings()).repos[0]?.public_title).toBe(true)
    const names = page.getByRole('textbox', { name: 'Files to skip in overlap warnings' })
    await names.fill('one.lock')
    const was = (await settings()).repos[0]
    if (!was) throw new Error('Missing repository settings')
    await nonlinear.call({ owner: { work_repo: { repo, was, public_title: was.public_title, trust_push: was.trust_push,
      remove_branch: was.remove_branch, quiet_hours: was.quiet_hours, disposable: was.disposable, lock_files: ['two.lock'] } } })
    await expect(page.getByRole('status').filter({ hasText: 'two.lock' })).toBeVisible()
    await expect(names).toHaveValue('one.lock')
    await page.getByRole('button', { name: 'Replace saved names' }).press('Space')
    await expect.poll(async () => (await settings()).repos[0]?.lock_files).toEqual(['one.lock'])
    await expect(page.getByRole('textbox', { name: 'Files and folders your tools can recreate' })).toBeFocused()
    // The test copy has no local checkout or live check results.
    const place = { branch: 'tst-1', folder: '/test/tst-1', private: false, started: false }
    await page.route('**/v1/call', async (route) => {
      const { op } = route.request().postDataJSON() as { op: { view?: { id: string }; window?: { where_it_would_start?: { issue: string } } } }
      if (op.window?.where_it_would_start?.issue === id) {
        const response = await route.fetch()
        return route.fulfill({ response, json: { ...await response.json() as object, ok: place } })
      }
      if (op.view?.id !== id) return route.fallback()
      const response = await route.fetch()
      const answer = await response.json() as { ok: { pulls: PullView[] } }
      const looked_at = Date.now()
      for (const pull of answer.ok.pulls) {
        pull.status = { looked_at, valid_until: looked_at + 600_000, verdict: 'clean', running: 0, failed: 0, checks_complete: true, passed: 1, total: 1, reasons: [] }
      }
      await route.fulfill({ response, json: answer })
    })
    await page.goto(nonlinear.withKey(`/issue/${id}`))
    const seen = () => nonlinear.call({ view: { id } })
    await page.getByRole('button', { name: 'Assign…', exact: true }).click()
    await away(page)
    await page.getByRole('menuitem', { name: /agent-a/ }).click()
    const start = page.getByRole('dialog', { name: `Assign ${id} to agent-a?` })
    await expect(start).toContainText(place.folder)
    expect((await seen()).claim).toBeNull()
    await start.getByRole('button', { name: 'Assign to agent-a' }).press('Space')
    await expect.poll(async () => (await seen()).claim?.crew).toBe('agent-a')
    const link = page.locator('.issue-pull-link')
    await link.getByRole('button', { name: /Choose a pull request/ }).click()
    await expect(page.getByText('100 of 102', { exact: true })).toBeVisible()
    await page.getByRole('searchbox', { name: 'Repository or number' }).fill('#7')
    await page.getByRole('menuitem', { name: 'a/b #7' }).click()
    await expect(link).toContainText('The change to review')
    await link.getByRole('button', { name: /Part of it/ }).click()
    await page.getByRole('option', { name: 'Finishes it' }).click()
    await link.getByRole('button', { name: 'Link', exact: true }).press('Space')
    await expect(link.getByRole('button', { name: /Choose a pull request/ })).toBeFocused()
    await page.getByRole('button', { name: 'Who goes first?' }).press('Space')
    const order = page.getByRole('dialog', { name: 'Two issues touch the same files' })
    await expect(order).toContainText('source.txt')
    await order.getByRole('radio', { name: /agent-a goes first/ }).press('Space')
    await order.getByRole('button', { name: 'Tell them' }).press('Space')
    await expect.poll(async () => (await nonlinear.call({ view: { id: other } })).blocked_by).toContain(id)
    const letMerge = page.getByRole('button', { name: 'Let agent-a merge it…' })
    await letMerge.press('Space')
    const ask = page.getByRole('dialog', { name: /Merge pull request 7/ })
    await expect(ask).toContainText(first)
    await expect(ask).toContainText(id)
    await nonlinear.call({ owner: { link_pull: { issue: other, repo, number: 7, kind: 'part' } } })
    await expect(ask).toBeHidden()
    await expect(page.getByText('The pull request or its linked issues changed.', { exact: true })).toBeVisible()
    // The keys rest when a question closes by itself.
    await expect(async () => {
      await letMerge.press('Space')
      await expect(ask).toBeVisible({ timeout: 500 })
    }).toPass()
    await expect(ask).toContainText(other)
    await ask.getByRole('button', { name: 'Yes, merge it' }).press('Space')
    await expect(page.getByRole('button', { name: 'Withdraw approval' })).toBeFocused()
    expect((await seen()).pulls[0]?.work).toMatchObject({ approved: true, commit: first })
    database.prepare('UPDATE pull_requests SET commit_id=? WHERE repo_id=? AND number=7').run(next, lastInsertRowid)
    await page.reload()
    await letMerge.click()
    await expect(ask).toContainText(next)
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Unlink a/b #7' }).click()
    await expect.poll(async () => (await seen()).pulls).toEqual([])
    await page.unrouteAll({ behavior: 'wait' })
  } finally {
    database.close()
  }
})

test('Worktrees separates missing information from local work and shows every reason', { tag: '@clock' }, async ({ openWindow }) => {
  const page = await openWindow({ path: '/worktrees', size: 'least', colorScheme: 'dark', mayComplain: true })
  await expect(page.getByRole('heading', { name: 'No worktrees to check' })).toBeVisible()
  await page.clock.install()
  const valid_until = await page.evaluate(() => Date.now() + 300_000)
  await page.route('**/v1/call', async (route) => {
    const { op } = route.request().postDataJSON() as { op: { window?: string } }
    if (op.window !== 'worktrees') return route.fallback()
    const response = await route.fetch()
    const ok = worktreeSamples.map((tree) => ({ ...structuredClone(tree), valid_until, seal: Array.from({ length: 32 }, () => 0) }))
    for (const { verdict } of ok) {
      if (verdict !== 'can_go' && verdict.stays.some((reason) => typeof reason === 'object' && 'hidden' in reason)) {
        verdict.stays.push({ left_out: Array.from({ length: 11 }, (_, i) => 'file-' + String(i)) })
      }
    }
    await route.fulfill({ response, json: { ...await response.json() as object, ok } })
  })
  await page.reload()
  await page.getByRole('button', { name: 'Refresh' }).press('Space')
  await expect(page.getByRole('list', { name: 'Can be removed' })).toContainText('1.2 MB')
  const stays = page.getByRole('list', { name: 'Keep' })
  await expect(stays).toContainText('first.txt')
  await expect(stays).toContainText('second.txt')
  await expect(stays).not.toContainText('file-10')
  await stays.getByRole('button', { name: 'Show 1 more' }).press('Space')
  await expect(stays).toContainText('file-10')
  await expect(page.getByRole('list', { name: 'Couldn’t verify' })).toContainText('This folder didn’t answer.')
  await expectWellMade(page)
  await page.clock.fastForward(360_000)
  await expect(page.getByRole('list', { name: 'Can be removed' })).toHaveCount(0)
  await expect(page.getByRole('list', { name: 'Couldn’t verify' })).toContainText('more than five minutes old')
})
