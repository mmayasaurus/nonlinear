import { mkdirSync, readdirSync } from 'node:fs'
import type { Locator, Page, Route } from '@playwright/test'
import { kindOf } from '../src/store/calls.ts'
import type { Call } from '../src/wire/Call.ts'
import type { NewIssue } from '../src/wire/NewIssue.ts'
import type { JsonValue } from '../src/wire/serde_json/JsonValue.ts'
import { expect, expectBigEnough, expectNoBarriers, expectNothingCutOff, expectRefusalIsSaid, expectWellMade, looks, picture, test, type Asks, type Nonlinear } from './nonlinear.ts'

// Preferences, the history, the trash and the first start, on a real server with a real
// database: the page that ships.

const heading = (page: Page, name: string | RegExp) => page.getByRole('heading', { name, level: 1 })
const basics = (nonlinear: Nonlinear) => nonlinear.call({ window: 'basics' })
const owner = (nonlinear: Nonlinear) => expect.poll(async () => (await basics(nonlinear)).owner_name)
const pref = (nonlinear: Nonlinear, key: string) => expect.poll(async () => (await basics(nonlinear)).prefs[key])
/** What of a call is asked for: `edit`, `set_pref`, `pick_folder`. */
const inside = (route: Route) => {
  const { op } = route.request().postDataJSON() as Call
  if (typeof op === 'string') return { name: op }
  const of = 'window' in op ? op.window : 'owner' in op ? op.owner : op
  return typeof of === 'string' ? { name: of } : { name: Object.keys(of)[0] ?? '' }
}
/** The Mac isn't there in a test. This is what it answers to one kind of question. */
async function macSays(page: Page, name: string, answer: () => JsonValue) {
  await page.route('**/v1/call', async (route) => {
    if (inside(route).name !== name) return route.fallback()
    const response = await route.fetch()
    await route.fulfill({ response, json: { ...((await response.json()) as object), ok: answer() } })
  })
}
/** Holds back the answers to one kind of call until the test lets them go. */
async function hold(page: Page, name: string) {
  let letGo = () => {}
  const gone = new Promise<void>((resolve) => { letGo = resolve })
  let asked = 0
  await page.route('**/v1/call', async (route) => {
    if (inside(route).name !== name) return route.fallback()
    asked += 1
    const response = await route.fetch()
    await gone
    await route.fulfill({ response })
  })
  return { asked: () => asked, letGo }
}

const file = (call: Asks['call'], title: string, more: Partial<NewIssue> = {}) =>
  call({
    create: {
      issue: {
        team: 'TST', title, description: '', kind: 'feature', area: null, priority: 0, project: null, parent: null, labels: [],
        done_means: [], touches: [], outside: false, status: null, owners: [], due_on: null, files: [], ...more,
      },
      anyway: true,
    },
  })
const there = (nonlinear: Nonlinear, id: string) => nonlinear.call({ view: { id } })
/** Another priority for each of these, in one call. */
const priority = (asks: Asks, ids: readonly string[], from: number, to: number) =>
  asks.call({ edit: ids.map((issue) => ({ what: { issue }, changes: [{ field: 'priority', from, to }] })) })

