import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Page, Route } from '@playwright/test'
import { callName } from '../src/store/calls.ts'
import type { Call } from '../src/wire/Call.ts'
import type { NewIssue } from '../src/wire/NewIssue.ts'
import type { Op } from '../src/wire/Op.ts'
import { expect, expectBigEnough, expectNoBarriers, expectNothingCutOff, expectRefusalIsSaid, expectWellMade, looks, picture, test, type Asks, type Nonlinear } from './nonlinear.ts'

// "Crew and accounts" on a real server with a real database. The AI programs are small ones of
// this test, in a home folder that is made up. No real program is started, and no real settings
// are opened.

const issue = (title: string, more: Partial<NewIssue> = {}): NewIssue => ({
  team: 'TST', title, description: '', kind: 'feature', area: null, priority: 0, project: null, parent: null, labels: [],
  done_means: [], touches: [], outside: false, status: null, owners: [], due_on: null, files: [], ...more,
})
const file = (call: Asks['call'], title: string, more?: Partial<NewIssue>) => call({ create: { issue: issue(title, more), anyway: true } })
const claim = (agent: Asks, id: string) => agent.call({ claim: { id, anyway: false, with: [] } })

const plan = 'case "$1" in --version) echo "2.1.0"; exit;; esac\necho \'{"loggedIn": true, "authMethod": "claude.ai"}\''
const noPlan = 'case "$1" in --version) echo "2.1.0"; exit;; esac\necho \'{"loggedIn": false, "authMethod": "none"}\'; exit 1'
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
const menu = async (page: Page, agent: string, item: string | RegExp) => {
  // One that is just closing would be closed by the press, and a hand moves between two presses.
  await page.mouse.move(5, 5)
  await expect(page.getByRole('menu')).toHaveCount(0)
  await button(page, `More about ${agent}`).click()
  await page.getByRole('menuitem', { name: item }).click()
}
const nameField = (page: Page) => dialog(page).getByRole('textbox', { name: 'Name' })
const goodAt = (page: Page) => dialog(page).getByRole('textbox', { name: 'Good at' })
const agentNamed = async (nonlinear: Nonlinear, name: string) => (await nonlinear.call({ window: 'basics' })).crew.find((one) => one.name === name)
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
  const take = async (route: Route) => {
    const { op } = route.request().postDataJSON() as Call
    if (callName(op) !== name) return route.fallback()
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
  }
}

