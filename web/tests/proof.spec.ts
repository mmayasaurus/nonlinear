import type { Locator, Page } from '@playwright/test'
import { toEndOfLine } from './keys.ts'
import { expect, test, type Nonlinear } from './nonlinear.ts'
import { button, field, file, heading, part, pathOf, row, there } from './real-parts.ts'

// That the window can be used for real work: what is left when each screen has its own tests.
// All of this may take a minute at most. What needs longer is in `scripts/proof/`, by hand, and
// docs/notes/stage-1b-results.md says what came of it.

const CHANGES = 20
/** So late a change may be, in milliseconds. GitHub's computers are slower. */
const LATEST = process.env['CI'] === undefined ? 1_000 : 3_000

test('ten windows show each change within a second, also one that nobody sees and one that slept for 20 minutes', { tag: '@clock' }, async ({ nonlinear, openWindow }) => {
  const agent = await nonlinear.asAgent('agent-a')
  const id = await file(agent.call, 'Change 0 of the proof')
  await agent.call({ claim: { id, anyway: false, with: [] } })
  const paths = ['/team/TST/issues', '/team/TST/issues?view=board', `/issue/${id}`]
  const pages = await Promise.all(Array.from({ length: 10 }, (_, i) => openWindow({ path: paths[i % 3] ?? '/', mayComplain: true, causes: [/^failed: \/v1\/changes$/] })))
  const [unseen, slept] = pages
  if (!unseen || !slept) throw new Error('there are ten')

  // By one clock for all of them: the page of the one that slept has another time.
  const came = pages.map(() => new Map<number, number>())
  for (const [i, page] of pages.entries()) {
    await page.exposeFunction('cameNow', (n: number) => { if (came[i]?.has(n) === false) came[i].set(n, Date.now()) })
  }
  await slept.clock.install()
  await slept.reload()
  for (const page of pages) {
    await expect(page.getByText('Change 0 of the proof').first()).toBeVisible()
    await page.evaluate(() => {
      const look = () => {
        for (const [, n] of (document.querySelector('main')?.textContent ?? '').matchAll(/Change (\d+) of the proof/g)) (window as unknown as { cameNow: (n: number) => void }).cameNow(Number(n))
      }
      new MutationObserver(look).observe(document.body, { childList: true, subtree: true, characterData: true })
    })
  }
  // WebKit never hides a page of a test, so this one only says that it is hidden.
  await unseen.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { get: () => 'hidden' })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await slept.clock.fastForward('20:00')

  // From when it is saved: a busy disk can take a second for that, and no window can help it.
  const saved = new Map<number, number>()
  const isThere = (n: number) => expect.poll(() => came.filter((one) => one.has(n)).length, { intervals: [10] }).toBe(10)
  for (let n = 1; n <= CHANGES; n++) {
    await (n % 2 ? agent : nonlinear).call({ edit: [{ what: { issue: id }, changes: [{ field: 'title', from: `Change ${String(n - 1)} of the proof`, to: `Change ${String(n)} of the proof` }] }] })
    saved.set(n, Date.now())
    await isThere(n)
  }
  const late = came.map((one) => Math.max(...[...saved].map(([n, at]) => (one.get(n) ?? Infinity) - at)))
  test.info().annotations.push({ type: 'the slowest in each window', description: late.map((ms) => `${String(ms)} ms`).join(', ') })
  expect(Math.max(...late)).toBeLessThan(LATEST)
})

