import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Page, Route } from '@playwright/test'
import { callName } from '../src/store/calls.ts'
import type { Call } from '../src/wire/Call.ts'
import type { CrewMember } from '../src/wire/CrewMember.ts'
import type { NewIssue } from '../src/wire/NewIssue.ts'
import type { Op } from '../src/wire/Op.ts'
import { expect, expectBigEnough, expectNoBarriers, expectNothingCutOff, expectRefusalIsSaid, expectWellMade, looks, picture, test, type Asks, type Nonlinear } from './nonlinear.ts'
import { toEndOfLine } from './keys.ts'
import { breaks, noPlan, plan } from './real-parts.ts'

// "Crew and accounts" on a real server with a real database. The AI programs are small ones of
// this test, in a home folder that is made up. No real program is started, and no real settings
// are opened.

const issue = (title: string, more: Partial<NewIssue> = {}): NewIssue => ({
  team: 'TST', title, description: '', kind: 'feature', area: null, priority: 0, project: null, parent: null, labels: [],
  done_means: [], touches: [], outside: false, status: null, owners: [], due_on: null, files: [], ...more,
})
const file = (call: Asks['call'], title: string, more?: Partial<NewIssue>) => call({ create: { issue: issue(title, more), anyway: true } })
const claim = (agent: Asks, id: string) => agent.call({ claim: { id, anyway: false, with: [] } })

const paidCodex = 'case "$1" in --version) echo "codex-cli 0.150.0"; exit;; esac\necho "Logged in using an API key - sk-***" >&2'
const planCodex = 'case "$1" in --version) echo "codex-cli 0.150.0"; exit;; esac\necho "Logged in using ChatGPT" >&2'
function programs(nonlinear: Nonlinear) {
  nonlinear.program('claude', plan)
  nonlinear.program('codex', paidCodex)
  nonlinear.program('non', 'exit 0')
}

/** The small window that is open. What lies behind it can't be pressed. */
async function expectWindowWellMade(page: Page) {
  await expectNoBarriers(page, '.dialog-frame')
  await expectNothingCutOff(page)
  await expectBigEnough(page, ':is(.dialog-body, .dialog-foot, .dialog-close)')
}

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true })
const dialog = (page: Page) => page.locator('.dialog-frame').getByRole('dialog')
const row = (page: Page, name: string) => page.locator('.crew-row').filter({ has: page.getByText(name, { exact: true }) })
const strip = (page: Page, name: string) => page.getByRole('complementary', { name: `What ${name} is working on` })
const line = (page: Page, name: string) => page.locator('.settings-line').filter({ has: page.getByRole('heading', { name, exact: true }) })
const menu = async (page: Page, agent: string | RegExp, item: string | RegExp) => {
  // One that is just closing would be closed by the press, and a hand moves between two presses.
  await page.mouse.move(5, 5)
  await expect(page.getByRole('menu')).toHaveCount(0)
  await button(page, typeof agent === 'string' ? `More about ${agent}` : new RegExp(`^More about ${agent.source}$`)).click()
  await page.getByRole('menuitem', { name: item }).click()
}
const nameField = (page: Page) => dialog(page).getByRole('textbox', { name: 'Name' })
const goodAt = (page: Page) => dialog(page).getByRole('textbox', { name: 'Strengths' })
const agentNamed = async (nonlinear: Nonlinear, name: string) => (await nonlinear.call({ window: 'basics' })).crew.find((one) => one.name === name)
/** Esc, until the window is gone: on a slow Mac the keys can still rest at the first one. */
const escape = (page: Page) => expect(async () => {
  if (await dialog(page).count() > 0) await page.keyboard.press('Escape')
  await expect(dialog(page)).toHaveCount(0, { timeout: 500 })
}).toPass()
/** The keys of a page rest for a moment after something took the place of something else. */
const rested = (page: Page) => page.waitForTimeout(500)

/** What the window sends, by the names of the calls. */
function sentBy(page: Page) {
  const all: Op[] = []
  page.on('request', (request) => {
    if (request.url().endsWith('/v1/call')) all.push((request.postDataJSON() as Call).op)
  })
  return { all, count: (name: string) => all.filter((op) => callName(op) === name).length }
}

/** Holds each call of this name until it is let go, as a server that takes its time. */
async function hold(page: Page, name: string) {
  const held: { route: Route; op: Op }[] = []
  let isOver = false
  const take = async (route: Route) => {
    const { op } = route.request().postDataJSON() as Call
    if (isOver || callName(op) !== name) return route.fallback()
    held.push({ route, op })
    return undefined
  }
  await page.route('**/v1/call', take)
  return {
    held,
    /** Of one that is held: goes on to the server. */
    go: async (at = 0) => { await held[at]?.route.continue() },
    /** Says no in the place of the server. */
    no: async (message: string, at = 0) => {
      await held[at]?.route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ stand_down: null, message, detail: null, notice: null }) })
    },
    end: () => page.unroute('**/v1/call', take),
    /** All of them go on, and nothing is held any more. */
    endAll: async () => {
      isOver = true
      for (const { route } of held) await route.continue()
      await page.unroute('**/v1/call', take)
    },
  }
}

for (const what of ['agent', 'account'] as const) {
  test(`typing after a fault while adding an ${what} keeps the warning before another is added`, async ({ nonlinear, openWindow }) => {
    programs(nonlinear)
    const agent = what === 'agent'
    const page = await openWindow({ path: agent ? '/crew' : '/crew/accounts', mayComplain: true })
    const sent = sentBy(page)
    const call = agent ? 'add_crew' : 'add_account'
    await button(page, `Add an ${what}`).click()
    if (!agent) await button(page, 'Next').click()
    const name = agent ? nameField(page) : dialog(page).getByRole('textbox', { name: 'Account name' })
    await name.fill(agent ? 'agent-c' : 'First')
    await breaks(page, call)
    const add = button(page, agent ? 'Add agent-c' : 'Add and sign in…')
    await expect(add).toBeEnabled()
    await add.press('Enter')
    await expect(dialog(page)).toContainText('It broke.')
    await name.fill(agent ? 'agent-d' : 'Second')
    await button(page, agent ? 'Add agent-d' : 'Add and sign in…').press('Enter')
    await expect(dialog(page)).toContainText('The earlier change may already be saved. Check first, then press again to send the new one.')
    expect(sent.count(call)).toBe(1)
  })
}

