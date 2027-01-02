import { chmodSync, mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Locator, Page, Request, Route } from '@playwright/test'
import { kindOf } from '../src/store/calls.ts'
import type { Call } from '../src/wire/Call.ts'
import type { NewIssue } from '../src/wire/NewIssue.ts'
import type { JsonValue } from '../src/wire/serde_json/JsonValue.ts'
import { expect, expectBigEnough, expectNoBarriers, expectNothingCutOff, expectRefusalIsSaid, expectWellMade, lookOn, looks, picture, test, type Asks, type Nonlinear } from './nonlinear.ts'
import { noPlan, plan } from './real-parts.ts'
import { toEndOfLine } from './keys.ts'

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
const refusal = (message: string) => ({ status: 400, json: { stand_down: null, message, detail: null, notice: null } })
/** Holds back only the first call of one kind. `reaches`: the server gets it at once, and only
    its answer waits. Else it waits as a whole. */
async function holdFirst(page: Page, name: string, { reaches = true } = {}) {
  let go: (how: 'answer' | 'cut' | { no: string }) => void = () => {}
  const gone = new Promise<Parameters<typeof go>[0]>((resolve) => { go = resolve })
  let asked = 0
  await page.route('**/v1/call', async (route) => {
    if (inside(route).name !== name) return route.fallback()
    asked += 1
    if (asked > 1) return route.fallback()
    const response = reaches ? await route.fetch() : undefined
    const how = await gone
    if (how === 'cut') return route.abort('connectionreset')
    if (how !== 'answer') return route.fulfill(refusal(how.no))
    return response ? route.fulfill({ response }) : route.fallback()
  })
  return { asked: () => asked, go: (how: Parameters<typeof go>[0]) => { go(how) } }
}
/** Once called, every answer of this kind waits until it is let go. */
async function slowFrom(page: Page, name: string) {
  let [isSlow, letGo] = [false, () => {}]
  const gone = new Promise<void>((resolve) => { letGo = resolve })
  await page.route('**/v1/call', async (route) => {
    if (inside(route).name !== name || !isSlow) return route.fallback()
    try {
      const response = await route.fetch()
      await gone
      await route.fulfill({ response })
    } catch {
      // The test is over, and its window is gone.
    }
  })
  return { begin: () => { isSlow = true }, letGo }
}
/** The server does this kind of call, and then runs into a fault: nobody is told that it was done.
    Gives what was asked, with the number of each request. `times`: so often. */
async function doneButFails(page: Page, name: string, times = 1) {
  const asked: Call[] = []
  await page.route('**/v1/call', async (route) => {
    if (inside(route).name !== name) return route.fallback()
    asked.push(route.request().postDataJSON() as Call)
    if (asked.length > times) return route.fallback()
    await route.fetch()
    await route.fulfill({ ...refusal('Nonlinear encountered an error but is still running. Check whether the request went through before trying again.'), status: 500 })
  })
  return asked
}
const away = (page: Page) => page.getByRole('status', { name: 'Nonlinear isn’t responding' })
const isBack = (page: Page) => expect(away(page)).toHaveCount(0, { timeout: 30_000 })
/** What the window says when the app asks whether it may close. */
const leaves = (page: Page) => page.evaluate(() => {
  const detail: { how: string; state?: string } = { how: 'begin' }
  window.dispatchEvent(new CustomEvent('nonlinear:leaving', { detail }))
  return detail.state
})
/** Long enough for something that must not come. */
const aMoment = (page: Page) => page.waitForTimeout(600)
/** The settings take the place of the sidebar. After a step back its entries come up under a
    pointer that rests, and take no press until it has moved: see `parts/press.ts`. */