// A window is open all day long. More questions than the store keeps answers that nobody watches.
const ANSWERED = 45
test('“Waiting on you” asks for no more after many answers than after the first one', async ({ nonlinear, openWindow }) => {
  const [agent, other] = [await nonlinear.asAgent('agent-a'), await nonlinear.asAgent('agent-b')]
  const page = await openWindow({ path: '/waiting' })
  let asked = 0
  page.on('request', (request) => { if ((request.postData() ?? '').includes('"op":{"view":')) asked++ })
  const elsewhere = await file(other.call, 'Card the fleece')
  const asks = async (n: number) => {
    const id = await file(agent.call, `Dye piece ${String(n)}`)
    return agent.call({ ask: { issue: id, question: `Which blue for ${String(n)}?`, choices: [], pick: null, reason: null, meanwhile: null } })
  }
  const answers = (ask: number) => nonlinear.call({ owner: { answer: { ask, answer: 'Woad' } } })
  /** So many questions, and beside them the notice that there is no second backup folder yet. */
  const waits = async (questions: number) => {
    await expect(link(page, `Waiting on you ${String(questions + 1)}`)).toBeVisible()
  }
  const all: number[] = []
  for (let n = 0; n <= ANSWERED; n++) all.push(await asks(n))
  // Whatever was open here stands on the page until it is left.
  await waits(ANSWERED + 1)
  const last = all.pop() ?? 0
  for (const ask of all) await answers(ask)
  await waits(1)
  // What still comes of those is no part of it.
  let before = -1
  await expect.poll(() => {
    const isCalm = asked === before
    before = asked
    return isCalm
  }, { intervals: [500] }).toBe(true)
  asked = 0
  // Each of these is a change of the crew, and has nothing to do with any of the questions.
  for (let i = 0; i < 3; i++) {
    await other.call({ claim: { id: elsewhere, anyway: false, with: [] } })
    await other.call({ unclaim: { id: elsewhere, reason: null } })
  }
  await answers(last)
  await waits(0)
  await expect(page.getByRole('option', { name: new RegExp(`for ${String(ANSWERED)}\\?.*Woad`) })).toBeVisible()
  // What was answered comes with the page. At most the one that was, and once more if something else
  // about it came apart from that.
  expect(asked).toBeLessThanOrEqual(3)
})

/** Goes on with Tab until this has the focus, as somebody does who has no mouse. */
async function tabTo(page: Page, to: Locator, key: 'Tab' | 'Shift+Tab' = 'Tab') {
  // WebKit on Linux starts at the very top, also if the page itself had the focus: past the tabs and the
  // whole sidebar that is about 47 presses. On a Mac it is about 18.
  const most = 60
  await expect(to).toBeVisible()
  for (let i = 0; i < most; i++) {
    await page.keyboard.press(key)
    if (await to.evaluate((one) => one === document.activeElement)) return
  }
  throw new Error(`${key} doesn’t get to ${String(to)} within ${String(most)} presses`)
}
const link = (page: Page, name: string | RegExp) => page.getByRole('link', { name })
const press = async (page: Page, ...keys: string[]) => { for (const key of keys) await page.keyboard.press(key) }
/** What has just come up takes no key for a moment. */
const rested = (page: Page) => page.waitForTimeout(450)