test.describe('the crew', () => {
  test('a pause leaves current work alone, and one Undo restores the changes shown', async ({ nonlinear, openWindow }) => {
    const id = await file(nonlinear.call, 'Dye the wool')
    const agent = await nonlinear.asAgent('agent-a')
    await claim(agent, id)
    const page = await openWindow({ path: '/crew', mayComplain: true })
    await menu(page, 'agent-a', 'Pause new work…')
    await rested(page)
    await dialog(page).getByRole('button', { name: /^Pause until/ }).click()
    const resume = button(page, 'Resume new work for agent-a')
    await expect(resume).toBeVisible()
    const view = () => nonlinear.call({ view: { id } })
    expect((await view()).claim).not.toBeNull()
    const edit = (from: string, to: string) => agent.call({ edit: [{ what: { issue: id }, changes: [{ field: 'title', from, to }] }] })
    await edit('Dye the wool', 'Dye it blue')
    await agent.call({ edit: [{ what: { issue: id }, changes: [{ field: 'priority', from: 0, to: 1 }] }] })
    await nonlinear.call({ edit: [{ what: { issue: id }, changes: [{ field: 'priority', from: 1, to: 2 }] }] })
    await resume.click()
    await expect(resume).toHaveCount(0)
    await menu(page, 'agent-a', 'Undo changes since…')
    await expect(dialog(page)).toContainText('Dye it blue')
    const restore = dialog(page).getByRole('radio', { name: 'Restore No priority', exact: true })
    await restore.click()
    await edit('Dye it blue', 'Dye it green')
    await rested(page)
    await button(page, 'Undo 2 changes').click()
    await expect(dialog(page)).toContainText('Dye it green')
    expect((await view()).title).toBe('Dye it green')
    await page.mouse.move(0, 0)
    await rested(page)
    await expect(restore).toBeChecked()
    await button(page, 'Undo 3 changes').click()
    await expect(dialog(page)).toHaveCount(0)
    expect((await view()).title).toBe('Dye the wool')
    expect((await view()).priority).toBe(0)
    await rested(page)
    await page.keyboard.press('Meta+z')
    await expect.poll(async () => (await view()).title).toBe('Dye it green')
    expect((await view()).priority).toBe(2)
  })

  test('a portrait opens the work beside the issues, and the sidebar opens it in Crew', async ({ nonlinear, openWindow }) => {
    const id = await file(nonlinear.call, 'Dye the wool')
    await claim(await nonlinear.asAgent('agent-a'), id)
    const page = await openWindow({ path: '/team/TST/issues' })
    const face = button(page, 'What agent-a is working on')
    const work = strip(page, 'agent-a')
    await face.click()
    expect(await work.textContent()).not.toContain('has no claims')
    await expect(face).toHaveAttribute('aria-pressed', 'true')
    await expect(work).toContainText('Dye the wool')
    await work.getByRole('button', { name: 'Close' }).click()
    await expect(work).toHaveCount(0)
    await page.getByRole('radio', { name: 'Board' }).click({ force: true })
    await face.click()
    await expect(work).toHaveCSS('width', '320px')
    await face.press('Enter')
    await expect(work).toHaveCount(0)
    await page.getByRole('link', { name: 'My issues', exact: true }).click()
    await face.press('Enter')
    await expect(work).toContainText('Dye the wool')
    await page.getByRole('list', { name: 'Agents on shift' }).getByRole('link', { name: /agent-a/ }).click()
    await expect(page.getByRole('heading', { name: 'Crew', level: 1 })).toBeVisible()
    await expect(work).toContainText('Dye the wool')
  })

  test('who is there and what each is at follows the agents by itself', async ({ nonlinear, openWindow }) => {
    const first = await file(nonlinear.call, 'Dye the wool')
    const second = await file(nonlinear.call, 'Card the fleece', { owners: ['agent-a'] })
    // A page that is loaded anew leaves its stream.
    const page = await openWindow({ path: '/crew', mayComplain: true })
    await expect(page.getByRole('heading', { name: 'Crew', level: 1 })).toBeVisible()
    await expect(row(page, 'agent-a')).toContainText('Has nothing now')
    const agent = await nonlinear.asAgent('agent-a')
    await claim(agent, first)
    await expect(row(page, 'agent-a')).toContainText(`Working on ${first}`)
    // The menu bar counts by the same.
    const working = async () => (await nonlinear.call({ window: 'crew' })).filter((one) => one.working).map(({ crew }) => crew.name)
    expect(await working()).toEqual(['agent-a'])
    // Its work, by the address too.
    await row(page, 'agent-a').getByRole('link').click()
    await expect(strip(page, 'agent-a')).toContainText('Dye the wool')
    await expect(strip(page, 'agent-a').getByRole('img', { name: 'In progress' })).toBeVisible()
    expect(new URL(page.url()).search).toMatch(/^\?agent=\d+$/)
    await expect(strip(page, 'agent-a').locator('section', { hasText: 'Also owns' })).toContainText('Card the fleece')
    await agent.call({ ask: { issue: first, question: 'Which blue?', choices: [], pick: null, reason: null, meanwhile: null } })
    await expect(strip(page, 'agent-a')).toContainText('agent-a asks you something')
    await expect(row(page, 'agent-a')).toContainText('Waiting on you')
    // The other one takes over what it owned: that leaves nothing behind here.
    const other = await nonlinear.asAgent('agent-b')
    await claim(other, second)
    await expect(row(page, 'agent-b')).toContainText(`Working on ${second}`)
    await agent.call({ unclaim: { id: first, reason: 'Not now' } })
    await expect(strip(page, 'agent-a').locator('section', { hasText: 'In the last day' })).toContainText('let go')
    await page.reload()
    await expect(strip(page, 'agent-a')).toBeVisible()
    await button(page, 'Close').click()
    await expect(strip(page, 'agent-a')).toHaveCount(0)
    await expect(row(page, 'agent-a').getByRole('link')).toBeFocused()
    expect(new URL(page.url()).search).toBe('')
  })

  test('a new agent by the keys alone, with a reload in the middle, and Enter twice is one agent', async ({ nonlinear, openWindow }) => {
    programs(nonlinear)
    const page = await openWindow({ path: '/crew', mayComplain: true })
    const other = await openWindow({ path: '/crew' })
    await button(page, 'Add an agent').focus()
    await page.keyboard.press('Enter')
    await expect(nameField(page)).toBeFocused()
    await page.keyboard.type('agent-n')
    // Runs on the first account with a plan, once the programs have answered.
    await expect(dialog(page).getByRole('button', { name: /Account$/ })).toContainText('Claude')
    await goodAt(page).focus()
    await page.keyboard.type('Knots')
    await expect.poll(async () => (await nonlinear.call({ window: 'drafts' })).length).toBe(2)
    await page.reload()
    await button(page, 'Resume adding an agent').click()
    await expect(nameField(page)).toHaveValue('agent-n')
    await expect(goodAt(page)).toHaveValue('Knots')
    // The programs are asked anew after a reload, and nothing can be added before they have answered.
    await expect(dialog(page).getByRole('button', { name: /Account$/ })).toContainText('Claude')
    const sent = sentBy(page)
    await goodAt(page).focus()
    await page.keyboard.type(' and more')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('dialog', { name: 'agent-n is in the crew' })).toBeVisible()
    // Its line, which has the focus afterwards, can come later than the answer.
    await expect(row(page, 'agent-n')).toBeVisible()
    await rested(page)
    await page.keyboard.press('Escape')
    await expect(row(page, 'agent-n').getByRole('link')).toBeFocused()
    expect(sent.count('add_crew')).toBe(1)
    expect(await agentNamed(nonlinear, 'agent-n')).toMatchObject({ strengths: 'Knots and more', account: 'Claude', family: 'Claude', teams: [] })
    await expect(row(other, 'agent-n')).toContainText('Knots and more')
    // Nothing of it is left as a draft.
    await expect(button(page, 'Add an agent')).toBeVisible()
    await expect.poll(async () => (await nonlinear.call({ window: 'drafts' })).length).toBe(0)
  })

  test('only what was changed is sent, and what somebody else changed is asked about', async ({ nonlinear, openWindow }) => {
    programs(nonlinear)
    const { id = 0, strengths = '' } = (await agentNamed(nonlinear, 'agent-a')) ?? {}
    const page = await openWindow({ path: '/crew/hooks', mayComplain: true })
    await page.getByRole('link', { name: 'Crew', exact: true }).click()
    const another = (from: string, to: string) => nonlinear.call({ edit: [{ what: { crew: id }, changes: [{ field: 'strengths', from, to }] }] })
    await menu(page, 'agent-a', 'Edit')
    await goodAt(page).fill('Mine')
    await another(strengths, 'Theirs')
    await button(page, 'Save').click()
    const both = page.getByRole('alertdialog', { name: 'agent-a’s strengths changed' })
    await expect(both).toBeVisible()
    await expect(both).toContainText('“Theirs”')
    // Only here, and not a second time in the window's own list.
    await expect(page.locator('.not-saved-bar')).toHaveCount(0)
    await expect(page.locator('.crew-no')).toHaveCount(0)
    const sent = sentBy(page)
    await both.getByRole('button', { name: /^Use “Mine”/ }).click()
    await expect(dialog(page)).toHaveCount(0)
    await expect.poll(async () => (await agentNamed(nonlinear, 'agent-a'))?.strengths).toBe('Mine')
    const edit = sent.all.find((op) => callName(op) === 'edit') as { edit: { changes: unknown[] }[] }
    expect(edit.edit[0]?.changes).toEqual([{ field: 'strengths', from: 'Theirs', to: 'Mine' }])
    await expect(row(page, 'agent-a')).toContainText('Mine')

    // The other answer keeps what is there, and nothing is left written.
    await menu(page, 'agent-a', 'Edit')
    await goodAt(page).fill('Mine again')
    await another('Mine', 'Theirs again')
    await button(page, 'Save').click()
    await both.getByRole('button', { name: /^Keep “Theirs again”/ }).click()
    await expect(both).toHaveCount(0)
    await expect(goodAt(page)).toHaveValue('Theirs again')
    // My words come back, also once the form is closed. Then it is asked again.
    await escape(page)
    await page.locator('.toast').filter({ hasText: 'Draft discarded' }).getByRole('button', { name: 'Undo', exact: true }).click()
    await menu(page, 'agent-a', 'Resume draft')
    await expect(goodAt(page)).toHaveValue('Mine again')
    await button(page, 'Save').click()
    await both.getByRole('button', { name: /^Keep “Theirs again”/ }).click()
    await expect(both).toHaveCount(0)
    await expect(goodAt(page)).toHaveValue('Theirs again')
    // That question is over, also for a window whose form is gone.
    await page.goBack()
    await expect(page.getByRole('list', { name: 'Hooks' })).toBeVisible()
    await rested(page)
    await expect(page.locator('.not-saved-bar, .dialog-frame')).toHaveCount(0)
    await page.goForward()
    await expect(row(page, 'agent-a')).toContainText('Theirs again')
    await button(page, 'More about agent-a').click()
    await expect(page.getByRole('menuitem', { name: 'Edit' })).toBeVisible()
    expect((await agentNamed(nonlinear, 'agent-a'))?.strengths).toBe('Theirs again')
    await page.keyboard.press('Escape')
    await expect(page.locator('.not-saved-bar')).toHaveCount(0)

    // And a change can be taken back from its message.
    await menu(page, 'agent-a', 'Edit')
    await nameField(page).fill('agent-z')
    await button(page, 'Save').click()
    await expect(row(page, 'agent-z')).toBeVisible()
    // The list shows it at once. The message comes with the yes, as the form goes, and until then
    // the one of the first change is the last.
    await expect(dialog(page)).toHaveCount(0)
    await page.locator('.toast').filter({ hasText: 'agent-a was changed.' }).last().getByRole('button', { name: 'Undo' }).click()
    await expect(row(page, 'agent-a')).toBeVisible()
  })

  test('a no stands in the form and goes with the next letter, and what was written stays', async ({ nonlinear, openWindow }) => {
    programs(nonlinear)
    const page = await openWindow({ path: '/crew', mayComplain: true })
    await button(page, 'Add an agent').click()
    await nameField(page).fill('agent-n')
    await expectRefusalIsSaid(page, () => button(page, 'Add agent-n').click())
    const no = dialog(page).getByRole('alert')
    await expect(no).toContainText('The test said no')
    await goodAt(page).pressSequentially('K')
    await expect(no).toHaveCount(0)
    await expect(nameField(page)).toHaveValue('agent-n')
    // Closed with a no, it stands nowhere else and not in the next form.
    await expectRefusalIsSaid(page, () => button(page, 'Add agent-n').click())
    await button(page, 'Cancel').click()
    await expect(page.locator('.not-saved-bar')).toHaveCount(0)
    await button(page, 'Resume adding an agent').click()
    await expect(nameField(page)).toHaveValue('agent-n')
    await expect(no).toHaveCount(0)
  })

  test('a no that comes when the page is gone is said at the edge, and the words are kept', async ({ nonlinear, openWindow }) => {
    programs(nonlinear)
    const page = await openWindow({ path: '/crew/hooks', mayComplain: true })
    await page.getByRole('link', { name: 'Crew', exact: true }).click()
    await button(page, 'Add an agent').click()
    await nameField(page).fill('agent-n')
    const late = await hold(page, 'add_crew')
    await button(page, 'Add agent-n').click()
    await expect.poll(() => late.held.length).toBe(1)
    await page.goBack()
    await expect(page.getByRole('list', { name: 'Hooks' })).toBeVisible()
    await late.no('There is no room for another one.')
    // It has words in it, so it stays in the list until somebody has decided.
    await button(page, 'Review change').click()
    await expect(page.getByRole('dialog', { name: 'Not saved' })).toContainText('There is no room for another one.')
    await late.end()
    await page.getByRole('dialog', { name: 'Not saved' }).getByRole('button', { name: 'Discard change' }).click()
    await page.getByRole('link', { name: 'Crew', exact: true }).click()
    await button(page, 'Resume adding an agent').click()
    await expect(nameField(page)).toHaveValue('agent-n')
  })

  test('retiring says what becomes of the work, and claims that came since stop it', async ({ nonlinear, openWindow }) => {
    const [first, second] = [await file(nonlinear.call, 'Dye the wool'), await file(nonlinear.call, 'Card the fleece')]
    const agent = await nonlinear.asAgent('agent-a')
    await claim(agent, first)
    const page = await openWindow({ path: '/crew', mayComplain: true })
    const sent = sentBy(page)
    await menu(page, 'agent-a', 'Retire…')
    const question = page.getByRole('dialog', { name: 'Retire agent-a?' })
    await expect(question).toContainText(`agent-a is working on ${first}.`)
    // The yes is on its way when the agent takes another one.
    const late = await hold(page, 'trash')
    await rested(page)
    await button(page, 'Retire agent-a').click()
    await expect.poll(() => late.held.length).toBe(1)
    await claim(agent, second)
    await expect(question).toContainText(`${first} and ${second}`)
    await late.go()
    await late.end()
    await expect(question.getByRole('alert')).toContainText(`It has ${second} now.`)
    expect((await nonlinear.call({ view: { id: first } })).claim).not.toBeNull()
    await rested(page)
    await button(page, 'Retire agent-a').press('Enter')
    await expect(question).toHaveCount(0)
    await expect(row(page, 'agent-a')).toHaveCount(0)
    await expect(row(page, 'agent-b').getByRole('link')).toBeFocused()
    expect(sent.count('trash')).toBe(2)
    for (const id of [first, second]) expect((await nonlinear.call({ view: { id } })).claim).toBeNull()
  })

  test('whoever only checks something can be retired too', async ({ nonlinear, openWindow }) => {
    const id = await file(nonlinear.call, 'Dye the wool')
    const { teams } = await nonlinear.call({ window: 'basics' })
    const status = (kind: string) => teams[0]?.statuses.find((one) => one.kind === kind)?.id ?? 0
    await nonlinear.call({ edit: [{ what: { issue: id }, changes: [{ field: 'status', from: status('todo'), to: status('needs_check') }] }] })
    await claim(await nonlinear.asAgent('agent-a'), id)
    const page = await openWindow({ path: '/crew', mayComplain: true })
    await expect(row(page, 'agent-a')).toContainText(`Checking ${id}`)
    await menu(page, 'agent-a', 'Retire…')
    const question = page.getByRole('dialog', { name: 'Retire agent-a?' })
    await expect(question).toContainText(`agent-a is checking ${id}.`)
    await rested(page)
    await button(page, 'Retire agent-a').click()
    await expect(page.locator('.crew-gone')).toContainText('agent-a')
    await expect(row(page, 'agent-a')).toHaveCount(0)
  })

  test('bringing back is one call, its no stands on that line, and somebody else can be first', async ({ nonlinear, openWindow }) => {
    programs(nonlinear)
    for (const name of ['agent-c', 'agent-d']) {
      const id = await nonlinear.call({ owner: { add_crew: { name, family: '', portrait: null, strengths: '', account_label: null, teams: [] } } })
      await nonlinear.call({ owner: { trash: [{ kind: 'crew', id: String(id) }] } })
    }
    const page = await openWindow({ path: '/crew', mayComplain: true })
    const gone = (name: string) => page.locator('.crew-gone').filter({ hasText: name })
    const sent = sentBy(page)
    const late = await hold(page, 'put_back')
    const back = button(page, 'Reactivate agent-c')
    await back.evaluate((one: HTMLElement) => { one.click(); one.click() })
    await expect.poll(() => late.held.length).toBe(1)
    await late.no('Not this time.')
    await expect(gone('agent-c').getByRole('alert')).toHaveText('Not this time.')
    await expect(gone('agent-d').getByRole('alert')).toHaveCount(0)
    await expect(page.locator('.not-saved-bar, .toast')).toHaveCount(0)
    await late.end()
    // Another window does it: then the no is about nothing any more, also the next time.
    const { retired } = await nonlinear.call({ window: 'basics' })
    const it = { kind: 'crew', id: String(retired.find(({ name }) => name === 'agent-c')?.id) } as const
    await nonlinear.call({ owner: { put_back: [it] } })
    await expect(row(page, 'agent-c')).toBeVisible()
    await nonlinear.call({ owner: { trash: [it] } })
    await expect(gone('agent-c')).toBeVisible()
    await expect(gone('agent-c').getByRole('alert')).toHaveCount(0)
    await expect(page.locator('.not-saved-bar, .toast')).toHaveCount(0)
    await button(page, 'Reactivate agent-d').focus()
    await rested(page)
    await page.keyboard.press('Enter')
    await expect(row(page, 'agent-d')).toBeVisible()
    await expect(gone('agent-d')).toHaveCount(0)
    await expect(row(page, 'agent-d').getByRole('link')).toBeFocused()
    expect(sent.count('put_back')).toBe(2)
  })

  test('⌘Z knows what was changed about an agent, that one was retired, and that one came back', async ({ nonlinear, openWindow }) => {
    programs(nonlinear)
    const { strengths } = (await agentNamed(nonlinear, 'agent-a')) ?? {}
    const id = await file(nonlinear.call, 'Dye the wool')
    const page = await openWindow({ path: '/crew', mayComplain: true })
    await menu(page, 'agent-a', 'Edit')
    await goodAt(page).fill('Wool')
    await button(page, 'Save').click()
    await expect(page.locator('.toast')).toContainText('agent-a was changed.')
    await expect(dialog(page)).toHaveCount(0)
    await rested(page)
    // Here it takes back what the message is about.
    await page.keyboard.press('Meta+z')
    await expect.poll(async () => (await agentNamed(nonlinear, 'agent-a'))?.strengths).toBe(strengths)
    const retire = async () => {
      await menu(page, 'agent-b', 'Retire…')
      await rested(page)
      await button(page, 'Retire agent-b').click()
      await expect(button(page, 'Reactivate agent-b')).toBeVisible()
    }
    // What says nothing is taken back from a list.
    const takeBackInTheList = async () => {
      await button(page, 'Back to app').click()
      await page.getByRole('link', { name: 'All issues' }).click()
      await expect(page.locator(`[data-issue="${id}"]`)).toBeVisible()
      // Another window is the last one that changed something. That one stays.
      const { title } = await nonlinear.call({ view: { id } })
      await nonlinear.call({ edit: [{ what: { issue: id }, changes: [{ field: 'title', from: title, to: `${title} blue` }] }] })
      await expect(page.locator(`[data-issue="${id}"]`)).toContainText(`${title} blue`)
      await rested(page)
      await page.keyboard.press('Meta+z')
    }
    await retire()
    await takeBackInTheList()
    await expect.poll(() => agentNamed(nonlinear, 'agent-b')).toBeDefined()
    await page.getByRole('link', { name: 'Crew and accounts' }).click()
    await retire()
    await button(page, 'Reactivate agent-b').click()
    await expect(row(page, 'agent-b')).toBeVisible()
    await takeBackInTheList()
    await expect.poll(() => agentNamed(nonlinear, 'agent-b')).toBeUndefined()
    expect((await nonlinear.call({ view: { id } })).title).toBe('Dye the wool blue blue')
  })

  for (const [what, words] of [
    ['agent', 'A new crew member was added last. You can’t undo creating it. Retire them instead.'],
    ['account', 'A new account was added last. You can’t undo creating it.'],
  ] as const) {
    test(`⌘Z says once that a new ${what} can’t be taken back, and leaves an older change alone`, async ({ nonlinear, openWindow }) => {
      programs(nonlinear)
      const id = await file(nonlinear.call, 'Dye the wool')
      const titleNow = async () => (await nonlinear.call({ view: { id } })).title
      const page = await openWindow({ path: what === 'agent' ? '/crew' : '/crew/accounts', mayComplain: true })
      await button(page, `Add an ${what}`).first().click()
      if (what === 'agent') {
        await nameField(page).fill('agent-n')
        await dialog(page).getByRole('button', { name: /^Add/ }).last().click()
        await expect.poll(() => agentNamed(nonlinear, 'agent-n')).toBeDefined()
      } else {
        await button(page, 'Next').click()
        await dialog(page).getByRole('textbox', { name: 'Account name' }).fill('Side plan')
        await button(page, 'Add and sign in…').click()
        await expect.poll(async () => (await nonlinear.call({ window: 'accounts' })).accounts.map(({ label }) => label)).toContain('Side plan')
      }
      await rested(page)
      await escape(page)
      // This window changed nothing else. What another one changed stays.
      await nonlinear.call({ edit: [{ what: { issue: id }, changes: [{ field: 'title', from: 'Dye the wool', to: 'Dye the wool blue' }] }] })
      await button(page, 'Back to app').click()
      await page.getByRole('link', { name: 'All issues' }).click()
      await expect(page.locator(`[data-issue="${id}"]`)).toContainText('Dye the wool blue')
      await rested(page)
      await page.locator('main').focus()
      await page.keyboard.press('Meta+z')
      const said = page.locator('.toast').filter({ hasText: 'Couldn’t undo this change.' })
      await expect(said).toContainText(words)
      await expect(said).not.toContainText('trash')
      expect(await titleNow()).toBe('Dye the wool blue')
    })
  }

  test('what was written about an agent stands among the drafts, and leads back to the crew', async ({ nonlinear, openWindow }) => {
    programs(nonlinear)
    const page = await openWindow({ path: '/crew', mayComplain: true })
    await menu(page, 'agent-a', 'Edit')
    await goodAt(page).fill('Wool and flax')
    await escape(page)
    const other = await openWindow({ path: '/drafts', mayComplain: true })
    const draft = other.getByRole('listitem', { name: 'A change to agent-a' })
    await expect(draft).toContainText('Wool and flax')
    await draft.getByRole('button', { name: 'Resume draft' }).click()
    await expect(row(other, 'agent-a')).toBeVisible()
    await menu(other, 'agent-a', 'Resume draft')
    await expect(goodAt(other)).toHaveValue('Wool and flax')
  })

  test('the server is gone for a moment: nothing typed is lost, and it is saved once it is back', async ({ nonlinear, openWindow }) => {
    programs(nonlinear)
    const page = await openWindow({ path: '/crew', mayComplain: true })
    await menu(page, 'agent-a', 'Edit')
    await goodAt(page).fill('Before')
    await expect.poll(async () => (await nonlinear.call({ window: 'drafts' })).length).toBeGreaterThan(0)
    await nonlinear.kill()
    await goodAt(page).fill('Meanwhile')
    await expect(button(page, 'Save')).toHaveAttribute('aria-disabled', 'true')
    await nonlinear.startAgain()
    await expect(button(page, 'Save')).not.toHaveAttribute('aria-disabled', 'true')
    await expect(goodAt(page)).toHaveValue('Meanwhile')
    await button(page, 'Save').click()
    await expect(dialog(page)).toHaveCount(0)
    await expect(row(page, 'agent-a')).toContainText('Meanwhile')
    expect((await agentNamed(nonlinear, 'agent-a'))?.strengths).toBe('Meanwhile')
  })

  test('two values that come up when the page is gone are asked about by the window', async ({ nonlinear, openWindow }) => {
    const { id = 0, strengths = '' } = (await agentNamed(nonlinear, 'agent-a')) ?? {}
    const page = await openWindow({ path: '/crew/hooks', mayComplain: true })
    await page.getByRole('link', { name: 'Crew', exact: true }).click()
    await menu(page, 'agent-a', 'Edit')
    await goodAt(page).fill('Mine')
    const late = await hold(page, 'edit')
    await button(page, 'Save').click()
    await expect.poll(() => late.held.length).toBe(1)
    await page.goBack()
    await expect(page.getByRole('list', { name: 'Hooks' })).toBeVisible()
    await nonlinear.call({ edit: [{ what: { crew: id }, changes: [{ field: 'strengths', from: strengths, to: 'Theirs' }] }] })
    await late.go()
    await late.end()
    const both = page.getByRole('alertdialog')
    await expect(both).toContainText('Theirs')
    await rested(page)
    await both.getByRole('button', { name: 'Use mine' }).click()
    await expect.poll(async () => (await agentNamed(nonlinear, 'agent-a'))?.strengths).toBe('Mine')
    // The yes puts away what was written, although the form is long gone.
    await expect.poll(async () => (await nonlinear.call({ window: 'drafts' })).length).toBe(0)
  })

  test('the server dies with a new agent on its way: the form can be closed, and it is saved once', async ({ nonlinear, openWindow }) => {
    programs(nonlinear)
    const page = await openWindow({ path: '/crew', mayComplain: true, causes: [/^info: Web Inspector blocked /] })
    await button(page, 'Add an agent').click()
    await nameField(page).fill('agent-n')
    const late = await hold(page, 'add_crew')
    await button(page, 'Add agent-n').click()
    await expect.poll(() => late.held.length).toBe(1)
    // While it is on its way nobody would hear of a no, so the form stays.
    await page.keyboard.press('Escape')
    await expect(dialog(page)).toBeVisible()
    await nonlinear.kill()
    await late.held[0]?.route.abort()
    await late.end()
    await expect(page.getByText('Nonlinear isn’t responding').first()).toBeVisible()
    await button(page, 'Cancel').click()
    await expect(dialog(page)).toHaveCount(0)
    await nonlinear.startAgain()
    await expect(row(page, 'agent-n')).toBeVisible()
    expect((await nonlinear.call({ window: 'basics' })).crew.filter(({ name }) => name === 'agent-n')).toHaveLength(1)
    await expect(button(page, 'Add an agent')).toBeVisible()
  })

  test('what is typed on while a change is saved goes on from what was saved', async ({ nonlinear, openWindow }) => {
    const { id = 0 } = (await agentNamed(nonlinear, 'agent-a')) ?? {}
    const page = await openWindow({ path: '/crew', mayComplain: true })
    await menu(page, 'agent-a', 'Edit')
    await goodAt(page).fill('Mine')
    const late = await hold(page, 'edit')
    await button(page, 'Save').click()
    await expect.poll(() => late.held.length).toBe(1)
    await goodAt(page).fill('Mine and more')
    // This one is new since then. It goes on from what its own field showed.
    await nameField(page).fill('agent-z')
    await late.go()
    await late.end()
    await expect(dialog(page)).toHaveCount(0)
    await expect(row(page, 'agent-a')).toContainText('Mine')
    await nonlinear.call({ edit: [{ what: { crew: id }, changes: [{ field: 'strengths', from: 'Mine', to: 'Theirs' }] }] })
    await expect(row(page, 'agent-a')).toContainText('Theirs')
    await menu(page, 'agent-a', 'Resume draft')
    await expect(goodAt(page)).toHaveValue('Mine and more')
    await expect(nameField(page)).toHaveValue('agent-z')
    await button(page, 'Save').click()
    const both = page.getByRole('alertdialog', { name: /^.*’s strengths changed$/ })
    await expect(both).toContainText('It was “Mine” when you started.')
    await rested(page)
    expect((await agentNamed(nonlinear, 'agent-a'))?.strengths).toBe('Theirs')
    await both.getByRole('button', { name: 'Keep “Theirs”' }).click()
    await expect(goodAt(page)).toHaveValue('Theirs')
    await button(page, 'Save').click()
    await expect(row(page, 'agent-z')).toContainText('Theirs')
    await expect.poll(async () => (await nonlinear.call({ window: 'drafts' })).length).toBe(0)
  })

  test('what is typed and taken back while a change is saved is still there after a no', async ({ nonlinear, openWindow }) => {
    programs(nonlinear)
    const page = await openWindow({ path: '/crew', mayComplain: true })
    const runsOn = async (account: string) => {
      await dialog(page).getByRole('button', { name: /Account$/ }).click()
      await page.getByRole('option', { name: new RegExp(`^${account}`) }).click()
      await expect(dialog(page).getByRole('button', { name: /Account$/ })).toContainText(account)
    }
    const face = (name: string) => dialog(page).getByRole('radio', { name, exact: true })
    const onlyTesting = async () => {
      await dialog(page).getByRole('radio', { name: 'Only some' }).press('Space')
      await dialog(page).getByRole('button', { name: /Teams$/ }).click()
      await page.getByRole('option').first().click()
      await page.keyboard.press('Escape')
      await expect(page.getByRole('option')).toHaveCount(0)
    }
    await menu(page, 'agent-a', 'Edit')
    await nameField(page).fill('agent-z')
    await goodAt(page).fill('Mine')
    await runsOn('Codex')
    await face('White sheep').press('Space')
    await onlyTesting()
    const late = await hold(page, 'edit')
    await button(page, 'Save').click()
    await expect.poll(() => late.held.length).toBe(1)
    // Everything is another one for a moment, and then the same again.
    for (const field of [nameField(page), goodAt(page)]) {
      await field.press(toEndOfLine)
      await field.pressSequentially('!')
      await field.press('Backspace')
    }
    await runsOn('Claude')
    await runsOn('Codex')
    await face('Red skein').press('Space')
    await face('White sheep').press('Space')
    await dialog(page).getByRole('radio', { name: 'Every team' }).press('Space')
    await onlyTesting()
    await late.no('Not this time.')
    await late.end()
    await expect(dialog(page).getByRole('alert')).toHaveText('Not this time.')
    const isAllThere = async () => {
      await expect(goodAt(page)).toHaveValue('Mine')
      await expect(nameField(page)).toHaveValue('agent-z')
      await expect(dialog(page).getByRole('button', { name: /Account$/ })).toContainText('Codex')
      await expect(face('White sheep')).toBeChecked()
      await expect(dialog(page).getByRole('button', { name: /Teams$/ })).toContainText('Test')
    }
    await isAllThere()
    await button(page, 'Cancel').click()
    await menu(page, 'agent-a', 'Resume draft')
    await isAllThere()
    await button(page, 'Save').click()
    await expect.poll(() => agentNamed(nonlinear, 'agent-z')).toMatchObject({ strengths: 'Mine', account: 'Codex', teams: ['TST'] })
    await expect.poll(async () => (await nonlinear.call({ window: 'drafts' })).length).toBe(0)
  })

  test('of two values, the question offers what was typed and taken back while it was saved', async ({ nonlinear, openWindow }) => {
    const { id = 0, strengths = '' } = (await agentNamed(nonlinear, 'agent-a')) ?? {}
    const page = await openWindow({ path: '/crew', mayComplain: true })
    await menu(page, 'agent-a', 'Edit')
    await goodAt(page).fill('Mine')
    const late = await hold(page, 'edit')
    await button(page, 'Save').click()
    await expect.poll(() => late.held.length).toBe(1)
    await goodAt(page).press(toEndOfLine)
    await goodAt(page).pressSequentially('!')
    await goodAt(page).press('Backspace')
    await nonlinear.call({ edit: [{ what: { crew: id }, changes: [{ field: 'strengths', from: strengths, to: 'Theirs' }] }] })
    await late.go()
    await late.end()
    const both = page.getByRole('alertdialog', { name: 'agent-a’s strengths changed' })
    await expect(both).toContainText('“Theirs”')
    await rested(page)
    await both.getByRole('button', { name: 'Use “Mine”' }).click()
    await expect.poll(async () => (await agentNamed(nonlinear, 'agent-a'))?.strengths).toBe('Mine')
  })

  test('a letter that is taken back in another field while a change is saved leaves nothing written', async ({ nonlinear, openWindow }) => {
    const page = await openWindow({ path: '/crew', mayComplain: true })
    await menu(page, 'agent-a', 'Edit')
    await nameField(page).fill('agent-z')
    const late = await hold(page, 'edit')
    await button(page, 'Save').click()
    await expect.poll(() => late.held.length).toBe(1)
    await goodAt(page).pressSequentially('K')
    await goodAt(page).press('Backspace')
    await late.go()
    await late.end()
    await expect(dialog(page)).toHaveCount(0)
    await expect.poll(async () => (await nonlinear.call({ window: 'drafts' })).length).toBe(0)
    await button(page, 'More about agent-z').click()
    await expect(page.getByRole('menuitem', { name: 'Edit' })).toBeVisible()
  })

  test('whoever chooses again what was there is asked, if somebody else has changed it meanwhile', async ({ nonlinear, openWindow }) => {
    programs(nonlinear)
    const { id = 0 } = (await agentNamed(nonlinear, 'agent-a')) ?? {}
    const another = (from: string | null, to: string) => nonlinear.call({ edit: [{ what: { crew: id }, changes: [{ field: 'account', from, to }] }] })
    await another(null, 'Claude')
    const page = await openWindow({ path: '/crew', mayComplain: true })
    const runsOn = async (account: string) => {
      await dialog(page).getByRole('button', { name: /Account$/ }).click()
      await page.getByRole('option', { name: new RegExp(`^${account}`) }).click()
    }
    await menu(page, 'agent-a', 'Edit')
    await runsOn('Codex')
    await another('Claude', 'Antigravity')
    await expect(row(page, 'agent-a')).toContainText('Antigravity')
    await runsOn('Claude')
    await button(page, 'Save').click()
    const both = page.getByRole('alertdialog', { name: /^Someone else changed the account for agent-a/ })
    await expect(both).toContainText('It was “Claude” when you started.')
    expect((await agentNamed(nonlinear, 'agent-a'))?.account).toBe('Antigravity')
    await rested(page)
    await both.getByRole('button', { name: 'Use “Claude”' }).click()
    await expect.poll(() => agentNamed(nonlinear, 'agent-a')).toMatchObject({ account: 'Claude', family: 'Claude' })
    await expect(dialog(page)).toHaveCount(0)
  })

  test('what is typed on while a new agent is saved stays for the next one', async ({ nonlinear, openWindow }) => {
    programs(nonlinear)
    const page = await openWindow({ path: '/crew', mayComplain: true })
    await button(page, 'Add an agent').click()
    await nameField(page).fill('agent-n')
    await goodAt(page).fill('Knots')
    const late = await hold(page, 'add_crew')
    await button(page, 'Add agent-n').click()
    await expect.poll(() => late.held.length).toBe(1)
    await goodAt(page).fill('Knots and more')
    await late.go()
    await late.end()
    await expect(page.getByRole('dialog', { name: 'agent-n is in the crew' })).toBeVisible()
    expect((await agentNamed(nonlinear, 'agent-n'))?.strengths).toBe('Knots')
    await escape(page)
    await button(page, 'Resume adding an agent').click()
    await expect(goodAt(page)).toHaveValue('Knots and more')
    await expect(nameField(page)).toHaveValue('')
  })

  test('two windows choose something for the same agent while the server is gone: the newer choice stays', async ({ nonlinear, openWindow }) => {
    // The server is started anew in here.
    test.slow()
    programs(nonlinear)
    const page = await openWindow({ path: '/crew', mayComplain: true })
    const other = await openWindow({ path: '/crew', mayComplain: true })
    const runsOn = (of: Page) => dialog(of).getByRole('button', { name: /Account$/ })
    for (const one of [page, other]) {
      await menu(one, 'agent-a', 'Edit')
      await expect(dialog(one)).not.toContainText('Checking your AI programs')
    }
    await nonlinear.kill()
    for (const one of [page, other]) await expect(button(one, 'Save')).toHaveAttribute('aria-disabled', 'true')
    const choose = async (of: Page, account: string) => {
      await runsOn(of).click()
      await of.getByRole('option', { name: new RegExp(`^${account}`) }).click()
      await dialog(of).getByRole('radio', { name: 'Only some' }).press('Space')
      await dialog(of).getByRole('button', { name: /Teams$/ }).click()
      await of.getByRole('option').first().click()
      await of.keyboard.press('Escape')
    }
    await choose(page, 'Claude')
    await choose(other, 'Codex')
    await nonlinear.startAgain()
    for (const one of [page, other]) await expect(runsOn(one)).toContainText('Codex')
    await expect(button(page, 'Save')).not.toHaveAttribute('aria-disabled', 'true')
    await button(page, 'Save').click()
    await expect(dialog(page)).toHaveCount(0)
    await expect.poll(async () => (await agentNamed(nonlinear, 'agent-a'))?.account).toBe('Codex')
    expect((await agentNamed(nonlinear, 'agent-a'))?.teams).toEqual(['TST'])
  })

  test('two windows write about the same agent: each word goes over what its own field showed', async ({ nonlinear, openWindow }) => {
    // The server is started anew in here.
    test.slow()
    const { id = 0, strengths = '' } = (await agentNamed(nonlinear, 'agent-a')) ?? {}
    const page = await openWindow({ path: '/crew', mayComplain: true })
    const other = await openWindow({ path: '/crew', mayComplain: true })
    await menu(page, 'agent-a', 'Edit')
    await expect(goodAt(page)).toHaveValue(strengths)
    await nonlinear.kill()
    await expect(button(page, 'Save')).toHaveAttribute('aria-disabled', 'true')
    await goodAt(page).fill('Mine')
    // The first window hears nothing for now. The other one sees what somebody else wrote.
    const deaf = await hold(page, 'set_draft')
    await nonlinear.startAgain()
    await nonlinear.call({ edit: [{ what: { crew: id }, changes: [{ field: 'strengths', from: strengths, to: 'Theirs' }] }] })
    await expect(row(other, 'agent-a')).toContainText('Theirs')
    await menu(other, 'agent-a', 'Edit')
    await nameField(other).fill('agent-z')
    await expect.poll(async () => (await nonlinear.call({ window: 'drafts' })).length).toBeGreaterThan(0)
    await deaf.endAll()
    await expect(nameField(page)).toHaveValue('agent-z')
    await expect.poll(async () => (await nonlinear.call({ window: 'drafts' })).length).toBeGreaterThan(1)
    await page.reload()
    await menu(page, 'agent-a', 'Resume draft')
    await expect(goodAt(page)).toHaveValue('Mine')
    await button(page, 'Save').click()
    await expect(page.getByRole('alertdialog')).toContainText('“Theirs”')
    expect((await agentNamed(nonlinear, 'agent-a'))?.strengths).toBe('Theirs')
  })

  test('an account that isn’t there is never sent, and the field says so', async ({ nonlinear, openWindow }) => {
    programs(nonlinear)
    const { id = 0 } = (await agentNamed(nonlinear, 'agent-a')) ?? {}
    await nonlinear.call({ window: { set_draft: { key: `draft.crew.agent ${String(id)} account`, there: null, value: { from: ' none', text: 'Codex and Claude', chosen: 1 }, copied_to: null } } })
    const page = await openWindow({ path: '/crew' })
    const sent = sentBy(page)
    await menu(page, 'agent-a', 'Resume draft')
    await expect(dialog(page)).toContainText('Nonlinear doesn’t know this account. Choose another.')
    await goodAt(page).fill('Mine')
    await goodAt(page).press('Enter')
    await button(page, 'Save').press('Enter')
    await expect(page.getByRole('tooltip')).toHaveText('Choose an account first')
    expect(sent.count('edit')).toBe(0)
    await dialog(page).getByRole('button', { name: /Account$/ }).click()
    await page.getByRole('option', { name: /^Claude/ }).click()
    await button(page, 'Save').click()
    await expect.poll(async () => (await agentNamed(nonlinear, 'agent-a'))?.account).toBe('Claude')
  })

  test('a form that is opened again while it is saved sends nothing twice, and closes with the yes', async ({ nonlinear, openWindow }) => {
    programs(nonlinear)
    const page = await openWindow({ path: '/crew/hooks', mayComplain: true })
    await page.getByRole('link', { name: 'Crew', exact: true }).click()
    const sent = sentBy(page)
    const leaveAndComeBack = async () => {
      await page.goBack()
      await expect(page.getByRole('list', { name: 'Hooks' })).toBeVisible()
      await page.goForward()
      await expect(row(page, 'agent-b')).toBeVisible()
      await rested(page)
    }
    const adding = await hold(page, 'add_crew')
    await button(page, 'Add an agent').click()
    await nameField(page).fill('agent-n')
    await button(page, 'Add agent-n').click()
    await expect.poll(() => adding.held.length).toBe(1)
    await leaveAndComeBack()
    await button(page, 'Resume adding an agent').click()
    await nameField(page).press('Enter')
    await rested(page)
    expect(sent.count('add_crew')).toBe(1)
    await adding.go()
    await adding.end()
    await expect(row(page, 'agent-n')).toBeVisible()
    await expect(dialog(page)).toHaveCount(0)

    await rested(page)
    const changing = await hold(page, 'edit')
    await menu(page, 'agent-n', 'Edit')
    await nameField(page).fill('agent-z')
    await button(page, 'Save').click()
    await expect.poll(() => changing.held.length).toBe(1)
    await leaveAndComeBack()
    await menu(page, /agent-[nz]/, 'Resume draft')
    await nameField(page).press('Enter')
    await rested(page)
    expect(sent.count('edit')).toBe(1)
    await changing.go()
    await changing.end()
    await expect(row(page, 'agent-z')).toBeVisible()
    await expect(dialog(page)).toHaveCount(0)
    // A second one would have waited for the first, and gone after it.
    await rested(page)
    expect(sent.count('edit')).toBe(1)

    // Whoever writes on in it keeps it, and it can be sent then.
    const again = await hold(page, 'edit')
    await rested(page)
    await menu(page, 'agent-z', 'Edit')
    await goodAt(page).fill('Knots')
    await button(page, 'Save').click()
    await expect.poll(() => again.held.length).toBe(1)
    await leaveAndComeBack()
    await menu(page, 'agent-z', 'Resume draft')
    await goodAt(page).fill('Knots and more')
    await again.go()
    await again.end()
    await expect.poll(async () => (await agentNamed(nonlinear, 'agent-z'))?.strengths).toBe('Knots')
    await expect(button(page, 'Save')).toBeEnabled()
    await rested(page)
    await expect(goodAt(page)).toHaveValue('Knots and more')
    await button(page, 'Save').click()
    await expect.poll(async () => (await agentNamed(nonlinear, 'agent-z'))?.strengths).toBe('Knots and more')
  })

  test('a form that closes takes its question about two values along', async ({ nonlinear, openWindow }) => {
    const { id = 0, strengths = '' } = (await agentNamed(nonlinear, 'agent-a')) ?? {}
    const page = await openWindow({ path: '/crew', mayComplain: true })
    await menu(page, 'agent-a', 'Edit')
    await goodAt(page).fill('Mine')
    await nonlinear.call({ edit: [{ what: { crew: id }, changes: [{ field: 'strengths', from: strengths, to: 'Theirs' }] }] })
    await button(page, 'Save').click()
    await expect(page.getByRole('alertdialog')).toBeVisible()
    await rested(page)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('alertdialog')).toHaveCount(0)
    await button(page, 'Cancel').click()
    await expect(dialog(page)).toHaveCount(0)
    // Neither the window asks it now, nor the form the next time.
    await rested(page)
    await expect(page.locator('.not-saved-bar, .dialog-frame')).toHaveCount(0)
    await menu(page, 'agent-a', 'Resume draft')
    await expect(goodAt(page)).toHaveValue('Mine')
    await rested(page)
    await expect(page.getByRole('alertdialog')).toHaveCount(0)
    expect((await agentNamed(nonlinear, 'agent-a'))?.strengths).toBe('Theirs')
  })

  test('the list and the form show what was saved at once, also while the work of all is still asked for', async ({ nonlinear, openWindow }) => {
    const page = await openWindow({ path: '/crew', mayComplain: true })
    await expect(row(page, 'agent-a')).toBeVisible()
    const slow = await hold(page, 'crew')
    await menu(page, 'agent-a', 'Edit')
    await goodAt(page).fill('Mine')
    await button(page, 'Save').click()
    await expect.poll(async () => (await agentNamed(nonlinear, 'agent-a'))?.strengths).toBe('Mine')
    await expect.poll(() => slow.held.length).toBeGreaterThan(0)
    await expect(dialog(page)).toHaveCount(0)
    await expect(row(page, 'agent-a')).toContainText('Mine')
    await menu(page, 'agent-a', 'Edit')
    await expect(goodAt(page)).toHaveValue('Mine')
    await slow.endAll()
  })

  test('retired somewhere else: no fault is said, and the address lets go', async ({ nonlinear, openWindow }) => {
    const { id = 0 } = (await agentNamed(nonlinear, 'agent-a')) ?? {}
    const it = { kind: 'crew', id: String(id) } as const
    const page = await openWindow({ path: `/crew?agent=${String(id)}`, mayComplain: true })
    await expect(strip(page, 'agent-a')).toBeVisible()
    const late = await hold(page, 'trash')
    await menu(page, 'agent-a', 'Retire…')
    await rested(page)
    await button(page, 'Retire agent-a').click()
    await expect.poll(() => late.held.length).toBe(1)
    await nonlinear.call({ owner: { trash: [it] } })
    await expect(row(page, 'agent-a')).toHaveCount(0)
    await late.go()
    await late.end()
    await expect(dialog(page)).toHaveCount(0)
    await rested(page)
    await expect(page.locator('.not-saved-bar, .toast')).toHaveCount(0)
    await expect.poll(() => new URL(page.url()).search).toBe('')
    await nonlinear.call({ owner: { put_back: [it] } })
    await expect(row(page, 'agent-a')).toBeVisible()
    await expect(strip(page, 'agent-a')).toHaveCount(0)
  })

  test('an agent that is back before the page saw it go: the question before retiring can be closed', async ({ nonlinear, openWindow }) => {
    const { id = 0 } = (await agentNamed(nonlinear, 'agent-a')) ?? {}
    const page = await openWindow({ path: '/crew', mayComplain: true })
    await menu(page, 'agent-a', 'Retire…')
    const question = page.getByRole('dialog', { name: 'Retire agent-a?' })
    await expect(question).toBeVisible()
    await rested(page)
    const slow = [await hold(page, 'basics'), await hold(page, 'crew')]
    await button(page, 'Retire agent-a').click()
    await expect.poll(async () => (await agentNamed(nonlinear, 'agent-a')) === undefined).toBe(true)
    await nonlinear.call({ owner: { put_back: [{ kind: 'crew', id: String(id) }] } })
    for (const one of slow) await one.endAll()
    await escape(page)
    await expect(row(page, 'agent-a')).toBeVisible()
  })

  test('an account with a folder of its own: its agent starts with a command', async ({ nonlinear, openWindow }) => {
    programs(nonlinear)
    await nonlinear.call({ window: { add_account: { label: 'Claude, account 2', program: 'claude', own_key: false, usual: false } } })
    const page = await openWindow({ path: '/crew' })
    await menu(page, 'agent-a', 'Edit')
    await dialog(page).getByRole('button', { name: /Account$/ }).click()
    await page.getByRole('option', { name: 'Claude, account 2' }).click()
    await button(page, 'Save').click()
    await expect(row(page, 'agent-a')).toContainText('Claude, account 2')
    // The list shows it before the server has it.
    await expect.poll(() => agentNamed(nonlinear, 'agent-a')).toMatchObject({ account: 'Claude, account 2', family: 'Claude' })
    await menu(page, 'agent-a', 'Sign-on instructions')
    await expect(dialog(page)).toContainText('non --agent=agent-a run -- claude')
    // A new agent without an account gets one from there, and then its text to paste.
    await button(page, 'Done').click()
    await rested(page)
    await button(page, 'Add an agent').click()
    await nameField(page).fill('agent-n')
    await dialog(page).getByRole('button', { name: /Account$/ }).click()
    await page.getByRole('option', { name: 'No accounts yet' }).click()
    await button(page, 'Add agent-n').click()
    await rested(page)
    await button(page, 'Choose an account…').click()
    await dialog(page).getByRole('button', { name: /Account$/ }).click()
    await page.getByRole('option', { name: 'Claude', exact: true }).click()
    await button(page, 'Save').click()
    await expect(page.getByRole('dialog', { name: 'agent-n is in the crew' })).toContainText('non --agent=agent-n sign-on')
  })

  test.describe('with ten agents', () => {
    test.use({ issues: 40 })
    test('going back leads to the same line, and the strip has all of the work', async ({ nonlinear, openWindow }) => {
      const page = await openWindow({ path: '/crew', size: 'least', mayComplain: true })
      await expect(page.locator('.crew-row')).toHaveCount(10)
      const last = page.locator('.crew-row').last().getByRole('link')
      await last.focus()
      await last.scrollIntoViewIfNeeded()
      const far = () => page.locator('[data-place="crew"]').evaluate((list) => list.scrollTop)
      const was = await far()
      expect(was).toBeGreaterThan(50)
      await page.getByRole('link', { name: 'AI accounts', exact: true }).evaluate((one: HTMLElement) => { one.click() })
      await expect(page.getByRole('list', { name: 'AI accounts' })).toBeVisible()
      await page.goBack()
      await expect.poll(far).toBe(was)
      await expect(last).toBeFocused()
      const [some] = await nonlinear.call({ window: 'crew' })
      if (!some) throw new Error('nobody is there')
      await page.goto(`${nonlinear.address}/crew?agent=${String(some.crew.id)}`)
      const { work } = await nonlinear.call({ window: { work_of: { crew: some.crew.id } } })
      expect(work.owns.length + work.lately.length).toBeGreaterThan(0)
      await expect(strip(page, some.crew.name).locator('.work-line')).toHaveCount(work.has.length + work.checks.length + work.owns.length + work.lately.length)
    })
  })
})