test.describe('Preferences', () => {
  const name = (page: Page) => page.getByRole('textbox', { name: 'Your name' })
  const saved = (page: Page) => page.locator('.prefs-saved')

  test('a name is a draft while it is typed, and Enter or leaving the field saves it', async ({ nonlinear, openWindow }) => {
    const page = await openWindow({ path: '/preferences' })
    await expect(heading(page, 'Preferences')).toBeVisible()
    await expect(saved(page)).toHaveText('Everything is saved')
    await name(page).fill('Sam')
    await expect(saved(page)).toHaveText('Your name isn’t saved yet')
    await owner(nonlinear).toBe(null)
    await name(page).press('Enter')
    await owner(nonlinear).toBe('Sam')
    await expect(saved(page)).toHaveText('Everything is saved')
    await name(page).fill(' Alex ')
    await name(page).press('Tab')
    await owner(nonlinear).toBe('Alex')
    await expect(name(page)).toHaveValue('Alex')
    // Esc brings back what is there.
    await name(page).fill('Nobody')
    await name(page).press('Escape')
    await expect(name(page)).toHaveValue('Alex')
    await expect(saved(page)).toHaveText('Everything is saved')
    await owner(nonlinear).toBe('Alex')
  })

  test('a name that is half typed is still there after a reload, and saves from there', async ({ nonlinear, openWindow }) => {
    const page = await openWindow({ mayComplain: true, path: '/preferences' })
    await name(page).pressSequentially('Sa')
    await expect.poll(async () => (await nonlinear.call({ window: 'drafts' })).map(({ value }) => value)).toEqual([{ from: '', text: 'Sa' }])
    await page.reload()
    await expect(name(page)).toHaveValue('Sa')
    await expect(saved(page)).toHaveText('Your name isn’t saved yet')
    await name(page).press('Meta+ArrowRight')
    await name(page).pressSequentially('m')
    // Another page of Preferences says it too.
    await page.getByRole('link', { name: 'Appearance' }).click()
    await expect(saved(page)).toBeVisible()
    await page.getByRole('link', { name: 'General' }).click()
    await expect(name(page)).toHaveValue('Sam')
    await name(page).press('Enter')
    await owner(nonlinear).toBe('Sam')
    await expect.poll(async () => (await nonlinear.call({ window: 'drafts' })).length).toBe(0)
  })

  test('two presses of Enter are one call, and what is typed on meanwhile stays', async ({ nonlinear, openWindow }) => {
    const page = await openWindow({ path: '/preferences' })
    const answers = await hold(page, 'call_owner')
    await name(page).fill('Sam')
    await name(page).press('Enter')
    await name(page).press('Enter')
    await expect.poll(answers.asked).toBe(1)
    await expect(saved(page)).toHaveText('Saving…')
    await name(page).press('Meta+ArrowRight')
    await name(page).pressSequentially('my')
    answers.letGo()
    await owner(nonlinear).toBe('Sam')
    await expect(name(page)).toHaveValue('Sammy')
    await expect(saved(page)).toHaveText('Your name isn’t saved yet')
    await name(page).press('Enter')
    await owner(nonlinear).toBe('Sammy')
    expect(answers.asked()).toBe(2)
  })

  test('a name that an agent has is refused beside the field, and the no goes with the next letter', async ({ nonlinear, openWindow }) => {
    const page = await openWindow({ path: '/preferences', mayComplain: true })
    const no = page.getByText(/It wasn’t saved\. The name "agent-a" is already used/)
    await name(page).fill('agent-a')
    await name(page).press('Enter')
    await expect(no).toBeVisible()
    await expect(saved(page)).toHaveText('Your name wasn’t saved')
    // It is said once: not at the bottom of the window as well.
    await expect(page.locator('.toast')).toHaveCount(0)
    await expect(page.getByRole('region', { name: /Not saved/ })).toHaveCount(0)
    await name(page).press('Meta+ArrowRight')
    await name(page).press('x')
    await expect(no).toHaveCount(0)
    await name(page).press('Backspace')
    await expect(name(page)).toHaveValue('agent-a')
    await expect(no).toHaveCount(0)
    await name(page).fill('Sam')
    await name(page).press('Enter')
    await owner(nonlinear).toBe('Sam')
  })

  test('a no that comes after the page was left is said at the edge', async ({ openWindow }) => {
    const page = await openWindow({ path: '/preferences', mayComplain: true })
    const answers = await hold(page, 'call_owner')
    await name(page).fill('agent-a')
    await name(page).press('Enter')
    await expect.poll(answers.asked).toBe(1)
    await page.getByRole('link', { name: 'Appearance' }).click()
    answers.letGo()
    await expect(page.locator('.not-saved-bar')).toContainText('1 change isn’t saved')
    await page.getByRole('button', { name: 'Look at it' }).click()
    await expect(page.getByRole('dialog', { name: 'Not saved' })).toContainText('already used by "agent-a"')
    await page.keyboard.press('Escape')
    // Back at the field it stands there, with what was typed.
    await page.getByRole('link', { name: 'General' }).click()
    await expect(name(page)).toHaveValue('agent-a')
    await expect(page.locator('.prefs').getByText(/already used by "agent-a"/)).toBeVisible()
    await expect(page.locator('.not-saved-bar')).toHaveCount(0)
  })

  test('two windows show the same name and the same look', async ({ nonlinear, openWindow }) => {
    const [one, other] = [await openWindow({ path: '/preferences/look' }), await openWindow({ path: '/preferences', mayComplain: true })]
    await one.getByRole('radio', { name: 'Madder' }).press('Space')
    await expect(one.locator('html')).toHaveAttribute('data-theme', 'madder-light')
    await expect(other.locator('html')).toHaveAttribute('data-theme', 'madder-light')
    await pref(nonlinear, 'look.theme').toBe('madder')
    await one.getByRole('radio', { name: 'Dark', exact: true }).press('Space')
    await expect(other.locator('html')).toHaveAttribute('data-theme', 'madder-dark')
    await one.locator('.prefs-font').getByRole('button').click()
    await one.getByRole('option', { name: /Lexend/ }).click()
    await expect(other.locator('html')).toHaveAttribute('data-font', 'lexend')
    await one.getByRole('radio', { name: 'Compact' }).press('Space')
    await expect(other.locator('html')).toHaveAttribute('data-rows', 'compact')
    await pref(nonlinear, 'look.rows').toBe('compact')
    await expect(saved(one)).toHaveText('Everything is saved')
    await nonlinear.call({ owner: { call_owner: { name: 'Sam' } } })
    await expect(name(other)).toHaveValue('Sam')
    // A window that opens now begins like that.
    await other.reload()
    await expect(other.locator('html')).toHaveAttribute('data-theme', 'madder-dark')
    await expect(other.locator('html')).toHaveAttribute('data-rows', 'compact')
  })

  test('which notices the Mac shows is kept, and a no of the Mac leads to its settings', async ({ nonlinear, openWindow }) => {
    const page = await openWindow({ mayComplain: true, path: '/preferences' })
    let says = 'unasked'
    await macSays(page, 'mac_shows', () => says)
    await macSays(page, 'ask_for_notices', () => says)
    await page.reload()
    const finished = page.getByRole('switch', { name: 'Somebody finished an issue' })
    await expect(page.getByRole('switch', { name: 'An agent is stuck' })).toBeChecked()
    await expect(finished).not.toBeChecked()
    await finished.press('Space')
    await expect(finished).toBeChecked()
    await pref(nonlinear, 'mac_notices').toEqual({ finished: true })
    await page.getByRole('switch', { name: 'An agent is stuck' }).press('Space')
    await pref(nonlinear, 'mac_notices').toEqual({ finished: true, stuck: false })

    await expect(page.getByText('Your Mac doesn’t show these yet.')).toBeVisible()
    await page.getByRole('button', { name: 'Let my Mac ask…' }).click()
    const ask = page.getByRole('dialog', { name: 'Should your Mac tell you when an agent needs you?' })
    says = 'off'
    await ask.getByRole('button', { name: 'Yes, let my Mac ask' }).click()
    const off = page.getByRole('dialog', { name: 'Your Mac doesn’t show them yet' })
    await expect(off).toBeVisible()
    await expect(ask).toHaveCount(0)
    await expect(page.getByText('Your Mac shows none of these.')).toBeAttached()
    // Somebody turns the switch on in the Mac's settings. The app says so.
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('nonlinear:notices', { detail: 'allowed' })))
    await expect(off).toHaveCount(0)
    await expect(page.locator('.toast')).toContainText('Your Mac shows them now.')
    await expect(page.getByText('Your Mac shows none of these.')).toHaveCount(0)
  })

  test('whether it starts at login is what the Mac says, and a no leaves the switch as it was', async ({ openWindow }) => {
    const page = await openWindow({ path: '/preferences', mayComplain: true })
    const login = page.getByRole('switch', { name: 'When you log in to this Mac' })
    let on = false
    await page.route('**/v1/call', async (route) => {
      const { op } = route.request().postDataJSON() as Call
      if (inside(route).name !== 'at_login') return route.fallback()
      const asked = (op as { window: { at_login: { on: boolean | null } } }).window.at_login.on
      if (asked === true && on) return route.fulfill({ status: 502, json: { stand_down: null, message: 'The Mac said no. Try again.', detail: null, notice: null } })
      if (asked !== null) on = asked
      const response = await route.fetch()
      await route.fulfill({ response, json: { ...((await response.json()) as object), ok: on } })
    })
    await login.press('Space')
    await expect(login).toBeChecked()
    expect(on).toBe(true)
    await login.press('Space')
    await expect(login).not.toBeChecked()
    on = true
    await login.press('Space')
    await expect(page.locator('.toast')).toContainText('The Mac said no. Try again.')
    await expect(login).not.toBeChecked()
  })

  test('while Nonlinear is away nothing can be changed, the name is kept, and it goes on by itself', async ({ nonlinear, openWindow }) => {
    const page = await openWindow({ path: '/preferences/look', mayComplain: true })
    await expect(heading(page, 'Preferences')).toBeVisible()
    await nonlinear.stop()
    await expect(page.getByRole('status', { name: 'Nonlinear doesn’t answer' })).toBeVisible()
    await page.getByRole('radio', { name: 'Madder' }).press('Space')
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'fleece-light')
    await nonlinear.startAgain()
    await expect(page.getByRole('status', { name: 'Nonlinear doesn’t answer' })).toHaveCount(0, { timeout: 30_000 })
    await page.getByRole('radio', { name: 'Madder' }).press('Space')
    await pref(nonlinear, 'look.theme').toBe('madder')
  })

  test('a server that goes in the middle of saving a name saves it when it is back', async ({ nonlinear, openWindow }) => {
    const page = await openWindow({ path: '/preferences', mayComplain: true })
    await name(page).fill('Sam')
    await nonlinear.kill()
    await name(page).press('Enter')
    await expect(name(page)).toHaveValue('Sam')
    await nonlinear.startAgain()
    await expect(page.getByRole('status', { name: 'Nonlinear doesn’t answer' })).toHaveCount(0, { timeout: 30_000 })
    // It was sent, or it is still there to send. Never neither.
    await name(page).press('Enter')
    await owner(nonlinear).toBe('Sam')
    await expect(saved(page)).toHaveText('Everything is saved')
  })

  test('what the server refuses is said', async ({ openWindow }) => {
    const page = await openWindow({ path: '/preferences/look', mayComplain: true })
    await expectRefusalIsSaid(page, () => page.getByRole('radio', { name: 'Madder' }).press('Space'))
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'fleece-light')
    await page.getByRole('link', { name: 'General' }).click()
    await expectRefusalIsSaid(page, () => page.getByRole('switch', { name: 'Somebody finished an issue' }).press('Space'))
    await expectRefusalIsSaid(page, async () => {
      await name(page).fill('Sam')
      await name(page).press('Enter')
    })
  })

  for (const { name: called, ...look } of looks) {
    test(`it is well made: ${called}`, async ({ openWindow }, testInfo) => {
      for (const at of ['/preferences', '/preferences/look']) {
        const page = await openWindow({ path: at, ...look })
        await expect(heading(page, 'Preferences')).toBeVisible()
        await expectWellMade(page)
        await picture(page, testInfo.outputPath(`${at.replaceAll('/', '-')}.png`))
      }
    })
  }
})