// The other screens are done by keys in their own tests: New issue, Search, the command menu and
// the shortcuts in real-new-and-find, the list, the board and the page of an issue in real, the crew
// in real-crew, Usage in real-usage, the trash and your name in real-preferences, and a new team, a
// new project and a team's statuses in real-teams.
test.describe('from start to end with the keyboard alone', () => {
  const asks = async (nonlinear: Nonlinear) => {
    const agent = await nonlinear.asAgent('agent-a')
    const id = await file(agent.call, 'Dye the wool')
    await agent.call({ claim: { id, anyway: false, with: [] } })
    return { agent, id }
  }

  test('a question is answered, what happened is read and answered, and My issues leads to one', async ({ nonlinear, openWindow }) => {
    const { agent, id } = await asks(nonlinear)
    await agent.call({ ask: { issue: id, question: 'Which blue?', choices: ['Indigo', 'Woad'], pick: 'Indigo', reason: null, meanwhile: null } })
    await agent.call({ stuck: { id, why: 'The vat leaks' } })
    const page = await openWindow({ path: '/team/TST/issues' })
    await expect(row(page, id)).toBeVisible()

    await press(page, 'g', 'w')
    await expect(heading(page, 'Waiting on you')).toBeVisible()
    // The list is one stop for Tab, and the arrows lead from line to line.
    await tabTo(page, page.getByRole('listbox').locator('[aria-selected=true]'))
    const question = page.getByRole('option', { name: /Which blue/ })
    for (let i = 0; i < 5 && !(await question.evaluate((one) => one === document.activeElement)); i++) await press(page, 'ArrowDown')
    await expect(question).toBeFocused()
    await tabTo(page, button(page, /^Woad/))
    await press(page, 'Enter')
    await expect.poll(async () => (await there(nonlinear, id)).asks.map(({ answer }) => answer)).toEqual(['Woad'])

    await press(page, 'g', 'i')
    await expect(heading(page, 'Inbox')).toBeVisible()
    await tabTo(page, field(page, 'Write to agent-a'))
    await page.keyboard.type('Take the other vat.')
    await tabTo(page, button(page, /^Send/))
    await press(page, 'Enter')
    await expect.poll(async () => (await nonlinear.call({ comments: { id } })).map(({ body }) => body)).toContain('Take the other vat.')
    // The keyboard is in the field still, for the next words. Tab leads out of it.
    await tabTo(page, link(page, /^Open /))

    await nonlinear.call({ edit: [{ what: { issue: id }, changes: [{ field: 'flagged', from: false, to: true }] }] })
    await press(page, 'g', 'm')
    await expect(heading(page, 'My issues')).toBeVisible()
    await tabTo(page, row(page, id))
    await rested(page)
    await press(page, 'Enter')
    await expect(heading(page, 'Dye the wool')).toBeVisible()
    await press(page, 'Meta+[')
    await expect(row(page, id)).toBeFocused()
  })

  test('a project gets a rule and another state, and a team another name', async ({ nonlinear, openWindow }) => {
    const id = await nonlinear.call({ owner: { add_project: { team: 'TST', name: 'Winter socks', goal: '', color: null, state: null, priority: 0, lead: null, starts_on: null, due_on: null } } })
    const page = await openWindow({ path: '/team/TST/issues' })
    await tabTo(page, link(page, 'Winter socks'))
    await press(page, 'Enter')
    await expect(heading(page, 'Winter socks')).toBeVisible()
    await tabTo(page, link(page, 'Shared brain'))
    await press(page, 'Enter')
    await tabTo(page, button(page, 'Add a rule'))
    await press(page, 'Enter')
    await page.keyboard.type('Write in plain English.')
    await press(page, 'Meta+Enter')
    await expect.poll(async () => JSON.stringify(await nonlinear.call({ window: { brain: { project: id, before: null, limit: 50 } } }))).toContain('Write in plain English.')

    await tabTo(page, heading(page, 'Winter socks').getByRole('button'))
    await press(page, 'Enter')
    await expect(page.getByRole('menuitem', { name: 'Project settings', exact: true })).toBeVisible()
    await page.keyboard.type('Proj')
    await press(page, 'Enter')
    await expect(heading(page, 'Winter socks settings')).toBeVisible()
    await tabTo(page, page.getByRole('radio', { name: 'Planned' }))
    await press(page, 'ArrowRight', 'Space')
    await expect.poll(async () => (await nonlinear.call({ window: 'basics' })).projects.map(({ state }) => state)).toEqual(['started'])

    await tabTo(page, button(page, /go to another team$/))
    await press(page, 'Enter')
    await page.keyboard.type('Team')
    await press(page, 'Enter')
    await expect(heading(page, 'General')).toBeVisible()
    await expect(field(page, 'Name')).toHaveValue('Test')
    await tabTo(page, field(page, 'Name'))
    await press(page, toEndOfLine)
    await page.keyboard.type(' kitchen')
    await press(page, 'Enter')
    await expect.poll(async () => (await nonlinear.call({ window: 'basics' })).teams.map(({ name }) => name)).toEqual(['Test kitchen'])
    await press(page, 'g', 'a')
  })

  test('a change is taken back in the history, and a draft is gone on with', async ({ nonlinear, openWindow }) => {
    const { agent, id } = await asks(nonlinear)
    const page = await openWindow({ path: `/issue/${id}` })
    await page.getByRole('main').focus()
    await tabTo(page, field(page, 'Comment'))
    await page.keyboard.type('The vat is')
    await expect.poll(async () => (await nonlinear.call({ window: 'drafts' })).length).toBe(1)
    await agent.call({ edit: [{ what: { issue: id }, changes: [{ field: 'priority', from: 0, to: 2 }] }] })

    // The history link comes before the comment box in Activity.
    await tabTo(page, part(page, 'Activity').getByRole('link', { name: 'Show history' }), 'Shift+Tab')
    await press(page, 'Enter')
    await expect(heading(page, 'History')).toBeVisible()
    await tabTo(page, button(page, /^Undo.*priority/))
    await press(page, 'Enter')
    await tabTo(page, page.getByRole('alertdialog').getByRole('button', { name: 'Undo all' }))
    await press(page, 'Enter')
    await expect.poll(async () => (await there(nonlinear, id)).priority).toBe(0)

    await rested(page)
    await page.keyboard.press('Meta+k')
    await expect(page.getByRole('dialog', { name: 'Command menu' })).toBeVisible()
    await page.keyboard.type('Drafts')
    await expect(page.getByRole('menuitem', { name: /^Drafts/ }).first()).toBeVisible()
    await press(page, 'Enter')
    await expect(heading(page, 'Drafts')).toBeVisible()
    await tabTo(page, button(page, /^Resume draft/))
    await press(page, 'Enter')
    await expect.poll(() => pathOf(page)).toBe(`/issue/${id}`)
    await expect(field(page, 'Comment')).toHaveValue('The vat is')
  })
})
