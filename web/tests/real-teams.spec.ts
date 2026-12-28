import type { Page } from '@playwright/test'
import type { NewIssue } from '../src/wire/NewIssue.ts'
import { expect, expectRefusalIsSaid, expectWellMade, looks, test, type Asks, type Nonlinear } from './nonlinear.ts'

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

test.describe('My issues', () => {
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
    await expect(lines).toHaveText([/You own 1/, /Dye the wool/, /Flagged by you 1/, /Card the fleece/, /Filed by you 1/, /Wind the skeins/])
    await expect(page.getByText('Sweep the floor')).toHaveCount(0)
    expect(other).not.toBe(filed)

    // An agent claims it, and it goes to "Done" under its own head.
    await agent.call({ claim: { id: filed, anyway: false, with: [] } })
    await expect(page.locator(`[data-issue="${filed}"]`)).toContainText('agent-a')
    await nonlinear.call({ owner: { mark_done: { id: filed, text: 'I saw it.', had: await hadOf(nonlinear, filed) } } })
    await expect(lines).toContainText(['You own', 'Dye the wool', 'Flagged by you', 'Card the fleece', 'Done in the last 2 weeks', 'Wind the skeins'])
  })

  test('the filter is kept, says how much it lets through, and one press shows all again', async ({ nonlinear, openWindow }) => {
    await file(nonlinear.call, 'Dye the wool', { priority: 1 })
    await file(nonlinear.call, 'Card the fleece')
    const page = await openWindow({ path: '/mine' })
    await page.getByRole('button', { name: 'Filter' }).click()
    await page.getByRole('menuitem', { name: 'Priority' }).click()
    await away(page)
    await page.getByRole('menuitemcheckbox', { name: /Urgent/ }).click()
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')
    await expect(page.getByText('1 of 2 issues')).toBeVisible()
    await expect(page.locator('[data-issue]')).toHaveCount(1)
    const another = await openWindow({ path: '/mine' })
    await expect(another.getByText('1 of 2 issues')).toBeVisible()
    await page.getByRole('button', { name: 'Show all' }).click()
    await expect(page.locator('[data-issue]')).toHaveCount(2)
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
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name })
const inMenu = (page: Page, name: string | RegExp) => page.getByRole('menuitem', { name })

