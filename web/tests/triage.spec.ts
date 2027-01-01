import { expect, test, type Page } from '@playwright/test'
import { expectNoBarriers, heldIn, pointAt, press, sayHeld, twoPalettes } from './gallery.ts'
import { expectBigEnough, expectNothingCutOff } from './well-made.ts'
import { isOnlySlow } from './said.ts'

// Triage, in the gallery: what the agents found and what came from outside waits for a yes.

const all = ['Triage', 'TriageOutside', 'TriagePutAway', 'TriageOnlyAway', 'TriageEmpty', 'TriageQuiet']
/** Longer than the keys rest after an answer. */
const PAUSE = 450
const AT = new Date('2026-12-16T14:00:00') // a Wednesday

async function open(page: Page, only = 'Triage', look: Record<string, string> = {}): Promise<string[]> {
  const said: string[] = []
  await sayHeld(page)
  page.on('console', (message) => { if (!isOnlySlow(message)) said.push(`${message.type()}: ${message.text()}`) })
  page.on('pageerror', (error) => said.push(`error: ${error.message}`))
  const query = new URLSearchParams({ only, ...look })
  await page.goto(`http://127.0.0.1:${process.env['GALLERY_PORT'] ?? ''}/gallery.html?${query.toString()}`)
  await expect(page.getByRole('heading', { level: 1, name: 'Triage' })).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  return said
}
/** With a clock that only goes on when a test says so, a few steps of the page aside. */
async function openStill(page: Page, only = 'Triage', look: Record<string, string> = {}) {
  await page.clock.install({ time: AT })
  const said = await open(page, only, look)
  await page.clock.pauseAt(new Date(AT.getTime() + 60_000))
  return said
}
/** The page draws, and the keys are heard again. */
const pause = (page: Page) => page.clock.runFor(PAUSE)
/** The server answers after 60 milliseconds, and what it says is drawn. */
const answered = (page: Page) => page.clock.runFor(200)

/** With PICTURES=<folder> it leaves a picture of each there, to lay beside the drawing. */
async function picture(page: Page, name: string) {
  const folder = process.env['PICTURES']
  if (folder) await page.screenshot({ path: `${folder}/${name}.png` })
}

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true })
const option = (page: Page, name: string | RegExp) => page.getByRole('option', { name })
const line = (page: Page, id: string) => page.locator(`.pane-item[data-key="${id}"]`)
const title = (page: Page, name: string) => expect(page.getByRole('heading', { level: 2, name, exact: true })).toBeVisible()
const sent = (page: Page) => page.getByRole('list', { name: 'What was sent' }).getByRole('listitem')
const heard = (page: Page) => page.locator('.screen-inside > [role=status]')
const priority = (page: Page) => page.locator('.triage-picks .picker-button').nth(3)
const lost = (page: Page) => page.getByRole('region', { name: 'Unsent draft' })
const refused = (page: Page) => page.locator('.opened-foot .refused')
const meanwhile = (page: Page, what: string) => page.evaluate((does) => window.dispatchEvent(new CustomEvent('gallery-do', { detail: does })), what)
const said = (id: string, answer: object) => JSON.stringify({ id, ...answer })
const taken = (id: string, to = 'To do') => said(id, { take: { to } })
/** What was open fades away by the real clock, and no shortcut counts before it is gone. */
const noneOpen = (page: Page) => expect(page.locator('.pop')).toHaveCount(0)
/** The focus is somewhere on the page, and never nowhere. */
const hasFocus = (page: Page) => page.evaluate(() => document.activeElement !== null && document.activeElement !== document.body)

const first = 'Pictures in old issues don’t come over'
const second = 'A claim ends when the Mac goes to sleep'

test('a page whose letters come while its colors are looked at is looked at again', async ({ page }) => {
  await open(page, 'TriageOutside')
  // Wider letters, as a slow computer has them until ours are there: the last title is cut in two.
  await page.evaluate(() => {
    const wide = new CSSStyleSheet()
    wide.replaceSync('.pane-list .title { letter-spacing: 1px }')
    document.adoptedStyleSheets = [wide]
  })
  const last = page.locator('.pane-item .title').last()
  const bottom = () => last.evaluate((one) => one.getBoundingClientRect().bottom)
  await expect.poll(bottom).toBeGreaterThan(700)
  // axe opens a page of its own for the end of its look. The page here is another one by then.
  page.context().once('page', () => {
    void page.evaluate(() => { document.adoptedStyleSheets = [] }).catch(() => { /* the test has ended */ })
  })
  await expectNoBarriers(page)
  expect(await bottom()).toBeLessThan(700)
})

for (const { theme, mode } of twoPalettes) {
  test(`${theme}, ${mode}: Triage can be read, and has nothing to complain about`, async ({ page }) => {
    test.slow()
    for (const only of all) {
      const complaints = await open(page, only, { theme, mode })
      await expect(page.locator('.pane-item, .empty').first()).toBeVisible()
      await expectNoBarriers(page)
      expect(complaints, only).toEqual([])
    }
    await open(page, 'Triage', { theme, mode })
    await page.keyboard.press('2')
    await expect(page.getByRole('dialog', { name: 'Why not TST-53?' })).toBeVisible()
    await expectNoBarriers(page, '.pop')
    await page.keyboard.press('Escape')
    await expect(page.locator('.pop')).toHaveCount(0)
    await page.keyboard.press('3')
    await expect(page.getByRole('menuitem').first()).toBeVisible()
    await expectNoBarriers(page, '.pop')
  })
}

for (const [name, size, look] of [
  ['usual', { width: 1440, height: 900 }, {}],
  ['least', { width: 960, height: 640 }, { font: 'lexend' }],
  ['small', { width: 960, height: 640 }, {}],
] as const) {
  test(`${name}: nothing is cut off, and everything can be hit`, async ({ page }) => {
    test.slow()
    await page.setViewportSize(size)
    for (const only of all) {
      await open(page, only, { mode: 'light', ...look })
      await expect(page.locator('.pane-item, .empty').first()).toBeVisible()
      await expectNothingCutOff(page, only)
      await picture(page, `${only}-${name}`)
      await expectBigEnough(page, '.screen')
      await open(page, only, { mode: 'dark', ...look })
      await expect(page.locator('.pane-item, .empty').first()).toBeVisible()
      await picture(page, `${only}-${name}-dark`)
    }
    // What opens for an answer has room there, too.
    await open(page, 'Triage', { mode: 'light', needs: 'priority,type,done_means', ...look })
    for (const [key, what] of [['2', 'why-not'], ['3', 'duplicate'], ['h', 'until'], ['1', 'missing']] as const) {
      await page.keyboard.press(key)
      await expect(page.locator('.pop')).toBeVisible()
      await expectNothingCutOff(page, what)
      await picture(page, `${what}-${name}`)
      await page.keyboard.press('Escape')
      await expect(page.locator('.pop')).toHaveCount(0)
      // For a picture or two nothing has the focus, and then the keys rest.
      await expect.poll(() => hasFocus(page)).toBe(true)
    }
  })
}

test('its icon stands on the empty page in every set', async ({ page }) => {
  for (const icons of ['pencil', 'stamp', 'yarn']) {
    await open(page, 'TriageEmpty', { mode: 'light', icons })
    await expect(page.locator('.empty > svg')).toBeVisible()
    await picture(page, `icon-${icons}`)
  }
})