test.describe('the history', () => {
  const lines = (page: Page) => page.locator('.past-line')
  const line = (page: Page, words: string) => lines(page).filter({ hasText: words })

  test('of an issue: what an agent changes comes by itself, and one press takes it back', async ({ nonlinear, openWindow }) => {
    const id = await file(nonlinear.call, 'Dye the wool')
    const other = await file(nonlinear.call, 'Card the fleece')
    const page = await openWindow({ path: `/issue/${id}/history` })
    await expect(heading(page, 'History')).toBeVisible()
    await expect(line(page, 'You filed it')).toHaveCount(1)
    await priority(nonlinear, [id], 0, 2)
    await priority(nonlinear, [other], 0, 1)
    await expect(line(page, 'You changed the priority')).toHaveCount(1)
    await line(page, 'You changed the priority').getByRole('button', { name: /^Undo/ }).click()
    await expect.poll(async () => (await there(nonlinear, id)).priority).toBe(0)
    await expect(line(page, 'Taken back by you')).toHaveCount(1)
    // The message takes that back again, and the history says so.
    await page.locator('.toast').getByRole('button', { name: 'Do it again' }).click()
    await expect.poll(async () => (await there(nonlinear, id)).priority).toBe(2)
    await expect(lines(page).first()).toContainText('High')
    expect((await there(nonlinear, other)).priority).toBe(1)
  })

  test('of everything: what one call did to several issues is asked about once, and goes back as a whole', async ({ nonlinear, openWindow }) => {
    const [one, two] = [await file(nonlinear.call, 'Dye the wool'), await file(nonlinear.call, 'Card the fleece')]
    await priority(nonlinear, [one, two], 0, 1)
    const page = await openWindow({ path: '/history' })
    const all = lines(page).filter({ hasText: 'changed the priority' })
    await expect(all).toHaveCount(2)
    await expect(all.filter({ hasText: `${two} Card the fleece` }).or(all.filter({ hasText: two }))).toHaveCount(1)
    await page.getByRole('button', { name: /^Undo all 2/ }).click()
    const ask = page.getByRole('dialog').or(page.getByRole('alertdialog'))
    await expect(ask).toHaveCount(1)
    await expect(ask).toContainText('Undo all 2 changes?')
    await ask.getByRole('button', { name: 'Undo all 2' }).click()
    await expect.poll(async () => [(await there(nonlinear, one)).priority, (await there(nonlinear, two)).priority]).toEqual([0, 0])
    // Not asked a second time by anybody.
    await expect(page.locator('.toast')).toBeVisible()
    await expect(ask).toHaveCount(0)
  })

  test('taken back in another window while the question is open: the question goes, and the line has the focus', async ({ nonlinear, openWindow }) => {
    const [one, two] = [await file(nonlinear.call, 'Dye the wool'), await file(nonlinear.call, 'Card the fleece')]
    const [event = 0] = await priority(nonlinear, [one, two], 0, 1)
    const page = await openWindow({ path: '/history' })
    await page.getByRole('button', { name: /^Undo all 2/ }).press('Enter')
    await page.getByRole('alertdialog').getByRole('button', { name: 'Undo all 2' }).focus()
    await nonlinear.call({ owner: { undo: { event } } })
    await expect(page.getByRole('alertdialog')).toHaveCount(0)
    await expect(page.getByText('You took these changes back already.')).toBeVisible()
    await expect(page.locator('.past-line:focus')).toContainText('Taken back')
  })

  test('of an issue: an undo that changes another issue too is asked about first', async ({ nonlinear, openWindow }) => {
    const [one, two] = [await file(nonlinear.call, 'Dye the wool'), await file(nonlinear.call, 'Card the fleece')]
    await priority(nonlinear, [one, two], 0, 1)
    const page = await openWindow({ path: `/issue/${one}/history` })
    await page.getByRole('button', { name: /^Undo all/ }).press('Enter')
    const ask = page.getByRole('dialog').or(page.getByRole('alertdialog'))
    await expect(ask).toContainText('Undo all of these changes?')
    await page.keyboard.press('Escape')
    await expect(ask).toHaveCount(0)
    expect((await there(nonlinear, two)).priority).toBe(1)
    await page.getByRole('button', { name: /^Undo all/ }).press('Enter')
    await ask.getByRole('button', { name: 'Undo all' }).click()
    await expect.poll(async () => (await there(nonlinear, two)).priority).toBe(0)
  })

  test('what an agent changed since then is shown beside the old value, and neither is written over unseen', async ({ nonlinear, openWindow }) => {
    const id = await file(nonlinear.call, 'Dye the wool')
    await priority(nonlinear, [id], 0, 1)
    const page = await openWindow({ path: `/issue/${id}/history`, mayComplain: true })
    await expect(line(page, 'You changed the priority')).toHaveCount(1)
    const agent = await nonlinear.asAgent('agent-a')
    await agent.call({ claim: { id, anyway: false, with: [] } })
    await priority(agent, [id], 1, 3)
    await expect(line(page, 'agent-a changed the priority')).toHaveCount(1)
    await line(page, 'You changed the priority').getByRole('button', { name: /^Undo/ }).click()
    const ask = page.getByRole('alertdialog', { name: `The priority of ${id} has changed since then` })
    await expect(ask).toContainText('agent-a set it to Medium')
    await ask.getByRole('button', { name: /Keep Medium/ }).click()
    expect((await there(nonlinear, id)).priority).toBe(3)
    await line(page, 'You changed the priority').getByRole('button', { name: /^Undo/ }).click()
    await ask.getByRole('button', { name: /Put back No priority/ }).click()
    await expect.poll(async () => (await there(nonlinear, id)).priority).toBe(0)
  })

  test('whose changes stands in the address, and older ones come with the button', async ({ nonlinear, openWindow }) => {
    const id = await file(nonlinear.call, 'Dye the wool')
    const agent = await nonlinear.asAgent('agent-a')
    for (let i = 0; i < 60; i++) await agent.call({ comment: { id, body: `Comment ${String(i)}` } })
    for (let i = 0; i < 60; i++) await priority(nonlinear, [id], i % 2, 1 - (i % 2))
    const page = await openWindow({ path: `/issue/${id}/history`, mayComplain: true })
    await expect(lines(page)).toHaveCount(100)
    await page.getByRole('button', { name: 'Show earlier ones' }).click()
    await expect(line(page, 'You filed it')).toHaveCount(1)
    await expect(page.getByRole('button', { name: 'Show earlier ones' })).toHaveCount(0)
    const all = await lines(page).count()
    expect(all).toBeGreaterThan(120)
    await page.getByRole('radio', { name: 'Agents' }).press('Space')
    await expect(line(page, 'agent-a wrote a comment')).toHaveCount(60)
    await expect(line(page, 'You ')).toHaveCount(0)
    expect(new URL(page.url()).search).toBe('?by=agents')
    await page.reload()
    await expect(line(page, 'agent-a wrote a comment')).toHaveCount(60)
    await page.getByRole('radio', { name: 'You' }).press('Space')
    await expect(line(page, 'You changed the priority')).toHaveCount(60)
  })

  test('two windows, and the server gone in between: an undo is done once, and both say so', async ({ nonlinear, openWindow }) => {
    const id = await file(nonlinear.call, 'Dye the wool')
    await priority(nonlinear, [id], 0, 2)
    const at = { path: '/history', mayComplain: true }
    const [one, other] = [await openWindow(at), await openWindow(at)]
    await expect(line(one, 'You changed the priority')).toHaveCount(1)
    await expect(line(other, 'You changed the priority')).toHaveCount(1)
    await nonlinear.stop()
    await expect(one.getByRole('status', { name: 'Nonlinear doesn’t answer' })).toBeVisible()
    await line(one, 'You changed the priority').getByRole('button', { name: /^Undo/ }).press('Enter')
    await nonlinear.startAgain()
    await expect(one.getByRole('status', { name: 'Nonlinear doesn’t answer' })).toHaveCount(0, { timeout: 30_000 })
    expect((await there(nonlinear, id)).priority).toBe(2)
    const answers = await hold(one, 'undo')
    const undo = line(one, 'You changed the priority').getByRole('button', { name: /^Undo/ })
    await undo.press('Enter')
    await undo.press('Enter')
    await expect.poll(answers.asked).toBe(1)
    answers.letGo()
    await expect.poll(async () => (await there(nonlinear, id)).priority).toBe(0)
    await expect(line(other, 'Taken back by you')).toHaveCount(1)
    await expect(line(one, 'Taken back by you')).toHaveCount(1)
    expect(answers.asked()).toBe(1)
  })

  test('an undo that the server refuses is said', async ({ nonlinear, openWindow }) => {
    const id = await file(nonlinear.call, 'Dye the wool')
    await priority(nonlinear, [id], 0, 2)
    const page = await openWindow({ path: '/history', mayComplain: true })
    await expectRefusalIsSaid(page, () => line(page, 'You changed the priority').getByRole('button', { name: /^Undo/ }).click())
    await expect(line(page, 'You changed the priority').getByRole('button', { name: /^Undo/ })).toBeVisible()
  })

  test.describe('with many issues', () => {
    test.use({ issues: 40 })
    for (const { name: called, ...look } of looks) {
      test(`it is well made: ${called}`, async ({ nonlinear, openWindow }, testInfo) => {
        await priority(nonlinear, ['TST-1'], (await there(nonlinear, 'TST-1')).priority, 1)
        for (const at of ['/history', '/issue/TST-1/history']) {
          const page = await openWindow({ path: at, ...look })
          await expect(line(page, 'You changed the priority').first()).toBeVisible()
          await expectWellMade(page)
          await picture(page, testInfo.outputPath(`${at.replaceAll('/', '-')}.png`))
        }
      })
    }
  })
})