test.describe('projects', () => {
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
    await field(page, 'What it is for').fill('In the morning I see what they did.')
    await page.getByRole('radio', { name: 'Moss' }).click()
    await page.getByRole('dialog').getByRole('button', { name: /Who leads it/ }).click()
    await page.getByRole('option', { name: 'agent-b' }).click()
    await field(page, 'Name').press('Enter')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.getByRole('link', { name: 'Night shift' })).toBeVisible()
    const [made] = (await basics(nonlinear)).projects
    expect(made).toMatchObject({ name: 'Night shift', goal: 'In the morning I see what they did.', color: 'done', lead: 'agent-b', team: 'TST' })
    await expect.poll(async () => (await nonlinear.call({ window: 'drafts' })).length).toBe(0)
    await away(page)
    await page.getByRole('link', { name: 'Make a project' }).click()
    await expect(field(page, 'Name')).toHaveValue('')
  })

  test('closed while it is on its way: it is made once, and a no that comes late is said', async ({ nonlinear, openWindow }) => {
    const page = await openWindow({ path: '/projects/new', mayComplain: true })
    const letGo = await holdAnswer(page, 'add_project')
    await field(page, 'Name').fill('Night shift')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Enter')
    await expect(button(page, 'Close')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    letGo()
    await expect(page.getByRole('link', { name: 'Night shift' })).toBeVisible()
    expect((await basics(nonlinear)).projects).toHaveLength(1)
    await expect.poll(async () => (await nonlinear.call({ window: 'drafts' })).length).toBe(0)

    const refuse = await refuseLate(page, 'add_project', 'The test said no.')
    await page.getByRole('link', { name: 'Make a project' }).click()
    await field(page, 'Name').fill('Day shift')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Escape')
    refuse()
    // The window has gone, so the bar at the edge says it, and the words are still a draft.
    await button(page, 'Look at it').click()
    await expect(page.getByText('The test said no.')).toBeVisible()
    expect(JSON.stringify(await nonlinear.call({ window: 'drafts' }))).toContain('Day shift')
  })

  test('its settings are saved one by one, a second window follows, and two at once are asked about', async ({ nonlinear, openWindow }) => {
    const id = await project(nonlinear, 'Look and feel')
    const path = `/project/${String(id)}/settings`
    const [page, other] = [await openWindow({ path, mayComplain: true }), await openWindow({ path, mayComplain: true })]
    await expect(heading(page, 'Settings of Look and feel')).toBeVisible()
    await page.getByRole('radio', { name: 'Started' }).click()
    await expect.poll(async () => (await projectNow(nonlinear, id))?.state).toBe('started')
    await expect(other.getByRole('radio', { name: 'Started' })).toBeChecked()
    await field(page, 'Name').fill('Look')
    await page.keyboard.press('Enter')
    await expect.poll(async () => (await projectNow(nonlinear, id))?.name).toBe('Look')
    await expect(heading(other, 'Settings of Look')).toBeVisible()
    await expect(page.getByRole('status').filter({ hasText: 'Everything is saved' })).toBeVisible()
    // Somebody else changes the text while it is being written. Nothing is written over.
    await field(other, 'What it is for').fill('Calm at night.')
    await nonlinear.call({ edit: [{ what: { project: id }, changes: [{ field: 'goal', from: '', to: 'Pleasant all day.' }] }] })
    await field(other, 'Name').focus()
    await button(other, 'Look at it').click()
    const both = other.getByRole('alertdialog')
    await expect(both).toContainText('Pleasant all day.')
    await expect(both).toContainText('Calm at night.')
    expect((await projectNow(nonlinear, id))?.goal).toBe('Pleasant all day.')
  })

  test('what a reload finds half written is still there, and each refusal is said', async ({ nonlinear, openWindow }) => {
    const id = await project(nonlinear, 'Look and feel')
    const page = await openWindow({ path: `/project/${String(id)}/settings`, mayComplain: true })
    await field(page, 'What it is for').fill('Half a sen')
    await expect.poll(async () => JSON.stringify(await nonlinear.call({ window: 'drafts' }))).toContain('Half a sen')
    await page.reload()
    await expect(field(page, 'What it is for')).toHaveValue('Half a sen')
    expect((await projectNow(nonlinear, id))?.goal).toBe('')
    await button(page, 'Save it').click()
    await expect.poll(async () => (await projectNow(nonlinear, id))?.goal).toBe('Half a sen')
    await expectRefusalIsSaid(page, () => page.getByRole('radio', { name: 'Paused' }).click())
    await expectRefusalIsSaid(page, () => page.getByRole('radio', { name: 'Plum' }).click())
    expect(await projectNow(nonlinear, id)).toMatchObject({ state: 'planned', color: null })
    // The server is gone for a moment: nothing can be changed, and it goes on by itself.
    await nonlinear.kill()
    await expect(page.getByText(/doesn’t answer/).first()).toBeVisible()
    await nonlinear.startAgain()
    await expect(page.getByText(/doesn’t answer/)).toHaveCount(0)
    await page.getByRole('radio', { name: 'Paused' }).click()
    await expect.poll(async () => (await projectNow(nonlinear, id))?.state).toBe('paused')
  })

  test('the trash says what goes along, waits for whoever works there, and one press brings all back', async ({ nonlinear, openWindow }) => {
    const id = await project(nonlinear, 'Look and feel')
    const agent = await nonlinear.asAgent('agent-a')
    const issue = await file(nonlinear.call, 'Dye the wool', { project: id })
    await nonlinear.call({ learn: { kind: 'rule', text: 'Keep it calm.', source: null, project: id } })
    await agent.call({ claim: { id: issue, anyway: false, with: [] } })
    // What goes along is asked once more in the moment when it is gone already.
    const page = await openWindow({ path: `/project/${String(id)}/settings`, mayComplain: true })
    await button(page, 'Put this project in the trash…').click()
    const held = page.getByRole('dialog', { name: 'Look and feel can’t go to the trash now' })
    await expect(held).toContainText('agent-a')
    await expect(held).toContainText(issue)
    // The agent lets go while the owner reads that: now it can be asked.
    await agent.call({ unclaim: { id: issue, reason: 'It has to dry first.' } })
    const ask = page.getByRole('dialog', { name: 'Put Look and feel in the trash?' })
    await expect(ask).toContainText('1 issue: open')
    await expect(ask).toContainText('1 decision, rule or thing that an agent learned')
    await away(page)
    await ask.getByRole('button', { name: 'Put it in the trash' }).click()
    await expect(ask).toHaveCount(0)
    await expect(page.getByRole('link', { name: 'Look and feel' })).toHaveCount(0)
    expect((await basics(nonlinear)).projects).toHaveLength(0)
    await message(page, 'Look and feel is in the trash.').getByRole('button', { name: 'Undo' }).click()
    await expect(page.getByRole('link', { name: 'Look and feel' })).toBeVisible()
    expect((await nonlinear.call({ view: { id: issue } })).project).toBe(id)
  })
})