test.describe('AI accounts', () => {
  test('each program says how it is signed in, and a sign-in is followed', async ({ nonlinear, openWindow }) => {
    programs(nonlinear)
    const page = await openWindow({ path: '/crew/accounts' })
    await expect(line(page, 'Claude')).toContainText('Signed in with a plan')
    await expect(line(page, 'Codex')).toContainText('Uses a paid key')
    await expect(line(page, 'Antigravity')).toContainText('isn’t on this Mac')
    const sent = sentBy(page)
    await button(page, 'Sign in… Codex').click()
    await expect(line(page, 'Codex')).toContainText('OpenAI’s own sign-in is open in Terminal')
    expect(sent.all.filter((op) => callName(op) === 'sign_in')).toEqual([{ window: { sign_in: { to: { ai: { program: 'codex', account: null } } } } }])
    await button(page, 'Never mind Codex').click()
    await expect(line(page, 'Codex')).toContainText('Uses a paid key')
    await rested(page)
    await page.mouse.move(5, 5)
    await button(page, 'Sign in… Codex').click()
    // The owner has signed in, and comes back to the window.
    nonlinear.program('codex', planCodex)
    const asked = sent.count('accounts')
    await page.evaluate(() => window.dispatchEvent(new Event('focus')))
    await expect.poll(() => sent.count('accounts'), { timeout: 2_000 }).toBeGreaterThan(asked)
    await expect(line(page, 'Codex')).toContainText('Signed in with a plan')
    // Somebody signs out elsewhere: "Refresh" finds out.
    nonlinear.program('claude', noPlan)
    await page.locator('.settings-asked').getByRole('button', { name: 'Refresh' }).click()
    await expect(line(page, 'Claude')).toContainText('Not signed in')
  })

  test('whoever stays in the window sees by itself that a sign-in is done', async ({ nonlinear, openWindow }) => {
    programs(nonlinear)
    const page = await openWindow({ path: '/crew/accounts' })
    const sent = sentBy(page)
    await expect(line(page, 'Codex')).toContainText('Uses a paid key')
    // Nothing is asked by the clock before that.
    expect(sent.count('accounts')).toBeLessThan(2)
    await button(page, 'Sign in… Codex').click()
    nonlinear.program('codex', planCodex)
    await expect(line(page, 'Codex')).toContainText('Signed in with a plan', { timeout: 30_000 })
  })

  test('another account: a folder of its own, its sign-in at once, and in the other window too', async ({ nonlinear, openWindow }) => {
    programs(nonlinear)
    const page = await openWindow({ path: '/crew/accounts', mayComplain: true })
    const other = await openWindow({ path: '/crew/accounts' })
    await expect(line(other, 'Claude')).toBeVisible()
    await button(page, 'Add an account').click()
    await button(page, 'Next').click()
    const name = dialog(page).getByRole('textbox', { name: 'Account name' })
    await expect(name).toHaveValue('Claude, account 2')
    await name.fill('Claude, for tests')
    // Somebody else was first with that name.
    await nonlinear.call({ window: { add_account: { label: 'Codex, account 2', program: 'codex', own_key: false, usual: false } } })
    await expect(line(page, 'Codex, account 2')).toBeVisible()
    await expectRefusalIsSaid(page, () => button(page, 'Add and sign in…').click())
    await name.press(toEndOfLine)
    await name.pressSequentially('!')
    await expect(dialog(page).getByRole('alert')).toHaveCount(0)
    const sent = sentBy(page)
    await page.keyboard.press('Enter')
    await page.keyboard.press('Enter')
    await expect(dialog(page)).toHaveCount(0)
    await expect(line(page, 'Claude, for tests!')).toBeVisible()
    await expect(line(other, 'Claude, for tests!')).toBeVisible()
    expect(sent.count('add_account')).toBe(1)
    const { accounts } = await nonlinear.call({ window: 'accounts' })
    const added = accounts.find(({ label }) => label === 'Claude, for tests!')
    expect(added).toMatchObject({ own_folder: true, own_key: false, program: 'claude' })
    expect(sent.all.filter((op) => callName(op) === 'sign_in')).toEqual([{ window: { sign_in: { to: { ai: { program: 'claude', account: added?.id } } } } }])
    // One with a key: its maker's guide says where it goes, and no field here takes it.
    await button(page, 'Add an account').click()
    await dialog(page).getByText('GLM', { exact: true }).click()
    await button(page, 'Next').click()
    await expect(dialog(page).getByRole('textbox')).toHaveCount(1)
    await button(page, 'Add account').click()
    await expect(line(page, 'GLM')).toContainText('Uses the key of your GLM plan')
    await expect(line(page, 'GLM').getByRole('link', { name: /guide/ })).toBeVisible()
    // The plain sign-in of a program goes out of the list, and is the next one that comes back.
    await rested(page)
    await menu(page, 'Claude', 'Remove from Nonlinear…')
    await button(page, 'Remove from Nonlinear').click()
    await expect(line(page, 'Claude')).toHaveCount(0)
    await rested(page)
    await button(page, 'Add an account').click()
    await button(page, 'Next').click()
    await expect(name).toHaveValue('Claude')
    await button(page, 'Add account').click()
    await expect(line(page, 'Claude')).toContainText('Signed in with a plan')
    expect((await nonlinear.call({ window: 'accounts' })).accounts.find(({ label }) => label === 'Claude')).toMatchObject({ id: null })
    expect(sent.count('sign_in')).toBe(1)
    await expect.poll(async () => (await nonlinear.call({ window: 'drafts' })).length).toBe(0)
  })

  test('a program that takes its time holds nothing else up', async ({ nonlinear, openWindow }) => {
    programs(nonlinear)
    const page = await openWindow({ path: '/crew/accounts' })
    await expect(line(page, 'Claude')).toBeVisible()
    await page.getByRole('link', { name: 'Crew', exact: true }).click()
    await expect(row(page, 'agent-a')).toBeVisible()
    const flag = join(nonlinear.home, 'go')
    nonlinear.program('claude', `while [ ! -e '${flag}' ]; do sleep 0.1; done\n${plan}`)
    const id = await file(nonlinear.call, 'Dye the wool')
    await claim(await nonlinear.asAgent('agent-a'), id)
    await expect(row(page, 'agent-a')).toContainText(`Working on ${id}`)
    writeFileSync(flag, '')
  })

  test('an open sign-in belongs to the window: another tab doesn’t end it, and no second Terminal opens', async ({ nonlinear, openWindow }) => {
    programs(nonlinear)
    const page = await openWindow({ path: '/crew/accounts', mayComplain: true })
    const sent = sentBy(page)
    const codex = line(page, 'Codex')
    const isOpen = 'OpenAI’s own sign-in is open in Terminal'
    const toCrew = async () => {
      await page.getByRole('link', { name: 'Crew', exact: true }).click()
      await expect(row(page, 'agent-a')).toBeVisible()
    }
    const toAccounts = () => page.getByRole('link', { name: 'AI accounts', exact: true }).click()
    const late = await hold(page, 'sign_in')
    await button(page, 'Sign in… Codex').click()
    await expect.poll(() => late.held.length).toBe(1)
    await expect(codex).toContainText(isOpen)
    // While the first one is on its way, a second press opens no second one: here, and after
    // a look at the crew.
    await rested(page)
    await page.mouse.move(5, 5)
    await button(page, 'Open it again Codex').click()
    await toCrew()
    await toAccounts()
    await expect(codex).toContainText(isOpen)
    await rested(page)
    await page.mouse.move(5, 5)
    await button(page, 'Open it again Codex').click()
    await rested(page)
    expect(sent.count('sign_in')).toBe(1)
    await late.go()
    await late.end()
    // "Never mind" is for every visit too.
    await page.mouse.move(5, 5)
    await button(page, 'Never mind Codex').click()
    await toCrew()
    await toAccounts()
    await expect(codex).toContainText('Uses a paid key')
    await rested(page)
    await button(page, 'Sign in… Codex').click()
    await expect(codex).toContainText(isOpen)
    // It is done while somebody looks at the crew. The page asks as soon as it is there again.
    await toCrew()
    nonlinear.program('codex', planCodex)
    await toAccounts()
    await expect(codex).toContainText('Signed in with a plan', { timeout: 5_000 })
    // Signed out again, it isn't open any more.
    nonlinear.program('codex', paidCodex)
    await page.locator('.settings-asked').getByRole('button', { name: 'Refresh' }).click()
    await expect(codex).toContainText('Uses a paid key')
    // A reload may forget that one is open. It asks the programs then.
    await rested(page)
    await button(page, 'Sign in… Codex').click()
    await expect(codex).toContainText(isOpen)
    nonlinear.program('codex', planCodex)
    await page.reload()
    await expect(codex).toContainText('Signed in with a plan')
  })

  test('a sign-in is over with any other answer, and nobody is asked by the clock after that', async ({ nonlinear, openWindow }) => {
    programs(nonlinear)
    const says = (code: number) => { nonlinear.program('agy', `case "$1" in --version) echo "1.6.2"; exit;; esac\nexit ${String(code)}`) }
    says(1)
    const page = await openWindow({ path: '/crew/accounts', mayComplain: true })
    await page.clock.install()
    await page.reload()
    const antigravity = line(page, 'Antigravity')
    await button(page, 'Sign in… Antigravity').click()
    await expect(antigravity).toContainText('Google’s own sign-in is open in Terminal')
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1_000))
    // The first unknown answer leaves the Terminal notice open.
    says(0)
    const sent = sentBy(page)
    const first = page.waitForResponse((response) => response.url().endsWith('/v1/call') &&
      callName((response.request().postDataJSON() as Call).op) === 'accounts')
    await page.clock.fastForward(10_000)
    await first
    await rested(page)
    expect(sent.count('accounts')).toBe(1)
    await expect(antigravity).toContainText('Google’s own sign-in is open in Terminal')
    // The second one closes it and stops the clock from asking again.
    await page.clock.fastForward(10_000)
    await expect(antigravity).toContainText('Unknown')
    await expect(button(page, 'Sign in… Antigravity')).toBeVisible()
    expect(sent.count('accounts')).toBe(2)
    for (let i = 0; i < 3; i++) {
      await page.clock.fastForward(10_000)
      await rested(page)
    }
    expect(sent.count('accounts')).toBe(2)
  })

  test('one answer that nobody understands doesn’t end an open sign-in', async ({ nonlinear, openWindow }) => {
    programs(nonlinear)
    const page = await openWindow({ path: '/crew/accounts', mayComplain: true })
    await page.clock.install()
    await page.reload()
    const codex = line(page, 'Codex')
    await button(page, 'Sign in… Codex').click()
    await expect(codex).toContainText('OpenAI’s own sign-in is open in Terminal')
    // From now on the page asks only when this test says that ten seconds are over.
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1_000))
    for (let i = 0; i < 2; i++) {
      nonlinear.program('codex', 'case "$1" in --version) echo "codex-cli 0.150.0"; exit;; esac\necho "What?"')
      await page.clock.fastForward(10_000)
      await expect(codex).toContainText('Unknown')
      nonlinear.program('codex', paidCodex)
      await page.clock.fastForward(10_000)
      await expect(codex).toContainText('OpenAI’s own sign-in is open in Terminal')
    }
  })

  test('the name of an account that is typed and taken back while it is saved is still there after a no', async ({ nonlinear, openWindow }) => {
    programs(nonlinear)
    const page = await openWindow({ path: '/crew/accounts', mayComplain: true })
    await button(page, 'Add an account').click()
    const name = dialog(page).getByRole('textbox', { name: 'Account name' })
    await dialog(page).getByText('Codex', { exact: true }).click()
    await button(page, 'Next').click()
    await name.fill('First')
    const late = await hold(page, 'add_account')
    await button(page, 'Add and sign in…').click()
    await expect.poll(() => late.held.length).toBe(1)
    await name.press(toEndOfLine)
    await name.pressSequentially('!')
    await name.press('Backspace')
    await expect(dialog(page).getByRole('button', { name: 'Back', exact: true })).toBeDisabled()
    await late.no('Not this time.')
    await late.end()
    await expect(dialog(page).getByRole('alert')).toHaveText('Not this time.')
    await button(page, 'Cancel').click()
    await button(page, 'Resume account setup').click()
    await expect(name).toHaveValue('First')
    await expect(dialog(page)).toContainText('Add Codex')
    // Another name for one that is there is kept in the same way.
    await button(page, 'Cancel').click()
    await rested(page)
    await menu(page, 'Codex', 'Rename…')
    await name.fill('For the weekend')
    await button(page, 'Cancel').click()
    await rested(page)
    await menu(page, 'Codex', 'Resume renaming…')
    await expect(name).toHaveValue('For the weekend')
    const account = { program: 'codex', id: null } as const
    await nonlinear.call({ window: { rename_account: { account, from: 'Codex', label: 'For work' } } })
    await expect(dialog(page)).toHaveAccessibleName('Rename “For work”')
    await button(page, 'Rename').press('Enter')
    await expect(dialog(page).getByRole('alert')).toHaveText('This account is called "For work" now.')
    await expect(name).toHaveValue('For the weekend')
    // Typing on takes the no away, and what it said is still known.
    await name.fill('For Sundays')
    await expect(dialog(page).getByRole('alert')).toHaveCount(0)
    await button(page, 'Rename').press('Enter')
    await expect(line(page, 'For Sundays')).toBeVisible()
  })

  test('the yes to one account closes no form about the next one', async ({ nonlinear, openWindow }) => {
    // The server is started anew in here.
    test.slow()
    programs(nonlinear)
    const page = await openWindow({ path: '/crew/accounts', mayComplain: true, causes: [/^info: Web Inspector blocked /] })
    const name = dialog(page).getByRole('textbox', { name: 'Account name' })
    await button(page, 'Add an account').click()
    await button(page, 'Next').click()
    await name.fill('First')
    const late = await hold(page, 'add_account')
    await button(page, 'Add and sign in…').click()
    await expect.poll(() => late.held.length).toBe(1)
    await nonlinear.kill()
    await late.held[0]?.route.abort()
    await expect(page.getByText('Nonlinear isn’t responding').first()).toBeVisible()
    await button(page, 'Cancel').click()
    await expect(dialog(page)).toHaveCount(0)
    await nonlinear.startAgain()
    // It goes once more by itself.
    await expect.poll(() => late.held.length).toBe(2)
    await rested(page)
    await button(page, 'Resume account setup').click()
    await name.fill('Second')
    // It was opened again while the first one is saved, so Enter sends nothing yet.
    await name.press('Enter')
    await rested(page)
    expect(late.held.length).toBe(2)
    await late.go(1)
    await late.end()
    await expect(line(page, 'First')).toBeVisible()
    await expect(button(page, 'Add and sign in…')).toBeEnabled()
    await rested(page)
    await expect(name).toHaveValue('Second')
    await name.press('Enter')
    await expect(line(page, 'Second')).toBeVisible()
    await expect(dialog(page)).toHaveCount(0)
    const { accounts } = await nonlinear.call({ window: 'accounts' })
    const added = accounts.map(({ label }) => label).filter((label) => ['First', 'Second'].includes(label))
    expect(added.sort()).toEqual(['First', 'Second'])
  })

  test('a form about an account that is opened again while it is saved sends nothing twice, and closes with the yes', async ({ nonlinear, openWindow }) => {
    programs(nonlinear)
    const page = await openWindow({ path: '/crew', mayComplain: true })
    await page.getByRole('link', { name: 'AI accounts', exact: true }).click()
    const sent = sentBy(page)
    const name = dialog(page).getByRole('textbox', { name: 'Account name' })
    await button(page, 'Add an account').click()
    await button(page, 'Next').click()
    await name.fill('First')
    const late = await hold(page, 'add_account')
    await button(page, 'Add and sign in…').click()
    await expect.poll(() => late.held.length).toBe(1)
    await page.goBack()
    await expect(row(page, 'agent-a')).toBeVisible()
    await page.goForward()
    await rested(page)
    await button(page, 'Resume account setup').click()
    await name.press('Enter')
    await rested(page)
    expect(late.held.length).toBe(1)
    await late.go()
    await late.end()
    await expect(line(page, 'First')).toBeVisible()
    await expect(dialog(page)).toHaveCount(0)
    // Its sign-in was opened with the yes, although the form that sent it was gone.
    await expect.poll(() => sent.count('sign_in')).toBe(1)
  })

  test('if no sign-in can be opened, the line says how it really is', async ({ nonlinear, openWindow }) => {
    programs(nonlinear)
    const page = await openWindow({ path: '/crew/accounts', mayComplain: true })
    const late = await hold(page, 'sign_in')
    await button(page, 'Sign in… Codex').click()
    await expect.poll(() => late.held.length).toBe(1)
    await late.no('Terminal couldn’t be opened.')
    await expect(page.locator('.toast')).toContainText('The sign-in for Codex wasn’t opened.')
    await expect(page.locator('.toast')).toContainText('Terminal couldn’t be opened.')
    await expect(line(page, 'Codex')).toContainText('Uses a paid key')
  })
})