test.describe('the crew', () => {
  test('who is there and what each is at follows the agents by itself', async ({ nonlinear, openWindow }) => {
    const first = await file(nonlinear.call, 'Dye the wool')
    const second = await file(nonlinear.call, 'Card the fleece', { owners: ['agent-a'] })
    // A page that is loaded anew leaves its stream.
    const page = await openWindow({ path: '/crew', mayComplain: true })
    await expect(page.getByRole('heading', { name: 'Crew and accounts', level: 1 })).toBeVisible()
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
    await expect(dialog(page).getByRole('button', { name: /Runs on$/ })).toContainText('Claude')
    await goodAt(page).focus()
    await page.keyboard.type('Knots')
    await expect.poll(async () => (await nonlinear.call({ window: 'drafts' })).length).toBe(2)
    await page.reload()
    await button(page, 'Go on writing about a new agent').click()
    await expect(nameField(page)).toHaveValue('agent-n')
    await expect(goodAt(page)).toHaveValue('Knots')
    const sent = sentBy(page)
    await goodAt(page).focus()
    await page.keyboard.type(' and more')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('dialog', { name: 'agent-n is in the crew' })).toBeVisible()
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
    await menu(page, 'agent-a', 'Change it')
    await goodAt(page).fill('Mine')
    await another(strengths, 'Theirs')
    await button(page, 'Save').click()
    const both = page.getByRole('alertdialog', { name: 'Somebody changed what agent-a is good at' })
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
    await menu(page, 'agent-a', 'Change it')
    await goodAt(page).fill('Mine again')
    await another('Mine', 'Theirs again')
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
    await expect(page.getByRole('menuitem', { name: 'Change it' })).toBeVisible()
    expect((await agentNamed(nonlinear, 'agent-a'))?.strengths).toBe('Theirs again')
    await page.keyboard.press('Escape')
    await expect(page.locator('.not-saved-bar')).toHaveCount(0)

    // And a change can be taken back from its message.
    await menu(page, 'agent-a', 'Change it')
    await nameField(page).fill('agent-z')
    await button(page, 'Save').click()
    await expect(row(page, 'agent-z')).toBeVisible()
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
    await button(page, 'Go on writing about a new agent').click()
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
    await button(page, /^Look at/).click()
    await expect(page.getByRole('dialog', { name: 'Not saved' })).toContainText('There is no room for another one.')
    await late.end()
    await page.getByRole('dialog', { name: 'Not saved' }).getByRole('button', { name: 'Let it go' }).click()
    await page.getByRole('link', { name: 'Crew', exact: true }).click()
    await button(page, 'Go on writing about a new agent').click()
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
    const back = button(page, 'Bring back agent-c')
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
    await button(page, 'Bring back agent-d').focus()
    await rested(page)
    // The two lists come with two answers. Here the one with the retired comes late.
    const slow = await hold(page, 'basics')
    await page.keyboard.press('Enter')
    await expect(row(page, 'agent-d')).toBeVisible()
    await expect(gone('agent-d')).toHaveCount(0)
    await expect(row(page, 'agent-d').getByRole('link')).toBeFocused()
    await slow.go()
    await slow.end()
    await expect(gone('agent-d')).toHaveCount(0)
    expect(sent.count('put_back')).toBe(2)
  })

  test('the server is gone for a moment: nothing typed is lost, and it is saved once it is back', async ({ nonlinear, openWindow }) => {
    programs(nonlinear)
    const page = await openWindow({ path: '/crew', mayComplain: true })
    await menu(page, 'agent-a', 'Change it')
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
    await menu(page, 'agent-a', 'Change it')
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
    await expect(page.getByText('Nonlinear doesn’t answer').first()).toBeVisible()
    await button(page, 'Cancel').click()
    await expect(dialog(page)).toHaveCount(0)
    await nonlinear.startAgain()
    await expect(row(page, 'agent-n')).toBeVisible()
    expect((await nonlinear.call({ window: 'basics' })).crew.filter(({ name }) => name === 'agent-n')).toHaveLength(1)
    await expect(button(page, 'Add an agent')).toBeVisible()
  })

  test('an account with a folder of its own: its agent starts with a command', async ({ nonlinear, openWindow }) => {
    programs(nonlinear)
    await nonlinear.call({ window: { add_account: { label: 'Claude, account 2', program: 'claude', own_key: false } } })
    const page = await openWindow({ path: '/crew' })
    await menu(page, 'agent-a', 'Change it')
    await dialog(page).getByRole('button', { name: /Runs on$/ }).click()
    await page.getByRole('option', { name: 'Claude, account 2' }).click()
    await button(page, 'Save').click()
    await expect(row(page, 'agent-a')).toContainText('Claude, account 2')
    expect(await agentNamed(nonlinear, 'agent-a')).toMatchObject({ account: 'Claude, account 2', family: 'Claude' })
    await menu(page, 'agent-a', 'Show how to sign on')
    await expect(dialog(page)).toContainText('non --agent=agent-a run -- claude')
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
      const [some] = [...(await nonlinear.call({ window: 'crew' }))].sort((one, other) => other.work.all - one.work.all)
      if (!some) throw new Error('nobody is there')
      await page.goto(`${nonlinear.address}/crew?agent=${String(some.crew.id)}`)
      const { work } = await nonlinear.call({ window: { work_of: { crew: some.crew.id } } })
      await expect(strip(page, some.crew.name).locator('.work-line')).toHaveCount(work.has.length + work.checks.length + work.owns.length + work.lately.length)
    })
  })
})