test.describe('the trash', () => {
  const lines = (page: Page) => page.locator('.thrown-line')
  const trashed = async (nonlinear: Nonlinear) => (await nonlinear.call({ window: 'trash' })).items.map(({ kind, id }) => `${kind} ${id}`)
  const throwAway = (nonlinear: Nonlinear, id: string) => nonlinear.call({ owner: { trash: [{ kind: 'issue', id }] } })
  const ask = (page: Page) => page.getByRole('dialog', { name: 'Remove these for good?' })

  test('what is thrown away comes by itself, and is put back with one press, which can be undone', async ({ nonlinear, openWindow }) => {
    const [one, two] = [await file(nonlinear.call, 'Dye the wool'), await file(nonlinear.call, 'Card the fleece')]
    await nonlinear.call({ comment: { id: one, body: 'It takes a day.' } })
    const page = await openWindow({ path: '/trash' })
    await expect(heading(page, 'Trash')).toBeVisible()
    await expect(page.getByText('The trash is empty')).toBeVisible()
    await throwAway(nonlinear, one)
    await throwAway(nonlinear, two)
    await expect(lines(page)).toHaveCount(2)
    await expect(lines(page).filter({ hasText: `${one}, Dye the wool` })).toContainText('Issue with 1 comment')
    const answers = await hold(page, 'put_back')
    const back = page.getByRole('button', { name: `Put back ${one}, Dye the wool` })
    await back.press('Enter')
    await back.press('Enter')
    await expect.poll(answers.asked).toBe(1)
    answers.letGo()
    await expect(lines(page)).toHaveCount(1)
    expect((await there(nonlinear, one)).title).toBe('Dye the wool')
    expect(answers.asked()).toBe(1)
    await page.locator('.toast').filter({ hasText: `${one}, Dye the wool is back.` }).getByRole('button', { name: 'Undo' }).click()
    await expect(lines(page)).toHaveCount(2)
    await expect.poll(() => trashed(nonlinear)).toHaveLength(2)
  })

  test('only what was ticked goes for good, once, after the word was typed', async ({ nonlinear, openWindow }) => {
    const [one, two] = [await file(nonlinear.call, 'Dye the wool'), await file(nonlinear.call, 'Card the fleece')]
    await throwAway(nonlinear, one)
    await throwAway(nonlinear, two)
    const [page, other] = [await openWindow({ path: '/trash' }), await openWindow({ path: '/trash' })]
    await expect(lines(other)).toHaveCount(2)
    await page.getByRole('button', { name: 'Empty the trash' }).click()
    await expect(ask(page).getByRole('checkbox', { checked: true })).toHaveCount(0)
    await expect(ask(page).getByRole('button', { name: 'Nothing is ticked' })).toBeDisabled()
    await ask(page).getByRole('checkbox', { name: new RegExp(`^${one}`) }).press('Space')
    const answers = await hold(page, 'empty_trash')
    await ask(page).getByRole('textbox').fill('remove')
    await page.keyboard.press('Tab')
    const go = ask(page).getByRole('button', { name: 'Remove 1 thing for good' })
    await go.press('Enter')
    await ask(page).getByRole('button', { name: 'Removing…' }).press('Enter')
    await expect.poll(answers.asked).toBe(1)
    // Nothing closes it halfway.
    await page.keyboard.press('Escape')
    await expect(ask(page)).toBeVisible()
    answers.letGo()
    await expect(ask(page)).toHaveCount(0)
    await expect(page.locator('.toast')).toContainText('1 thing was removed for good.')
    await expect(lines(page)).toHaveCount(1)
    await expect(lines(other)).toHaveCount(1)
    expect(await trashed(nonlinear)).toEqual([`issue ${two}`])
    expect(answers.asked()).toBe(1)
  })

  test('what goes only together with something else is named, and the no goes with the next tick', async ({ nonlinear, openWindow }) => {
    const id = await file(nonlinear.call, 'Dye the wool')
    const comment = await nonlinear.call({ comment: { id, body: 'It takes a day.' } })
    await nonlinear.call({ owner: { trash: [{ kind: 'comment', id: String(comment) }] } })
    await throwAway(nonlinear, id)
    const page = await openWindow({ path: '/trash', mayComplain: true })
    await page.getByRole('button', { name: 'Empty the trash' }).click()
    await ask(page).getByRole('checkbox', { name: new RegExp(`^${id}`) }).press('Space')
    await ask(page).getByRole('textbox').fill('remove')
    await ask(page).getByRole('button', { name: 'Remove 1 thing for good' }).click()
    const no = ask(page).getByRole('alert')
    await expect(no).toContainText('something else would go along that wasn\'t chosen')
    expect(await trashed(nonlinear)).toHaveLength(2)
    await ask(page).getByRole('checkbox', { name: /It takes a day/ }).press('Space')
    await expect(no).toHaveCount(0)
    // The pointer still lies where it pressed, and another press there would be held back.
    await page.mouse.move(5, 5)
    await ask(page).getByRole('button', { name: 'Remove 2 things for good' }).click()
    await expect(ask(page)).toHaveCount(0)
    await expect.poll(() => trashed(nonlinear)).toEqual([])
    await expect(page.getByText('The trash is empty')).toBeVisible()
  })

  test('something that went there again since it was shown is not removed by an old yes', async ({ nonlinear, openWindow }) => {
    const id = await file(nonlinear.call, 'Dye the wool')
    await throwAway(nonlinear, id)
    const page = await openWindow({ path: '/trash', mayComplain: true })
    await page.getByRole('button', { name: 'Empty the trash' }).click()
    await ask(page).getByRole('checkbox', { name: new RegExp(`^${id}`) }).press('Space')
    await ask(page).getByRole('textbox').fill('remove')
    await nonlinear.call({ owner: { put_back: [{ kind: 'issue', id }] } })
    await expect(ask(page).getByRole('checkbox')).toHaveCount(0)
    await nonlinear.call({ comment: { id, body: 'Not this one!' } })
    await throwAway(nonlinear, id)
    // It is another thing now, and nobody has ticked it.
    await expect(ask(page).getByRole('checkbox')).toHaveCount(1)
    await expect(ask(page).getByRole('checkbox', { checked: true })).toHaveCount(0)
    await expect(ask(page).getByRole('button', { name: 'Nothing is ticked' })).toBeDisabled()
    expect(await trashed(nonlinear)).toEqual([`issue ${id}`])
  })

  test('what the server refuses is said, in the page or once it was left at the edge', async ({ nonlinear, openWindow }) => {
    const id = await file(nonlinear.call, 'Dye the wool')
    await throwAway(nonlinear, id)
    const page = await openWindow({ path: '/trash', mayComplain: true })
    const back = page.getByRole('button', { name: /^Put back/ })
    await expectRefusalIsSaid(page, () => back.click())
    await expect(page.locator('.thrown-error')).toContainText('It wasn’t put back.')
    await expect(page.locator('.not-saved-bar')).toHaveCount(0)
    await page.mouse.move(5, 5)
    await back.press('Enter')
    await expect(page.locator('.thrown-error')).toHaveCount(0)
    await expect(lines(page)).toHaveCount(0)

    // Another window took it back out first, and this one has left the page by the time of the no.
    await throwAway(nonlinear, id)
    await expect(lines(page)).toHaveCount(1)
    let letGo = () => {}
    const gone = new Promise<void>((resolve) => { letGo = resolve })
    let asked = 0
    await page.route('**/v1/call', async (route) => {
      if (inside(route).name !== 'put_back') return route.fallback()
      asked += 1
      await gone
      await route.fulfill({ status: 400, json: { stand_down: null, message: 'It is too late for that.', detail: null, notice: null } })
    })
    await back.press('Enter')
    await expect.poll(() => asked).toBe(1)
    await page.getByRole('link', { name: 'Preferences' }).click()
    letGo()
    await expect(page.getByText('It is too late for that.')).toBeVisible()
  })

  test.describe('with many issues', () => {
    test.use({ issues: 40 })
    test('coming back leads to the same line', async ({ nonlinear, openWindow }) => {
      for (let i = 1; i <= 40; i++) await throwAway(nonlinear, `TST-${String(i)}`).catch(() => undefined)
      const page = await openWindow({ path: '/trash' })
      const box = page.locator('[data-place="trash"]')
      await expect(lines(page).nth(25)).toBeAttached()
      await box.evaluate((one) => { one.scrollTo(0, 400) })
      await expect.poll(() => box.evaluate((one) => one.scrollTop)).toBe(400)
      await page.waitForTimeout(200)
      await page.getByRole('link', { name: 'Preferences' }).click()
      await expect(heading(page, 'Preferences')).toBeVisible()
      await page.keyboard.press('Meta+[')
      await expect(heading(page, 'Trash')).toBeVisible()
      await expect.poll(() => box.evaluate((one) => one.scrollTop)).toBe(400)
    })
    for (const { name: called, ...look } of looks) {
      test(`it is well made: ${called}`, async ({ nonlinear, openWindow }, testInfo) => {
        for (const id of ['TST-1', 'TST-2', 'TST-3', 'TST-4', 'TST-5', 'TST-6']) await throwAway(nonlinear, id).catch(() => undefined)
        const page = await openWindow({ path: '/trash', ...look })
        await expect(lines(page).first()).toBeVisible()
        await expectWellMade(page)
        await picture(page, testInfo.outputPath('trash.png'))
        await page.getByRole('button', { name: 'Empty the trash' }).click()
        await expect(ask(page)).toBeVisible()
        // What lies under the question can't be pressed, so only the question is measured.
        await expectNoBarriers(page)
        await expectNothingCutOff(page)
        await expectBigEnough(page, '[role=dialog]')
        await picture(page, testInfo.outputPath('trash-empty.png'))
      })
    }
  })
})