test.describe('hooks', () => {
  const mine = '{\n  "model": "x",\n  "hooks": {\n    "Stop": [\n      { "hooks": [{ "type": "command", "command": "say hi" }] }\n    ]\n  }\n}\n'
  function settings(nonlinear: Nonlinear, text = mine) {
    programs(nonlinear)
    const folder = join(nonlinear.home, '.claude')
    mkdirSync(folder, { recursive: true })
    mkdirSync(join(nonlinear.home, '.codex'))
    const path = join(folder, 'settings.json')
    writeFileSync(path, text)
    return { path, text: () => readFileSync(path, 'utf8'), beside: () => readdirSync(folder).filter((one) => one !== 'settings.json') }
  }

  test('the lines are shown before they are written, and out again they leave the same bytes', async ({ nonlinear, openWindow }) => {
    const it = settings(nonlinear)
    const page = await openWindow({ path: '/crew/hooks' })
    await expect(line(page, 'Claude')).toContainText('No hooks yet')
    await button(page, 'Add hooks… Claude').click()
    const question = page.getByRole('dialog', { name: 'Add hooks to Claude?' })
    await expect(question).toContainText('~/.claude/settings.json')
    const shown = await question.locator('.hooks-line').allTextContents()
    expect(shown.length).toBeGreaterThan(3)
    // Only looked at.
    expect(it.text()).toBe(mine)
    expect(it.beside()).toEqual([])
    const sent = sentBy(page)
    await rested(page)
    await question.getByRole('button', { name: /^Add the/ }).evaluate((one: HTMLElement) => { one.focus() })
    await page.keyboard.press('Enter')
    await page.keyboard.press('Enter')
    await expect(question).toHaveCount(0)
    await expect(line(page, 'Claude')).toContainText('No activity from Claude yet')
    await expect(line(page, 'Claude')).toContainText('Claude reads new hooks when a session starts')
    expect(sent.count('change_hooks')).toBe(1)
    for (const one of shown) expect(it.text()).toContain(one.replace(/^\+/, ''))
    // The file as it was lies beside it.
    expect(it.beside()).toHaveLength(1)
    await rested(page)
    await page.mouse.move(5, 5)
    await button(page, 'Remove hooks Claude').click()
    await page.getByRole('dialog').getByRole('button', { name: /^Remove the / }).click()
    await expect(line(page, 'Claude')).toContainText('No hooks yet')
    expect(it.text()).toBe(mine)
  })

  test('a file that changed in between isn’t written: the new lines come first', async ({ nonlinear, openWindow }) => {
    const it = settings(nonlinear)
    const page = await openWindow({ path: '/crew/hooks', mayComplain: true })
    await button(page, 'Add hooks… Claude').click()
    const question = page.getByRole('dialog', { name: 'Add hooks to Claude?' })
    const yes = question.getByRole('button', { name: /^Add the/ })
    await expect(yes).toBeVisible()
    const changed = mine.replace('"x"', '"y"')
    writeFileSync(it.path, changed)
    await rested(page)
    await yes.click()
    await expect(question.getByRole('alert')).toBeVisible()
    expect(it.text()).toBe(changed)
    expect(it.beside()).toEqual([])
    await question.getByRole('button', { name: 'Check again' }).click()
    await expect(question.getByRole('alert')).toHaveCount(0)
    await rested(page)
    await page.mouse.move(5, 5)
    await yes.click()
    await expect(question).toHaveCount(0)
    expect(it.text()).toContain('"model": "y"')
    await expect(line(page, 'Claude')).toContainText('No activity from Claude yet')
  })

  test('an answer about one place is never shown for another, and each question looks anew', async ({ nonlinear, openWindow }) => {
    settings(nonlinear)
    const page = await openWindow({ path: '/crew/hooks', mayComplain: true })
    const late = await hold(page, 'hook_change')
    await button(page, 'Add hooks… Claude').click()
    await expect.poll(() => late.held.length).toBe(1)
    await button(page, 'Not now').click()
    await page.mouse.move(5, 5)
    await button(page, 'Add hooks… Codex').click()
    const question = page.getByRole('dialog', { name: 'Add hooks to Codex?' })
    await expect.poll(() => late.held.length).toBe(2)
    await late.go(0)
    await expect(question).toContainText('Reading settings…')
    await late.go(1)
    await expect(question).toContainText('~/.codex/hooks.json')
    await expect(question).not.toContainText('.claude')
    await button(page, 'Not now').click()
    // The same question again: the old lines are gone until the server has looked once more.
    await page.mouse.move(5, 5)
    await button(page, 'Add hooks… Codex').click()
    await expect.poll(() => late.held.length).toBe(3)
    await expect(question).toContainText('Reading settings…')
    await late.no('The settings can’t be read just now.', 2)
    await expect(question.getByRole('alert')).toHaveText('The settings can’t be read just now.')
    await late.end()
    await question.getByRole('button', { name: 'Check again' }).click()
    await expect(question).toContainText('~/.codex/hooks.json')
  })

  test('after “Check again” an older look counts no more', async ({ nonlinear, openWindow }) => {
    settings(nonlinear)
    const page = await openWindow({ path: '/crew/hooks', mayComplain: true })
    const late = await hold(page, 'hook_change')
    await button(page, 'Add hooks… Claude').click()
    const question = page.getByRole('dialog', { name: 'Add hooks to Claude?' })
    await expect.poll(() => late.held.length).toBe(1)
    await rested(page)
    await question.getByRole('button', { name: 'Check again' }).click()
    await expect.poll(() => late.held.length).toBe(2)
    await late.go(1)
    await expect(question).toContainText('~/.claude/settings.json')
    await late.no('An older answer.', 0)
    await rested(page)
    await expect(question.getByRole('alert')).toHaveCount(0)
    await expect(question.getByRole('button', { name: /^Add the/ })).toBeEnabled()
  })

  test('a no to hooks that comes when the page is gone is said at the edge', async ({ nonlinear, openWindow }) => {
    settings(nonlinear)
    const page = await openWindow({ path: '/crew', mayComplain: true })
    await page.getByRole('link', { name: 'Hooks', exact: true }).click()
    await button(page, 'Add hooks… Codex').click()
    const yes = dialog(page).getByRole('button', { name: /^Add the/ })
    await expect(yes).toBeVisible()
    const late = await hold(page, 'change_hooks')
    await rested(page)
    await yes.click()
    await expect.poll(() => late.held.length).toBe(1)
    await page.goBack()
    await expect(row(page, 'agent-a')).toBeVisible()
    await late.no('The settings can’t be written now.')
    await late.end()
    await expect(page.locator('.toast')).toContainText('Not saved: Adding hooks.')
    await expect(page.locator('.toast')).toContainText('The settings can’t be written now.')
  })

  test('a file that can’t be read is left alone, and looked at again', async ({ nonlinear, openWindow }) => {
    const it = settings(nonlinear, '{ "model": ')
    const page = await openWindow({ path: '/crew/hooks' })
    await expect(line(page, 'Claude')).toContainText('Its settings can’t be read')
    writeFileSync(it.path, mine)
    await button(page, 'Check again Claude').click()
    await expect(line(page, 'Claude')).toContainText('No hooks yet')
    expect(existsSync(it.path)).toBe(true)
  })
})