test.describe('AI accounts', () => {
  test('each program says how it is signed in, and a sign-in is followed', async ({ nonlinear, openWindow }) => {
    programs(nonlinear)
    const page = await openWindow({ path: '/crew/accounts' })
    await expect(line(page, 'Claude')).toContainText('Signed in with a plan')
    await expect(line(page, 'Codex')).toContainText('Runs on a paid key')
    await expect(line(page, 'Antigravity')).toContainText('isn’t on this Mac')
    const sent = sentBy(page)
    await button(page, 'Sign in… Codex').click()
    await expect(line(page, 'Codex')).toContainText('OpenAI’s own sign-in is open in Terminal')
    expect(sent.all.filter((op) => callName(op) === 'sign_in')).toEqual([{ window: { sign_in: { to: { ai: { program: 'codex', account: null } } } } }])
    await button(page, 'Never mind Codex').click()
    await expect(line(page, 'Codex')).toContainText('Runs on a paid key')
    await rested(page)
    await page.mouse.move(5, 5)
    await button(page, 'Sign in… Codex').click()
    // The owner has signed in, and comes back to the window.
    nonlinear.program('codex', planCodex)
    const asked = sent.count('accounts')
    await page.evaluate(() => window.dispatchEvent(new Event('focus')))
    await expect.poll(() => sent.count('accounts'), { timeout: 2_000 }).toBeGreaterThan(asked)
    await expect(line(page, 'Codex')).toContainText('Signed in with a plan')
    // Somebody signs out elsewhere: "Ask again" finds out.
    nonlinear.program('claude', noPlan)
    await page.locator('.settings-asked').getByRole('button', { name: 'Ask again' }).click()
    await expect(line(page, 'Claude')).toContainText('Not signed in')
  })

  test('whoever stays in the window sees by itself that a sign-in is done', async ({ nonlinear, openWindow }) => {
    programs(nonlinear)
    const page = await openWindow({ path: '/crew/accounts' })
    const sent = sentBy(page)
    await expect(line(page, 'Codex')).toContainText('Runs on a paid key')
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
    const name = dialog(page).getByRole('textbox', { name: 'What do you want to call it?' })
    await expect(name).toHaveValue('Claude, account 2')
    await name.fill('Claude, for tests')
    // Somebody else was first with that name.
    await nonlinear.call({ window: { add_account: { label: 'Codex, account 2', program: 'codex', own_key: false } } })
    await expect(line(page, 'Codex, account 2')).toBeVisible()
    await expectRefusalIsSaid(page, () => button(page, 'Add and sign in…').click())
    await name.press('Meta+ArrowRight')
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
    await expect(dialog(page).getByRole('textbox')).toHaveCount(1)
    await button(page, 'Add it').click()
    await expect(line(page, 'GLM')).toContainText('Uses the key of your GLM plan')
    await expect(line(page, 'GLM').getByRole('link', { name: /guide/ })).toBeVisible()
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

  test('if no sign-in can be opened, the line says how it really is', async ({ nonlinear, openWindow }) => {
    programs(nonlinear)
    const page = await openWindow({ path: '/crew/accounts', mayComplain: true })
    const late = await hold(page, 'sign_in')
    await button(page, 'Sign in… Codex').click()
    await expect.poll(() => late.held.length).toBe(1)
    await late.no('Terminal couldn’t be opened.')
    await expect(page.locator('.toast')).toContainText('The sign-in for Codex wasn’t opened.')
    await expect(page.locator('.toast')).toContainText('Terminal couldn’t be opened.')
    await expect(line(page, 'Codex')).toContainText('Runs on a paid key')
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
    await expect(line(page, 'Claude')).toContainText('No sign from Claude yet')
    await expect(line(page, 'Claude')).toContainText('Claude reads new hooks when a session starts')
    expect(sent.count('change_hooks')).toBe(1)
    for (const one of shown) expect(it.text()).toContain(one.replace(/^\+/, ''))
    // The file as it was lies beside it.
    expect(it.beside()).toHaveLength(1)
    await rested(page)
    await page.mouse.move(5, 5)
    await button(page, 'Take away Claude').click()
    await page.getByRole('dialog').getByRole('button', { name: /^Take away the/ }).click()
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
    await question.getByRole('button', { name: 'Look again' }).click()
    await expect(question.getByRole('alert')).toHaveCount(0)
    await rested(page)
    await page.mouse.move(5, 5)
    await yes.click()
    await expect(question).toHaveCount(0)
    expect(it.text()).toContain('"model": "y"')
    await expect(line(page, 'Claude')).toContainText('No sign from Claude yet')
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
    await expect(question).toContainText('Looking at its settings…')
    await late.go(1)
    await expect(question).toContainText('~/.codex/hooks.json')
    await expect(question).not.toContainText('.claude')
    await button(page, 'Not now').click()
    // The same question again: the old lines are gone until the server has looked once more.
    await page.mouse.move(5, 5)
    await button(page, 'Add hooks… Codex').click()
    await expect.poll(() => late.held.length).toBe(3)
    await expect(question).toContainText('Looking at its settings…')
    await late.no('The settings can’t be read just now.', 2)
    await expect(question.getByRole('alert')).toHaveText('The settings can’t be read just now.')
    await late.end()
    await question.getByRole('button', { name: 'Look again' }).click()
    await expect(question).toContainText('~/.codex/hooks.json')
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
    await expect(page.locator('.toast')).toContainText('Adding hooks isn’t saved.')
    await expect(page.locator('.toast')).toContainText('The settings can’t be written now.')
  })

  test('a file that can’t be read is left alone, and looked at again', async ({ nonlinear, openWindow }) => {
    const it = settings(nonlinear, '{ "model": ')
    const page = await openWindow({ path: '/crew/hooks' })
    await expect(line(page, 'Claude')).toContainText('Its settings can’t be read')
    writeFileSync(it.path, mine)
    await button(page, 'Look again Claude').click()
    await expect(line(page, 'Claude')).toContainText('No hooks yet')
    expect(existsSync(it.path)).toBe(true)
  })
})

for (const { name: look, ...how } of looks) {
  test(`all three pages with real data: ${look}`, async ({ nonlinear, openWindow }, testInfo) => {
    test.slow() // three pages and four small windows, each looked at whole
    programs(nonlinear)
    for (const one of ['.claude', '.codex']) mkdirSync(join(nonlinear.home, one), { recursive: true })
    await nonlinear.call({ window: { add_account: { label: 'GLM', program: 'claude', own_key: true } } })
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