test.describe('the first start', () => {
  const field = (page: Page, name: string) => page.getByRole('textbox', { name })
  const [you, team, begins, agent] = ['What should your agents call you?', 'What is it called?', 'What do its issues begin with?', 'And a name']
  const go = (page: Page) => page.getByRole('button', { name: 'Continue' })
  const path = (page: Page) => new URL(page.url()).pathname
  /** As on a Mac on which nobody has used it: there is no team. */
  const fresh = (nonlinear: Nonlinear) => nonlinear.call({ owner: { trash: [{ kind: 'team', id: 'TST' }] } })
  const teams = async (nonlinear: Nonlinear) => (await basics(nonlinear)).teams.map(({ prefix, name }) => `${prefix} ${name}`)

  test('without a team the window begins with it, and all four steps do what they say', async ({ nonlinear, openWindow }, testInfo) => {
    await fresh(nonlinear)
    const page = await openWindow()
    await macSays(page, 'pick_folder', () => testInfo.outputDir)
    await expect(heading(page, 'Welcome to Nonlinear')).toBeVisible()
    expect(path(page)).toBe('/welcome')
    await expect(page.getByRole('navigation', { name: 'Main' })).toHaveCount(0)
    await expect(field(page, you)).toBeFocused()
    await page.keyboard.type('Sam')
    await page.keyboard.press('Enter')
    // Whoever types on at once, without looking, loses no letter.
    await expect(heading(page, 'Your first team')).toBeVisible()
    await page.keyboard.type('Recipe book')
    await owner(nonlinear).toBe('Sam')
    await expect(field(page, begins)).toHaveValue('REC')
    await page.keyboard.press('Enter')
    await expect(heading(page, 'A second backup folder')).toBeVisible()
    expect(await teams(nonlinear)).toEqual(['REC Recipe book'])
    // The Mac's window for a folder comes first, and only then is it used.
    await expect(page.getByRole('radio', { name: /iCloud/ })).toHaveCount(0)
    mkdirSync(testInfo.outputDir, { recursive: true })
    await page.getByRole('button', { name: 'Choose a folder…', exact: true }).click()
    await expect(page.locator('.choices')).toContainText(testInfo.outputDir)
    await page.mouse.move(5, 5)
    await page.getByRole('button', { name: 'Use this folder' }).click()
    await expect(heading(page, 'Your first agent')).toBeVisible()
    expect(readdirSync(testInfo.outputDir).some((name) => name.startsWith('nonlinear-backup-'))).toBe(true)
    await page.getByRole('radiogroup', { name: 'Pick a face' }).getByRole('radio').nth(1).press('Space')
    await field(page, agent).fill('agent-c')
    await page.getByRole('button', { name: 'Add agent-c' }).click()
    await expect.poll(() => path(page)).not.toBe('/welcome')
    const now = await basics(nonlinear)
    expect(now.crew.find(({ name }) => name === 'agent-c')).toMatchObject({ portrait: 'sheep-brown', family: 'Claude' })
    expect(now.prefs['welcome.step']).toBe('over')
    // Nothing of what was typed is left as a draft.
    await expect.poll(() => nonlinear.call({ window: 'drafts' })).toEqual([])
    // It never comes back by itself.
    const next = await openWindow()
    await expect(next.getByRole('navigation', { name: 'Main' })).toBeVisible()
    expect(path(next)).not.toBe('/welcome')
  })

  test('closing the window in the middle loses nothing: the next one goes on at that step', async ({ nonlinear, openWindow }) => {
    await fresh(nonlinear)
    const first = await openWindow()
    await field(first, you).fill('Sam')
    await first.keyboard.press('Enter')
    await expect(heading(first, 'Your first team')).toBeVisible()
    await field(first, team).fill('Recipe book')
    await field(first, begins).fill('cook')
    await expect.poll(async () => (await nonlinear.call({ window: 'drafts' })).length).toBe(2)
    await first.close()
    const next = await openWindow()
    await expect(heading(next, 'Your first team')).toBeVisible()
    await expect(field(next, team)).toHaveValue('Recipe book')
    await expect(field(next, begins)).toHaveValue('COOK')
    await go(next).click()
    await expect(heading(next, 'A second backup folder')).toBeVisible()
    expect(await teams(nonlinear)).toEqual(['COOK Recipe book'])
    // There is a team now, and it still isn't over.
    await next.close()
    const last = await openWindow()
    await expect(heading(last, 'A second backup folder')).toBeVisible()
    await last.getByRole('button', { name: 'Do this later' }).click()
    await field(last, agent).fill('agent-c')
    await last.close()
    const again = await openWindow()
    await expect(field(again, agent)).toHaveValue('agent-c')
  })

  test('left for later, it doesn’t lead in a circle, also without a team', async ({ nonlinear, openWindow }) => {
    await fresh(nonlinear)
    await nonlinear.call({ owner: { call_owner: { name: 'Sam' } } })
    const page = await openWindow()
    await expect(field(page, you)).toHaveValue('Sam')
    await go(page).click()
    for (const title of ['Your first team', 'A second backup folder', 'Your first agent']) {
      await expect(heading(page, title)).toBeVisible()
      await page.getByRole('button', { name: 'Do this later' }).press('Enter')
    }
    await expect.poll(() => path(page)).not.toBe('/welcome')
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible()
    expect(await teams(nonlinear)).toEqual([])
    const next = await openWindow()
    await expect(next.getByRole('navigation', { name: 'Main' })).toBeVisible()
    expect(path(next)).not.toBe('/welcome')
  })

  test('somebody with a team who never began it isn’t led there', async ({ openWindow }) => {
    const page = await openWindow()
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible()
    expect(path(page)).not.toBe('/welcome')
  })

  test('a no stands in the step and goes with the next letter, and two presses are one team', async ({ nonlinear, openWindow }) => {
    await fresh(nonlinear)
    const page = await openWindow({ mayComplain: true })
    await field(page, you).fill('agent-a')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('alert')).toContainText('already used by "agent-a"')
    await page.keyboard.type('x')
    await expect(page.getByRole('alert')).toHaveCount(0)
    await field(page, you).fill('Sam')
    await page.keyboard.press('Enter')
    await expect(heading(page, 'Your first team')).toBeVisible()
    await field(page, team).fill('Test')
    await field(page, begins).fill('TST')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('alert')).toContainText('TST')
    await expect(page.locator('.not-saved-bar')).toHaveCount(0)
    await field(page, begins).fill('WEB')
    await expect(page.getByRole('alert')).toHaveCount(0)
    const answers = await hold(page, 'add_team')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Enter')
    await expect.poll(answers.asked).toBe(1)
    answers.letGo()
    await expect(heading(page, 'A second backup folder')).toBeVisible()
    expect(await teams(nonlinear)).toEqual(['WEB Test'])
    expect(answers.asked()).toBe(1)
    // No folder is there: the server says it, and nothing goes on.
    await macSays(page, 'pick_folder', () => '/Volumes/nothing-is-here')
    await page.getByRole('button', { name: 'Choose a folder…', exact: true }).press('Enter')
    await page.getByRole('button', { name: 'Use this folder' }).press('Enter')
    await expect(page.getByRole('alert')).toContainText('/Volumes/nothing-is-here')
    await page.getByRole('button', { name: 'Do this later' }).press('Enter')
    await field(page, agent).fill('agent-a')
    await page.getByRole('button', { name: 'Add agent-a' }).press('Enter')
    await expect(page.getByRole('alert')).toContainText('agent-a')
    await field(page, agent).fill('agent-c')
    await expect(page.getByRole('alert')).toHaveCount(0)
  })

  test('a server that is gone for a moment keeps what is written, and the step goes on after it', async ({ nonlinear, openWindow }) => {
    await fresh(nonlinear)
    const page = await openWindow({ mayComplain: true })
    await field(page, you).fill('Sam')
    await page.keyboard.press('Enter')
    await expect(heading(page, 'Your first team')).toBeVisible()
    await nonlinear.stop()
    await expect(page.getByRole('status', { name: 'Nonlinear doesn’t answer' })).toBeVisible()
    await field(page, team).fill('Recipe book')
    await page.keyboard.press('Enter')
    await expect(heading(page, 'Your first team')).toBeVisible()
    await nonlinear.startAgain()
    await expect(page.getByRole('status', { name: 'Nonlinear doesn’t answer' })).toHaveCount(0, { timeout: 30_000 })
    await expect(field(page, team)).toHaveValue('Recipe book')
    expect(await teams(nonlinear)).toEqual([])
    await field(page, team).press('Enter')
    await expect(heading(page, 'A second backup folder')).toBeVisible()
    expect(await teams(nonlinear)).toEqual(['REC Recipe book'])
  })

  test('two windows are at the same step', async ({ nonlinear, openWindow }) => {
    await fresh(nonlinear)
    const [one, other] = [await openWindow(), await openWindow()]
    await field(one, you).fill('Sam')
    await one.keyboard.press('Enter')
    await expect(heading(one, 'Your first team')).toBeVisible()
    await expect(heading(other, 'Your first team')).toBeVisible()
  })

  for (const { name: called, ...look } of looks) {
    test(`it is well made: ${called}`, async ({ nonlinear, openWindow }, testInfo) => {
      await fresh(nonlinear)
      const page = await openWindow(look)
      for (const [step, title] of [['you', 'Welcome to Nonlinear'], ['team', 'Your first team'], ['backup', 'A second backup folder'], ['agent', 'Your first agent']] as const) {
        await nonlinear.call({ window: { set_pref: { key: 'welcome.step', value: step } } })
        await expect(heading(page, title)).toBeVisible()
        if (step === 'agent') await expect(page.locator('.start-program .field-hint')).toBeVisible()
        await expectWellMade(page)
        await picture(page, testInfo.outputPath(`welcome-${step}.png`))
      }
    })
  }
})