test.describe('in the list of the settings', () => {
  const list = (page: Page) => page.getByRole('navigation', { name: 'Settings' })
  /** The agents at its foot, without "Waiting on you", which can stand there too. */
  const onShift = (page: Page) => list(page).getByRole('group', { name: /agents on shift$/i }).getByRole('link').filter({ hasNotText: 'Waiting on you' })
  const find = (page: Page) => list(page).getByRole('searchbox', { name: 'Find a setting' })
  const messages = (page: Page) => page.getByRole('region', { name: 'Messages' })
  /** What is said at this moment. `not.toContainText` would wait until it is gone again. */
  const said = async (page: Page) => (await messages(page).textContent()) ?? ''
  const title = (page: Page, name: string) => page.getByRole('heading', { name, level: 1 })

  test('only the real crew stands at its foot, and who is off shift goes by the clock alone', async ({ nonlinear, openWindow }) => {
    // A page that is loaded anew leaves its stream.
    const page = await openWindow({ path: '/preferences', mayComplain: true })
    await page.clock.install()
    await page.reload()
    await expect(title(page, 'General')).toBeVisible()
    // The server for tests has two agents, and both have just begun.
    await expect(onShift(page)).toHaveText([/agent-aOn shift$/, /agent-bOn shift$/])
    // The store asks each minute. After it has, the clock stands still, and goes on to shortly before
    // the next time. An event says each time that the server is still there: else the page would
    // connect anew, and ask for everything.
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 61_000))
    await file(nonlinear.call, 'Card the fleece')
    await rested(page)
    await page.clock.fastForward(40_000)
    const sent = sentBy(page)
    const wool = await file(nonlinear.call, 'Dye the wool')
    await expect.poll(() => sent.count('crew')).toBeGreaterThan(0)
    await rested(page)
    // Nobody says when an agent goes off shift: it is only not heard from any more. And nobody has
    // a claim.
    const isOff = (one: CrewMember) => one.crew.name === 'agent-b'
    await page.route('**/v1/call', async (route) => {
      if (callName((route.request().postDataJSON() as Call).op) !== 'crew') return route.fallback()
      const response = await route.fetch()
      const all = (await response.json()) as { ok: CrewMember[] }
      return route.fulfill({ response, json: { ...all, ok: all.ok.map((one) => (isOff(one) ? { ...one, crew: { ...one.crew, on_shift: false } } : one)) } })
    })
    await expect(onShift(page)).toHaveCount(2)
    await page.clock.fastForward(25_000)
    await expect(onShift(page)).toHaveText([/agent-aOn shift$/])
    await claim(await nonlinear.asAgent('agent-a'), wool)
    await expect(onShift(page)).toHaveText([/agent-aWorking$/])
  })

  test('while a page waits for its answer, the search doesn’t say that something is missing there', async ({ nonlinear, openWindow }) => {
    programs(nonlinear)
    const open = async (name: string, look: string) => {
      const page = await openWindow({ path: '/history', mayComplain: name === 'crew' })
      if (name === 'crew') await expect(page.getByRole('list', { name: 'Agents on shift' })).toBeVisible()
      const waits = await hold(page, name)
      // The sidebar already asked for the crew. Start again with that first answer held.
      if (name === 'crew') await page.reload()
      await page.getByRole('link', { name: 'Preferences', exact: true }).click()
      await find(page).fill(look)
      await find(page).press('Enter')
      await expect.poll(() => waits.held.length).toBeGreaterThan(0)
      return { page, waits }
    }
    const crew = await open('crew', 'Retired')
    await expect(title(crew.page, 'Crew')).toBeVisible()
    await rested(crew.page)
    expect(await said(crew.page)).toBe('')
    await crew.waits.endAll()
    await expect(messages(crew.page)).toContainText('No retired agents.')

    const accounts = await open('accounts', 'Refresh')
    await expect(title(accounts.page, 'AI accounts')).toBeVisible()
    await expect(accounts.page.getByText('Checking your AI programs')).toBeVisible()
    await rested(accounts.page)
    expect(await said(accounts.page)).toBe('')
    await accounts.waits.endAll()
    await expect(button(accounts.page, 'Refresh')).toBeFocused()
    expect(await said(accounts.page)).toBe('')

    const hooks = await open('hooks', 'Add or remove hooks')
    await expect(title(hooks.page, 'Hooks')).toBeVisible()
    await rested(hooks.page)
    expect(await said(hooks.page)).toBe('')
    await hooks.waits.endAll()
    // The first button in the list.
    await expect(hooks.page.locator('main').getByRole('list', { name: 'Hooks' }).getByRole('button').first()).toBeFocused()
    expect(await said(hooks.page)).toBe('')
  })
})