test.describe('the shared brain', () => {
  const lines = (page: Page) => page.locator('.brain-lines').getByRole('listitem')

  test('how to work here, a rule and a decision are written, and what an agent learned comes by itself', async ({ nonlinear, openWindow }) => {
    const id = await project(nonlinear, 'Look and feel')
    const page = await openWindow({ path: `/project/${String(id)}/brain` })
    await expect(page.getByText('Nothing is written down yet.')).toBeVisible()
    await button(page, 'Write it').click()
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
    // Its source is in words of its own, and leads nowhere.
    await agent.call({ learn: { kind: 'learned', text: 'The dye needs an hour.', source: 'a talk about TST-1 / dyes', project: id } })
    const learned = lines(page).filter({ hasText: 'The dye needs an hour.' })
    await expect(learned).toContainText('agent-a, from a talk about TST-1 / dyes. Not used yet')

    // Its words, a check, the day of the next one, and the trash with an Undo.
    const more = learned.getByRole('button', { name: /^More about/ })
    await more.click()
    await inMenu(page, 'I checked it: still right').click()
    await expect(learned).toContainText('Checked by you, today')
    await away(page)
    await more.click()
    await inMenu(page, 'Change its words').click()
    await field(page, 'What was learned').fill('The dye needs two hours.')
    await page.keyboard.press('Meta+Enter')
    await expect(lines(page).filter({ hasText: 'The dye needs two hours.' })).toBeVisible()
    await lines(page).filter({ hasText: 'two hours' }).getByRole('button', { name: /^More about/ }).click()
    await inMenu(page, 'Put it in the trash').click()
    await expect(lines(page).filter({ hasText: 'two hours' })).toHaveCount(0)
    await message(page, 'A line of the shared brain is in the trash.').getByRole('button', { name: 'Undo' }).click()
    await expect(lines(page).filter({ hasText: 'two hours' })).toBeVisible()
  })

  test('two write at once: nothing is written over without a word, and a reload keeps the words', async ({ nonlinear, openWindow }) => {
    const id = await project(nonlinear, 'Look and feel')
    const path = `/project/${String(id)}/brain`
    const page = await openWindow({ path, mayComplain: true })
    await button(page, 'Write it').click()
    await page.keyboard.type('Mine.')
    await expect.poll(async () => JSON.stringify(await nonlinear.call({ window: 'drafts' }))).toContain('Mine.')
    await nonlinear.call({ edit: [{ what: { project: id }, changes: [{ field: 'agreement', from: '', to: 'Theirs.' }] }] })
    await page.reload()
    await expect(page.locator('.agreement')).toHaveText('Theirs.')
    await button(page, 'Go on writing').click()
    await expect(field(page, 'How to work here')).toHaveValue('Mine.')
    await page.keyboard.press('Meta+Enter')
    const both = page.getByRole('alertdialog')
    await expect(both).toContainText('Mine.')
    await expect(both).toContainText('Theirs.')
    expect((await projectNow(nonlinear, id))?.agreement).toBe('Theirs.')
  })

  test('a line that can’t go to the trash says why beside it', async ({ nonlinear, openWindow }) => {
    const id = await project(nonlinear, 'Look and feel')
    await nonlinear.call({ learn: { kind: 'rule', text: 'Keep it calm.', source: null, project: id } })
    const page = await openWindow({ path: `/project/${String(id)}/brain`, mayComplain: true })
    await expectRefusalIsSaid(page, async () => {
      await lines(page).getByRole('button', { name: /^More about/ }).click()
      await inMenu(page, 'Put it in the trash').click()
    })
    await expect(lines(page)).toContainText('It is still here.')
    await expect(page.getByText('Not saved', { exact: true })).toHaveCount(0)
  })
})

/** Who has an issue now, as a window would say it. */
async function hadOf(nonlinear: Nonlinear, id: string) {
  const { claim } = await nonlinear.call({ view: { id } })
  return claim && { crew: claim.crew, since: claim.since }
}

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
      for (const [path, sees] of [['', 'Settings of Look and feel'], ['brain', 'Keep it calm.'], ['new', 'What it is for']] as const) {
        const page = await openWindow({ path: path === 'new' ? '/projects/new' : `/project/${String(id)}/${path || 'settings'}`, ...look })
        await expect(page.getByText(sees).first()).toBeVisible()
        await expectWellMade(page)
      }
    })
  }
})