const aimAnew = (page: Page) => page.mouse.move(5, 5)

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
    await expect(heading(page, 'General')).toBeVisible()
    await expect(saved(page)).toHaveText('Everything is saved')
    await name(page).fill('Skipper')
    await expect(saved(page)).toHaveText('Your name isn’t saved yet')
    await owner(nonlinear).toBe(null)
    await name(page).press('Enter')
    await owner(nonlinear).toBe('Skipper')
    await expect(saved(page)).toHaveText('Everything is saved')
    await name(page).fill(' Bosun ')
    await name(page).press('Tab')
    await owner(nonlinear).toBe('Bosun')
    await expect(name(page)).toHaveValue('Bosun')
    // Esc brings back what is there.
    await name(page).fill('Nobody')
    await name(page).press('Escape')
    await expect(name(page)).toHaveValue('Bosun')
    await expect(saved(page)).toHaveText('Everything is saved')
    await owner(nonlinear).toBe('Bosun')
  })

  test('the list at the left has only what is real, finds a setting on another page, and the way back saves a name', async ({ nonlinear, openWindow }) => {
    const page = await openWindow({ path: '/history' })
    await page.getByRole('link', { name: 'Preferences' }).click()
    const list = page.getByRole('navigation', { name: 'Settings' })
    await expect(list.getByRole('heading', { level: 2 })).toHaveText(['Preferences', 'Crew and accounts', /^On shift now/])
    await expect(list.getByRole('group', { name: 'Preferences' }).getByRole('link')).toHaveText(['General', 'Appearance', 'Permissions', 'Chats', 'Backups', 'Finding', 'Docs'])
    await expect(list.getByRole('group', { name: 'Crew and accounts' }).getByRole('link')).toHaveText(['Crew', 'Rules', 'AI accounts', 'Hooks', 'Tools and skills', 'Your own models', 'Chat history', 'Worktrees'])
    const find = list.getByRole('searchbox', { name: 'Find a setting' })
    await find.fill('xyznothinghere')
    await expect(list.getByRole('status')).toHaveText('Nothing found')
    await find.fill('command non')
    await expect(list.getByRole('link', { name: /The non command/ })).toBeVisible()
    await find.press('Enter')
    await expect(page.getByRole('group', { name: 'The non command' })).toBeFocused()
    await find.fill('madder')
    await find.press('Enter')
    await expect(heading(page, 'Appearance')).toBeVisible()
    await expect(page.getByRole('radio', { name: 'Fleece' })).toBeFocused()
    await expect(page).toHaveTitle('Preferences: Appearance')
    await list.getByRole('link', { name: 'General' }).click()
    await name(page).pressSequentially('Skipper')
    // Back to where one was before the settings, past every page of them.
    await list.getByRole('button', { name: 'Back to app' }).click()
    await expect(heading(page, 'History')).toBeVisible()
    await owner(nonlinear).toBe('Skipper')
    await expect.poll(() => nonlinear.call({ window: 'drafts' })).toEqual([])
  })

  test('a name that is half typed is still there after a reload, and saves from there', async ({ nonlinear, openWindow }) => {
    const page = await openWindow({ mayComplain: true, path: '/preferences' })
    await name(page).pressSequentially('Skippe')
    await expect.poll(async () => (await nonlinear.call({ window: 'drafts' })).map(({ value }) => value)).toEqual([{ from: '', text: 'Skippe' }])
    await page.reload()
    await expect(name(page)).toHaveValue('Skippe')
    await expect(saved(page)).toHaveText('Your name isn’t saved yet')
    // Another page of Preferences says it too. Nobody typed here since the reload, so going there
    // saves nothing.
    await page.getByRole('link', { name: 'Appearance' }).click()
    await expect(heading(page, 'Appearance')).toBeVisible()
    await expect(saved(page)).toHaveText('Your name isn’t saved yet')
    await owner(nonlinear).toBe(null)
    await page.getByRole('link', { name: 'General' }).click()
    await expect(name(page)).toHaveValue('Skippe')
    await name(page).press(toEndOfLine)
    await name(page).pressSequentially('r')
    await name(page).press('Enter')
    await owner(nonlinear).toBe('Skipper')
    await expect.poll(async () => (await nonlinear.call({ window: 'drafts' })).length).toBe(0)
  })

  test('leaving the field and the page skips what another window wrote on, and Enter saves it', async ({ nonlinear, openWindow }) => {
    const page = await openWindow({ path: '/trash' })
    await page.getByRole('link', { name: 'Preferences' }).click()
    // The new page takes the focus first. What is typed into a field before that goes nowhere.
    await expect(page.locator('main')).toBeFocused()
    await name(page).fill('Here')
    await expect.poll(async () => (await nonlinear.call({ window: 'drafts' })).map(({ value }) => value)).toEqual([{ from: '', text: 'Here' }])
    const key = 'draft.owner.name'
    await nonlinear.call({ window: { set_draft: { key, there: 'Here', value: { from: '', text: 'Here and there' } } } })
    await expect(name(page)).toHaveValue('Here and there')
    await name(page).press('Tab')
    await page.goBack()
    await expect(heading(page, 'Trash')).toBeVisible()
    await aMoment(page)
    await owner(nonlinear).toBe(null)
    await aimAnew(page)
    await page.getByRole('link', { name: 'Preferences' }).click()
    await expect(name(page)).toHaveValue('Here and there')
    await name(page).press('Enter')
    await owner(nonlinear).toBe('Here and there')
  })

  test('two presses of Enter are one call, and what is typed on meanwhile stays', async ({ nonlinear, openWindow }) => {
    const page = await openWindow({ path: '/preferences' })
    const answers = await hold(page, 'call_owner')
    await name(page).fill('Skipper')
    await name(page).press('Enter')
    await name(page).press('Enter')
    await expect.poll(answers.asked).toBe(1)
    await expect(saved(page)).toHaveText('Saving…')
    await name(page).press(toEndOfLine)
    await name(page).pressSequentially('s')
    answers.letGo()
    await owner(nonlinear).toBe('Skipper')
    await expect(name(page)).toHaveValue('Skippers')
    await expect(saved(page)).toHaveText('Your name isn’t saved yet')
    await name(page).press('Enter')
    await owner(nonlinear).toBe('Skippers')
    expect(answers.asked()).toBe(2)
  })

  test('a second name goes after the first one, also if the page is left before the first answer', async ({ nonlinear, openWindow }) => {
    const page = await openWindow({ path: '/preferences' })
    const first = await holdFirst(page, 'call_owner')
    const sent: (string | null)[] = []
    await page.route('**/v1/call', (route) => {
      const { op } = route.request().postDataJSON() as Call
      if (typeof op === 'object' && 'owner' in op && typeof op.owner === 'object' && 'call_owner' in op.owner) sent.push(op.owner.call_owner.name)
      return route.fallback()
    })
    await name(page).fill('Skipper')
    await name(page).press('Enter')
    await expect.poll(first.asked).toBe(1)
    await name(page).press(toEndOfLine)
    await name(page).pressSequentially(' One')
    await name(page).press('Enter')
    // What is typed after Enter goes when the field is left.
    await name(page).pressSequentially(' More')
    await page.getByRole('link', { name: 'Appearance' }).focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('radio', { name: 'Madder' })).toBeVisible()
    await aMoment(page)
    expect(sent).toEqual(['Skipper'])
    first.go('answer')
    await owner(nonlinear).toBe('Skipper One More')
    // The second one was still waiting, so the last one goes in its place, after the first. Nobody
    // is asked about their own name.
    expect(sent).toEqual(['Skipper', 'Skipper One More'])
    await expect(page.getByRole('alertdialog')).toHaveCount(0)
    await page.getByRole('link', { name: 'General' }).click()
    await expect(name(page)).toHaveValue('Skipper One More')
    await expect.poll(() => nonlinear.call({ window: 'drafts' })).toEqual([])
  })

  test('typed on after the second Enter: only what Enter was pressed for is sent', async ({ nonlinear, openWindow }) => {
    const page = await openWindow({ path: '/preferences' })
    const first = await holdFirst(page, 'call_owner')
    await name(page).fill('Skipper')
    await name(page).press('Enter')
    await expect.poll(first.asked).toBe(1)
    await name(page).press(toEndOfLine)
    await name(page).pressSequentially(' One')
    await name(page).press('Enter')
    await name(page).pressSequentially(' More')
    first.go('answer')
    await owner(nonlinear).toBe('Skipper One')
    await aMoment(page)
    await owner(nonlinear).toBe('Skipper One')
    await expect(name(page)).toHaveValue('Skipper One More')
    // It goes on from the name that is there now, so nobody is asked about their own.
    await name(page).press('Enter')
    await owner(nonlinear).toBe('Skipper One More')
    await expect(page.getByRole('alertdialog')).toHaveCount(0)
  })

  test('a step back while a name is typed saves it, as leaving the field does', async ({ nonlinear, openWindow }) => {
    const page = await openWindow({ path: '/trash' })
    await page.getByRole('link', { name: 'Preferences' }).click()
    await name(page).pressSequentially('Skipper')
    await page.goBack()
    await expect(heading(page, 'Trash')).toBeVisible()
    await owner(nonlinear).toBe('Skipper')
    await expect.poll(() => nonlinear.call({ window: 'drafts' })).toEqual([])
  })

  test('a name that was changed elsewhere meanwhile is asked about, and never written over unseen', async ({ nonlinear, openWindow }) => {
    const page = await openWindow({ path: '/preferences', mayComplain: true })
    const ask = page.getByRole('alertdialog', { name: 'Your name has changed' })
    await name(page).pressSequentially('Skipper')
    await nonlinear.call({ owner: { call_owner: { name: 'Captain' } } })
    await expect(page.locator('.prefs-saved')).toHaveText('Your name isn’t saved yet')
    await owner(nonlinear).toBe('Captain')
    await name(page).press('Enter')
    await expect(ask).toBeVisible()
    await owner(nonlinear).toBe('Captain')
    // Without an answer nothing is lost, and the next Enter asks again.
    await page.keyboard.press('Escape')
    await expect(ask).toHaveCount(0)
    await expect(name(page)).toHaveValue('Skipper')
    await owner(nonlinear).toBe('Captain')
    await name(page).press('Enter')
    await ask.getByRole('button', { name: 'Change it to Skipper' }).click()
    await owner(nonlinear).toBe('Skipper')
    await expect(saved(page)).toHaveText('Everything is saved')

    // The other way: theirs stays, and mine is put away with a way back.
    await name(page).press(toEndOfLine)
    await name(page).pressSequentially('s')
    await nonlinear.call({ owner: { call_owner: { name: 'Bosun' } } })
    await owner(nonlinear).toBe('Bosun')
    await aMoment(page)
    await name(page).press('Enter')
    await expect(ask.getByRole('button', { name: 'Keep Bosun' })).toBeVisible()
    // Changed once more while the question is open: it offers the name that is there now.
    await nonlinear.call({ owner: { call_owner: { name: 'Captain' } } })
    await ask.getByRole('button', { name: 'Keep Captain' }).click()
    await expect(name(page)).toHaveValue('Captain')
    await owner(nonlinear).toBe('Captain')
    await page.locator('.toast').filter({ hasText: 'Your edits were discarded.' }).getByRole('button', { name: 'Undo' }).click()
    await expect(name(page)).toHaveValue('Skippers')
    await name(page).press('Enter')
    await owner(nonlinear).toBe('Skippers')
  })

  test('Undo shows the name put away without replacing a newer draft from another window', async ({ nonlinear, openWindow }) => {
    const page = await openWindow({ path: '/preferences', mayComplain: true })
    await name(page).fill('Earlier')
    await nonlinear.call({ owner: { call_owner: { name: 'Kept' } } })
    await name(page).press('Enter')
    await page.getByRole('button', { name: 'Keep Kept' }).click()
    await expect(name(page)).toHaveValue('Kept')
    await expect.poll(() => nonlinear.call({ window: 'drafts' })).toEqual([])
    const other = await openWindow({ path: '/preferences' })
    await name(other).fill('Later')
    await expect(name(page)).toHaveValue('Later')
    await page.locator('.toast').getByRole('button', { name: 'Undo' }).click()
    await expect(page.locator('.toast[data-stays]')).toContainText('Earlier')
    await expect(name(page)).toHaveValue('Later')
    await expect(name(other)).toHaveValue('Later')
    await owner(nonlinear).toBe('Kept')
  })

  test('a step back while the name was changed elsewhere: the question comes on the page that is shown then', async ({ nonlinear, openWindow }) => {
    const page = await openWindow({ path: '/trash', mayComplain: true })
    await page.getByRole('link', { name: 'Preferences' }).click()
    await name(page).pressSequentially('Skipper')
    await nonlinear.call({ owner: { call_owner: { name: 'Captain' } } })
    await aMoment(page)
    await page.goBack()
    await expect(heading(page, 'Trash')).toBeVisible()
    const ask = page.getByRole('alertdialog', { name: 'Your name has changed' })
    await expect(ask).toBeVisible()
    await expect(page.locator('.not-saved-bar')).toHaveCount(0)
    await ask.getByRole('button', { name: 'Keep Captain' }).click()
    await expect(ask).toHaveCount(0)
    await owner(nonlinear).toBe('Captain')
    await expect.poll(() => nonlinear.call({ window: 'drafts' })).toEqual([])
    await expect(page.locator('.toast')).toContainText('Your edits were discarded.')
  })

  test('a name that is changed elsewhere in the moment in which this one is saved is asked about too', async ({ nonlinear, openWindow }) => {
    const page = await openWindow({ path: '/preferences', mayComplain: true })
    // It waits before it reaches the server, and the other one is there first.
    const first = await holdFirst(page, 'call_owner', { reaches: false })
    await name(page).pressSequentially('Skipper')
    await name(page).press('Enter')
    await expect.poll(first.asked).toBe(1)
    await nonlinear.call({ owner: { call_owner: { name: 'Captain' } } })
    first.go('answer')
    const ask = page.getByRole('alertdialog', { name: 'Your name has changed' })
    await expect(ask).toBeVisible()
    await owner(nonlinear).toBe('Captain')
    await ask.getByRole('button', { name: 'Change it to Skipper' }).click()
    await owner(nonlinear).toBe('Skipper')
    await expect(saved(page)).toHaveText('Everything is saved')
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
    await name(page).press(toEndOfLine)
    await name(page).press('x')
    await expect(no).toHaveCount(0)
    await name(page).press('Backspace')
    await expect(name(page)).toHaveValue('agent-a')
    await expect(no).toHaveCount(0)
    await name(page).fill('Skipper')
    await name(page).press('Enter')
    await owner(nonlinear).toBe('Skipper')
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
    await page.getByRole('button', { name: 'Review change', exact: true }).click()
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
    await expect.poll(async () => (await lookOn(nonlinear.call)).theme).toBe('madder')
    await one.getByRole('radio', { name: 'Dark', exact: true }).press('Space')
    await expect(other.locator('html')).toHaveAttribute('data-theme', 'madder-dark')
    await one.getByRole('radio', { name: 'Fonts' }).press('Space')
    await one.getByRole('option', { name: 'Lexend' }).click()
    await expect(other.locator('html')).toHaveAttribute('data-font', 'lexend')
    await one.getByRole('radio', { name: 'Icons and rows' }).press('Space')
    await one.getByRole('radio', { name: 'Compact' }).press('Space')
    await expect(other.locator('html')).toHaveAttribute('data-rows', 'compact')
    await expect.poll(async () => (await lookOn(nonlinear.call)).rows).toBe('compact')
    await expect(saved(one)).toHaveText('Everything is saved')
    await nonlinear.call({ owner: { call_owner: { name: 'Skipper' } } })
    await expect(name(other)).toHaveValue('Skipper')
    // A window that opens now begins like that.
    await other.reload()
    await expect(other.locator('html')).toHaveAttribute('data-theme', 'madder-dark')
    await expect(other.locator('html')).toHaveAttribute('data-rows', 'compact')
  })

  test('which notices the Mac shows is kept, and a no of the Mac leads to its settings', async ({ nonlinear, openWindow }) => {
    await nonlinear.call({ window: { set_pref: { key: 'mac_notices.update_drafted', value: true } } })
    const page = await openWindow({ mayComplain: true, path: '/preferences' })
    let says = 'unasked'
    await macSays(page, 'mac_shows', () => says)
    await macSays(page, 'ask_for_notices', () => says)
    await page.reload()
    const drafts = page.getByRole('switch', { name: 'Project update drafts and edits' })
    await drafts.press('Space')
    await pref(nonlinear, 'mac_notices.update_drafted').toBe(false)
    await expect(drafts).toBeFocused()
    await drafts.press('Tab')
    await expect(page.getByRole('button', { name: 'About Project update drafts and edits' })).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(drafts).toHaveCount(0)
    const options = page.getByRole('group', { name: 'Mac notifications' }).getByRole('switch')
    await page.locator('.long-list').filter({ has: options }).getByRole('button', { name: /^Show [0-9]+ more$/ }).click()
    await expect(drafts).toBeVisible()
    await drafts.press('Space')
    await pref(nonlinear, 'mac_notices.update_drafted').toBe(true)
    await expect(options.nth(5)).toHaveAccessibleName('Project update drafts and edits')
    await drafts.press('Space')
    await pref(nonlinear, 'mac_notices.update_drafted').toBe(false)
    await expect(drafts).toBeFocused()
    await expect(options.nth(5)).toHaveAccessibleName('Project update drafts and edits')
    await options.first().focus()
    await expect(options.nth(5)).not.toHaveAccessibleName('Project update drafts and edits')
    const finished = page.getByRole('switch', { name: 'Issue completed' })
    await expect(page.getByRole('switch', { name: 'Agent stuck' })).toBeChecked()
    await expect(finished).not.toBeChecked()
    await finished.press('Space')
    await expect(finished).toBeChecked()
    await pref(nonlinear, 'mac_notices.finished').toBe(true)
    await page.getByRole('switch', { name: 'Agent stuck' }).press('Space')
    await pref(nonlinear, 'mac_notices.stuck').toBe(false)

    await expect(page.getByText('Notifications aren’t enabled yet.')).toBeVisible()
    await page.getByRole('button', { name: 'Request permission…' }).click()
    const ask = page.getByRole('dialog', { name: 'Get a notification on this Mac when an agent needs you?' })
    says = 'off'
    await ask.getByRole('button', { name: 'Request permission' }).click()
    const off = page.getByRole('dialog', { name: 'Notifications are off' })
    await expect(off).toBeVisible()
    await expect(ask).toHaveCount(0)
    await expect(page.getByText('Notifications are off.', { exact: true })).toBeAttached()
    // Somebody turns the switch on in the Mac's settings. The app says so.
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('nonlinear:notices', { detail: 'allowed' })))
    await expect(off).toHaveCount(0)
    await expect(page.locator('.toast')).toContainText('Notifications are on.')
    await expect(page.getByText('Notifications are off.', { exact: true })).toHaveCount(0)
  })

  test('a missed answer about notices is tried again without leaving Preferences', async ({ openWindow }) => {
    const page = await openWindow({ path: '/trash', mayComplain: true })
    await macSays(page, 'mac_shows', () => 'off')
    let asked = 0
    await page.route('**/v1/call', (route) => {
      if (inside(route).name !== 'mac_shows' || ++asked > 1) return route.fallback()
      return route.fulfill({ ...refusal('The Mac didn’t answer. Try again in a moment.'), status: 502 })
    })
    await page.getByRole('link', { name: 'Preferences' }).click()
    await expect(page.getByText('Notifications are off.', { exact: true })).toBeVisible()
    expect(asked).toBe(2)
    await expect(page.locator('.toast')).toHaveCount(0)
  })

  test('two windows, a notice in each: neither choice takes the other one back', async ({ nonlinear, openWindow }) => {
    const [one, other] = [await openWindow({ path: '/preferences' }), await openWindow({ path: '/preferences' })]
    const first = await holdFirst(one, 'set_pref', { reaches: false })
    await one.getByRole('switch', { name: 'Agent stuck' }).press('Space')
    await expect.poll(first.asked).toBe(1)
    await other.getByRole('switch', { name: 'Issue completed' }).press('Space')
    await expect(saved(other)).toHaveText('Everything is saved')
    first.go('answer')
    for (const page of [one, other]) {
      await expect(page.getByRole('switch', { name: 'Agent stuck' })).not.toBeChecked()
      await expect(page.getByRole('switch', { name: 'Issue completed' })).toBeChecked()
      await expect(saved(page)).toHaveText('Everything is saved')
    }
    const { prefs } = await basics(nonlinear)
    expect([prefs['mac_notices.stuck'], prefs['mac_notices.finished']]).toEqual([false, true])
  })

  test('“Everything is saved” isn’t said while something else in the window waits', async ({ nonlinear, openWindow }) => {
    const id = await file(nonlinear.call, 'Dye the wool')
    await nonlinear.call({ owner: { trash: [{ kind: 'issue', id }] } })
    const page = await openWindow({ path: '/trash' })
    const first = await holdFirst(page, 'put_back')
    await page.getByRole('button', { name: /^Restore/ }).press('Enter')
    await expect.poll(first.asked).toBe(1)
    await page.getByRole('link', { name: 'Preferences' }).click()
    await expect(heading(page, 'General')).toBeVisible()
    await expect(saved(page)).toHaveText('')
    first.go('answer')
    await expect(saved(page)).toHaveText('Everything is saved')
  })

  test('starting at login says when it is on its way, and the Mac is asked again after a no and when the window comes back', async ({ openWindow }) => {
    const page = await openWindow({ path: '/preferences', mayComplain: true, causes: [/^failed: /, /blocked/] })
    const login = page.getByRole('switch', { name: 'When you log in to this Mac' })
    let on = false
    await macSays(page, 'at_login', () => on)
    let cut = () => {}
    const isCut = new Promise<void>((resolve) => { cut = resolve })
    await page.route('**/v1/call', async (route) => {
      const { op } = route.request().postDataJSON() as Call
      const isChange = typeof op === 'object' && 'window' in op && typeof op.window === 'object' && 'at_login' in op.window && op.window.at_login.on !== null
      if (!isChange) return route.fallback()
      await isCut
      await route.abort('connectionreset')
    })
    await expect(login).toBeVisible()
    await expect(saved(page)).toHaveText('Everything is saved')
    await login.press('Space')
    await expect(saved(page)).toHaveText('Saving…')
    // It did it, and the answer got lost.
    on = true
    cut()
    await expect(page.locator('.toast')).toContainText('That wasn’t changed.')
    await expect(login).toBeChecked()
    await expect(saved(page)).toHaveText('Everything is saved')
    // Somebody turns it off in the settings of the Mac and comes back.
    on = false
    await page.evaluate(() => window.dispatchEvent(new Event('focus')))
    await expect(login).not.toBeChecked()
  })

  test('whether it starts at login is what the Mac says, and a no leaves the switch as it was', async ({ openWindow }) => {
    const page = await openWindow({ path: '/preferences', mayComplain: true })
    const login = page.getByRole('switch', { name: 'When you log in to this Mac' })
    let [on, isRefusing] = [false, false]
    await page.route('**/v1/call', async (route) => {
      const { op } = route.request().postDataJSON() as Call
      if (inside(route).name !== 'at_login') return route.fallback()
      const asked = (op as { window: { at_login: { on: boolean | null } } }).window.at_login.on
      if (asked === true && isRefusing) return route.fulfill({ status: 502, json: { stand_down: null, message: 'The Mac said no. Try again.', detail: null, notice: null } })
      if (asked !== null) on = asked
      const response = await route.fetch()
      await route.fulfill({ response, json: { ...((await response.json()) as object), ok: on } })
    })
    await login.press('Space')
    await expect(login).toBeChecked()
    expect(on).toBe(true)
    await login.press('Space')
    await expect(login).not.toBeChecked()
    isRefusing = true
    await login.press('Space')
    await expect(page.locator('.toast')).toContainText('The Mac said no. Try again.')
    await expect(login).not.toBeChecked()
  })

  test('while Nonlinear is away nothing can be changed, the name is kept, and it goes on by itself', async ({ nonlinear, openWindow }) => {
    const page = await openWindow({ path: '/preferences/look', mayComplain: true })
    await expect(heading(page, 'Appearance')).toBeVisible()
    await nonlinear.stop()
    await expect(page.getByRole('status', { name: 'Nonlinear isn’t responding' })).toBeVisible()
    await page.getByRole('radio', { name: 'Madder' }).press('Space')
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'fleece-light')
    await nonlinear.startAgain()
    await expect(page.getByRole('status', { name: 'Nonlinear isn’t responding' })).toHaveCount(0, { timeout: 30_000 })
    await page.getByRole('radio', { name: 'Madder' }).press('Space')
    await expect.poll(async () => (await lookOn(nonlinear.call)).theme).toBe('madder')
  })

  test('“Saving…” is said only while something is being saved, and not while Nonlinear doesn’t answer', async ({ nonlinear, openWindow }) => {
    const page = await openWindow({ path: '/preferences', mayComplain: true, causes: [/^failed: /, /blocked/] })
    const first = await holdFirst(page, 'set_pref', { reaches: false })
    await page.getByRole('switch', { name: 'Agent stuck' }).press('Space')
    await expect.poll(first.asked).toBe(1)
    await expect(saved(page)).toHaveText('Saving…')
    // VoiceOver reads words that change in a place that is there, and not a place that comes with
    // its words.
    await saved(page).evaluate((place) => { Object.assign(window, { place }) })
    await nonlinear.kill()
    first.go('cut')
    await expect(away(page)).toBeVisible()
    await expect(saved(page)).toHaveText('')
    await nonlinear.startAgain()
    await isBack(page)
    await expect(saved(page)).toHaveText('Everything is saved')
    expect(await saved(page).evaluate((place) => (window as unknown as { place: Element }).place === place)).toBe(true)
    await pref(nonlinear, 'mac_notices.stuck').toBe(false)
  })

  test('a name that gets no answer for long isn’t said to be on its way any more, and a second Enter asks nobody', async ({ nonlinear, openWindow }) => {
    const page = await openWindow({ path: '/preferences' })
    const answers = await hold(page, 'call_owner')
    await name(page).fill('Skipper')
    await name(page).press('Enter')
    await expect(saved(page)).toHaveText('Saving…')
    // After five seconds the window says that it isn't saved, and so does the page.
    await expect(page.locator('.not-saved-bar')).toBeVisible()
    await expect(saved(page)).toHaveText('Your name isn’t saved yet')
    await name(page).press('Enter')
    answers.letGo()
    await expect(saved(page)).toHaveText('Everything is saved')
    await owner(nonlinear).toBe('Skipper')
    expect(answers.asked()).toBe(1)
    await expect(page.getByRole('alertdialog')).toHaveCount(0)
  })

  test('the first name, typed once more while another one is on its way after it, stays', async ({ nonlinear, openWindow }) => {
    const page = await openWindow({ path: '/preferences' })
    const answers = await hold(page, 'call_owner')
    for (const one of ['Skipper', 'Captain']) {
      await name(page).fill(one)
      await name(page).press('Enter')
    }
    await expect.poll(answers.asked).toBe(1)
    await name(page).fill('Skipper')
    answers.letGo()
    await owner(nonlinear).toBe('Captain')
    await expect.poll(answers.asked).toBe(2)
    await aMoment(page)
    await expect(name(page)).toHaveValue('Skipper')
    await expect(saved(page)).toHaveText('Your name isn’t saved yet')
    await name(page).press('Enter')
    await owner(nonlinear).toBe('Skipper')
    await expect(page.getByRole('alertdialog')).toHaveCount(0)
  })

  test('while Nonlinear is away no key and no way out of the page sends a name or throws it away', async ({ nonlinear, openWindow }) => {
    const page = await openWindow({ path: '/preferences', mayComplain: true })
    await name(page).pressSequentially('Skipper')
    await nonlinear.stop()
    await expect(away(page)).toBeVisible()
    await expect(name(page)).toBeFocused()
    for (const key of ['Enter', 'Escape', 'Escape', 'Escape']) await page.keyboard.press(key)
    await expect(name(page)).toHaveValue('Skipper')
    await page.getByRole('link', { name: 'Appearance' }).click()
    await expect(heading(page, 'Appearance')).toBeVisible()
    await expect(saved(page)).toHaveText('Your name isn’t saved yet')
    await nonlinear.startAgain()
    await isBack(page)
    await aMoment(page)
    await owner(nonlinear).toBe(null)
    await expect(saved(page)).toHaveText('Your name isn’t saved yet')
    await page.getByRole('link', { name: 'General' }).click()
    await expect(name(page)).toHaveValue('Skipper')
    await name(page).press('Enter')
    await owner(nonlinear).toBe('Skipper')
    await expect(saved(page)).toHaveText('Everything is saved')
  })

  test('a server that goes in the middle of saving a name saves it when it is back', async ({ nonlinear, openWindow }) => {
    const page = await openWindow({ path: '/preferences', mayComplain: true })
    await name(page).fill('Skipper')
    await nonlinear.kill()
    await name(page).press('Enter')
    await expect(name(page)).toHaveValue('Skipper')
    await nonlinear.startAgain()
    await expect(page.getByRole('status', { name: 'Nonlinear isn’t responding' })).toHaveCount(0, { timeout: 30_000 })
    // It was sent, or it is still there to send. Never neither.
    await name(page).press('Enter')
    await owner(nonlinear).toBe('Skipper')
    await expect(saved(page)).toHaveText('Everything is saved')
  })

  test('what the server refuses is said', async ({ openWindow }) => {
    const page = await openWindow({ path: '/preferences/look', mayComplain: true })
    await expectRefusalIsSaid(page, () => page.getByRole('radio', { name: 'Madder' }).press('Space'))
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'fleece-light')
    await page.getByRole('link', { name: 'General' }).click()
    await expectRefusalIsSaid(page, () => page.getByRole('switch', { name: 'Issue completed' }).press('Space'))
    await expectRefusalIsSaid(page, async () => {
      await name(page).fill('Skipper')
      await name(page).press('Enter')
    })
  })

  for (const { name: called, ...look } of looks) {
    test(`it is well made: ${called}`, async ({ nonlinear, openWindow }, testInfo) => {
      for (const [at, title] of [['/preferences/look', 'Appearance'], ['/preferences', 'General']] as const) {
        const page = await openWindow({ path: at, mayComplain: true, ...look })
        await expect(heading(page, title)).toBeVisible()
        await expectWellMade(page)
        await picture(page, testInfo.outputPath(`${at.replaceAll('/', '-')}.png`))
        if (at !== '/preferences') continue
        await name(page).pressSequentially('Skipper')
        await nonlinear.call({ owner: { call_owner: { name: 'Captain' } } })
        await aMoment(page)
        await name(page).press('Enter')
        await expect(page.getByRole('alertdialog')).toBeVisible()
        await expectNoBarriers(page)
        await expectNothingCutOff(page)
        await expectBigEnough(page, '[role=alertdialog]')
        await picture(page, testInfo.outputPath('name-changed.png'))
      }
    })
  }
})