for (const { name: look, ...how } of looks) {
  test(`all three pages with real data: ${look}`, async ({ nonlinear, openWindow }, testInfo) => {
    test.slow() // three pages and four small windows, each looked at whole
    programs(nonlinear)
    for (const one of ['.claude', '.codex']) mkdirSync(join(nonlinear.home, one), { recursive: true })
    await nonlinear.call({ window: { add_account: { label: 'GLM', program: 'claude', own_key: true, usual: false } } })
    const ids = [await file(nonlinear.call, 'Dye the wool in three colors'), await file(nonlinear.call, 'Card the fleece', { owners: ['agent-a'] })]
    const { crew } = await nonlinear.call({ window: 'basics' })
    for (const [name, account, strengths] of [['agent-a', 'Claude', 'Tricky logic, databases'], ['agent-b', 'Codex', 'The window, and how it looks']] as const) {
      const one = crew.find((it) => it.name === name)
      if (one) await nonlinear.call({ edit: [{ what: { crew: one.id }, changes: [{ field: 'account', from: one.account, to: account }, { field: 'strengths', from: one.strengths, to: strengths }] }] })
    }
    const gone = await nonlinear.call({ owner: { add_crew: { name: 'agent-c', family: '', portrait: null, strengths: '', account_label: null, teams: [] } } })
    await nonlinear.call({ owner: { trash: [{ kind: 'crew', id: String(gone) }] } })
    await claim(await nonlinear.asAgent('agent-a'), ids[0] ?? '')
    const page = await openWindow({ path: '/crew', ...how })
    const shot = async (what: string) => {
      // Small windows and menus fade in and out.
      await rested(page)
      await picture(page, testInfo.outputPath(`${what}.png`))
    }
    await expect(page.locator('.crew-paid')).toContainText('agent-b runs on a paid key.')
    await row(page, 'agent-a').getByRole('link').click()
    await expect(strip(page, 'agent-a')).toContainText('Dye the wool')
    await shot('crew')
    await expectWellMade(page)
    await button(page, 'Add an agent').click()
    await nameField(page).fill('agent-n')
    await shot('add-an-agent')
    await expectWindowWellMade(page)
    await button(page, 'Cancel').click()
    await menu(page, 'agent-a', 'Retire…')
    await expect(dialog(page)).toContainText('is working on')
    await shot('retire')
    await expectWindowWellMade(page)
    await button(page, 'Cancel').click()
    await page.getByRole('link', { name: 'AI accounts', exact: true }).click()
    await expect(line(page, 'GLM')).toBeVisible()
    await shot('accounts')
    await expectWellMade(page)
    await page.getByRole('link', { name: 'Hooks', exact: true }).click()
    await expect(line(page, 'Claude')).toBeVisible()
    await shot('hooks')
    await expectWellMade(page)
    await button(page, 'Add hooks… Claude').click()
    await expect(dialog(page)).toContainText('~/.claude/settings.json')
    await shot('add-hooks')
    await expectWindowWellMade(page)
  })
}