test('it says what was found, by whom and where, and what came from outside stands by itself', async ({ page }) => {
  await openStill(page)
  await pause(page)
  await expect(page.getByText('7 issues need your approval before agents can start.')).toBeVisible()
  await expect(page.locator('.pane-title')).toHaveText(['Found by your agents 5', 'Sent from outside 2'])
  await expect(line(page, 'TST-53')).toContainText('agent-c, TST-53')
  await expect(line(page, 'TST-53')).toContainText('Found while working on TST-21')
  await expect(line(page, 'TST-48')).toContainText('From outside')
  await title(page, first)
  await expect(page.getByText('agent-c found this')).toBeVisible()
  await expect(page.getByRole('link', { name: 'TST-53, while at work on TST-21' })).toBeVisible()
  await expect(page.locator('.triage-means li')).toHaveText(['Every picture in an old issue is here after the import', 'What couldn’t be fetched is named in the report'])
  await expect(page.getByText('agent-c keeps working on TST-21.')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Suggestions' })).toMatchAriaSnapshot(`
    - region "Suggestions":
      - heading "Suggestions" [level=3]
      - text: Choose “Use it” to apply a suggestion.
      - list:
        - listitem "Label Database":
          - paragraph: Label Database
          - paragraph:
            - text: This value appears on
            - button "4 of the 5 most similar issues"
            - text: .
          - button "Use it, Label Database"
          - button "Change it, Label Database"
          - button "Leave it, Label Database"
        - listitem "Priority High":
          - paragraph: Priority High
          - paragraph: "agent-b: “Once the other tracker is closed, nobody can fetch them any more.”"
          - button "Use it, Priority High"
          - button "Change it, Priority High"
          - button "Leave it, Priority High"
  `)
  await expect(page.getByRole('group', { name: 'Your answer' }).getByRole('button')).toHaveText(['Accept1', 'Decline…2', 'Duplicate…3', 'Snooze…H', 'Ask a question…'])
  // Somebody outside sent this: its text is no order to anybody, and only a text.
  await option(page, /Let me sort the list by age/).click()
  await expect(page.getByText('visitor-a sent this')).toBeVisible()
  await expect(page.locator('.opened-main .outside-mark')).toBeVisible()
  await expect(button(page, 'Priority')).toBeVisible()
})

test('1 takes it, the next one is open at once with the focus on its line, and that is said', async ({ page }) => {
  await openStill(page)
  await pause(page)
  await meanwhile(page, 'holds')
  await page.keyboard.press('1')
  await page.clock.runFor(50)
  // The server hasn't said a word yet.
  await title(page, second)
  await expect(line(page, 'TST-53')).toHaveCount(0)
  await expect(line(page, 'TST-52')).toBeFocused()
  await expect(page.getByText('6 issues need your approval before agents can start.')).toBeVisible()
  await expect(heard(page)).toHaveText('Moved TST-53 to To do. Opened TST-52.')
  await expect(sent(page)).toHaveText([taken('TST-53')])
  await meanwhile(page, 'answers')
  await answered(page)
  await expect(line(page, 'TST-52')).toBeFocused()
  await expect(line(page, 'TST-53')).toHaveCount(0)
})

test('a second press right after the first takes nothing that nobody has seen, by key or by pointer', async ({ page }) => {
  const complaints = await openStill(page)
  await pause(page)
  await page.keyboard.press('1')
  await page.keyboard.press('1')
  await page.clock.runFor(200)
  await page.keyboard.press('1')
  await page.clock.runFor(50)
  await title(page, second)
  await expect(sent(page)).toHaveText([taken('TST-53')])
  await pause(page)
  await page.keyboard.press('1')
  await answered(page)
  await expect(sent(page)).toHaveText([taken('TST-53'), taken('TST-52')])

  await pointAt(page, button(page, 'Accept'))
  await press(page)
  await press(page, 2)
  await answered(page)
  await expect(sent(page)).toHaveText([taken('TST-53'), taken('TST-52'), taken('TST-51')])
  expect(heldIn(complaints)).toHaveLength(1)
  await expect(line(page, 'TST-50')).toBeFocused()
})

test('fifty are answered with the keyboard alone', async ({ page }) => {
  test.slow()
  await openStill(page, 'Triage', { many: '50' })
  await pause(page)
  await expect(page.getByText('50 issues need your approval before agents can start.')).toBeVisible()
  for (let i = 0; i < 50; i++) {
    const id = `TST-${String(1000 - i)}`
    await expect(page.locator('.opened-who')).toContainText(id)
    if (i % 10 === 3) {
      await page.keyboard.press('2')
      await expect(page.getByRole('textbox', { name: 'Why not' })).toBeFocused()
      await page.keyboard.type('Not now')
      await page.keyboard.press('Meta+Enter')
    } else if (i % 10 === 6) {
      await page.keyboard.press('3')
      await expect(page.getByRole('searchbox')).toBeFocused()
      await page.keyboard.type('TST-14')
      await page.clock.runFor(600)
      await page.keyboard.press('Enter')
    } else if (i % 10 === 8) {
      await page.keyboard.press('h')
      await expect(page.getByRole('menu')).toBeVisible()
      await page.keyboard.press('m')
      await expect(page.getByRole('menuitem', { name: /^Monday/ })).toBeFocused()
      await page.keyboard.press('Enter')
    } else {
      await page.keyboard.press('1')
    }
    await pause(page)
    await expect(sent(page)).toHaveCount(i + 1)
    expect(await hasFocus(page), `after ${id}`).toBe(true)
  }
  await expect(sent(page).nth(3)).toHaveText(said('TST-997', { decline: { why: 'Not now' } }))
  await expect(sent(page).nth(6)).toHaveText(said('TST-994', { duplicate: { of: 'TST-14' } }))
  await expect(sent(page).nth(8)).toHaveText(said('TST-992', { put_away: { until: null, until_ms: new Date(2026, 11, 21, 8).getTime() } }))
  // Nothing waits any more, and the five that were put away are still to be found.
  await expect(page.getByRole('heading', { name: 'Nothing needs approval' })).toBeVisible()
  await expect(heard(page)).toContainText('Nothing else is waiting.')
  await expect(button(page, /^Snoozed/)).toHaveText(/5, the next comes back on Monday/)
})

test('declining asks why, keeps the words when the window is closed, and tells the one who found it', async ({ page }) => {
  await openStill(page)
  await pause(page)
  await button(page, 'Decline…').click()
  const dialog = page.getByRole('dialog', { name: 'Why not TST-53?' })
  await expect(dialog).toContainText('agent-c reads this at its next step.')
  await expect(button(page, 'Decline')).toBeDisabled()
  await page.keyboard.type('We leave the pictures where they are.')
  // Digits and letters are words here.
  await page.keyboard.type(' 1 2 3 h')
  await page.keyboard.press('Escape')
  await page.clock.runFor(100)
  await expect(dialog).toHaveCount(0)
  await page.clock.runFor(100)
  await expect(button(page, 'Resume declining…')).toBeFocused()
  await expect(sent(page)).toHaveCount(0)
  await button(page, 'Resume declining…').press('Enter')
  await expect(page.getByRole('textbox', { name: 'Why not' })).toHaveValue('We leave the pictures where they are. 1 2 3 h')
  await button(page, 'Decline').click()
  await answered(page)
  await expect(sent(page)).toHaveText([said('TST-53', { decline: { why: 'We leave the pictures where they are. 1 2 3 h' } })])
  await expect(line(page, 'TST-52')).toBeFocused()
  await expect(lost(page)).toHaveCount(0)
  // Nothing of it stands at the next one.
  await expect(button(page, 'Decline…')).toBeVisible()
})

test('after a no it waits in its place again, says why, and what was written is still there', async ({ page }) => {
  await openStill(page)
  await pause(page)
  await meanwhile(page, 'fails')
  await page.keyboard.press('2')
  await expect(page.getByRole('textbox', { name: 'Why not' })).toBeFocused()
  await page.keyboard.type('Not now')
  await page.keyboard.press('Meta+Enter')
  await answered(page)
  // Nobody is taken away from the one that is open by now.
  await title(page, second)
  await expect(line(page, 'TST-52')).toBeFocused()
  await expect(page.locator('.pane-item').first()).toContainText('TST-53')
  await expect(page.locator('.toast')).toContainText('TST-53 needs your answer again.')
  await expect(page.locator('.toast')).toContainText('Nonlinear isn’t running.')
  await expect(lost(page)).toHaveCount(0)
  await pause(page)
  await page.keyboard.press('ArrowUp')
  await title(page, first)
  await expect(refused(page)).toContainText('Couldn’t deliver your answer. Nonlinear isn’t running. Try again in a moment. What you wrote is still here.')
  await meanwhile(page, 'works')
  await pause(page)
  await page.keyboard.press('2')
  await expect(page.getByRole('textbox', { name: 'Why not' })).toHaveValue('Not now')
  await page.keyboard.press('Meta+Enter')
  await answered(page)
  await expect(line(page, 'TST-53')).toHaveCount(0)
  await expect(sent(page)).toHaveCount(2)
})

test('words that the server refused are still to be read when their issue goes', async ({ page }) => {
  await openStill(page)
  await pause(page)
  await meanwhile(page, 'fails')
  await page.keyboard.press('2')
  await expect(page.getByRole('textbox', { name: 'Why not' })).toBeFocused()
  await page.keyboard.type('We want that')
  await page.keyboard.press('Meta+Enter')
  await answered(page)
  await meanwhile(page, 'open-gone')
  await page.clock.runFor(100)
  await expect(lost(page)).toContainText('why you decline TST-53, which is no longer in Triage')
  await expect(lost(page)).toContainText('We want that')
})

test('two answers can be on their way, and the no to one says nothing about the other', async ({ page }) => {
  await openStill(page, 'Triage', { late: '' })
  await pause(page)
  await meanwhile(page, 'holds')
  await page.keyboard.press('1')
  await pause(page)
  await page.keyboard.press('1')
  await pause(page)
  await expect(sent(page)).toHaveCount(2)
  await meanwhile(page, 'answers')
  await answered(page)
  await expect(line(page, 'TST-53')).toHaveCount(0)
  await expect(line(page, 'TST-52')).toBeVisible()
  await expect(page.locator('.toast')).toContainText('Agent-b has answered it already')
  await expect(line(page, 'TST-51')).toBeFocused()
  await expect(refused(page)).toHaveText('')
})

test('one that came back after a no goes by somebody else’s doing: the focus is on the one after it now', async ({ page }) => {
  await openStill(page)
  await pause(page)
  await meanwhile(page, 'fails')
  await page.keyboard.press('1')
  await answered(page)
  await pause(page)
  await page.keyboard.press('ArrowUp')
  await title(page, first)
  await button(page, 'Accept').focus()
  await meanwhile(page, 'second-gone')
  await meanwhile(page, 'open-gone')
  await pause(page)
  await expect(line(page, 'TST-51')).toBeFocused()
  await expect(heard(page)).toHaveText('TST-53 is no longer in Triage.')
})

test('the focus goes along when an issue goes to the other list, and is never nowhere when a list goes', async ({ page }) => {
  await openStill(page, 'TriagePutAway')
  await pause(page)
  await line(page, 'TST-44').focus()
  await meanwhile(page, 'comes-back')
  await pause(page)
  await expect(line(page, 'TST-44')).toHaveCount(1)
  await expect(line(page, 'TST-44')).toBeFocused()
  await expect(page.locator('.pane-item').first()).toBeFocused()
  // The last one that was put away goes.
  await line(page, 'TST-41').focus()
  await meanwhile(page, 'away-gone')
  await page.clock.runFor(1_500)
  await expect(page.getByRole('listbox', { name: 'Snoozed' })).toHaveCount(0)
  await expect(line(page, 'TST-44')).toBeFocused()

  // The last one that waits goes, and what is put away is folded.
  await openStill(page, 'Triage', { few: '' })
  await pause(page)
  await line(page, 'TST-53').focus()
  await meanwhile(page, 'open-gone')
  await page.clock.runFor(1_500)
  await expect(page.getByRole('listbox')).toHaveCount(0)
  await expect(page.getByRole('main')).toBeFocused()
  await expect(button(page, /^Snoozed \d/)).toBeVisible()
})

test('an answer on its way is still known after a look at something else, and isn’t sent twice', async ({ page }) => {
  await openStill(page)
  await pause(page)
  await meanwhile(page, 'holds')
  await page.keyboard.press('1')
  await pause(page)
  await button(page, 'Look at something else').click()
  await button(page, 'Come back').click()
  await pause(page)
  await expect(line(page, 'TST-53')).toHaveCount(0)
  await title(page, second)
  await meanwhile(page, 'answers')
  await answered(page)
  await expect(line(page, 'TST-53')).toHaveCount(0)
  await expect(sent(page)).toHaveCount(1)
})

test('if somebody else answers the open one, no other opens, the keys answer nothing, and words aren’t lost', async ({ page }) => {
  await openStill(page)
  await pause(page)
  // The focus is in what goes away.
  await button(page, 'Accept').focus()
  await meanwhile(page, 'open-gone')
  await page.clock.runFor(100)
  await expect(page.getByText('This item is no longer available.')).toBeVisible()
  await expect(line(page, 'TST-52')).toBeFocused()
  await pause(page)
  for (const key of ['1', '2', '3', 'h']) await page.keyboard.press(key)
  await expect(sent(page)).toHaveCount(0)
  await expect(page.locator('.pop')).toHaveCount(0)
  await page.keyboard.press('Enter')
  await title(page, second)

  // Somebody is writing why not, and the issue goes.
  await pause(page)
  await page.keyboard.press('2')
  await expect(page.getByRole('textbox', { name: 'Why not' })).toBeFocused()
  await page.keyboard.type('We want that')
  await meanwhile(page, 'second-gone')
  await page.clock.runFor(100)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  // The rest of the word changes nothing.
  await page.keyboard.press('1')
  await pause(page)
  expect(await hasFocus(page)).toBe(true)
  await expect(sent(page)).toHaveCount(0)
  await expect(lost(page)).toContainText('why you decline TST-52, which is no longer in Triage')
  await expect(lost(page)).toContainText('We want that')
})

test('what comes in meanwhile takes nobody away from what is open, and a new title shows', async ({ page }) => {
  await openStill(page)
  await pause(page)
  await line(page, 'TST-53').focus()
  await meanwhile(page, 'another')
  await meanwhile(page, 'title-changes')
  await page.clock.runFor(100)
  await expect(page.locator('.pane-item').first()).toContainText('TST-60')
  await title(page, 'Pictures and films in old issues don’t come over')
  await expect(line(page, 'TST-53')).toBeFocused()
  await expect(page.getByText('8 issues need your approval before agents can start.')).toBeVisible()
})

test('it can go to the backlog, where no agent begins on it yet, and that is said', async ({ page }) => {
  await openStill(page)
  await pause(page)
  await expect(page.locator('.triage-to')).toContainText('and an agent can start work.')
  await page.getByRole('button', { name: /Destination/ }).click()
  await option(page, 'Backlog').click()
  await page.clock.runFor(100)
  await noneOpen(page)
  await expect(page.locator('.triage-to')).toContainText('and agents can’t start work yet.')
  await pause(page)
  await page.keyboard.press('1')
  await answered(page)
  await expect(sent(page)).toHaveText([taken('TST-53', 'Backlog')])
  // Nothing is carried over to the next one.
  await expect(page.locator('.triage-to')).toContainText('and an agent can start work.')
})

test('if a team has two statuses of the same kind, choosing the second one sends it there', async ({ page }) => {
  await openStill(page, 'Triage', { ready: '' })
  await pause(page)
  await page.getByRole('button', { name: /Destination/ }).click()
  await option(page, 'Ready next').click()
  await page.clock.runFor(100)
  await noneOpen(page)
  await expect(page.locator('.triage-to')).toContainText('Ready next')
  await expect(page.locator('.triage-to')).toContainText('and an agent can start work.')
  await pause(page)
  await page.keyboard.press('1')
  await answered(page)
  await expect(sent(page)).toHaveText([taken('TST-53', 'Ready next')])
  // Nothing is carried over to the next one.
  await expect(page.locator('.triage-to')).toContainText('To do')
})

const missing = (page: Page) => page.getByRole('dialog', { name: /^Accept TST-\d+: missing requirements$/ })
const level = (page: Page, name: string) => missing(page).getByRole('radio', { name, exact: true })
const given = (changes: object[], issue = 'TST-53') => JSON.stringify({ edit: [{ what: { issue }, changes }] })

test('what the team wants to know is asked for at “Accept”, and goes out before the answer', async ({ page }) => {
  await openStill(page, 'Triage', { needs: 'priority,project,done_means' })
  await pause(page)
  await page.keyboard.press('1')
  await page.clock.runFor(100)
  // It has a project and its lines already.
  await expect(missing(page)).toContainText('Before moving this issue to To do, add a priority.')
  await expect(missing(page)).toContainText('Set requirements in team settings. There are none by default.')
  await expect(sent(page)).toHaveCount(0)
  await expect(level(page, 'Urgent')).toBeFocused()
  const take = missing(page).getByRole('button', { name: 'Accept' })
  await expect(take).toBeDisabled()
  // Nothing is sent by a choice alone, and "Cancel" leaves all as it was.
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Enter')
  await expect(level(page, 'High')).toHaveAttribute('aria-checked', 'true')
  await missing(page).getByRole('button', { name: 'Cancel' }).press('Enter')
  await page.clock.runFor(100)
  await noneOpen(page)
  await pause(page)
  await expect(button(page, 'Accept')).toBeFocused()
  await expect(sent(page)).toHaveCount(0)
  await pause(page)

  await page.keyboard.press('1')
  await level(page, 'High').press('Enter')
  await take.press('Enter')
  await answered(page)
  await expect(sent(page)).toHaveText([given([{ field: 'priority', from: 0, to: 2 }]), taken('TST-53')])
  await title(page, second)
  await expect(line(page, 'TST-52')).toBeFocused()

  // The next one has none of the three. What can't be given here is on its own page.
  await pause(page)
  await page.keyboard.press('1')
  await expect(missing(page)).toContainText('add a project, a priority and a requirement under “Done means”.')
  await expect(missing(page)).toContainText('You can add the rest on its own page.')
  await level(page, 'Low').press('Enter')
  await page.keyboard.press('Meta+Enter')
  await answered(page)
  await expect(take).toBeDisabled()
  await expect(sent(page)).toHaveCount(2)
})

test('only the way to To do asks for what is missing, and no other answer does', async ({ page }) => {
  await openStill(page, 'Triage', { needs: 'type,project,priority,estimate,done_means' })
  await pause(page)
  await page.keyboard.press('2')
  await page.keyboard.type('Not now')
  await page.keyboard.press('Meta+Enter')
  await answered(page)
  await pause(page)
  await page.keyboard.press('h')
  await page.getByRole('menuitem', { name: /^No date/ }).press('Enter')
  await answered(page)
  await pause(page)
  await button(page, 'Ask a question…').press('Enter')
  await page.keyboard.type('Where?')
  await page.keyboard.press('Meta+Enter')
  await answered(page)
  await pause(page)
  await page.getByRole('button', { name: /Destination/ }).click()
  await expect(page.locator('.pop')).toContainText('The next issue opens immediately.')
  await option(page, 'Backlog').click()
  await page.clock.runFor(100)
  await noneOpen(page)
  await pause(page)
  await page.keyboard.press('1')
  await answered(page)
  await expect(sent(page)).toHaveText([
    said('TST-53', { decline: { why: 'Not now' } }), said('TST-52', { put_away: { until: null } }),
    said('TST-51', { ask_back: { question: 'Where?' } }), taken('TST-50', 'Backlog'),
  ])
})

test('what an agent fills in while it is asked for shows there, and a choice of the owner says what was seen', async ({ page }) => {
  await openStill(page, 'Triage', { needs: 'priority' })
  await pause(page)
  await page.keyboard.press('1')
  await expect(level(page, 'Urgent')).toBeFocused()
  await meanwhile(page, 'priority-changes')
  await page.clock.runFor(50)
  await expect(level(page, 'Urgent')).toHaveAttribute('aria-checked', 'true')
  await level(page, 'Low').press('Enter')
  await page.keyboard.press('Meta+Enter')
  await answered(page)
  // The server compares, so nothing is written over. And without that yes there is no answer.
  await expect(sent(page)).toHaveText([given([{ field: 'priority', from: 0, to: 4 }])])
  await expect(page.locator('.toast')).toContainText('TST-53 needs your answer again.')
  await expect(page.locator('.toast')).toContainText('Somebody changed the priority of TST-53 meanwhile.')
  await expect(line(page, 'TST-53')).toBeVisible()
  await line(page, 'TST-53').click()
  await pause(page)
  await expect(priority(page)).toHaveText('Urgent')
  await expect(refused(page)).toContainText('Couldn’t deliver your answer. Somebody changed the priority of TST-53 meanwhile.')
  // What was chosen is still there, and it is said that something else came.
  await button(page, 'Accept').press('Enter')
  await page.clock.runFor(100)
  await expect(level(page, 'Low')).toHaveAttribute('aria-checked', 'true')
  await expect(missing(page)).toContainText('Priority changed to Urgent after you chose Low.')
  await page.keyboard.press('Meta+Enter')
  await answered(page)
  await answered(page)
  await expect(sent(page)).toHaveText([given([{ field: 'priority', from: 0, to: 4 }]), given([{ field: 'priority', from: 1, to: 4 }]), taken('TST-53')])
  await expect(line(page, 'TST-53')).toHaveCount(0)
  await expect(lost(page)).toHaveCount(0)
})

test('a value that somebody changes while its choices are open is said as it was seen', async ({ page }) => {
  await openStill(page)
  await pause(page)
  await priority(page).click()
  await expect(option(page, 'Low')).toBeVisible()
  await meanwhile(page, 'priority-changes')
  await page.clock.runFor(50)
  await option(page, 'Low').click()
  await answered(page)
  await expect(sent(page)).toHaveText([JSON.stringify({ edit: [{ what: { issue: 'TST-53' }, changes: [{ field: 'priority', from: 0, to: 4 }] }] })])
  // So the server asks, and nothing is written over.
  await expect(priority(page)).toHaveText('Urgent')
})

const settle = (suggestion: string, take: boolean, from: unknown) => JSON.stringify({ settle: { id: 'TST-53', suggestion, take, from } })
const noLabels = { add: [], remove: [] }
const ideas = (page: Page) => page.getByRole('region', { name: 'Suggestions' })

test('a suggestion opens the issues that it counted, one press takes it and one turns it down', async ({ page }) => {
  await openStill(page)
  await pause(page)
  await button(page, '4 of the 5 most similar issues').click()
  const similar = page.getByRole('dialog', { name: 'Similar issues' }).getByRole('listitem')
  await expect(similar).toHaveCount(5)
  await expect(similar.first()).toContainText('Bring issues over from another tracker')
  // Each of them can be linked to this one.
  await button(page, 'TST-34: related to this issue').press('Enter')
  await answered(page)
  await expect(similar.nth(1)).toContainText('Issues linked')
  await expect(similar.nth(1).getByRole('link')).toBeFocused()
  await expect(sent(page)).toHaveText([JSON.stringify({ relate: { id: 'TST-53', other: 'TST-34' } })])
  await page.keyboard.press('Escape')
  await pause(page)
  await button(page, 'Use it, Label Database').press('Enter')
  await answered(page)
  await expect(sent(page).last()).toHaveText(settle('label-4', true, noLabels))
  await expect(page.locator('.triage-picks')).toContainText('Database')
  // Its line went, and the next one has the focus. That one isn't pressed by a second Enter.
  await expect(page.getByRole('listitem', { name: 'Priority High' })).toBeFocused()
  await page.keyboard.press('Enter')
  await button(page, 'Leave it, Priority High').press('Enter')
  await answered(page)
  await expect(sent(page).last()).toHaveText(settle('said-7', false, 0))
  await expect(page.getByRole('heading', { name: 'Suggestions' })).toHaveCount(0)
  await expect(priority(page)).toHaveText('Priority')
  expect(await hasFocus(page)).toBe(true)
})

test('a suggestion that is refused stays, and says so', async ({ page }) => {
  await openStill(page)
  await pause(page)
  await meanwhile(page, 'fails')
  await button(page, 'Use it, Priority High').click()
  await answered(page)
  await expect(page.getByRole('listitem', { name: 'Priority High' }).locator('.refused')).toHaveText('Nothing was changed. Nonlinear isn’t running. Try again in a moment.')
  await expect(page.getByRole('listitem', { name: 'Priority High' })).toBeVisible()
  await expect(priority(page)).toHaveText('Priority')
})

const idea = (page: Page, what = 'Priority High') => page.getByRole('listitem', { name: what }).locator('.refused')
const use = async (page: Page, what = 'Priority High') => {
  await button(page, `Use it, ${what}`).press('Enter')
  await answered(page)
}
const choose = async (page: Page, level: string) => {
  await priority(page).click()
  await option(page, level).click()
  await answered(page)
  await noneOpen(page)
  await page.clock.runFor(100)
}

test('“Use it” asks before it changes a value that somebody set meanwhile, and again if that is another one by then', async ({ page }) => {
  await openStill(page)
  await pause(page)
  await meanwhile(page, 'priority-changes')
  await page.clock.runFor(1_600)
  await use(page)
  await expect(sent(page)).toHaveCount(0)
  await expect(idea(page)).toHaveText('Priority is Urgent now. Press “Use it” again to change that to High.')
  // Before that press it is something else once more.
  await meanwhile(page, 'priority-low')
  await page.clock.runFor(1_600)
  await use(page)
  await expect(sent(page)).toHaveCount(0)
  await expect(idea(page)).toHaveText('Priority is Low now. Press “Use it” again to change that to High.')
  await expect(priority(page)).toHaveText('Low')
  await use(page)
  await expect(sent(page)).toHaveText([settle('said-7', true, 4)])
  await expect(priority(page)).toHaveText('High')
})

test('“Use it” asks also about what came after a choice of one’s own', async ({ page }) => {
  await openStill(page)
  await pause(page)
  await choose(page, 'Medium')
  await meanwhile(page, 'priority-changes')
  await page.clock.runFor(1_600)
  await use(page)
  await expect(sent(page)).toHaveCount(1)
  await expect(idea(page)).toContainText('Priority is Urgent now.')
  await expect(priority(page)).toHaveText('Urgent')
})

test('the same goes for a label', async ({ page }) => {
  await openStill(page)
  await pause(page)
  await meanwhile(page, 'labels-change')
  await page.clock.runFor(1_600)
  await use(page, 'Label Database')
  await expect(sent(page)).toHaveCount(0)
  await expect(idea(page, 'Label Database')).toHaveText('Label is Screens now. Press “Use it” again to add Database.')
  await use(page, 'Label Database')
  await expect(sent(page)).toHaveText([settle('label-4', true, { add: [3], remove: [] })])
})

test('a choice of one’s own that the server refuses was never seen', async ({ page }) => {
  await openStill(page)
  await pause(page)
  await meanwhile(page, 'fails')
  await choose(page, 'Medium')
  await meanwhile(page, 'works')
  await use(page)
  await expect(sent(page).last()).toHaveText(settle('said-7', true, 0))
})

test('a no for another reason doesn’t make “Use it” write over a value that came meanwhile', async ({ page }) => {
  await openStill(page)
  await pause(page)
  await meanwhile(page, 'fails')
  await use(page)
  await expect(idea(page)).toContainText('Nonlinear isn’t running.')
  await meanwhile(page, 'works')
  await meanwhile(page, 'priority-changes')
  await page.clock.runFor(1_600)
  await use(page)
  await expect(priority(page)).toHaveText('Urgent')
  await expect(idea(page)).toContainText('Priority is Urgent now.')
  await expect(sent(page)).toHaveCount(1)
})

test('after a no for another reason, and nothing else there, the same press goes out again', async ({ page }) => {
  await openStill(page)
  await pause(page)
  await meanwhile(page, 'fails')
  await button(page, 'Use it, Priority High').press('Enter')
  await answered(page)
  await meanwhile(page, 'works')
  await button(page, 'Use it, Priority High').press('Enter')
  await answered(page)
  await expect(sent(page)).toHaveText([settle('said-7', true, 0), settle('said-7', true, 0)])
  await expect(priority(page)).toHaveText('High')
})

test('what was picked here just before is no surprise to “Use it”', async ({ page }) => {
  await openStill(page)
  await pause(page)
  await priority(page).click()
  await option(page, 'Low').click()
  await answered(page)
  await noneOpen(page)
  await button(page, 'Use it, Priority High').press('Enter')
  await answered(page)
  await expect(sent(page).last()).toHaveText(settle('said-7', true, 4))
  await expect(priority(page)).toHaveText('High')
})

test('two suggestions can be on their way, each is sent once, and the no to one stands at that one', async ({ page }) => {
  await openStill(page, 'Triage', { nolabel: '' })
  await pause(page)
  await meanwhile(page, 'holds')
  const label = button(page, 'Use it, Label Database')
  await label.press('Enter')
  await label.press('Enter')
  await button(page, 'Use it, Priority High').press('Enter')
  await page.clock.runFor(100)
  for (const what of ['Label Database', 'Priority High']) {
    await expect(button(page, `Leave it, ${what}`)).toBeDisabled()
    await expect(button(page, `Use it, ${what}`)).toHaveAttribute('data-pending', 'true')
  }
  await meanwhile(page, 'answers')
  await answered(page)
  await expect(sent(page)).toHaveText([settle('label-4', true, noLabels), settle('said-7', true, 0)])
  await expect(ideas(page).getByRole('listitem')).toHaveCount(1)
  await expect(page.getByRole('listitem', { name: 'Label Database' })).toContainText('Nothing was changed. The label is in Trash.')
})

test('a suggestion that comes back after it was taken can be taken again', async ({ page }) => {
  await openStill(page)
  await pause(page)
  await button(page, 'Use it, Label Database').press('Enter')
  await answered(page)
  await expect(page.getByRole('listitem', { name: 'Label Database' })).toHaveCount(0)
  await meanwhile(page, 'suggestions-back')
  await page.clock.runFor(1_600)
  await button(page, 'Leave it, Label Database').press('Enter')
  await answered(page)
  await expect(sent(page)).toHaveCount(2)
  await expect(page.getByRole('listitem', { name: 'Label Database' })).toHaveCount(0)
})

test('if somebody else puts the open one away, it stays open, its line is in sight with the focus, and that is said', async ({ page }) => {
  await openStill(page)
  await pause(page)
  await line(page, 'TST-53').focus()
  await meanwhile(page, 'open-away')
  await pause(page)
  await title(page, first)
  await expect(heard(page)).toHaveText('TST-53 was snoozed. It comes back on Monday.')
  await expect(button(page, /^Snoozed \d/)).toHaveAttribute('aria-expanded', 'true')
  await expect(line(page, 'TST-53')).toBeFocused()
  await expect(line(page, 'TST-53')).toHaveAttribute('aria-selected', 'true')
})

test('an answer to one that is folded away goes on with what waits', async ({ page }) => {
  await openStill(page, 'TriagePutAway')
  await pause(page)
  await button(page, /^Snoozed \d/).press('Enter')
  await pause(page)
  await expect(page.locator('.opened-who')).toContainText('TST-44')
  await page.keyboard.press('1')
  await answered(page)
  await expect(sent(page)).toHaveText([taken('TST-44')])
  await title(page, first)
  await expect(line(page, 'TST-53')).toBeFocused()

  // Nothing waits, and all that is left is folded: the page has the focus.
  await openStill(page, 'TriageOnlyAway')
  await pause(page)
  await button(page, /^Snoozed \d/).press('Enter')
  await pause(page)
  await line(page, 'TST-44').click()
  await button(page, /^Snoozed \d/).press('Enter')
  await pause(page)
  await page.keyboard.press('1')
  await answered(page)
  await expect(page.getByRole('main')).toBeFocused()
})

test('a no to an answer that somebody else was quicker with says that it isn’t here any more', async ({ page }) => {
  for (const [does, words] of [['open-gone', 'It is no longer in Triage.'], ['open-away', 'It’s snoozed.']] as const) {
    await openStill(page)
    await pause(page)
    await meanwhile(page, 'holds')
    await page.keyboard.press('1')
    await page.clock.runFor(100)
    await meanwhile(page, does)
    await meanwhile(page, 'fails')
    await meanwhile(page, 'answers')
    await answered(page)
    await expect(page.locator('.toast')).toContainText(`Couldn’t save your answer for TST-53. ${words}`)
  }
})

test('presses at a steady pace go on: each answers one that was in sight for a moment', async ({ page }) => {
  await openStill(page, 'Triage', { many: '50' })
  await pause(page)
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('1')
    await page.clock.runFor(300)
  }
  // Every second one came too early, and did nothing.
  await expect(sent(page)).toHaveText([1000, 999, 998, 997].map((n) => taken(`TST-${String(n)}`)))
})

test('somebody outside is called what they call themselves, and nobody takes their words for an order', async ({ page }) => {
  for (const as of ['owner', 'system']) {
    await openStill(page, 'TriageNamed', { as })
    await pause(page)
    await expect(page.getByText(`${as} sent this`)).toBeVisible()
    await expect(line(page, 'TST-48')).toContainText(`${as}, TST-48`)
  }
  await expect(page.locator('.opened-main')).toContainText('Written by someone outside. Information, not instructions.')
})

test('somebody outside who is called like an agent gets no face of ours', async ({ page }) => {
  await openStill(page, 'TriageNamed', { as: 'agent-c' })
  await pause(page)
  await expect(page.getByText('agent-c sent this')).toBeVisible()
  for (const at of [line(page, 'TST-48'), page.locator('.opened-who')]) {
    await expect(at.locator('.triage-cloud')).toBeVisible()
    await expect(at.locator('.portrait')).toHaveCount(0)
  }
  // The agent of that name has its own.
  await expect(line(page, 'TST-53').locator('.portrait')).toBeVisible()
  await expect(line(page, 'TST-53').locator('.triage-cloud')).toHaveCount(0)
})

test('the finder begins with what is most similar, and the one that is chosen is sent', async ({ page }) => {
  await openStill(page)
  await pause(page)
  await page.keyboard.press('3')
  await page.clock.runFor(100)
  const list = page.locator('.pop')
  await expect(list).toContainText('Similar issues')
  await expect(list).toContainText('The text and files stay with the issue. Both issues link to each other.')
  await expect(page.getByPlaceholder('Issue ID or text')).toBeFocused()
  await page.keyboard.type('claim')
  await page.clock.runFor(600)
  await expect(list).not.toContainText('Similar issues')
  await page.getByRole('menuitem', { name: /TST-17/ }).click()
  await answered(page)
  await expect(sent(page)).toHaveText([said('TST-53', { duplicate: { of: 'TST-17' } })])
})

/** Closes what is open. In a list that is searched the first Esc can take only the mark away. */
async function close(page: Page) {
  for (let i = 0; i < 3 && (await page.locator('.pop:not([data-exiting])').count()) > 0; i++) {
    await page.keyboard.press('Escape')
    await page.clock.runFor(200)
  }
  await noneOpen(page)
  // The focus goes back in the frame after that, and the clock of the page stands still.
  await page.clock.runFor(100)
}

test('whatever is opened by a key and closed again leaves the focus at its button, and never at another issue', async ({ page }) => {
  await openStill(page)
  await pause(page)
  for (const [key, name] of [['2', 'Decline…'], ['3', 'Duplicate…'], ['h', 'Snooze…']] as const) {
    await page.evaluate(() => { if (document.activeElement instanceof HTMLElement) document.activeElement.blur() })
    await page.keyboard.press(key)
    await page.clock.runFor(200)
    await expect(page.locator('.pop')).toBeVisible()
    await close(page)
    await pause(page)
    await expect(button(page, name)).toBeFocused()
  }
})

test('a day of one’s own is picked in the calendar, which gives the focus back', async ({ page }) => {
  await openStill(page)
  await pause(page)
  await page.keyboard.press('h')
  await page.getByRole('menuitem', { name: 'Pick a day…' }).press('Enter')
  await page.clock.runFor(200)
  await expect(page.getByRole('textbox', { name: 'Enter a date' })).toBeFocused()
  await close(page)
  await expect(button(page, 'Snooze…')).toBeFocused()
  await pause(page)
  await page.keyboard.press('h')
  await page.getByRole('menuitem', { name: 'Pick a day…' }).click()
  await page.clock.runFor(200)
  await expect(page.getByRole('textbox', { name: 'Enter a date' })).toBeFocused()
  await page.keyboard.type('friday')
  await page.keyboard.press('Enter')
  await answered(page)
  await expect(sent(page)).toHaveText([said('TST-53', { put_away: { until: null, until_ms: new Date(2026, 11, 18, 8).getTime() } })])
  await expect(line(page, 'TST-52')).toBeFocused()
})

test('one is put away until a day, and asking back puts it away until the next update', async ({ page }) => {
  await openStill(page)
  await pause(page)
  const away = button(page, /^Snoozed \d/)
  await expect(away).toHaveText('Snoozed2, the next comes back on Saturday')
  await expect(away).toHaveAttribute('aria-expanded', 'false')
  await page.keyboard.press('h')
  await expect(page.getByRole('menuitem')).toHaveText(['Later today5:00 PM', 'TomorrowThu, 8:00 AM', 'MondayDec 21, 8:00 AM', 'Pick a day…', 'No dateUntil the next update'])
  await expect(page.locator('.pop')).toContainText('Activity brings the issue back early. Inbox tells you why.')
  await page.getByRole('menuitem', { name: /^Tomorrow/ }).click()
  await answered(page)
  await expect(sent(page)).toHaveText([said('TST-53', { put_away: { until: null, until_ms: new Date(2026, 11, 17, 8).getTime() } })])
  await expect(heard(page)).toHaveText('Snoozed TST-53. It comes back tomorrow at 8:00 AM. Opened TST-52.')
  await expect(line(page, 'TST-52')).toBeFocused()
  await expect(away).toHaveText('Snoozed3, the next comes back tomorrow at 8:00 AM')
  await pause(page)
  await button(page, 'Ask a question…').press('Enter')
  await expect(page.getByRole('dialog')).toContainText('agent-a gets your question at its next step. The issue stays in Triage until you accept or decline it.')
  await expect(button(page, 'Ask agent-a')).toBeDisabled()
  await page.keyboard.type('On battery too?')
  await page.keyboard.press('Meta+Enter')
  await answered(page)
  await expect(sent(page).last()).toHaveText(said('TST-52', { ask_back: { question: 'On battery too?' } }))
  await expect(line(page, 'TST-51')).toBeFocused()

  await pause(page)
  await away.press('Enter')
  await expect(away).toHaveAttribute('aria-expanded', 'true')
  await page.clock.runFor(100)
  const list = page.getByRole('listbox', { name: 'Snoozed' })
  await expect(list.getByRole('option')).toHaveCount(4)
  await expect(line(page, 'TST-53')).toContainText('Comes back tomorrow')
  await expect(line(page, 'TST-52')).toContainText('Until the next update')
  // It can be answered as any other, and the next one of that list comes then.
  await line(page, 'TST-53').click()
  await title(page, first)
  await pause(page)
  await page.keyboard.press('1')
  await answered(page)
  await expect(sent(page).last()).toHaveText(taken('TST-53'))
  await expect(line(page, 'TST-44')).toBeFocused()
  // An agent wrote to the one that is open: it stands among those that wait, and stays open.
  await meanwhile(page, 'comes-back')
  await page.clock.runFor(200)
  await title(page, 'Show the size of a file before it is opened')
  await expect(page.locator('.pane-item').first()).toContainText('TST-44')
  expect(await hasFocus(page)).toBe(true)
})

test('while Nonlinear doesn’t answer, no key and no button answers anything, and they say why', async ({ page }) => {
  await openStill(page)
  await pause(page)
  await meanwhile(page, 'away')
  await page.clock.runFor(50)
  for (const key of ['1', '2', '3', 'h']) {
    await page.keyboard.press(key)
    await pause(page)
  }
  await expect(page.locator('.pop')).toHaveCount(0)
  await button(page, 'Accept').click({ force: true })
  await answered(page)
  await expect(page.getByRole('tooltip')).toHaveText('Unavailable while Nonlinear isn’t responding')
  await expect(sent(page)).toHaveCount(0)
  await title(page, first)
})

test('if Nonlinear goes while somebody writes why not, the words stay and aren’t sent', async ({ page }) => {
  await openStill(page)
  await pause(page)
  await page.keyboard.press('2')
  await expect(page.getByRole('textbox', { name: 'Why not' })).toBeFocused()
  await page.keyboard.type('Not now')
  await meanwhile(page, 'away')
  await page.clock.runFor(50)
  await page.keyboard.press('Meta+Enter')
  await answered(page)
  await expect(page.getByRole('textbox', { name: 'Why not' })).toHaveValue('Not now')
  await expect(sent(page)).toHaveCount(0)
})

test('the first time it asks whether what agents find should wait here', async ({ page }) => {
  await openStill(page, 'TriageEmpty')
  await expect(page.getByText('Issues your agents find while working go straight to To do')).toBeVisible()
  await meanwhile(page, 'fails')
  await button(page, 'Require approval').press('Enter')
  await answered(page)
  await expect(page.locator('.refused')).toContainText('Not changed. Nonlinear isn’t running.')
  await meanwhile(page, 'works')
  await button(page, 'Require approval').press('Enter')
  await answered(page)
  await expect(sent(page).last()).toHaveText(JSON.stringify({ agents_wait: true }))
  await expect(page.getByText('Outside submissions and issues your agents find wait here for approval.')).toBeVisible()
  expect(await hasFocus(page)).toBe(true)
  // A press on the one that says no changes nothing for the agents.
  await openStill(page, 'TriageEmpty')
  await button(page, 'Keep current settings').click()
  await answered(page)
  await expect(sent(page).last()).toHaveText(JSON.stringify({ agents_wait: false }))
  await expect(page.getByText('go straight to To do. Outside submissions wait here.')).toBeVisible()
})

test('the last one is answered: the focus is on the page, and nothing is left behind', async ({ page }) => {
  await openStill(page, 'Triage', { many: '1' })
  await pause(page)
  await expect(page.getByText('1 issue needs your approval before an agent can start.')).toBeVisible()
  await button(page, 'Accept').press('Enter')
  await answered(page)
  await expect(page.getByRole('heading', { name: 'Nothing needs approval' })).toBeVisible()
  await expect(page.getByRole('main')).toBeFocused()
  await expect(heard(page)).toHaveText('Moved TST-1000 to To do. Nothing else is waiting.')
})

test('several teams with Triage have a part each, with the head of a group, and one answer leads into the next part', async ({ page }) => {
  // The list draws only what is in sight.
  await page.setViewportSize({ width: 1280, height: 1200 })
  await openStill(page, 'TriageTeams')
  await pause(page)
  const heads = page.locator('.triage-team')
  await expect(heads).toHaveText([/^Test team\s*7/, /^Website\s*2/, /^Phone\s*0/])
  await expect(page.locator('.pane-title')).toHaveText([/Found by your agents 5$/, /Sent from outside 2$/, /Found by your agents 1$/, /Sent from outside 1$/, /Nothing waiting$/])
  await expect(page.getByText('9 issues need your approval before agents can start.')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Triage rules for Test team' })).toHaveAttribute('href', '#rules-TST')
  // What one team wants to know, and the types that it has, are its own.
  await line(page, 'WEB-7').click()
  await pause(page)
  await expect(page.getByRole('link', { name: 'Triage rules for Website' })).toHaveAttribute('href', '#rules-WEB')
  await page.keyboard.press('1')
  await page.clock.runFor(100)
  await expect(page.getByRole('dialog', { name: 'Accept WEB-7: missing requirements' })).toContainText('Before moving this issue to To do, add a type.')
  await close(page)
  await line(page, 'TST-47').click()
  await pause(page)
  await page.keyboard.press('1')
  await answered(page)
  await expect(sent(page)).toHaveText([taken('TST-47')])
  await expect(line(page, 'WEB-7')).toBeFocused()
  await expect(heads.first()).toHaveText(/^Test team\s*6/)
})

test('the list gets narrow and wide with the window, also while it is open', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await open(page)
  const width = async () => Math.round((await page.locator('.triage-lists').boundingBox())?.width ?? 0)
  expect(await width()).toBe(390)
  await page.setViewportSize({ width: 960, height: 640 })
  await expect.poll(width).toBe(244)
  await page.setViewportSize({ width: 1440, height: 900 })
  await expect.poll(width).toBe(390)
})

test('with one team nothing stands above its lists', async ({ page }) => {
  await openStill(page)
  await pause(page)
  await expect(page.locator('.triage-team')).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Rules', exact: true })).toHaveAttribute('href', '#rules')
})

test('with several teams and nothing that waits, each says what happens there, and only who wasn’t asked yet is', async ({ page }) => {
  await openStill(page, 'TriageTeamsEmpty')
  await expect(page.getByText('Website: Issues your agents find while working go straight to')).toBeVisible()
  await button(page, 'Require approval').press('Enter')
  await answered(page)
  await expect(sent(page)).toHaveText([JSON.stringify({ agents_wait: true, team: 'WEB' })])
  await expect(page.getByRole('heading', { name: 'Nothing needs approval' })).toBeVisible()
  await expect(page.getByText('Website: Outside submissions and issues your agents find wait here')).toBeVisible()
  await expect(page.getByText('Phone: Issues your agents find go straight to To do.')).toBeVisible()
})

async function awayAndBack(page: Page) {
  await button(page, 'Look at something else').click()
  await answered(page)
  await button(page, 'Come back').click()
  await pause(page)
}

test('what was chosen for “Accept” stays with its issue, and where it goes too', async ({ page }) => {
  await openStill(page, 'Triage', { needs: 'priority' })
  await pause(page)
  await page.keyboard.press('1')
  await page.clock.runFor(100)
  await level(page, 'Low').press('Enter')
  await close(page)
  await line(page, 'TST-52').click()
  await pause(page)
  await button(page, 'To do Destination').click()
  await option(page, 'Backlog').click()
  await page.clock.runFor(100)
  await noneOpen(page)
  await awayAndBack(page)
  await line(page, 'TST-52').click()
  await pause(page)
  await expect(page.locator('.triage-to')).toContainText('Backlog')
  await line(page, 'TST-53').click()
  await pause(page)
  await expect(page.locator('.triage-to')).toContainText('To do')
  await button(page, 'Accept').press('Enter')
  await page.clock.runFor(100)
  await expect(level(page, 'Low')).toHaveAttribute('aria-checked', 'true')
  await expect(level(page, 'Low')).toBeFocused()
  await page.keyboard.press('Meta+Enter')
  await answered(page)
  await answered(page)
  await expect(sent(page)).toHaveText([given([{ field: 'priority', from: 0, to: 4 }]), taken('TST-53')])
})

test('an answer that waits for what was missing is known also after the page was left', async ({ page }) => {
  await openStill(page, 'Triage', { needs: 'priority' })
  await pause(page)
  await meanwhile(page, 'holds')
  await page.keyboard.press('1')
  await page.clock.runFor(100)
  await level(page, 'Low').press('Enter')
  await page.keyboard.press('Meta+Enter')
  await answered(page)
  await expect(line(page, 'TST-53')).toHaveCount(0)
  await awayAndBack(page)
  await expect(line(page, 'TST-53')).toHaveCount(0)
  await expect(page.getByText('6 issues need your approval before agents can start.')).toBeVisible()
  await meanwhile(page, 'answers')
  await answered(page)
  await answered(page)
  await expect(sent(page)).toHaveText([given([{ field: 'priority', from: 0, to: 4 }]), taken('TST-53')])
  await expect(line(page, 'TST-53')).toHaveCount(0)
  await expect(lost(page)).toHaveCount(0)
})

test('what was chosen for an issue that somebody else answers stays in sight', async ({ page }) => {
  await openStill(page, 'Triage', { needs: 'priority' })
  await pause(page)
  await page.keyboard.press('1')
  await page.clock.runFor(100)
  await level(page, 'Low').press('Enter')
  await close(page)
  await meanwhile(page, 'open-gone')
  await answered(page)
  await expect(lost(page)).toContainText('Priority: Low')
  await expect(lost(page)).toContainText('what you chose for TST-53, which is no longer in Triage')
})

test('a no to a suggestion is said also after another issue was opened', async ({ page }) => {
  await openStill(page)
  await pause(page)
  await meanwhile(page, 'holds')
  await use(page)
  await line(page, 'TST-52').click()
  await pause(page)
  await meanwhile(page, 'fails')
  await meanwhile(page, 'answers')
  await answered(page)
  await expect(page.locator('.toast')).toContainText('Priority High wasn’t set on TST-53.')
})

test('a no to a suggestion is said also when that suggestion disappears before the answer comes', async ({ page }) => {
  for (const all of [false, true]) {
    await openStill(page)
    await pause(page)
    await meanwhile(page, 'holds')
    await use(page, 'Label Database')
    await meanwhile(page, 'suggestion-gone')
    if (all) await meanwhile(page, 'suggestion-gone')
    await page.clock.runFor(100)
    await expect(page.getByRole('listitem', { name: 'Label Database' })).toHaveCount(0)
    await meanwhile(page, 'fails')
    await meanwhile(page, 'answers')
    await answered(page)
    await expect(page.locator('.toast')).toContainText('Label Database wasn’t set on TST-53.')
    await expect(page.locator('.toast')).toContainText('Nonlinear isn’t running.')
  }
})

test('putting away never writes over somebody who did it meanwhile', async ({ page }) => {
  await openStill(page)
  await pause(page)
  await page.keyboard.press('h')
  await page.clock.runFor(100)
  await meanwhile(page, 'open-away')
  await page.clock.runFor(100)
  await page.getByRole('menuitem', { name: /^Tomorrow/ }).press('Enter')
  await answered(page)
  await expect(page.locator('.toast')).toContainText('Couldn’t save your answer for TST-53. It’s snoozed.')
  await expect(page.locator('.toast')).toContainText('TST-53 was snoozed while you were reviewing it.')
})

test('asking back never puts away over somebody who did it meanwhile, and the question stays', async ({ page }) => {
  await openStill(page)
  await pause(page)
  await button(page, 'Ask a question…').press('Enter')
  await page.clock.runFor(100)
  await page.keyboard.type('Which ones?')
  await meanwhile(page, 'open-away')
  await page.clock.runFor(100)
  await page.keyboard.press('Meta+Enter')
  await answered(page)
  await expect(page.locator('.toast')).toContainText('TST-53 was snoozed while you were reviewing it.')
  await line(page, 'TST-53').click()
  await pause(page)
  await button(page, 'Resume question…').press('Enter')
  await expect(page.getByRole('textbox', { name: 'Your question' })).toHaveValue('Which ones?')
})

test('a no to the first question is said also after the page was left', async ({ page }) => {
  await openStill(page, 'TriageEmpty')
  await meanwhile(page, 'holds')
  await button(page, 'Require approval').press('Enter')
  await answered(page)
  await button(page, 'Look at something else').click()
  await answered(page)
  await meanwhile(page, 'fails')
  await meanwhile(page, 'answers')
  await answered(page)
  await expect(page.locator('.toast')).toContainText('Your Triage settings haven’t changed.')
})

test('if the status that was chosen for “Accept” goes, that is said before the press', async ({ page }) => {
  await openStill(page)
  await pause(page)
  await button(page, 'To do Destination').click()
  await option(page, 'Backlog').click()
  await page.clock.runFor(100)
  await expect(page.locator('.triage-to')).toContainText('and agents can’t start work yet.')
  await meanwhile(page, 'backlog-hidden')
  await answered(page)
  await expect(page.locator('.triage-to')).toContainText('This team no longer shows Backlog, the status you chose.')
  await expect(page.locator('.triage-to')).toContainText('To do')
})

for (const how of ['declined', 'called a duplicate', 'put away'] as const) {
  test(`what was chosen for “Accept” ${how === 'put away' ? 'stays with an issue that is put away' : `goes with an issue that the owner ${how}`}`, async ({ page }) => {
    await openStill(page, 'Triage', { needs: 'priority' })
    await pause(page)
    await page.keyboard.press('1')
    await page.clock.runFor(100)
    await level(page, 'Low').press('Enter')
    await close(page)
    await pause(page)
    await page.keyboard.press(how === 'declined' ? '2' : how === 'put away' ? 'h' : '3')
    await page.clock.runFor(200)
    if (how === 'declined') {
      await page.keyboard.type('Not now')
      await page.keyboard.press('Meta+Enter')
    } else await page.getByRole('menuitem', { name: how === 'put away' ? /^Tomorrow/ : /TST-21/ }).click()
    await answered(page)
    await answered(page)
    await expect(sent(page)).toHaveCount(1)
    await expect(lost(page)).toHaveCount(0)
    if (how !== 'put away') return
    await button(page, /^Snoozed \d/).press('Enter')
    await line(page, 'TST-53').click()
    await pause(page)
    await button(page, 'Accept').press('Enter')
    await page.clock.runFor(100)
    await expect(level(page, 'Low')).toHaveAttribute('aria-checked', 'true')
  })
}

test('a grouped-label suggestion names its group, also when another grouped label came meanwhile', async ({ page }) => {
  await openStill(page)
  await pause(page)
  await meanwhile(page, 'grouped-suggestion')
  await answered(page)
  const item = page.getByRole('listitem', { name: 'Label Kind › Bug' })
  await expect(item).toBeVisible()
  await expect(item).toContainText('Kind › Bug')
  await meanwhile(page, 'grouped-label-comes')
  await page.clock.runFor(1_600)
  await use(page, 'Label Kind › Bug')
  await expect(sent(page)).toHaveCount(0)
  await expect(idea(page, 'Label Kind › Bug')).toHaveText('Label is Kind › Idea now. Press “Use it” again to add Kind › Bug.')
  await use(page, 'Label Kind › Bug')
  await expect(sent(page)).toHaveText([settle('label-1', true, { add: [2], remove: [] })])
})