test('in a backup that is looked into, everything can be read and nothing changed, and each button says why', async ({ nonlinear, openWindow }, testInfo) => {
  const id = await file(nonlinear.call, 'Dye the wool')
  await priority(nonlinear, [id], 0, 2)
  const thrown = await file(nonlinear.call, 'Card the fleece')
  await nonlinear.call({ owner: { trash: [{ kind: 'issue', id: thrown }] } })
  const page = await openWindow({ path: '/history', mayComplain: true })
  // The server for tests has no backup to look into, so the window is told that this is one.
  const changes: string[] = []
  await page.route('**/v1/call', async (route) => {
    const { op } = route.request().postDataJSON() as Call
    if (kindOf(op) !== 'looks') changes.push(inside(route).name)
    if (inside(route).name !== 'basics') return route.fallback()
    const response = await route.fetch()
    const said = (await response.json()) as { ok: object }
    await route.fulfill({ response, json: { ...said, ok: { ...said.ok, copy: { backup: { of: Date.now() - 3_600_000 } }, teams: [] } } })
  })
  // Without a team it doesn't begin with the first start either: nothing can be made there.
  await page.goto(nonlinear.address)
  await expect(page.getByRole('status', { name: 'About this copy' })).toContainText('You can look at everything in it, and change nothing.')
  expect(new URL(page.url()).pathname).not.toBe('/welcome')
  const says = async (button: Locator) => {
    await button.focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('tooltip')).toHaveText('Not in a backup that you only look into')
    await page.keyboard.press('Escape')
  }
  const to = (address: string) => page.evaluate((detail) => window.dispatchEvent(new CustomEvent('nonlinear:go', { cancelable: true, detail })), address)
  await to('/history')
  await says(page.locator('.past-line').first().getByRole('button', { name: /^Undo/ }).or(page.getByRole('button', { name: /^Undo/ })).first())
  await picture(page, testInfo.outputPath('backup-history.png'))
  await to('/trash')
  await says(page.getByRole('button', { name: /^Put back/ }))
  await says(page.getByRole('button', { name: 'Empty the trash' }))
  await to('/preferences')
  await expect(page.getByRole('textbox', { name: 'Your name' })).toHaveAttribute('aria-describedby', /.+/)
  await page.getByRole('switch', { name: 'An agent is stuck' }).press('Space')
  await expect(page.getByRole('switch', { name: 'An agent is stuck' })).toBeChecked()
  await to('/preferences/look')
  await page.getByRole('radio', { name: 'Madder' }).press('Space')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'fleece-light')
  expect(changes.filter((name) => name !== 'at_login')).toEqual([])
})