test.describe('the history', () => {
  const lines = (page: Page) => page.locator('.past-line')
  const line = (page: Page, words: string) => lines(page).filter({ hasText: words })

  test('compare a description beyond the preview, copy either version and take it back', async ({ nonlinear, openWindow }) => {
    const start = 'Keep this sentence. '.repeat(20)
    const end = ' Further down.'.repeat(4_000)
    const before = `${start}Use the old one.${end}`
    const after = `${start}Use the new one.${end}`
    const id = await file(nonlinear.call, 'Dye the wool', { description: before, outside: true })
    const page = await openWindow({ path: '/history' })
    const texts = await hold(page, 'history_texts')
    await page.evaluate(() => {
      const kept: string[] = []
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: (text: string) => Promise.resolve(void kept.push(text)) } })
      Object.assign(window, { kept })
    })
    await nonlinear.call({ edit: [{ what: { issue: id }, changes: [{ field: 'description', from: before, to: after }] }] })
    const show = line(page, 'changed the description').getByRole('button', { name: 'Show both texts' })
    await expect(show).toBeVisible()
    expect(texts.asked()).toBe(0)
    await show.press('Enter')
    const both = page.getByRole('dialog', { name: /changed the description/ })
    await expect(both.getByRole('status')).toContainText('Loading both texts')
    texts.letGo()
    await expect(both).toContainText(`${id} Dye the wool`)
    await expect(both.locator('mark')).toHaveText(['Use the old one.', 'Use the new one.'])
    await expect(both.getByText('From outside')).toHaveCount(2)
    for (const name of ['Before', 'After']) {
      const side = both.getByRole('region', { name })
      await expect(side.getByText(/This is only the beginning/)).toBeVisible()
      await side.getByRole('button', { name: `Copy the text ${name.toLowerCase()} the change` }).press('Enter')
    }
    expect(await page.evaluate(() => (window as unknown as { kept: string[] }).kept)).toEqual([before, after])
    await page.keyboard.press('Escape')
    await expect(show).toBeFocused()
    await show.press('Enter')
    await both.getByRole('button', { name: 'Close' }).press('Enter')
    await expect(show).toBeFocused()
    await show.press('Enter')
    await both.getByRole('button', { name: 'Undo' }).press('Enter')
    await expect.poll(async () => (await there(nonlinear, id)).description).toBe(before)
  })

  test('an open history sees that tokens are counted, and no longer, when that was changed elsewhere', async ({ nonlinear, openWindow }) => {
    await file(nonlinear.call, 'Dye the wool')
    const page = await openWindow({ path: '/history' })
    await expect(lines(page).first()).toBeVisible()
    await expect(line(page, 'whether tokens are counted')).toHaveCount(0)
    for (const on of [true, false]) {
      await nonlinear.call({ window: { count_tokens: { on } } })
      await expect(line(page, 'whether tokens are counted')).toHaveCount(on ? 1 : 2)
    }
  })

  test('of an issue: what an agent changes comes by itself, and goes back after a question', async ({ nonlinear, openWindow }) => {
    const id = await file(nonlinear.call, 'Dye the wool')
    const other = await file(nonlinear.call, 'Card the fleece')
    const page = await openWindow({ path: `/issue/${id}/history` })
    await expect(heading(page, 'History')).toBeVisible()
    await expect(line(page, 'You filed it')).toHaveCount(1)
    await priority(nonlinear, [id], 0, 2)
    await priority(nonlinear, [other], 0, 1)
    await expect(line(page, 'You changed the priority')).toHaveCount(1)
    await line(page, 'You changed the priority').getByRole('button', { name: /^Undo/ }).click()
    await page.getByRole('alertdialog', { name: 'Undo this action?' }).getByRole('button', { name: 'Undo all' }).click()
    await expect.poll(async () => (await there(nonlinear, id)).priority).toBe(0)
    await expect(line(page, 'Taken back by you')).toHaveCount(1)
    // The message takes that back again, and the history says so.
    await page.locator('.toast').getByRole('button', { name: 'Redo' }).click()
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
    // The title stands there once a line can lead to the page of its issue.
    const leads = /address: '\/issue\/:issue',.*screen: /.test(readFileSync(join(import.meta.dirname, '../src/screens/all.ts'), 'utf8'))
    await expect(all.locator('.past-issue')).toHaveText(leads ? [`${two} Card the fleece`, `${one} Dye the wool`] : [two, one])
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
    await expect(page.getByText('You already undid these changes.')).toBeVisible()
    await expect(page.locator('.past-line:focus')).toContainText('Taken back')
  })

  test('of an issue: an undo asks first, also if the same call changed something that is no issue', async ({ nonlinear, openWindow }) => {
    const id = await file(nonlinear.call, 'Dye the wool')
    const agent = async () => (await basics(nonlinear)).crew.find(({ name }) => name === 'agent-a')
    const { id: crew = 0, strengths = '' } = (await agent()) ?? {}
    await nonlinear.call({
      edit: [
        { what: { issue: id }, changes: [{ field: 'priority', from: 0, to: 2 }] },
        { what: { crew }, changes: [{ field: 'strengths', from: strengths, to: 'Knots' }] },
      ],
    })
    const page = await openWindow({ path: `/issue/${id}/history` })
    // The server counts issues only, so the line can't say that there is more.
    const undo = line(page, 'You changed the priority').getByRole('button', { name: /^Undo/ })
    await expect(undo).toHaveText('Undo…')
    await undo.press('Enter')
    const ask = page.getByRole('alertdialog', { name: 'Undo this action?' })
    await expect(ask).toContainText('Undo reverses the entire action.')
    await page.keyboard.press('Escape')
    await expect(ask).toHaveCount(0)
    expect((await agent())?.strengths).toBe('Knots')
    await undo.press('Enter')
    await ask.getByRole('button', { name: 'Undo all' }).click()
    await expect.poll(async () => (await agent())?.strengths).toBe(strengths)
    expect((await there(nonlinear, id)).priority).toBe(0)
  })

  test('the question about several changes stays as it was opened, also when its line goes out of the page', async ({ nonlinear, openWindow }) => {
    const [one, two] = [await file(nonlinear.call, 'Dye the wool'), await file(nonlinear.call, 'Card the fleece')]
    await priority(nonlinear, [one, two], 0, 1)
    const agent = await nonlinear.asAgent('agent-a')
    const comment = async (count: number) => { for (let i = 0; i < count; i++) await agent.call({ comment: { id: one, body: `Comment ${String(i)}` } }) }
    // The two changes are the last ones of the first hundred.
    await comment(98)
    const page = await openWindow({ path: '/history', mayComplain: true })
    await expect(lines(page)).toHaveCount(100)
    await page.getByRole('button', { name: /^Undo all 2/ }).press('Enter')
    const ask = page.getByRole('alertdialog', { name: 'Undo all 2 changes?' })
    await expect(ask).toContainText('They are about 2 issues:')
    await ask.getByRole('button', { name: 'Undo all 2' }).focus()
    await comment(3)
    await expect(lines(page).filter({ hasText: 'changed the priority' })).toHaveCount(0)
    await expect(ask).toContainText('They are about 2 issues:')
    for (const id of [one, two]) await expect(ask.getByRole('listitem').filter({ hasText: id })).toHaveCount(1)
    await expect(ask.getByRole('button', { name: 'Undo all 2' })).toBeFocused()
    // It says the same while it closes, and is closed for good.
    await page.evaluate(() => {
      const seen = window as unknown as { said: string[] }
      seen.said = []
      new MutationObserver((all) => {
        for (const { target, addedNodes } of all) for (const one of [target, ...addedNodes]) seen.said.push(one.textContent ?? '')
      }).observe(document, { subtree: true, childList: true, characterData: true })
    })
    await page.keyboard.press('Escape')
    await expect(ask).toHaveCount(0)
    expect(await page.evaluate(() => (window as unknown as { said: string[] }).said.some((said) => said.includes('Looking up which issues')))).toBe(false)
    await expect(page.locator('main')).toBeFocused()
    await page.getByRole('button', { name: 'Show earlier activity' }).press('Enter')
    await expect(line(page, 'You changed the priority')).toHaveCount(2)
    await aMoment(page)
    await expect(page.getByRole('alertdialog')).toHaveCount(0)
    // And the yes still counts for a line that isn't on the page any more.
    await page.reload()
    await expect(lines(page)).toHaveCount(100)
    await page.getByRole('button', { name: 'Show earlier activity' }).press('Enter')
    await page.getByRole('button', { name: /^Undo all 2/ }).press('Enter')
    await ask.getByRole('button', { name: 'Undo all 2' }).press('Enter')
    await expect.poll(async () => [(await there(nonlinear, one)).priority, (await there(nonlinear, two)).priority]).toEqual([0, 0])
  })

  test('the history asks for no titles when it needs none', async ({ nonlinear, openWindow }) => {
    const id = await file(nonlinear.call, 'Dye the wool')
    const page = await openWindow({ path: '/trash' })
    await expect(heading(page, 'Trash')).toBeVisible()
    const asked: JsonValue[] = []
    await page.route('**/v1/call', (route) => {
      if (inside(route).name === 'rows') asked.push(route.request().postDataJSON() as JsonValue)
      return route.fallback()
    })
    const to = (address: string) => page.evaluate((detail) => window.dispatchEvent(new CustomEvent('nonlinear:go', { cancelable: true, detail })), address)
    for (const at of [`/issue/${id}/history`, '/history']) {
      await to(at)
      await expect(line(page, 'You filed it')).toHaveCount(1)
      await aMoment(page)
    }
    expect(asked).toEqual([])
  })

  test('of an issue: an undo that changes another issue too is asked about first', async ({ nonlinear, openWindow }) => {
    const [one, two] = [await file(nonlinear.call, 'Dye the wool'), await file(nonlinear.call, 'Card the fleece')]
    await priority(nonlinear, [one, two], 0, 1)
    const page = await openWindow({ path: `/issue/${one}/history` })
    await page.getByRole('button', { name: /^Undo all/ }).press('Enter')
    const ask = page.getByRole('dialog').or(page.getByRole('alertdialog'))
    await expect(ask).toContainText('Undo this action?')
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
    // The page asks first, as it always does for one issue. What came since is another question.
    const undo = async () => {
      await line(page, 'You changed the priority').getByRole('button', { name: /^Undo/ }).click()
      await page.getByRole('alertdialog', { name: 'Undo this action?' }).getByRole('button', { name: 'Undo all' }).click()
    }
    await undo()
    const ask = page.getByRole('alertdialog', { name: `The priority of ${id} has changed since then` })
    await expect(ask).toContainText('agent-a set it to Medium')
    await ask.getByRole('button', { name: /Keep Medium/ }).click()
    expect((await there(nonlinear, id)).priority).toBe(3)
    await undo()
    await ask.getByRole('button', { name: /Put back No priority/ }).click()
    await expect.poll(async () => (await there(nonlinear, id)).priority).toBe(0)
  })

  test('Nonlinear is started anew while an undo waits: its question goes, and what is held can be let go', async ({ nonlinear, openWindow }) => {
    const [one, two] = [await file(nonlinear.call, 'Dye the wool'), await file(nonlinear.call, 'Card the fleece')]
    for (const id of [one, two]) await priority(nonlinear, [id], 0, 1)
    const agent = await nonlinear.asAgent('agent-a')
    await agent.call({ claim: { id: one, anyway: false, with: [] } })
    await priority(agent, [one], 1, 3)
    const page = await openWindow({ path: '/history', mayComplain: true, causes: [/^failed: /, /blocked/] })
    const undo = (id: string) => line(page, 'You changed the priority').filter({ hasText: id }).getByRole('button', { name: /^Undo/ })
    const ask = page.getByRole('alertdialog', { name: `The priority of ${one} has changed since then` })
    await undo(one).press('Enter')
    await expect(ask).toBeVisible()
    let asked = 0
    await page.route('**/v1/call', (route) => {
      if (inside(route).name !== 'undo') return route.fallback()
      asked += 1
      // It never gets there, and nobody says so.
      return new Promise<void>(() => undefined)
    })
    await ask.getByRole('button', { name: /Put back No priority/ }).press('Enter')
    await expect.poll(() => asked).toBe(1)
    await nonlinear.stop()
    await nonlinear.startAgain({ key: `nlw_${'b'.repeat(43)}` })
    await expect(page.locator('.not-saved-bar')).toContainText('1 change isn’t saved')
    await expect(ask).toHaveCount(0)
    expect(await leaves(page)).toBe('needs_you')
    await page.getByRole('button', { name: 'Review change', exact: true }).press('Enter')
    await page.getByRole('dialog', { name: 'Not saved' }).getByRole('button', { name: 'Discard change' }).press('Enter')
    await expect(page.locator('.not-saved-bar')).toHaveCount(0)
    expect(await leaves(page)).toBe('done')
  })

  /** Two changes of mine: the first one is about an issue that an agent has changed since. */
  const changedSince = async (nonlinear: Nonlinear, id: string) => {
    await priority(nonlinear, [id], 0, 1)
    const agent = await nonlinear.asAgent('agent-a')
    await agent.call({ claim: { id, anyway: false, with: [] } })
    await priority(agent, [id], 1, 3)
  }
  /** No undo gets through until the test says so. Gives how many were tried. */
  const cutUndos = async (page: Page) => {
    let [asked, isCut] = [0, true]
    await page.route('**/v1/call', (route) => {
      if (inside(route).name !== 'undo') return route.fallback()
      asked += 1
      return isCut ? route.abort('connectionreset') : route.fallback()
    })
    return { asked: () => asked, mend: () => { isCut = false } }
  }
  const breaks = { mayComplain: true, causes: [/^failed: /, /blocked/] }

  test('an undo that was let go and taken along again is refused: that is said, and the window can close', async ({ nonlinear, openWindow }) => {
    const id = await file(nonlinear.call, 'Dye the wool')
    await priority(nonlinear, [id], 0, 1)
    const page = await openWindow({ path: '/history', ...breaks })
    const undos = await cutUndos(page)
    await line(page, 'You changed the priority').getByRole('button', { name: /^Undo/ }).press('Enter')
    await expect.poll(undos.asked).toBeGreaterThan(0)
    await nonlinear.stop()
    await expect(away(page)).toBeVisible()
    await page.locator('.not-saved-bar').getByRole('button', { name: 'Review change', exact: true }).press('Enter')
    await page.getByRole('dialog', { name: 'Not saved' }).getByRole('button', { name: 'Discard change' }).press('Enter')
    await page.locator('.toast').getByRole('button', { name: 'Undo' }).press('Enter')
    await expect(page.locator('.not-saved-bar')).toBeVisible()
    undos.mend()
    // An agent is quicker than the window.
    const reaches = page.waitForResponse((response) => (response.request().postData() ?? '').includes('"undo"') && response.status() !== 200)
    await page.route('**/v1/call', async (route) => {
      if (inside(route).name !== 'undo') return route.fallback()
      await expect.poll(async () => (await there(nonlinear, id)).priority).toBe(3)
      return route.fallback()
    })
    await nonlinear.startAgain()
    await priority(nonlinear, [id], 1, 3)
    const { message } = (await (await reaches).json()) as { message: string }
    await expect(page.locator('.toast').filter({ hasText: message })).toBeVisible()
    await expect.poll(() => leaves(page)).toBe('done')
  })

  const newest = async (nonlinear: Nonlinear) =>
    (await nonlinear.call({ window: { history: { issue: null, before: null, limit: 1, by: 'everyone' } } }))[0]?.event ?? 0
  /** The owner goes back to a backup, and this issue is changed there until a change has this number.
      Gives its priority then. */
  const goBack = async (nonlinear: Nonlinear, page: Page, folder: string, id: string, event: number) => {
    await nonlinear.stop()
    await expect(away(page)).toBeVisible()
    await nonlinear.startAgain({ folder })
    let now = 0
    for (let last = 0; last < event; now = 3 - now) [last = event] = await priority(nonlinear, [id], now, 3 - now)
    await isBack(page)
    return now
  }
  const otherData = (page: Page) => page.locator('.toast').filter({ hasText: 'Couldn’t undo this change.' })

  test('if the history can’t be read after going back to a backup, no old line offers Undo', async ({ nonlinear, openWindow }) => {
    const [one, two] = [await file(nonlinear.call, 'Dye the wool'), await file(nonlinear.call, 'Card the fleece')]
    const before = await nonlinear.copyData()
    await priority(nonlinear, [one], 0, 1)
    const page = await openWindow({ path: '/history', mayComplain: true })
    const changes = line(page, 'You changed the priority')
    await expect(changes.filter({ hasText: one }).getByRole('button', { name: /^Undo/ })).toBeVisible()
    let broken = true
    await page.route('**/v1/call', (route) => broken && inside(route).name === 'history'
      ? route.fulfill({ ...refusal('The disk is asleep.'), status: 500 })
      : route.fallback())
    const now = await goBack(nonlinear, page, before, two, await newest(nonlinear))
    await expect(page.getByText('Can’t show History')).toBeVisible()
    await expect(lines(page)).toHaveCount(0)
    await expect(page.getByText('Nothing here', { exact: true })).toHaveCount(0)
    broken = false
    await expect(changes.filter({ hasText: two }).first()).toBeVisible({ timeout: 30_000 })
    await expect(changes.filter({ hasText: one })).toHaveCount(0)
    expect((await there(nonlinear, two)).priority).toBe(now)
  })

  test('an open Undo closes even when the backup contains that very change', async ({ nonlinear, openWindow }) => {
    const [one, two] = [await file(nonlinear.call, 'Dye the wool'), await file(nonlinear.call, 'Card the fleece')]
    await priority(nonlinear, [one, two], 0, 1)
    const folder = await nonlinear.copyData()
    await file(nonlinear.call, 'Spin the yarn')
    const page = await openWindow({ path: '/history', mayComplain: true })
    const undo = page.getByRole('button', { name: /^Undo all 2/ })
    await undo.press('Enter')
    await expect(page.getByRole('alertdialog')).toBeVisible()
    await nonlinear.stop()
    await expect(away(page)).toBeVisible()
    await nonlinear.startAgain({ folder })
    await isBack(page)
    await expect(page.getByRole('alertdialog')).toHaveCount(0)
    await expect(otherData(page)).toContainText('Check History for this change.')
    await expect(undo).toBeVisible()
  })

  test('an undo is on its way while the owner goes back to a backup: it is let go with a word, and can’t be sent there', async ({ nonlinear, openWindow }) => {
    const [one, two] = [await file(nonlinear.call, 'Dye the wool'), await file(nonlinear.call, 'Card the fleece')]
    const before = await nonlinear.copyData()
    await priority(nonlinear, [one], 0, 1)
    const page = await openWindow({ path: '/history', ...breaks })
    const undos = await cutUndos(page)
    await line(page, 'You changed the priority').getByRole('button', { name: /^Undo/ }).press('Enter')
    await expect.poll(undos.asked).toBeGreaterThan(0)
    const now = await goBack(nonlinear, page, before, two, await newest(nonlinear))
    undos.mend()
    await expect(otherData(page)).toContainText('Nonlinear switched to different data')
    await aMoment(page)
    await expect(otherData(page)).toHaveCount(1)
    await expect(page.locator('.not-saved-bar')).toHaveCount(0)
    expect((await there(nonlinear, two)).priority).toBe(now)
    expect(await leaves(page)).toBe('done')
  })

  for (const kind of ['one change', 'several changes', 'a message'] as const) {
    test(`the owner goes back to a backup while an undo is offered: nothing there is taken back (${kind})`, async ({ nonlinear, openWindow }) => {
      const [one, two] = [await file(nonlinear.call, 'Dye the wool'), await file(nonlinear.call, 'Card the fleece')]
      if (kind === 'a message') await nonlinear.call({ owner: { trash: [{ kind: 'issue', id: one }] } })
      const before = await nonlinear.copyData()
      const page = await openWindow({ path: kind === 'a message' ? '/trash' : '/history', mayComplain: true })
      const undo = line(page, 'You changed the priority').getByRole('button', { name: /^Undo/ })
      const ask = page.getByRole('alertdialog')
      const old = page.locator('.toast').filter({ hasText: `Restored ${one}, Dye the wool.` }).getByRole('button', { name: 'Undo' })
      if (kind === 'a message') {
        await page.getByRole('button', { name: /^Restore/ }).press('Enter')
        await expect(old).toBeVisible()
      } else {
        if (kind === 'one change') await changedSince(nonlinear, one)
        else await priority(nonlinear, [one, two], 0, 1)
        await undo.first().press('Enter')
        await expect(ask).toBeVisible()
      }
      const now = await goBack(nonlinear, page, before, two, await newest(nonlinear))
      const why = otherData(page)
      if (kind === 'a message') await old.press('Enter')
      await expect(why).toContainText('Nonlinear switched to different data')
      await expect(ask).toHaveCount(0)
      await aMoment(page)
      expect((await there(nonlinear, two)).priority).toBe(now)
      if (kind !== 'a message') expect((await there(nonlinear, one)).priority).toBe(0)
      await expect(why).toHaveCount(1)
    })
  }

  test('two undos that need an answer ask one after the other', async ({ nonlinear, openWindow }) => {
    const one = await file(nonlinear.call, 'Dye the wool')
    const two = await file(nonlinear.call, 'Card the fleece')
    for (const [id, name] of [[one, 'agent-a'], [two, 'agent-b']] as const) {
      await priority(nonlinear, [id], 0, 1)
      const agent = await nonlinear.asAgent(name)
      await agent.call({ claim: { id, anyway: false, with: [] } })
      await priority(agent, [id], 1, 3)
    }
    const page = await openWindow({ path: '/history', mayComplain: true })
    const undo = (id: string) => line(page, 'You changed the priority').filter({ hasText: id }).getByRole('button', { name: /^Undo/ })
    const ask = (id: string) => page.getByRole('alertdialog', { name: `The priority of ${id} has changed since then` })
    const first = await holdFirst(page, 'undo')
    await undo(one).press('Enter')
    await expect.poll(first.asked).toBe(1)
    await undo(two).press('Enter')
    await expect(ask(two)).toBeVisible()
    const heard = page.waitForResponse((response) => (response.request().postData() ?? '').includes('"undo"'))
    first.go('answer')
    expect((await heard).status()).toBe(409)
    await aMoment(page)
    await ask(two).getByRole('button', { name: /Keep Medium/ }).press('Enter')
    await ask(one).getByRole('button', { name: /Put back No priority/ }).press('Enter')
    await expect(page.getByRole('alertdialog')).toHaveCount(0)
    expect((await there(nonlinear, two)).priority).toBe(3)
    await expect.poll(async () => (await there(nonlinear, one)).priority).toBe(0)
  })

  test('whose changes stands in the address, and older ones come with the button', async ({ nonlinear, openWindow }) => {
    const id = await file(nonlinear.call, 'Dye the wool')
    const agent = await nonlinear.asAgent('agent-a')
    for (let i = 0; i < 60; i++) await agent.call({ comment: { id, body: `Comment ${String(i)}` } })
    for (let i = 0; i < 60; i++) await priority(nonlinear, [id], i % 2, 1 - (i % 2))
    const page = await openWindow({ path: `/issue/${id}/history`, mayComplain: true })
    await expect(lines(page)).toHaveCount(100)
    await page.getByRole('button', { name: 'Show earlier activity' }).click()
    await expect(line(page, 'You filed it')).toHaveCount(1)
    await expect(page.getByRole('button', { name: 'Show earlier activity' })).toHaveCount(0)
    const all = await lines(page).count()
    expect(all).toBeGreaterThan(120)
    await page.getByRole('radio', { name: 'Agents' }).press('Space')
    await expect(line(page, 'agent-a wrote a comment')).toHaveCount(60)
    await expect(lines(page).locator('.past-what').filter({ hasText: /^You / })).toHaveCount(0)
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
    await expect(one.getByRole('status', { name: 'Nonlinear isn’t responding' })).toBeVisible()
    await line(one, 'You changed the priority').getByRole('button', { name: /^Undo/ }).press('Enter')
    await nonlinear.startAgain()
    await expect(one.getByRole('status', { name: 'Nonlinear isn’t responding' })).toHaveCount(0, { timeout: 30_000 })
    expect((await there(nonlinear, id)).priority).toBe(2)
    const answers = await hold(one, 'undo')
    // By the keyboard and not by the button's name: the undo has a line with such a button too.
    await line(one, 'You changed the priority').getByRole('button', { name: /^Undo/ }).focus()
    await one.keyboard.press('Enter')
    await one.keyboard.press('Enter')
    await expect.poll(answers.asked).toBe(1)
    answers.letGo()
    await expect.poll(async () => (await there(nonlinear, id)).priority).toBe(0)
    await expect(line(other, 'Taken back by you')).toHaveCount(1)
    await expect(line(one, 'Taken back by you')).toHaveCount(1)
    expect(answers.asked()).toBe(1)
  })

  test('a second press after the yes, while the list is still the old one, does nothing', async ({ nonlinear, openWindow }) => {
    const id = await file(nonlinear.call, 'Dye the wool')
    await priority(nonlinear, [id], 0, 2)
    const page = await openWindow({ path: '/history', mayComplain: true })
    const list = await slowFrom(page, 'history')
    const undo = await holdFirst(page, 'undo')
    await line(page, 'You changed the priority').getByRole('button', { name: /^Undo/ }).focus()
    list.begin()
    await page.keyboard.press('Enter')
    await expect.poll(undo.asked).toBe(1)
    undo.go('answer')
    await expect(page.locator('.toast')).toHaveCount(1)
    await page.keyboard.press('Enter')
    await aMoment(page)
    expect(undo.asked()).toBe(1)
    list.letGo()
    await expect(line(page, 'Taken back by you')).toHaveCount(1)
    await expect(page.getByText('Couldn’t undo this change.')).toHaveCount(0)
    // And back again, and once more: nothing is left waiting.
    await page.locator('.toast').getByRole('button', { name: 'Redo' }).click()
    await expect.poll(async () => (await there(nonlinear, id)).priority).toBe(2)
    await expect(line(page, 'Taken back by you')).toHaveCount(1)
    await lines(page).filter({ hasText: 'High' }).last().getByRole('button', { name: /^Undo/ }).click()
    await expect.poll(async () => (await there(nonlinear, id)).priority).toBe(0)
  })

  test('a long history is as long as it was after going away and back', async ({ nonlinear, openWindow }) => {
    const id = await file(nonlinear.call, 'Dye the wool')
    for (let i = 0; i < 210; i++) await priority(nonlinear, [id], i % 2, 1 - (i % 2))
    const page = await openWindow({ path: '/history' })
    await expect(lines(page)).toHaveCount(100)
    await page.getByRole('button', { name: 'Show earlier activity' }).click()
    await expect(lines(page)).toHaveCount(200)
    await page.getByRole('link', { name: 'Preferences' }).click()
    await expect(heading(page, 'General')).toBeVisible()
    await page.keyboard.press('Meta+[')
    await expect(heading(page, 'History')).toBeVisible()
    await expect(lines(page)).toHaveCount(200)
  })

  test('earlier ones that can’t be read are spoken of below the lines that are there', async ({ nonlinear, openWindow }) => {
    const id = await file(nonlinear.call, 'Dye the wool')
    for (let i = 0; i < 110; i++) await priority(nonlinear, [id], i % 2, 1 - (i % 2))
    const page = await openWindow({ path: '/history', mayComplain: true })
    await expect(lines(page)).toHaveCount(100)
    let isBroken = true
    await page.route('**/v1/call', (route) => (isBroken && inside(route).name === 'history' ? route.fulfill(refusal('The disk is asleep.')) : route.fallback()))
    await page.getByRole('button', { name: 'Show earlier activity' }).click()
    await expect(page.getByRole('alert')).toContainText('The disk is asleep.')
    await expect(lines(page)).toHaveCount(100)
    isBroken = false
    await page.mouse.move(5, 5)
    await page.getByRole('button', { name: 'Show earlier activity' }).click()
    await expect(line(page, 'You filed it')).toHaveCount(1)
    await expect(page.getByRole('alert')).toHaveCount(0)
  })

  test('a whole part without a single issue is asked for again too', async ({ nonlinear, openWindow }) => {
    // Nothing but what the owner is called. No line of it is about an issue.
    for (let made = 0; made < 1_000; made++) await nonlinear.call({ owner: { call_owner: { name: `Captain ${String(made)}` } } })
    const page = await openWindow({ path: '/history', mayComplain: true })
    const earlier = page.getByRole('button', { name: 'Show earlier activity' })
    for (let count = 100; count <= 800; count += 100) {
      await expect(lines(page)).toHaveCount(count)
      if (count < 800) await earlier.press('Enter')
    }
    let [isBroken, asked] = [true, 0]
    await page.route('**/v1/call', (route) => {
      if (inside(route).name !== 'history') return route.fallback()
      asked++
      return isBroken ? route.fulfill(refusal('The disk is asleep.')) : route.fallback()
    })
    await earlier.press('Enter')
    await expect(page.getByRole('alert')).toContainText('The disk is asleep.')
    isBroken = false
    const before = asked
    await earlier.press('Enter')
    // By this press, and not when the window tries again by itself a while later.
    await expect.poll(() => asked, { timeout: 400, intervals: [20] }).toBeGreaterThan(before)
    await expect(lines(page)).toHaveCount(900)
    await expect(page.getByRole('alert')).toHaveCount(0)
  })

  test.describe('and very long', () => {
    test.use({ issues: 100 })
    test('a whole part that can’t be read is asked for again with the button', async ({ nonlinear, openWindow }) => {
      const { rows } = await nonlinear.call({ window: { rows: { current: { team: null } } } })
      const now = new Map(rows.map(({ id, priority }) => [id, priority]))
      // Each issue has a line of its own for each of these calls.
      for (let made = 0; made < 1_000; made += now.size) {
        await nonlinear.call({ edit: [...now].map(([issue, from]) => {
          const to = from === 1 ? 2 : 1
          now.set(issue, to)
          return { what: { issue }, changes: [{ field: 'priority', from, to }] }
        }) })
      }
      const page = await openWindow({ path: '/history', mayComplain: true })
      const earlier = page.getByRole('button', { name: 'Show earlier activity' })
      for (let count = 100; count <= 800; count += 100) {
        await expect(lines(page)).toHaveCount(count)
        if (count < 800) await earlier.press('Enter')
      }
      let isBroken = true
      await page.route('**/v1/call', (route) => (isBroken && inside(route).name === 'history' ? route.fulfill(refusal('The disk is asleep.')) : route.fallback()))
      await earlier.press('Enter')
      await expect(page.getByRole('alert')).toContainText('The disk is asleep.')
      await expect(lines(page)).toHaveCount(800)
      isBroken = false
      await earlier.press('Enter')
      await expect(lines(page)).toHaveCount(900)
      await expect(page.getByRole('alert')).toHaveCount(0)
    })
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
  const ask = (page: Page) => page.getByRole('dialog', { name: 'Permanently remove these items?' })

  test('going back to a backup closes the question about emptying the trash and forgets the old list', async ({ nonlinear, openWindow }) => {
    await throwAway(nonlinear, await file(nonlinear.call, 'Dye the wool'))
    const folder = await nonlinear.copyData()
    await throwAway(nonlinear, await file(nonlinear.call, 'Card the fleece'))
    const page = await openWindow({ path: '/trash', mayComplain: true })
    await expect(lines(page)).toHaveCount(2)
    await page.getByRole('button', { name: 'Empty Trash' }).press('Enter')
    await ask(page).getByRole('button', { name: 'Select all' }).press('Enter')
    await nonlinear.stop()
    await expect(away(page)).toBeVisible()
    const list = await holdFirst(page, 'trash', { reaches: false })
    await nonlinear.startAgain({ folder })
    await expect.poll(list.asked, { timeout: 30_000 }).toBe(1)
    await expect(page.locator('.thrown[aria-busy=true]')).toBeVisible()
    await expect(lines(page)).toHaveCount(0)
    await expect(page.getByText('Trash is empty')).toHaveCount(0)
    list.go('answer')
    await isBack(page)
    await expect(lines(page)).toHaveCount(1)
    await expect(ask(page)).toHaveCount(0)
  })

  test('what is thrown away comes by itself, and is put back with one press, which can be undone', async ({ nonlinear, openWindow }) => {
    const [one, two] = [await file(nonlinear.call, 'Dye the wool'), await file(nonlinear.call, 'Card the fleece')]
    await nonlinear.call({ comment: { id: one, body: 'It takes a day.' } })
    const page = await openWindow({ path: '/trash' })
    await expect(heading(page, 'Trash')).toBeVisible()
    await expect(page.getByText('Trash is empty')).toBeVisible()
    await throwAway(nonlinear, one)
    await throwAway(nonlinear, two)
    await expect(lines(page)).toHaveCount(2)
    await expect(lines(page).filter({ hasText: `${one}, Dye the wool` })).toContainText('Issue with 1 comment')
    // Once the server has it, the line goes, and there would be nothing to press again.
    const first = await holdFirst(page, 'put_back', { reaches: false })
    const back = page.getByRole('button', { name: `Restore ${one}, Dye the wool` })
    await back.press('Enter')
    await back.press('Enter')
    await expect.poll(first.asked).toBe(1)
    first.go('answer')
    await expect(lines(page)).toHaveCount(1)
    expect((await there(nonlinear, one)).title).toBe('Dye the wool')
    expect(first.asked()).toBe(1)
    await page.locator('.toast').filter({ hasText: `Restored ${one}, Dye the wool.` }).getByRole('button', { name: 'Undo' }).click()
    await expect(lines(page)).toHaveCount(2)
    await expect.poll(() => trashed(nonlinear)).toHaveLength(2)

    await lines(page).first().getByRole('checkbox').press('Space')
    const search = page.getByRole('textbox', { name: 'Search Trash' })
    await search.fill('no matches')
    await expect(lines(page)).toHaveCount(0)
    await search.fill('THE')
    await page.getByRole('button', { name: /All kinds/ }).click()
    await page.getByRole('option', { name: 'Issue', exact: true }).click()
    await expect(lines(page)).toHaveCount(2)
    await expect(lines(page).getByRole('checkbox', { checked: true })).toHaveCount(0)
    for (const line of await lines(page).all()) await line.getByRole('checkbox').press('Space')
    await page.getByRole('button', { name: 'Restore 2 items' }).press('Enter')
    await expect(page.getByText('Trash is empty')).toBeVisible()
    await page.locator('.toast').filter({ hasText: 'Restored 2 items.' }).getByRole('button', { name: 'Undo' }).click()
    await expect(lines(page)).toHaveCount(2)
  })

  test('a no that comes when somebody is back in the trash is said there, and can be let go', async ({ nonlinear, openWindow }) => {
    const [one, two] = [await file(nonlinear.call, 'Dye the wool'), await file(nonlinear.call, 'Card the fleece')]
    await throwAway(nonlinear, one)
    await throwAway(nonlinear, two)
    const page = await openWindow({ path: '/trash', mayComplain: true })
    const first = await holdFirst(page, 'put_back', { reaches: false })
    await page.getByRole('button', { name: `Restore ${one}, Dye the wool` }).press('Enter')
    await expect.poll(first.asked).toBe(1)
    await page.getByRole('link', { name: 'Preferences' }).click()
    await expect(heading(page, 'General')).toBeVisible()
    await page.keyboard.press('Meta+[')
    await expect(heading(page, 'Trash')).toBeVisible()
    // As long as the list isn't there, the window says it.
    await expect(lines(page)).toHaveCount(2)
    first.go({ no: 'It is too late for that.' })
    const no = page.locator('.thrown-error').getByRole('alert')
    await expect(no).toContainText('It is too late for that.')
    await expect(no).toContainText(`${one}, Dye the wool`)
    await expect(page.locator('.toast, .not-saved-bar')).toHaveCount(0)
    // Two of them, and each is said.
    await page.route('**/v1/call', (route) => (inside(route).name === 'put_back' ? route.fulfill(refusal('Not that one either.')) : route.fallback()))
    await page.getByRole('button', { name: `Restore ${two}, Card the fleece` }).press('Enter')
    await expect(no).toHaveCount(2)
    await expect(no.filter({ hasText: 'It is too late for that.' })).toHaveCount(1)
    await expect(no.filter({ hasText: 'Not that one either.' })).toContainText(`${two}, Card the fleece`)
    // The window stays as long as it says something that nobody has let go.
    expect(await leaves(page)).toBe('needs_you')
    await page.locator('.thrown-error').getByRole('button', { name: `Discard change for ${one}, Dye the wool` }).press('Enter')
    await expect(no).toHaveCount(1)
    await page.locator('.thrown-error').getByRole('button', { name: `Discard change for ${two}, Card the fleece` }).press('Enter')
    await expect(no).toHaveCount(0)
    await expect(page.locator('main')).toBeFocused()
    expect(await leaves(page)).toBe('done')
  })

  test('a no that was read in the trash isn’t said again when somebody goes on', async ({ nonlinear, openWindow }) => {
    await throwAway(nonlinear, await file(nonlinear.call, 'Dye the wool'))
    const page = await openWindow({ path: '/trash', mayComplain: true })
    await page.route('**/v1/call', (route) => (inside(route).name === 'put_back' ? route.fulfill(refusal('It is too late for that.')) : route.fallback()))
    const no = page.locator('.thrown-error')
    await page.getByRole('button', { name: /^Restore/ }).press('Enter')
    await expect(no).toContainText('It is too late for that.')
    // How long it stood there goes by the page's own clock. The test moves that on, or stops it.
    await page.evaluate(() => {
      const real = performance.now.bind(performance)
      let [ahead, stands] = [0, undefined as number | undefined]
      performance.now = () => stands ?? real() + ahead
      Object.assign(window, { goesOn: (ms: number) => { ahead += ms }, stops: () => { stands = performance.now() }, goes: () => { stands = undefined } })
    })
    const clock = (what: 'goesOn' | 'stops' | 'goes', ms = 0) => page.evaluate(([name, by]) => { (window as unknown as Record<string, (ms: number) => void>)[name]?.(by) }, [what, ms] as const)
    // Long enough to read it.
    await clock('goesOn', 2_000)
    await page.getByRole('link', { name: 'Preferences' }).click()
    await expect(heading(page, 'General')).toBeVisible()
    await aMoment(page)
    await expect(page.locator('.toast, .not-saved-bar')).toHaveCount(0)
    // Whoever goes on at once may not have seen it. Then the window says it.
    await page.goBack()
    await expect(lines(page)).toHaveCount(1)
    await aMoment(page)
    await clock('stops')
    await page.getByRole('button', { name: /^Restore/ }).press('Enter')
    await expect(no).toBeVisible()
    // The time goes on by less than it takes.
    await clock('goes')
    await clock('stops')
    await aimAnew(page)
    await page.getByRole('link', { name: 'Preferences' }).click()
    await expect(page.locator('.toast')).toContainText('It is too late for that.')
    await clock('goes')
  })

  test('one press on its entry leads there, the settings lead back to it, and by keyboard it is the one before Preferences', async ({ openWindow }) => {
    const page = await openWindow({ path: '/history' })
    const side = page.getByRole('navigation', { name: 'Main' })
    const [entry, preferences] = [side.getByRole('link', { name: 'Trash', exact: true }), side.getByRole('link', { name: 'Preferences', exact: true })]
    await expect(heading(page, 'History')).toBeVisible()
    await expect(entry).not.toHaveAttribute('aria-current')
    await entry.click()
    await expect(heading(page, 'Trash')).toBeVisible()
    await expect(entry).toHaveAttribute('aria-current', 'page')
    await expect(side.locator('[aria-current]')).toHaveCount(1)
    await preferences.click()
    await expect(heading(page, 'General')).toBeVisible()
    await expect(side).toHaveCount(0)
    await page.getByRole('button', { name: 'Back to app' }).click()
    await expect(heading(page, 'Trash')).toBeVisible()
    await expect(entry).toHaveAttribute('aria-current', 'page')
    await expect(side.getByRole('link').last()).toHaveText('Preferences')
    await entry.focus()
    await page.keyboard.press('Tab')
    await expect(preferences).toBeFocused()
    await page.keyboard.press('Shift+Tab')
    await expect(entry).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(heading(page, 'Trash')).toBeVisible()
  })

  test('before emptying, an unreadable backup folder leaves the last day unknown', async ({ nonlinear, openWindow }, testInfo) => {
    await throwAway(nonlinear, await file(nonlinear.call, 'Dye the wool'))
    const folder = testInfo.outputPath('copies')
    mkdirSync(folder, { recursive: true })
    await nonlinear.call({ owner: { set_second_backup_folder: { folder, from: null } } })
    const name = readdirSync(folder).find((one) => one.startsWith('nonlinear-backup-'))
    if (!name) throw new Error('The second backup folder is missing.')
    const second = `${folder}/${name}`
    chmodSync(second, 0o000)
    try {
      const page = await openWindow({ path: '/trash' })
      await page.getByRole('button', { name: 'Empty Trash' }).click()
      await expect(ask(page)).toContainText('Nonlinear couldn’t read a backup folder. It may still contain copies.')
      await expect(ask(page)).not.toContainText(/No backup has them|The last one keeps them until/)
    } finally {
      chmodSync(second, 0o700)
    }
  })

  test('a second press after the yes, while the list is still the old one, does nothing', async ({ nonlinear, openWindow }) => {
    const id = await file(nonlinear.call, 'Dye the wool')
    await throwAway(nonlinear, id)
    const page = await openWindow({ path: '/trash', mayComplain: true })
    const list = await slowFrom(page, 'trash')
    const back = await holdFirst(page, 'put_back')
    await page.getByRole('button', { name: /^Restore/ }).focus()
    list.begin()
    await page.keyboard.press('Enter')
    await expect.poll(back.asked).toBe(1)
    back.go('answer')
    await expect(page.locator('.toast')).toContainText(`Restored ${id}, Dye the wool.`)
    await page.keyboard.press('Enter')
    await aMoment(page)
    expect(back.asked()).toBe(1)
    list.letGo()
    await expect(lines(page)).toHaveCount(0)
    await expect(page.locator('.thrown-error')).toHaveCount(0)
    // The same issue once more is another thing in the trash.
    await throwAway(nonlinear, id)
    await page.getByRole('button', { name: /^Restore/ }).press('Enter')
    await expect(lines(page)).toHaveCount(0)
  })

  test('after everything was removed by keyboard the page has the focus', async ({ nonlinear, openWindow }) => {
    await throwAway(nonlinear, await file(nonlinear.call, 'Dye the wool'))
    const page = await openWindow({ path: '/trash' })
    await page.getByRole('button', { name: 'Empty Trash' }).press('Enter')
    await ask(page).getByRole('button', { name: 'Select all' }).press('Enter')
    await ask(page).getByRole('textbox').focus()
    await page.keyboard.type('remove')
    await ask(page).getByRole('button', { name: 'Remove 1 thing for good' }).press('Enter')
    await expect(page.getByText('Trash is empty')).toBeVisible()
    await expect(page.locator('main')).toBeFocused()
  })

  test('only what was ticked goes for good, once, after the word was typed', async ({ nonlinear, openWindow }) => {
    const [one, two] = [await file(nonlinear.call, 'Dye the wool'), await file(nonlinear.call, 'Card the fleece')]
    await throwAway(nonlinear, one)
    await throwAway(nonlinear, two)
    const [page, other] = [await openWindow({ path: '/trash' }), await openWindow({ path: '/trash' })]
    await expect(lines(other)).toHaveCount(2)
    await page.getByRole('button', { name: 'Empty Trash' }).click()
    await expect(ask(page).getByRole('checkbox', { checked: true })).toHaveCount(0)
    await expect(ask(page).getByRole('button', { name: 'Nothing selected' })).toBeDisabled()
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

  const draft = (nonlinear: Nonlinear, id: string, name: string) =>
    nonlinear.call({ window: { set_draft: { key: `draft.${id}.${name}`, there: null, value: { from: '', text: 'A few words' } } } })
  const aboutDrafts = (page: Page) => page.getByRole('alertdialog', { name: 'Permanently remove these items?' })

  async function askAboutOne(page: Page) {
    await page.getByRole('button', { name: 'Empty Trash' }).press('Enter')
    await ask(page).getByRole('checkbox').press('Space')
    await ask(page).getByRole('textbox').fill('remove')
    await ask(page).getByRole('button', { name: 'Remove 1 thing for good' }).press('Enter')
    await expect(aboutDrafts(page)).toBeVisible()
  }

  test('going back to a backup closes the question and leaves no earlier yes to send', async ({ nonlinear, openWindow }) => {
    const id = await file(nonlinear.call, 'Dye the wool')
    await throwAway(nonlinear, id)
    await draft(nonlinear, id, 'comment')
    // The very same thing, thrown away at the very same time, and the first draft alone.
    const before = await nonlinear.copyData()
    await file(nonlinear.call, 'Card the fleece')
    const page = await openWindow({ path: '/trash', mayComplain: true })
    await askAboutOne(page)
    await draft(nonlinear, id, 'title')
    await aMoment(page)
    await aboutDrafts(page).getByRole('button', { name: 'Remove these too' }).press('Enter')
    await expect(aboutDrafts(page)).toContainText('The drafts have changed since then.')
    // Try the next key at the very moment the question goes, even on a slow computer.
    await aboutDrafts(page).evaluate((box) => {
      new MutationObserver((_, watch) => {
        if (box.isConnected) return
        watch.disconnect()
        const key = new KeyboardEvent('keydown', { key: 'x', bubbles: true, cancelable: true })
        document.body.dataset['keyHeld'] = String(!document.body.dispatchEvent(key))
      }).observe(document.body, { childList: true, subtree: true })
    })
    const sent: Call[] = []
    page.on('request', (request) => {
      if (request.postData()?.includes('"empty_trash"')) sent.push(request.postDataJSON() as Call)
    })
    await nonlinear.stop()
    await nonlinear.startAgain({ folder: before })
    await expect(aboutDrafts(page)).toHaveCount(0, { timeout: 30_000 })
    await expect(page.locator('body')).toHaveAttribute('data-key-held', 'true')
    await expect(page.getByRole('status', { name: 'Nonlinear isn’t responding' })).toHaveCount(0, { timeout: 30_000 })
    await expect(ask(page)).toHaveCount(0)
    await expect(page.locator('.not-saved-bar')).toHaveCount(0)
    await aMoment(page)
    await askAboutOne(page)
    await expect(aboutDrafts(page)).toContainText(`write a comment on ${id}.`)
    await expect(aboutDrafts(page)).not.toContainText('change the title')
    expect(sent.map(({ op }) => op)).toEqual([{ owner: { empty_trash: [{ kind: 'issue', id, event: expect.any(Number), shared_projects: [] }] } }])
    expect(await nonlinear.call({ window: 'drafts' })).toHaveLength(1)
  })

  test('the dialog takes focus when the list of drafts is replaced or goes away', async ({ nonlinear, openWindow }) => {
    const id = await file(nonlinear.call, 'Dye the wool')
    await throwAway(nonlinear, id)
    for (const name of ['comment', 'description', 'touches', 'area', 'prove', 'check', 'new line', 'new line 2', 'new line 3']) {
      await draft(nonlinear, id, name)
    }
    const page = await openWindow({ path: '/trash', size: 'least', mayComplain: true })
    await askAboutOne(page)
    const box = aboutDrafts(page)
    const scroll = box.getByRole('group', { name: 'Drafts that would also be removed' })
    await draft(nonlinear, id, 'title')
    const second = await holdFirst(page, 'empty_trash')
    await aMoment(page)
    await box.getByRole('button', { name: 'Remove these too' }).press('Enter')
    await expect.poll(second.asked).toBe(1)
    await scroll.focus()
    await expect(scroll).toBeFocused()
    second.go('answer')
    await expect(scroll.getByRole('alert')).toContainText(`change the title of ${id}.`)
    await expect(box).toBeFocused()
    await scroll.focus()
    await expect(scroll).toBeFocused()
    await nonlinear.call({ owner: { put_back: [{ kind: 'issue', id }] } })
    await expect(ask(page)).toBeFocused()
    await aMoment(page)
    await page.keyboard.press('Escape')
    await expect(ask(page)).toHaveCount(0)
  })

  test('putting the last thing back while Remove them too has focus leaves the keys in the dialog', async ({ nonlinear, openWindow }) => {
    const id = await file(nonlinear.call, 'Dye the wool')
    await throwAway(nonlinear, id)
    await draft(nonlinear, id, 'comment')
    const page = await openWindow({ path: '/trash', mayComplain: true })
    await askAboutOne(page)
    await expect(aboutDrafts(page).getByRole('button', { name: 'Remove these too' })).toBeFocused()
    await nonlinear.call({ owner: { put_back: [{ kind: 'issue', id }] } })
    await expect(ask(page).getByRole('button', { name: 'Nothing selected' })).toBeDisabled()
    await expect(ask(page)).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(ask(page)).toHaveCount(0)
  })

  test('a yes by pointer keeps the keys in the dialog while it removes', async ({ nonlinear, openWindow }) => {
    const id = await file(nonlinear.call, 'Dye the wool')
    await throwAway(nonlinear, id)
    await draft(nonlinear, id, 'comment')
    const page = await openWindow({ path: '/trash', mayComplain: true })
    // Once the pointer has moved, a press on new words doesn't rest.
    await page.mouse.move(5, 5)
    await askAboutOne(page)
    const box = aboutDrafts(page)
    const answer = await holdFirst(page, 'empty_trash', { reaches: false })
    const keep = box.getByRole('button', { name: 'Keep everything' })
    await aMoment(page)
    await keep.focus()
    await expect(keep).toBeFocused()
    await box.getByRole('button', { name: 'Remove these too' }).click()
    await expect(keep).toBeDisabled()
    await expect(box.locator('.button-danger')).toBeFocused()
    await box.getByRole('button', { name: 'Deselect all' }).hover()
    await expect(page.getByRole('tooltip')).toContainText('Not while these are being removed')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('tooltip')).toHaveCount(0)
    await expect(box).toBeVisible()
    answer.go({ no: 'Try again.' })
    await expect(box).toContainText('Try again.')
    await page.keyboard.press('Escape')
    await expect(box).toHaveCount(0)
  })

  test('a yes about drafts is only for the words shown, even when the answer is slow', async ({ nonlinear, openWindow }) => {
    const id = await file(nonlinear.call, 'Dye the wool')
    await throwAway(nonlinear, id)
    await draft(nonlinear, id, 'comment')
    const page = await openWindow({ path: '/trash', mayComplain: true })
    await askAboutOne(page)
    const box = aboutDrafts(page)
    const yes = box.getByRole('button', { name: 'Remove these too' })
    await expect(box.getByRole('alert')).toContainText(`You had begun to write a comment on ${id}.`)
    await expect(yes).toBeFocused()
    await draft(nonlinear, id, 'title')
    await aMoment(page)
    await yes.press('Enter')
    await expect(box).toContainText('The drafts have changed since then.')
    await expect(box).toContainText(`You had begun to change the title of ${id}.`)
    await expect(yes).toBeFocused()
    expect(await nonlinear.call({ window: 'drafts' })).toHaveLength(2)
    const answers = await hold(page, 'empty_trash')
    await aMoment(page)
    await yes.press('Enter')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Escape')
    await expect.poll(answers.asked).toBe(1)
    await expect(box).toBeVisible()
    answers.letGo()
    await expect(page.getByText('Trash is empty')).toBeVisible()
    await expect(page.locator('main')).toBeFocused()
    expect(await nonlinear.call({ window: 'drafts' })).toEqual([])
    expect(answers.asked()).toBe(1)
  })

  test('keeping drafts and changing what was ticked never gives an old yes to the rest', async ({ nonlinear, openWindow }) => {
    const one = await file(nonlinear.call, 'Dye the wool')
    const two = await file(nonlinear.call, 'Card the fleece')
    for (const id of [one, two]) {
      await throwAway(nonlinear, id)
      await draft(nonlinear, id, 'comment')
    }
    const page = await openWindow({ path: '/trash', mayComplain: true })
    const open = page.getByRole('button', { name: 'Empty Trash' })
    const box = aboutDrafts(page)
    for (const keep of [true, false]) {
      await open.press('Enter')
      await ask(page).getByRole('button', { name: 'Select all' }).press('Enter')
      await ask(page).getByRole('textbox').fill('remove')
      await ask(page).getByRole('button', { name: 'Remove 2 things for good' }).press('Enter')
      await expect(box).toContainText(`write a comment on ${one}.`)
      await expect(box).toContainText(`write a comment on ${two}.`)
      if (keep) {
        await aMoment(page)
        await box.getByRole('button', { name: 'Keep everything' }).press('Enter')
        await expect(open).toBeFocused()
        expect(await trashed(nonlinear)).toHaveLength(2)
        expect(await nonlinear.call({ window: 'drafts' })).toHaveLength(2)
      }
    }
    await nonlinear.call({ owner: { put_back: [{ kind: 'issue', id: two }] } })
    await expect(ask(page).getByRole('checkbox', { checked: true })).toHaveCount(1)
    await aMoment(page)
    await ask(page).getByRole('button', { name: 'Remove 1 thing for good' }).press('Enter')
    await expect(box).toContainText(`write a comment on ${one}.`)
    await expect(box).not.toContainText('The drafts have changed')
    await expect(box).not.toContainText(two)
    await page.close()
    expect(await trashed(nonlinear)).toEqual([`issue ${one}`])
    expect(await nonlinear.call({ window: 'drafts' })).toHaveLength(2)
  })

  test('a lost answer to removing all the drafts repeats only the same request', async ({ nonlinear, openWindow }) => {
    for (const title of ['Dye the wool', 'Card the fleece']) {
      const id = await file(nonlinear.call, title)
      await throwAway(nonlinear, id)
      await draft(nonlinear, id, 'comment')
    }
    // The call that is cut off gets a line from WebKit.
    const page = await openWindow({ path: '/trash', mayComplain: true, causes: [/^info: Web Inspector blocked \S+\/v1\/call from loading$/] })
    await page.getByRole('button', { name: 'Empty Trash' }).press('Enter')
    await ask(page).getByRole('button', { name: 'Select all' }).press('Enter')
    await ask(page).getByRole('textbox').fill('remove')
    await ask(page).getByRole('button', { name: 'Remove 2 things for good' }).press('Enter')
    const box = aboutDrafts(page)
    await expect(box).toContainText('Remove them for good too?')
    const sent: Call[] = []
    page.on('request', (request) => {
      if (request.postData()?.includes('"empty_trash"')) sent.push(request.postDataJSON() as Call)
    })
    const first = await holdFirst(page, 'empty_trash')
    await aMoment(page)
    await box.getByRole('button', { name: 'Remove these too' }).press('Enter')
    await expect.poll(() => trashed(nonlinear)).toEqual([])
    first.go('cut')
    await expect(page.locator('.toast')).toContainText('2 things were removed for good.')
    expect(sent.length).toBeGreaterThan(1)
    for (const call of sent) expect(call).toEqual(sent[0])
    expect(await nonlinear.call({ window: 'drafts' })).toEqual([])
  })

  test('what goes only together with something else is named, and the no goes with the next tick', async ({ nonlinear, openWindow }) => {
    const id = await file(nonlinear.call, 'Dye the wool')
    const comment = await nonlinear.call({ comment: { id, body: 'It takes a day.' } })
    await nonlinear.call({ owner: { trash: [{ kind: 'comment', id: String(comment) }] } })
    await throwAway(nonlinear, id)
    const page = await openWindow({ path: '/trash', mayComplain: true })
    const both = page.getByRole('button', { name: /^Restore both,/ })
    await both.click()
    await expect(page.getByText('Trash is empty')).toBeVisible()
    await page.locator('.toast').filter({ hasText: 'Restored 2 items.' }).getByRole('button', { name: 'Undo' }).click()
    await expect(both).toBeVisible()
    await page.getByRole('button', { name: 'Empty Trash' }).click()
    const along = ask(page).getByRole('status')
    await expect(along).toHaveText('')
    await ask(page).getByRole('checkbox', { name: new RegExp(`^${id}`) }).press('Space')
    // The question says it before anybody says yes.
    await expect(along).toContainText(`“It takes a day.” is on ${id} and goes only together with it.`)
    await ask(page).getByRole('textbox').fill('remove')
    await ask(page).getByRole('button', { name: 'Remove 1 thing for good' }).click()
    const no = ask(page).getByRole('alert')
    await expect(no).toContainText(`You didn’t select everything that would be removed: comment number ${String(comment)} on ${id}.`)
    expect(await trashed(nonlinear)).toHaveLength(2)
    await ask(page).getByRole('checkbox', { name: /It takes a day/ }).press('Space')
    await expect(no).toHaveCount(0)
    await expect(along).toHaveText('')
    // The pointer still lies where it pressed, and another press there would be held back.
    await page.mouse.move(5, 5)
    await ask(page).getByRole('button', { name: 'Remove 2 things for good' }).click()
    await expect(ask(page)).toHaveCount(0)
    await expect.poll(() => trashed(nonlinear)).toEqual([])
    await expect(page.getByText('Trash is empty')).toBeVisible()
  })

  test('a removal that may have been done isn’t asked for anew because something else was ticked', async ({ nonlinear, openWindow }) => {
    const [one, two] = [await file(nonlinear.call, 'Dye the wool'), await file(nonlinear.call, 'Card the fleece')]
    await throwAway(nonlinear, one)
    await throwAway(nonlinear, two)
    const page = await openWindow({ path: '/trash', mayComplain: true })
    const asked = await doneButFails(page, 'empty_trash')
    await page.getByRole('button', { name: 'Empty Trash' }).click()
    await ask(page).getByRole('checkbox', { name: new RegExp(`^${one}`) }).press('Space')
    await ask(page).getByRole('textbox').fill('remove')
    await ask(page).getByRole('button', { name: 'Remove 1 thing for good' }).press('Enter')
    const no = ask(page).getByRole('alert')
    await expect(no).toContainText('Nonlinear encountered an error but is still running. Check whether the request went through before trying again.')
    // It was done: the thing is gone from the list.
    await expect(ask(page).getByRole('checkbox')).toHaveCount(1)
    // The button with the focus went off with it, so the keys rest.
    await aMoment(page)
    await ask(page).getByRole('checkbox', { name: new RegExp(`^${two}`) }).press('Space')
    await ask(page).getByRole('button', { name: 'Remove 1 thing for good' }).press('Enter')
    await expect(no).toContainText('The earlier change may already be saved. Check first, then press again to send the new one.')
    expect(asked).toHaveLength(1)
    expect(await trashed(nonlinear)).toEqual([`issue ${two}`])
    await ask(page).getByRole('button', { name: 'Remove 1 thing for good' }).press('Enter')
    await expect(ask(page)).toHaveCount(0)
    expect(asked).toHaveLength(2)
    await expect.poll(() => trashed(nonlinear)).toEqual([])
  })

  test('why files may stay longer is said, in the server’s words', async ({ nonlinear, openWindow }) => {
    const page = await openWindow({ path: '/preferences' })
    await expect(heading(page, 'General')).toBeVisible()
    const long = `${'w'.repeat(180)}.txt`
    await page.route('**/v1/call', async (route) => {
      if (inside(route).name !== 'trash') return route.fallback()
      const response = await route.fetch()
      const said = (await response.json()) as { ok: object }
      const files_may_stay_longer = [`there is something in the backup folder that Nonlinear didn't put there: ${long}. Take it out, and they go.`]
      await route.fulfill({ response, json: { ...said, ok: { ...said.ok, files_may_stay_longer } } })
    })
    await throwAway(nonlinear, await file(nonlinear.call, 'Dye the wool'))
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('nonlinear:go', { cancelable: true, detail: '/trash' })))
    await expect(page.locator('.thrown-unfinished')).toContainText('Files may stay longer: there is something in the backup folder')
    await expectNothingCutOff(page)
    await page.unrouteAll({ behavior: 'wait' })
  })

  test('the page has its name while it loads and when it can’t be read, and a no is never said nowhere', async ({ nonlinear, openWindow }) => {
    await throwAway(nonlinear, await file(nonlinear.call, 'Dye the wool'))
    const page = await openWindow({ path: '/trash', mayComplain: true })
    const back = await holdFirst(page, 'put_back', { reaches: false })
    await page.getByRole('button', { name: /^Restore/ }).press('Enter')
    await expect.poll(back.asked).toBe(1)
    await page.getByRole('link', { name: 'Preferences' }).click()
    await expect(heading(page, 'General')).toBeVisible()
    // What nobody looks at is forgotten once something else happens. So the page loads anew.
    const list = await slowFrom(page, 'trash')
    list.begin()
    await throwAway(nonlinear, await file(nonlinear.call, 'Card the fleece'))
    await aMoment(page)
    await page.goBack()
    await expect(heading(page, 'Trash')).toBeVisible()
    back.go({ no: 'It is too late for that.' })
    // The page has no place for it yet, so the window says it. And it is said once.
    await expect(page.locator('.toast')).toContainText('It is too late for that.')
    await expect(lines(page)).toHaveCount(0)
    list.letGo()
    await expect(lines(page)).toHaveCount(2)
    await expect(page.getByText('It is too late for that.')).toHaveCount(1)
  })

  test('the trash that can’t be read is said, with the page’s name, and beside what was read before', async ({ nonlinear, openWindow }) => {
    await throwAway(nonlinear, await file(nonlinear.call, 'Dye the wool'))
    const page = await openWindow({ path: '/trash', mayComplain: true })
    await expect(lines(page)).toHaveCount(1)
    let status = 500
    await page.route('**/v1/call', (route) => (status !== 200 && inside(route).name === 'trash' ? route.fulfill({ ...refusal('The disk is asleep.'), status }) : route.fallback()))
    await throwAway(nonlinear, await file(nonlinear.call, 'Card the fleece'))
    await expect(page.getByRole('alert')).toContainText('The disk is asleep.')
    await expect(lines(page)).toHaveCount(1)
    status = 400
    await throwAway(nonlinear, await file(nonlinear.call, 'Spin the yarn'))
    await expect(page.getByRole('heading', { name: 'Can’t show Trash' })).toBeVisible()
    await expect(heading(page, 'Trash')).toBeVisible()
    status = 200
    await throwAway(nonlinear, await file(nonlinear.call, 'Wind the skein'))
    await expect(lines(page)).toHaveCount(4)
    await expect(page.getByRole('alert')).toHaveCount(0)
  })

  test('something that went there again since it was shown is not removed by an old yes', async ({ nonlinear, openWindow }) => {
    const id = await file(nonlinear.call, 'Dye the wool')
    await throwAway(nonlinear, id)
    const page = await openWindow({ path: '/trash', mayComplain: true })
    await page.getByRole('button', { name: 'Empty Trash' }).click()
    await ask(page).getByRole('checkbox', { name: new RegExp(`^${id}`) }).press('Space')
    await ask(page).getByRole('textbox').fill('remove')
    await nonlinear.call({ owner: { put_back: [{ kind: 'issue', id }] } })
    await expect(ask(page).getByRole('checkbox')).toHaveCount(0)
    // With nothing there, nothing is ticked either.
    await expect(ask(page).getByRole('button', { name: 'Select all' })).toBeVisible()
    await nonlinear.call({ comment: { id, body: 'Not this one!' } })
    await throwAway(nonlinear, id)
    // It is another thing now, and nobody has ticked it.
    await expect(ask(page).getByRole('checkbox')).toHaveCount(1)
    await expect(ask(page).getByRole('checkbox', { checked: true })).toHaveCount(0)
    await expect(ask(page).getByRole('button', { name: 'Nothing selected' })).toBeDisabled()
    expect(await trashed(nonlinear)).toEqual([`issue ${id}`])
  })

  test('what the server refuses is said, in the page or once it was left at the edge', async ({ nonlinear, openWindow }) => {
    const id = await file(nonlinear.call, 'Dye the wool')
    await throwAway(nonlinear, id)
    const page = await openWindow({ path: '/trash', mayComplain: true })
    const back = page.getByRole('button', { name: /^Restore/ })
    await expectRefusalIsSaid(page, () => back.click())
    await expect(page.locator('.thrown-error')).toContainText(`Couldn’t restore ${id}, Dye the wool.`)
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
      await expect(heading(page, 'General')).toBeVisible()
      await page.keyboard.press('Meta+[')
      await expect(heading(page, 'Trash')).toBeVisible()
      await expect.poll(() => box.evaluate((one) => one.scrollTop)).toBe(400)
    })
    for (const { name: called, ...look } of looks) {
      test(`it is well made: ${called}`, async ({ nonlinear, openWindow }, testInfo) => {
        const comment = await nonlinear.call({ comment: { id: 'TST-1', body: 'It takes a day.' } })
        await nonlinear.call({ owner: { trash: [{ kind: 'comment', id: String(comment) }] } })
        for (const id of ['TST-1', 'TST-2', 'TST-3', 'TST-4', 'TST-5', 'TST-6']) await throwAway(nonlinear, id).catch(() => undefined)
        const page = await openWindow({ path: '/trash', mayComplain: true, ...look })
        await expect(lines(page).first()).toBeVisible()
        await expectWellMade(page)
        await picture(page, testInfo.outputPath('trash.png'))
        await page.getByRole('button', { name: 'Empty Trash' }).click()
        await expect(ask(page)).toBeVisible()
        // What lies under the question can't be pressed, so only the question is measured.
        await expectNoBarriers(page)
        await expectNothingCutOff(page)
        await expectBigEnough(page, '[role=dialog]')
        await picture(page, testInfo.outputPath('trash-empty.png'))
        await ask(page).getByRole('checkbox', { name: /^TST-1,/ }).press('Space')
        await expect(ask(page).getByRole('status', { name: 'Items that go together' })).toContainText('goes only together with it.')
        await expectNoBarriers(page)
        await expectNothingCutOff(page)
        await picture(page, testInfo.outputPath('trash-along.png'))
        await page.keyboard.press('Escape')
        await expect(ask(page)).toHaveCount(0)
        await page.route('**/v1/call', (route) => (inside(route).name === 'put_back' ? route.fulfill(refusal('Its team is in Trash. Restore the team first.')) : route.fallback()))
        for (const id of ['TST-1', 'TST-2']) await page.getByRole('button', { name: new RegExp(`^Restore ${id},`) }).press('Enter')
        await expect(page.locator('.thrown-error')).toHaveCount(2)
        await expectWellMade(page)
        await picture(page, testInfo.outputPath('trash-refused.png'))
      })
    }
  })
})

test.describe('the first start', () => {
  const field = (page: Page, name: string) => page.getByRole('textbox', { name })
  const [you, team, begins, agent] = ['What should your agents call you?', 'Team name', 'Issue ID prefix', 'Agent name']
  const go = (page: Page) => page.getByRole('button', { name: 'Continue' })
  const path = (page: Page) => new URL(page.url()).pathname
  /** As on a Mac on which nobody has used it: there is no team. */
  const fresh = (nonlinear: Nonlinear) => nonlinear.call({ owner: { trash: [{ kind: 'team', id: 'TST' }] } })
  const teams = async (nonlinear: Nonlinear) => (await basics(nonlinear)).teams.map(({ prefix, name }) => `${prefix} ${name}`)
  const at = (nonlinear: Nonlinear, step: string) => nonlinear.call({ window: { set_pref: { key: 'welcome.step', value: step } } })

  test('without a team the window begins with it, and all five steps do what they say', async ({ nonlinear, openWindow }) => {
    await fresh(nonlinear)
    nonlinear.program('claude', noPlan)
    nonlinear.program('agy', 'if [ "$1" = --version ]; then echo 1.6.2; else exit 1; fi')
    nonlinear.program('kimi', 'echo 1.0.0')
    const page = await openWindow()
    await page.setViewportSize({ width: 960, height: 640 })
    const copies = join(nonlinear.home, 'copies')
    await macSays(page, 'pick_folder', () => copies)
    await expect(heading(page, 'Welcome to Nonlinear')).toBeVisible()
    expect(path(page)).toBe('/welcome')
    await expect(page.getByRole('navigation', { name: 'Main' })).toHaveCount(0)
    await expect(field(page, you)).toBeFocused()
    await page.keyboard.type('Skipper')
    await page.keyboard.press('Enter')
    // Whoever types on at once, without looking, loses no letter.
    await expect(heading(page, 'Your first team')).toBeVisible()
    await page.keyboard.type('Recipe book')
    await owner(nonlinear).toBe('Skipper')
    await expect(field(page, begins)).toHaveValue('REC')
    await page.keyboard.press('Enter')
    await expect(heading(page, 'Second backup folder')).toBeVisible()
    expect(await teams(nonlinear)).toEqual(['REC Recipe book'])
    // The Mac's window for a folder comes first, and only then is it used.
    await expect(page.getByRole('radio', { name: /iCloud/ })).toBeDisabled()
    await expect(page.getByRole('radio', { name: /^Another folder/ })).toBeChecked()
    mkdirSync(copies, { recursive: true })
    await page.getByRole('button', { name: 'Choose a folder…', exact: true }).click()
    await expect(page.locator('.choices')).toContainText(copies)
    await expect(page.getByText(/Both backup folders are on the same disk/)).toBeVisible()
    await page.mouse.move(5, 5)
    await page.getByRole('button', { name: 'Use this folder' }).click()
    await expect(heading(page, 'Your AI accounts')).toBeVisible()
    expect(readdirSync(copies).some((name) => name.startsWith('nonlinear-backup-'))).toBe(true)
    const signIn = page.getByRole('button', { name: 'Sign in… Claude' })
    await expect(signIn).toBeVisible()
    await expect(page.getByRole('button', { name: 'Sign in… Antigravity' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Add Kimi…' })).toBeVisible()
    for (const selector of ['.start-scroll', '.start-accounts']) {
      expect(await page.locator(selector).evaluate((node) => node.scrollHeight <= node.clientHeight)).toBe(true)
    }
    await expect(go(page)).toHaveCount(0)
    await signIn.press('Enter')
    await expect(page.getByText(/sign-in is open in Terminal/)).toBeVisible()
    nonlinear.program('claude', plan)
    await page.evaluate(() => window.dispatchEvent(new Event('focus')))
    await expect(page.getByText('Signed in with a plan')).toBeVisible()
    await expect(go(page)).toBeEnabled()
    await aMoment(page)
    await page.getByRole('button', { name: 'Add Kimi…' }).press('Enter')
    await expect(page.getByRole('dialog')).toContainText('Add Kimi')
    await field(page, 'Account name').fill('Second')
    await page.getByRole('button', { name: 'Add and sign in…' }).press('Enter')
    await expect(page.getByRole('heading', { name: 'Second', exact: true })).toBeVisible()
    await aMoment(page)
    await go(page).press('Enter')
    await expect(heading(page, 'Your first agent')).toBeVisible()
    const picker = page.locator('.start-program .picker-button')
    await expect(picker).toHaveText('Claude')
    await picker.press('Enter')
    await page.getByRole('option', { name: 'Second' }).click()
    await page.getByRole('radiogroup', { name: 'Pick a face' }).getByRole('radio').nth(1).press('Space')
    await field(page, agent).fill('agent-c')
    await page.getByRole('button', { name: 'Add agent-c' }).click()
    await expect.poll(() => path(page)).not.toBe('/welcome')
    await pref(nonlinear, 'welcome.step').toBe('over')
    const now = await basics(nonlinear)
    expect(now.crew.find(({ name }) => name === 'agent-c')).toMatchObject({ portrait: 'sheep-brown', family: 'Kimi', account: 'Second' })
    // Nothing of what was typed is left as a draft.
    await expect.poll(() => nonlinear.call({ window: 'drafts' })).toEqual([])
    // The same window knows the new team: its first issue belongs to it.
    await page.keyboard.press('c')
    const first = page.getByRole('dialog', { name: 'New issue' })
    await expect(first.getByRole('button', { name: /Team$/ })).toContainText('Recipe book')
    await page.keyboard.press('Escape')
    await expect(first).toHaveCount(0)
    // It never comes back by itself.
    const next = await openWindow()
    await expect(next.getByRole('navigation', { name: 'Main' })).toBeVisible()
    expect(path(next)).not.toBe('/welcome')
  })

  test('when iCloud Drive is on, the first start offers it and uses its folder only after a yes', async ({ nonlinear, openWindow }) => {
    await fresh(nonlinear)
    await at(nonlinear, 'backup')
    const cloud = join(nonlinear.home, 'Library/Mobile Documents/com~apple~CloudDocs')
    mkdirSync(cloud, { recursive: true })
    const page = await openWindow()
    await expect(page.getByRole('radio', { name: /^iCloud Drive/ })).toBeChecked()
    expect((await nonlinear.call({ window: 'backups' })).second).toBeNull()
    await page.getByRole('button', { name: 'Use iCloud Drive' }).press('Enter')
    await expect(heading(page, 'Your AI accounts')).toBeVisible()
    expect((await nonlinear.call({ window: 'backups' })).second?.folder).toBe(cloud)
  })

  test('going on while the Mac still looks for accounts is no fault', async ({ nonlinear, openWindow }) => {
    await fresh(nonlinear)
    await nonlinear.call({ owner: { call_owner: { name: 'Sam' } } })
    const page = await openWindow()
    // The answer about the accounts never comes, as on a Mac that has a lot to do.
    const asksForAccounts = (request: Request) => request.postData()?.includes('"window":"accounts"') === true
    await page.route('**/v1/call', (route, request) => (asksForAccounts(request) ? undefined : route.fallback()))
    await expect(field(page, you)).toHaveValue('Sam')
    await go(page).click()
    const asked = page.waitForRequest(asksForAccounts)
    for (const title of ['Your first team', 'Second backup folder']) {
      await expect(heading(page, title)).toBeVisible()
      await page.getByRole('button', { name: 'Do this later' }).press('Enter')
    }
    await expect(heading(page, 'Your AI accounts')).toBeVisible()
    await asked
    await expect(page.getByText('Looking for the programs…')).toBeVisible()
    await expect(go(page)).toHaveCount(0)
    await page.getByRole('button', { name: 'Do this later' }).press('Enter')
    await expect(heading(page, 'Your first agent')).toBeVisible()
    const ended = page.waitForEvent('requestfailed', asksForAccounts)
    await page.getByRole('button', { name: 'Do this later' }).press('Enter')
    // It doesn't keep one of the few connections that a window has.
    await ended
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible()
  })

  test('closing the window in the middle loses nothing: the next one goes on at that step', async ({ nonlinear, openWindow }) => {
    await fresh(nonlinear)
    const first = await openWindow()
    await field(first, you).fill('Skipper')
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
    await expect(heading(next, 'Second backup folder')).toBeVisible()
    expect(await teams(nonlinear)).toEqual(['COOK Recipe book'])
    // There is a team now, and it still isn't over.
    await next.close()
    const last = await openWindow()
    await expect(heading(last, 'Second backup folder')).toBeVisible()
    await last.getByRole('button', { name: 'Do this later' }).click()
    await expect(heading(last, 'Your AI accounts')).toBeVisible()
    await last.getByRole('button', { name: 'Do this later' }).press('Enter')
    await field(last, agent).fill('agent-c')
    await last.close()
    const again = await openWindow()
    await expect(field(again, agent)).toHaveValue('agent-c')
  })

  test('left for later, it doesn’t lead in a circle, also without a team', async ({ nonlinear, openWindow }) => {
    await fresh(nonlinear)
    nonlinear.program('claude', 'if [ "$1" = --version ]; then echo 2.1.0; else exit 2; fi')
    await nonlinear.call({ owner: { call_owner: { name: 'Skipper' } } })
    const page = await openWindow()
    await expect(field(page, you)).toHaveValue('Skipper')
    await go(page).click()
    for (const title of ['Your first team', 'Second backup folder', 'Your AI accounts', 'Your first agent']) {
      await expect(heading(page, title)).toBeVisible()
      await page.getByRole('button', { name: 'Do this later' }).press('Enter')
    }
    await expect.poll(() => path(page)).not.toBe('/welcome')
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible()
    expect(await teams(nonlinear)).toEqual([])
    const next = await openWindow()
    await expect(next.getByRole('navigation', { name: 'Main' })).toBeVisible()
    expect(path(next)).not.toBe('/welcome')
    const general = await openWindow({ path: '/preferences' })
    const left = general.getByRole('region', { name: 'Left for later' })
    await expect(left.getByRole('link', { name: 'Set up your first team' })).toHaveAttribute('href', '/teams/new')
    await expect(left.getByText('Your AI accounts')).toBeVisible()
    await pref(nonlinear, 'welcome.later.accounts').toBe(true)
    await pref(nonlinear, 'welcome.later.agent').toBe(true)
    // The test copy already has a crew.
    await expect(left.getByText('Your first agent')).toHaveCount(0)
    await left.getByRole('button', { name: 'Dismiss second backup folder' }).click()
    await pref(nonlinear, 'welcome.later.backup').toBe(false)
    await nonlinear.call({ owner: { put_back: [{ kind: 'team', id: 'TST' }] } })
    await expect(left.getByText('Your first team')).toHaveCount(0)
    const again = await openWindow({ path: '/preferences' })
    await expect(heading(again, 'General')).toBeVisible()
    await expect(again.getByRole('region', { name: 'Left for later' }).getByText('Second backup folder')).toHaveCount(0)
  })

  test('what was left for later says so, and has no green tick', async ({ nonlinear, openWindow }) => {
    await fresh(nonlinear)
    const page = await openWindow({ mayComplain: true, causes: [/^failed: /] })
    const step = (name: string | RegExp) => page.getByRole('navigation', { name: 'Setup' }).getByRole('listitem').filter({ hasText: name })
    await field(page, you).fill('Skipper')
    await page.keyboard.press('Enter')
    await field(page, team).fill('Recipe book')
    await page.keyboard.press('Enter')
    await expect(heading(page, 'Second backup folder')).toBeVisible()
    await page.getByRole('button', { name: 'Do this later' }).press('Enter')
    await expect(heading(page, 'Your AI accounts')).toBeVisible()
    // A program installed meanwhile can be tried even if it can't confirm a plan.
    const again = page.getByRole('button', { name: 'Check again' })
    await expect(again).toBeVisible()
    nonlinear.program('agy', 'echo 1.6.2')
    await again.press('Enter')
    await expect(page.getByRole('heading', { name: /Antigravity.*Gemini/ })).toBeVisible()
    await expect(go(page)).toBeEnabled()
    // It signs out while the owner is on Continue.
    await aMoment(page)
    nonlinear.program('agy', 'if [ "$1" = --version ]; then echo 1.6.2; else exit 1; fi')
    const checked = await holdFirst(page, 'accounts')
    await again.press('Enter')
    await expect.poll(checked.asked).toBe(1)
    await go(page).focus()
    checked.go('answer')
    await expect(go(page)).toHaveCount(0)
    await expect(page.locator('.start-page')).toBeFocused()
    await aMoment(page)
    await page.getByRole('button', { name: 'Do this later' }).press('Enter')
    await expect(heading(page, 'Your first agent')).toBeVisible()
    await expect(step('Your AI accounts')).toContainText('Later')
    await pref(nonlinear, 'welcome.later.accounts').toBe(true)
    await expect(step('Second backup folder')).toContainText('Later')
    await expect(step('Second backup folder').getByRole('img', { name: 'Done' })).toHaveCount(0)
    for (const name of [/^Your name$/, /^Your first team$/]) await expect(step(name).getByRole('img', { name: 'Done' })).toHaveCount(1)
    // A sign-in that finished meanwhile is no longer for later.
    nonlinear.program('claude', plan)
    await page.reload()
    await expect(step('Second backup folder')).toContainText('Later')
    await expect(step('Your AI accounts').getByRole('img', { name: 'Done' })).toHaveCount(1)
  })

  test('a team that was made right before a reload isn’t asked for twice', async ({ nonlinear, openWindow }) => {
    await fresh(nonlinear)
    await at(nonlinear, 'team')
    const page = await openWindow({ mayComplain: true, causes: [/./] })
    await field(page, team).fill('Recipe book')
    await expect.poll(async () => (await nonlinear.call({ window: 'drafts' })).length).toBe(1)
    const made = await holdFirst(page, 'add_team')
    await page.keyboard.press('Enter')
    await expect.poll(async () => (await teams(nonlinear)).length).toBe(1)
    await page.reload()
    await expect(field(page, team)).toHaveValue('Recipe book')
    // The page that went has sent it once more, as the same request.
    const before = made.asked()
    await field(page, team).press('Enter')
    await expect(heading(page, 'Second backup folder')).toBeVisible()
    expect(made.asked()).toBe(before)
    expect(await teams(nonlinear)).toEqual(['REC Recipe book'])
    await expect.poll(() => nonlinear.call({ window: 'drafts' })).toEqual([])
  })

  test('an agent that was added right before the window went isn’t asked for twice', async ({ nonlinear, openWindow }) => {
    await fresh(nonlinear)
    nonlinear.program('claude', plan)
    await at(nonlinear, 'agent')
    const page = await openWindow({ mayComplain: true, causes: [/./] })
    await field(page, agent).fill('agent-c')
    await expect.poll(async () => (await nonlinear.call({ window: 'drafts' })).length).toBe(1)
    await holdFirst(page, 'add_crew')
    await page.getByRole('button', { name: 'Add agent-c' }).press('Enter')
    await expect.poll(async () => (await basics(nonlinear)).crew.some(({ name }) => name === 'agent-c')).toBe(true)
    await page.reload()
    await expect(field(page, agent)).toHaveValue('agent-c')
    // Its account is looked up first, and a button that is off can't take the focus.
    await expect(page.getByRole('button', { name: 'Add agent-c' })).toBeEnabled()
    await page.getByRole('button', { name: 'Add agent-c' }).press('Enter')
    await expect.poll(() => path(page)).not.toBe('/welcome')
    await pref(nonlinear, 'welcome.step').toBe('over')
  })

  test('the same press in two windows is one team, and nobody hears a no', async ({ nonlinear, openWindow }) => {
    await fresh(nonlinear)
    await at(nonlinear, 'team')
    const [one, other] = [await openWindow({ mayComplain: true }), await openWindow({ mayComplain: true })]
    await field(one, team).fill('Recipe book')
    await expect(field(other, team)).toHaveValue('Recipe book')
    const [first, second] = [await holdFirst(one, 'add_team', { reaches: false }), await holdFirst(other, 'add_team', { reaches: false })]
    await field(one, team).press('Enter')
    await field(other, team).press('Enter')
    await expect.poll(() => first.asked() + second.asked()).toBe(2)
    first.go('answer')
    await expect(heading(other, 'Second backup folder')).toBeVisible()
    const heard = other.waitForResponse((response) => (response.request().postData() ?? '').includes('add_team'))
    second.go('answer')
    expect((await heard).status()).toBeGreaterThanOrEqual(400)
    await aMoment(other)
    await expect(other.locator('.not-saved-bar, .toast')).toHaveCount(0)
    expect(await teams(nonlinear)).toEqual(['REC Recipe book'])
  })

  test('a team that may be there already isn’t made a second time because somebody typed on', async ({ nonlinear, openWindow }) => {
    await fresh(nonlinear)
    await at(nonlinear, 'team')
    const page = await openWindow({ mayComplain: true })
    await field(page, team).fill('Recipe book')
    const [asked, all] = [await doneButFails(page, 'add_team'), await slowFrom(page, 'basics')]
    // Whether it is there takes a while to come.
    all.begin()
    await field(page, team).press('Enter')
    const no = page.getByRole('alert')
    await expect(no).toContainText('Nonlinear encountered an error but is still running. Check whether the request went through before trying again.')
    await field(page, team).fill('Cook book')
    await field(page, begins).fill('COOK')
    await page.keyboard.press('Enter')
    await expect(no).toContainText('The earlier change may already be saved. Check first, then press again to send the new one.')
    expect(asked).toHaveLength(1)
    all.letGo()
    await expect(heading(page, 'Second backup folder')).toBeVisible()
    expect(await teams(nonlinear)).toEqual(['REC Recipe book'])
  })

  test('a folder that may be in use already is asked for as the same request, and another one only after a word', async ({ nonlinear, openWindow }, testInfo) => {
    await fresh(nonlinear)
    await at(nonlinear, 'backup')
    const page = await openWindow({ mayComplain: true })
    const asked = await doneButFails(page, 'set_second_backup_folder', 2)
    mkdirSync(testInfo.outputDir, { recursive: true })
    await macSays(page, 'pick_folder', () => testInfo.outputDir)
    await page.getByRole('button', { name: 'Choose a folder…', exact: true }).press('Enter')
    const use = page.getByRole('button', { name: 'Use this folder' })
    await expect(use).toBeFocused()
    await use.press('Enter')
    await expect(page.getByRole('alert')).toContainText('Nonlinear encountered an error but is still running. Check whether the request went through before trying again.')
    // The same folder, picked once more.
    await page.getByRole('button', { name: 'Choose another folder…' }).press('Enter')
    await aMoment(page)
    await use.press('Enter')
    await expect.poll(() => asked.length).toBe(2)
    expect(asked[1]?.request_id).toBe(asked[0]?.request_id)
    await expect(page.getByRole('alert')).toBeVisible()
    await use.press('Enter')
    await expect(heading(page, 'Your AI accounts')).toBeVisible()
    expect(new Set(asked.map(({ request_id: id }) => id)).size).toBe(1)
  })

  test('while Nonlinear is away no other folder can be chosen, and the button says why', async ({ nonlinear, openWindow }) => {
    await fresh(nonlinear)
    await at(nonlinear, 'backup')
    await nonlinear.call({ window: { set_draft: { key: 'draft.welcome.folder', there: null, value: { from: '', text: '/Volumes/nothing-is-here' } } } })
    const page = await openWindow({ mayComplain: true })
    const other = page.getByRole('button', { name: 'Choose another folder…' })
    await expect(other).toBeVisible()
    // Nothing about notices on the Mac comes in between. The app offers them again later.
    const isTaken = (name: string) => page.evaluate((name) => !window.dispatchEvent(new CustomEvent(name, { cancelable: true, detail: { what: 'stuck', by: null, at: 1, title: '', text: '', address: '/inbox' } })), name)
    expect(await isTaken('nonlinear:offer-notices')).toBe(false)
    expect(await isTaken('nonlinear:told')).toBe(false)
    await nonlinear.stop()
    await expect(away(page)).toBeVisible()
    await other.focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('tooltip')).toHaveText('Unavailable while Nonlinear isn’t responding')
    await expect(page.getByRole('alert')).toHaveCount(0)
  })

  test('no program to choose from is said, and not that they are still looked for', async ({ nonlinear, openWindow }) => {
    await fresh(nonlinear)
    await at(nonlinear, 'agent')
    const page = await openWindow({ path: '/preferences', mayComplain: true })
    await page.route('**/v1/call', async (route) => {
      if (inside(route).name !== 'accounts') return route.fallback()
      const response = await route.fetch()
      const said = (await response.json()) as { ok: object }
      await route.fulfill({ response, json: { ...said, ok: { ...said.ok, accounts: [] } } })
    })
    await expect(heading(page, 'General')).toBeVisible()
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('nonlinear:go', { cancelable: true, detail: '/welcome' })))
    await expect(page.locator('.start-program')).toContainText('None of your accounts can run an agent yet.')
    await expect(page.getByRole('listitem').filter({ hasText: 'Your AI accounts' })).toContainText('Later')
    await expect(page.locator('.start-program')).not.toContainText('Looking for')
  })

  test('both accounts can be chosen when the usual sign-in was taken out of the list', async ({ nonlinear, openWindow }) => {
    await fresh(nonlinear)
    await at(nonlinear, 'agent')
    await nonlinear.call({ window: { set_pref: { key: 'welcome.later.accounts', value: true } } })
    const page = await openWindow({ path: '/preferences', mayComplain: true })
    let count = 0
    const why = 'Nonlinear can’t check the key of your plan.'
    await page.route('**/v1/call', async (route) => {
      if (inside(route).name !== 'accounts') return route.fallback()
      const response = await route.fetch()
      const said = (await response.json()) as { ok: { accounts: { id: number | null; label: string; installed: boolean }[] } }
      // Two more accounts of the first program, and its usual one is gone.
      const [first] = said.ok.accounts
      if (!first) throw new Error('There is no program at all.')
      const accounts = [{ ...first, id: 7, label: 'work', installed: true, own_key: true, signed_in: { unknown: why } }, { ...first, id: 8, label: 'home' }, ...said.ok.accounts.slice(1)]
      // A usual sign-in whose program isn't on this Mac is no choice.
      count = accounts.filter(({ id, installed }) => id !== null || installed).length
      await route.fulfill({ response, json: { ...said, ok: { ...said.ok, accounts } } })
    })
    await expect(heading(page, 'General')).toBeVisible()
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('nonlinear:go', { cancelable: true, detail: '/welcome' })))
    const program = page.locator('.start-program')
    await expect(program).toBeVisible()
    await expect(program).not.toContainText('Looking for')
    await expect(program).not.toContainText('No AI program')
    await expect(page.getByRole('listitem').filter({ hasText: 'Your AI accounts' }).getByRole('img', { name: 'Done' })).toHaveCount(1)
    await program.locator('.picker-button').press('Enter')
    await expect(page.getByRole('option')).toHaveCount(count)
    await expect(page.getByRole('option', { name: 'home' })).toBeVisible()
    await page.getByRole('option', { name: 'work', exact: true }).click()
    await expect(program).toContainText('Uses the key of your')
    await expect(program).not.toContainText('signed in with a plan')
  })

  test('a slow answer doesn’t bring it back after it was over', async ({ nonlinear, openWindow }) => {
    await fresh(nonlinear)
    await at(nonlinear, 'team')
    const [one, other] = [await openWindow({ mayComplain: true }), await openWindow()]
    await field(one, team).fill('Recipe book')
    const made = await holdFirst(one, 'add_team')
    await field(one, team).press('Enter')
    await expect.poll(made.asked).toBe(1)
    for (const title of ['Your first team', 'Second backup folder', 'Your AI accounts', 'Your first agent']) {
      await expect(heading(other, title)).toBeVisible()
      await other.getByRole('button', { name: 'Do this later' }).press('Enter')
    }
    await pref(nonlinear, 'welcome.step').toBe('over')
    made.go('answer')
    await aMoment(one)
    await pref(nonlinear, 'welcome.step').toBe('over')
    expect(path(one)).not.toBe('/welcome')
  })

  test('another window moves the step on: no letter goes into another field, and what was never used is said', async ({ nonlinear, openWindow }) => {
    await fresh(nonlinear)
    await at(nonlinear, 'team')
    const [one, other] = [await openWindow(), await openWindow()]
    await field(one, team).focus()
    await one.keyboard.type('Recipe')
    await expect(field(other, team)).toHaveValue('Recipe')
    await other.getByRole('button', { name: 'Do this later' }).press('Enter')
    await expect(heading(one, 'Second backup folder')).toBeVisible()
    await one.keyboard.type(' book')
    await other.getByRole('button', { name: 'Do this later' }).press('Enter')
    await expect(heading(one, 'Your AI accounts')).toBeVisible()
    await other.getByRole('button', { name: 'Do this later' }).press('Enter')
    await expect(heading(one, 'Your first agent')).toBeVisible()
    await one.keyboard.type('new')
    await aMoment(one)
    await expect(field(one, agent)).toHaveValue('')
    await field(one, agent).fill('agent-c')
    await expect(field(other, agent)).toHaveValue('agent-c')
    await other.getByRole('button', { name: 'Do this later' }).press('Enter')
    await expect.poll(() => path(one)).not.toBe('/welcome')
    // The words that were never used are kept, and both windows say them.
    for (const page of [one, other]) await expect(page.locator('.toast')).toContainText('“Recipe” and “agent-c”')
    expect((await nonlinear.call({ window: 'drafts' })).map(({ key }) => key).sort()).toEqual(['draft.welcome.agent', 'draft.welcome.team'])
  })

  test('a name for the agent that is written while another one is being added isn’t lost with the end of the first start', async ({ nonlinear, openWindow }) => {
    await fresh(nonlinear)
    nonlinear.program('claude', plan)
    await at(nonlinear, 'agent')
    const [one, other] = [await openWindow({ mayComplain: true }), await openWindow({ mayComplain: true })]
    await field(one, agent).fill('agent-c')
    await expect(field(other, agent)).toHaveValue('agent-c')
    const added = await holdFirst(one, 'add_crew')
    await expect(one.getByRole('button', { name: 'Add agent-c' })).toBeEnabled()
    await one.getByRole('button', { name: 'Add agent-c' }).press('Enter')
    await expect.poll(added.asked).toBe(1)
    await field(other, agent).fill('agent-d')
    const drafts = async () => (await nonlinear.call({ window: 'drafts' })).map(({ value }) => (value as { text: string }).text)
    await expect.poll(drafts).toEqual(['agent-d'])
    added.go('answer')
    for (const page of [one, other]) {
      await expect.poll(() => path(page)).not.toBe('/welcome')
      await expect(page.locator('.toast').filter({ hasText: '“agent-d”' })).toBeVisible()
      // What was used isn't spoken of.
      await expect(page.getByText('“agent-c”')).toHaveCount(0)
    }
    expect(await drafts()).toEqual(['agent-d'])
  })

  test('the step of the agent says that it looks for the programs, and why it can’t', async ({ nonlinear, openWindow }) => {
    nonlinear.program('claude', plan)
    await fresh(nonlinear)
    await at(nonlinear, 'agent')
    const page = await openWindow({ path: '/preferences', mayComplain: true })
    const first = await holdFirst(page, 'accounts')
    const to = (address: string) => page.evaluate((detail) => window.dispatchEvent(new CustomEvent('nonlinear:go', { cancelable: true, detail })), address)
    await expect(heading(page, 'General')).toBeVisible()
    await to('/welcome')
    const program = page.locator('.start-program')
    await expect(program).toContainText('Looking for the programs…')
    first.go('answer')
    await expect(program).toContainText('Claude')
    await expect(program).not.toContainText('Looking for')
    const other = await openWindow({ path: '/preferences', mayComplain: true })
    await other.route('**/v1/call', (route) => (inside(route).name === 'accounts' ? route.fulfill(refusal('The programs can’t be read.')) : route.fallback()))
    await expect(heading(other, 'General')).toBeVisible()
    await other.evaluate((detail) => window.dispatchEvent(new CustomEvent('nonlinear:go', { cancelable: true, detail })), '/welcome')
    await expect(other.locator('.start-program')).toContainText('The programs can’t be read.')
  })

  test('when the chosen program goes away the first step for an agent offers the best one left', async ({ nonlinear, openWindow }) => {
    nonlinear.program('claude', plan)
    nonlinear.program('codex', 'if [ "$1" = --version ]; then echo "codex-cli 0.150.0"; else echo "Logged in using ChatGPT" >&2; fi')
    await at(nonlinear, 'agent')
    const [best, picked] = (await nonlinear.call({ window: 'accounts' })).accounts.filter(({ id }) => id === null)
    if (!best || !picked) throw new Error('This needs two programs.')
    const page = await openWindow({ path: '/welcome', mayComplain: true })
    const picker = page.locator('.start-program .picker-button')
    await expect(picker).toHaveText(best.label)
    await picker.press('Enter')
    await page.getByRole('option', { name: picked.label }).click()
    await expect(picker).toHaveText(picked.label)
    await nonlinear.call({ window: { remove_account: { account: { program: picked.program, id: null }, moves: [] } } })
    await expect(picker).toHaveText(best.label)
    await field(page, agent).fill('agent-a')
    await expectRefusalIsSaid(page, () => page.getByRole('button', { name: 'Add agent-a' }).press('Enter'))
  })

  test('somebody with a team who never began it isn’t led there', async ({ openWindow }) => {
    const page = await openWindow()
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible()
    expect(path(page)).not.toBe('/welcome')
  })

  test('a no stands in the step and goes with the next letter, and two presses are one team', async ({ nonlinear, openWindow }) => {
    await fresh(nonlinear)
    nonlinear.program('claude', plan)
    const page = await openWindow({ mayComplain: true })
    await field(page, you).fill('agent-a')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('alert')).toContainText('already used by "agent-a"')
    await page.keyboard.type('x')
    await expect(page.getByRole('alert')).toHaveCount(0)
    await field(page, you).fill('Skipper')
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
    await expect(heading(page, 'Second backup folder')).toBeVisible()
    expect(await teams(nonlinear)).toEqual(['WEB Test'])
    expect(answers.asked()).toBe(1)
    // No folder is there: the server says it, and nothing goes on.
    await macSays(page, 'pick_folder', () => '/Volumes/nothing-is-here')
    await page.getByRole('button', { name: 'Choose a folder…', exact: true }).press('Enter')
    await page.getByRole('button', { name: 'Use this folder' }).press('Enter')
    await expect(page.getByRole('alert')).toContainText('/Volumes/nothing-is-here')
    await page.getByRole('button', { name: 'Do this later' }).press('Enter')
    await expect(heading(page, 'Your AI accounts')).toBeVisible()
    await page.getByRole('button', { name: 'Do this later' }).press('Enter')
    await field(page, agent).fill('agent-a')
    // It is off until the AI programs are there.
    await expect(page.getByRole('button', { name: 'Add agent-a' })).toBeEnabled()
    await page.getByRole('button', { name: 'Add agent-a' }).press('Enter')
    await expect(page.getByRole('alert')).toContainText('agent-a')
    await field(page, agent).fill('agent-c')
    await expect(page.getByRole('alert')).toHaveCount(0)
  })

  test('a server that is gone for a moment keeps what is written, and the step goes on after it', async ({ nonlinear, openWindow }) => {
    await fresh(nonlinear)
    const page = await openWindow({ mayComplain: true })
    await field(page, you).fill('Skipper')
    await page.keyboard.press('Enter')
    await expect(heading(page, 'Your first team')).toBeVisible()
    await nonlinear.stop()
    await expect(page.getByRole('status', { name: 'Nonlinear isn’t responding' })).toBeVisible()
    await field(page, team).fill('Recipe book')
    await page.keyboard.press('Enter')
    await expect(heading(page, 'Your first team')).toBeVisible()
    await nonlinear.startAgain()
    await expect(page.getByRole('status', { name: 'Nonlinear isn’t responding' })).toHaveCount(0, { timeout: 30_000 })
    await expect(field(page, team)).toHaveValue('Recipe book')
    expect(await teams(nonlinear)).toEqual([])
    await field(page, team).press('Enter')
    await expect(heading(page, 'Second backup folder')).toBeVisible()
    expect(await teams(nonlinear)).toEqual(['REC Recipe book'])
  })

  test('two windows are at the same step', async ({ nonlinear, openWindow }) => {
    await fresh(nonlinear)
    const [one, other] = [await openWindow(), await openWindow()]
    await field(one, you).fill('Skipper')
    await one.keyboard.press('Enter')
    await expect(heading(one, 'Your first team')).toBeVisible()
    await expect(heading(other, 'Your first team')).toBeVisible()
  })

  for (const { name: called, ...look } of looks) {
    test(`it is well made: ${called}`, async ({ nonlinear, openWindow }, testInfo) => {
      await fresh(nonlinear)
      const page = await openWindow(look)
      await nonlinear.call({ window: { set_pref: { key: 'welcome.later.backup', value: true } } })
      for (const [step, title] of [['you', 'Welcome to Nonlinear'], ['team', 'Your first team'], ['backup', 'Second backup folder'], ['accounts', 'Your AI accounts'], ['agent', 'Your first agent']] as const) {
        await nonlinear.call({ window: { set_pref: { key: 'welcome.step', value: step } } })
        await expect(heading(page, title)).toBeVisible()
        if (step === 'accounts') await expect(page.getByText(/Other options ·/)).toBeVisible()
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
  await expect(page.getByRole('status', { name: 'About this copy' })).toContainText('You can view everything in this backup. It’s read-only.')
  expect(new URL(page.url()).pathname).not.toBe('/welcome')
  const says = async (button: Locator) => {
    await button.focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('tooltip')).toHaveText('Backup previews are read-only')
    await page.keyboard.press('Escape')
  }
  const to = (address: string) => page.evaluate((detail) => window.dispatchEvent(new CustomEvent('nonlinear:go', { cancelable: true, detail })), address)
  await to('/history')
  await says(page.locator('.past-line').first().getByRole('button', { name: /^Undo/ }).or(page.getByRole('button', { name: /^Undo/ })).first())
  await picture(page, testInfo.outputPath('backup-history.png'))
  await to('/trash')
  await says(page.getByRole('main').getByRole('button', { name: `Restore ${thrown}, Card the fleece`, exact: true }))
  await says(page.getByRole('button', { name: 'Empty Trash' }))
  await to('/preferences')
  await expect(page.getByRole('textbox', { name: 'Your name' })).toHaveAttribute('aria-describedby', /.+/)
  await page.getByRole('switch', { name: 'Agent stuck' }).press('Space')
  await expect(page.getByRole('switch', { name: 'Agent stuck' })).toBeChecked()
  await to('/preferences/look')
  await page.getByRole('radio', { name: 'Madder' }).press('Space')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'fleece-light')
  expect(changes.filter((name) => name !== 'at_login')).toEqual([])
})
