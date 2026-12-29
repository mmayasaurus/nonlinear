import { expect, test, type Page } from '@playwright/test'
import { expectNoBarriers, heldIn, palettes, pointAt, press, sayHeld } from './gallery.ts'
import { expectBigEnough, expectNothingCutOff } from './well-made.ts'

// Triage, in the gallery: what the agents found and what came from outside waits for a yes.

const all = ['Triage', 'TriageOutside', 'TriagePutAway', 'TriageOnlyAway', 'TriageEmpty', 'TriageQuiet']
/** Longer than the keys rest after an answer. */
const PAUSE = 450
const AT = new Date('2026-12-16T14:00:00') // a Wednesday

async function open(page: Page, only = 'Triage', look: Record<string, string> = {}): Promise<string[]> {
  const said: string[] = []
  await sayHeld(page)
  page.on('console', (message) => said.push(`${message.type()}: ${message.text()}`))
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
const lost = (page: Page) => page.getByRole('region', { name: 'You were writing' })
const refused = (page: Page) => page.locator('.opened-foot .refused')
const meanwhile = (page: Page, what: string) => page.evaluate((does) => window.dispatchEvent(new CustomEvent('gallery-do', { detail: does })), what)
const said = (id: string, answer: object) => JSON.stringify({ id, ...answer })
const taken = (id: string, to = 'To do') => said(id, { take: { to } })
/** The focus is somewhere on the page, and never nowhere. */
const hasFocus = (page: Page) => page.evaluate(() => document.activeElement !== null && document.activeElement !== document.body)

const first = 'Pictures in old issues don’t come over'
const second = 'A claim ends when the Mac goes to sleep'

for (const { theme, mode } of palettes) {
  const isUsual = theme === palettes[0]?.theme
  test(`${theme}, ${mode}: Triage can be read, and has nothing to complain about`, async ({ page }) => {
    test.slow()
    for (const only of isUsual ? all : ['Triage']) {
      const complaints = await open(page, only, { theme, mode })
      await expect(page.locator('.pane-item, .empty').first()).toBeVisible()
      await expectNoBarriers(page)
      expect(complaints, only).toEqual([])
    }
    if (!isUsual) return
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
    await open(page, 'Triage', { mode: 'light', ...look })
    for (const [key, what] of [['2', 'why-not'], ['3', 'duplicate'], ['h', 'until']] as const) {
      await page.keyboard.press(key)
      await expect(page.locator('.pop')).toBeVisible()
      await expectNothingCutOff(page, what)
      await picture(page, `${what}-${name}`)
      await page.keyboard.press('Escape')
      await expect(page.locator('.pop')).toHaveCount(0)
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
  await expect(page.getByText('7 wait for your yes. No agent begins on them before that.')).toBeVisible()
  await expect(page.locator('.pane-title')).toHaveText(['Found by your agents 5', 'Sent from outside 2'])
  await expect(line(page, 'TST-53')).toContainText('agent-c, TST-53')
  await expect(line(page, 'TST-53')).toContainText('Found while at TST-21')
  await expect(line(page, 'TST-48')).toContainText('From outside')
  await title(page, first)
  await expect(page.getByText('agent-c found this')).toBeVisible()
  await expect(page.getByRole('link', { name: 'TST-53, while at work on TST-21' })).toBeVisible()
  await expect(page.locator('.triage-means li')).toHaveText(['Every picture in an old issue is here after the import', 'What couldn’t be fetched is named in the report'])
  await expect(page.getByText('agent-c goes on with TST-21 in the meantime.')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Suggestions' })).toMatchAriaSnapshot(`
    - region "Suggestions":
      - heading "Suggestions" [level=3]
      - text: Nothing changes until you press
      - list:
        - listitem "Label Database":
          - paragraph: Label Database
          - paragraph:
            - button "4 of the 5 most similar issues"
            - text: have it.
          - button "Use it, Label Database"
          - button "No, not this, Label Database"
        - listitem "Priority High":
          - paragraph: Priority High
          - paragraph: "agent-b: “Once the other tracker is closed, nobody can fetch them any more.”"
          - button "Use it, Priority High"
          - button "No, not this, Priority High"
  `)
  await expect(page.getByRole('group', { name: 'Your answer' }).getByRole('button')).toHaveText(['Take it1', 'Decline…2', 'Duplicate…3', 'Put away…H', 'Ask back…'])
  // Somebody outside sent this: its text is no order to anybody, and only a text.
  await option(page, /Let me sort the list by age/).click()
  await expect(page.getByText('visitor-a sent this')).toBeVisible()
  await expect(page.locator('.opened-main .outside-mark')).toBeVisible()
  await expect(button(page, 'Priority Priority')).toBeVisible()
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
  await expect(page.getByText('6 wait for your yes.')).toBeVisible()
  await expect(heard(page)).toHaveText('TST-53 goes to To do. TST-52 is open now.')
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

  await pointAt(page, button(page, 'Take it'))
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
  await expect(page.getByText('50 wait for your yes.')).toBeVisible()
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
      await expect(page.getByRole('textbox', { name: 'Type a day' })).toBeFocused()
      await page.keyboard.type('friday')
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
  await expect(sent(page).nth(8)).toHaveText(said('TST-992', { put_away: { until: '2026-12-18' } }))
  // Nothing waits any more, and the five that were put away are still to be found.
  await expect(page.getByRole('heading', { name: 'Nothing waits for your yes' })).toBeVisible()
  await expect(heard(page)).toContainText('Nothing else waits.')
  await expect(button(page, /^Put away/)).toHaveText(/5, the next comes back on Friday/)
})

test('declining asks why, keeps the words when the window is closed, and tells the one who found it', async ({ page }) => {
  await openStill(page)
  await pause(page)
  await button(page, 'Decline…').click()
  const dialog = page.getByRole('dialog', { name: 'Why not TST-53?' })
  await expect(dialog).toContainText('agent-c reads it at its next step.')
  await expect(button(page, 'Decline it')).toBeDisabled()
  await page.keyboard.type('We leave the pictures where they are.')
  // Digits and letters are words here.
  await page.keyboard.type(' 1 2 3 h')
  await page.keyboard.press('Escape')
  await page.clock.runFor(100)
  await expect(dialog).toHaveCount(0)
  await expect(button(page, 'Go on declining…')).toBeFocused()
  await expect(sent(page)).toHaveCount(0)
  await button(page, 'Go on declining…').press('Enter')
  await expect(page.getByRole('textbox', { name: 'Why not' })).toHaveValue('We leave the pictures where they are. 1 2 3 h')
  await button(page, 'Decline it').click()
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
  await expect(page.locator('.toast')).toContainText('TST-53 waits for your answer again.')
  await expect(page.locator('.toast')).toContainText('Nonlinear isn’t running.')
  await expect(lost(page)).toHaveCount(0)
  await pause(page)
  await page.keyboard.press('ArrowUp')
  await title(page, first)
  await expect(refused(page)).toContainText('Your answer didn’t get there. Nonlinear isn’t running. Try again in a moment. What you wrote is still here.')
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
  await expect(lost(page)).toContainText('why you decline TST-53, which isn’t in Triage any more')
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
  await button(page, 'Take it').focus()
  await meanwhile(page, 'second-gone')
  await meanwhile(page, 'open-gone')
  await pause(page)
  await expect(line(page, 'TST-51')).toBeFocused()
  await expect(heard(page)).toHaveText('TST-53 isn’t in Triage any more.')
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
  await expect(page.getByRole('listbox', { name: 'Put away' })).toHaveCount(0)
  await expect(line(page, 'TST-44')).toBeFocused()

  // The last one that waits goes, and what is put away is folded.
  await openStill(page, 'Triage', { few: '' })
  await pause(page)
  await line(page, 'TST-53').focus()
  await meanwhile(page, 'open-gone')
  await page.clock.runFor(1_500)
  await expect(page.getByRole('listbox')).toHaveCount(0)
  await expect(page.getByRole('main')).toBeFocused()
  await expect(button(page, /^Put away \d/)).toBeVisible()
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
  await button(page, 'Take it').focus()
  await meanwhile(page, 'open-gone')
  await page.clock.runFor(100)
  await expect(page.getByText('This isn’t here any more.')).toBeVisible()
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
  await expect(lost(page)).toContainText('why you decline TST-52, which isn’t in Triage any more')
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
  await expect(page.getByText('8 wait for your yes.')).toBeVisible()
})

test('it can go to the backlog, where no agent begins on it yet, and that is said', async ({ page }) => {
  await openStill(page)
  await pause(page)
  await expect(page.locator('.triage-to')).toContainText('and an agent can begin on it.')
  await page.getByRole('button', { name: /Where it goes/ }).click()
  await option(page, 'Backlog').click()
  await page.clock.runFor(100)
  await expect(page.locator('.triage-to')).toContainText('and no agent begins on it yet.')
  await pause(page)
  await page.keyboard.press('1')
  await answered(page)
  await expect(sent(page)).toHaveText([taken('TST-53', 'Backlog')])
  // Nothing is carried over to the next one.
  await expect(page.locator('.triage-to')).toContainText('and an agent can begin on it.')
})

test('what the team needs to know is asked for right there, and the focus is at the first of it', async ({ page }) => {
  await openStill(page, 'Triage', { needs: 'priority,project,done_means' })
  await pause(page)
  await page.keyboard.press('1')
  await page.clock.runFor(50)
  // It has a project and its lines already.
  const lacks = page.locator('.triage-lacks')
  await expect(lacks).toHaveText('Before TST-53 can leave Triage, it needs a priority.')
  await expect(sent(page)).toHaveCount(0)
  await expect(page.locator('[data-need=priority] button')).toBeFocused()
  await page.keyboard.press('Enter')
  await option(page, 'High').click()
  await answered(page)
  await expect(lacks).toHaveText('')
  await expect(sent(page)).toHaveText([JSON.stringify({ edit: [{ what: { issue: 'TST-53' }, changes: [{ field: 'priority', from: 0, to: 2 }] }] })])
  await pause(page)
  await page.keyboard.press('1')
  await answered(page)
  await expect(sent(page).last()).toHaveText(taken('TST-53'))
  // The next one has none of the three. What can't be given here is on its own page.
  await pause(page)
  await page.keyboard.press('1')
  await page.clock.runFor(50)
  await expect(lacks).toHaveText('Before TST-52 can leave Triage, it needs a project, a priority and a line of “Done means”. You can add the rest on its own page.')
  await expect(page.locator('[data-need=project] button')).toBeFocused()
  // Any other answer is free.
  await page.keyboard.press('2')
  await expect(page.getByRole('dialog')).toBeVisible()
})

test('a value that somebody changes while its choices are open is said as it was seen', async ({ page }) => {
  await openStill(page)
  await pause(page)
  await page.locator('[data-need=priority] button').click()
  await expect(option(page, 'Low')).toBeVisible()
  await meanwhile(page, 'priority-changes')
  await page.clock.runFor(50)
  await option(page, 'Low').click()
  await answered(page)
  await expect(sent(page)).toHaveText([JSON.stringify({ edit: [{ what: { issue: 'TST-53' }, changes: [{ field: 'priority', from: 0, to: 4 }] }] })])
  // So the server asks, and nothing is written over.
  await expect(page.locator('[data-need=priority] .picker-button')).toHaveText('Urgent')
})

test('a suggestion opens the issues that it counted, one press takes it and one turns it down', async ({ page }) => {
  await openStill(page)
  await pause(page)
  await button(page, '4 of the 5 most similar issues').click()
  await expect(page.getByRole('menuitem')).toHaveCount(5)
  await expect(page.getByRole('menuitem').first()).toContainText('Bring issues over from another tracker')
  await page.keyboard.press('Escape')
  await pause(page)
  await button(page, 'Use it, Label Database').press('Enter')
  await answered(page)
  const settle = (suggestion: string, take: boolean) => JSON.stringify({ settle: { id: 'TST-53', suggestion, take } })
  await expect(sent(page)).toHaveText([settle('label-4', true)])
  await expect(page.locator('.triage-picks')).toContainText('Database')
  // Its line went, and the next one has the focus. That one isn't pressed by a second Enter.
  await expect(page.getByRole('listitem', { name: 'Priority High' })).toBeFocused()
  await page.keyboard.press('Enter')
  await button(page, 'No, not this, Priority High').press('Enter')
  await answered(page)
  await expect(sent(page)).toHaveText([settle('label-4', true), settle('said-7', false)])
  await expect(page.getByRole('heading', { name: 'Suggestions' })).toHaveCount(0)
  await expect(page.locator('[data-need=priority] .picker-button')).toHaveText('Priority')
  expect(await hasFocus(page)).toBe(true)
})

test('a suggestion that is refused stays, and says so', async ({ page }) => {
  await openStill(page)
  await pause(page)
  await meanwhile(page, 'fails')
  await button(page, 'Use it, Priority High').click()
  await answered(page)
  await expect(page.locator('.triage-ideas .refused')).toHaveText('Nothing was changed. Nonlinear isn’t running. Try again in a moment.')
  await expect(page.getByRole('listitem', { name: 'Priority High' })).toBeVisible()
  await expect(page.locator('[data-need=priority] .picker-button')).toHaveText('Priority')
})

test('one is put away until a day, and asking back puts it away until somebody writes', async ({ page }) => {
  await openStill(page)
  await pause(page)
  const away = button(page, /^Put away \d/)
  await expect(away).toHaveText('Put away2, the next comes back on Saturday')
  await expect(away).toHaveAttribute('aria-expanded', 'false')
  await page.keyboard.press('h')
  await expect(page.getByRole('menuitemradio').first()).toHaveText('TomorrowThu, December 17')
  await page.getByRole('menuitemradio', { name: /^Tomorrow/ }).click()
  await answered(page)
  await expect(sent(page)).toHaveText([said('TST-53', { put_away: { until: '2026-12-17' } })])
  await expect(heard(page)).toHaveText('TST-53 is put away. It comes back tomorrow. TST-52 is open now.')
  await expect(line(page, 'TST-52')).toBeFocused()
  await expect(away).toHaveText('Put away3, the next comes back tomorrow')
  await pause(page)
  await button(page, 'Ask back…').press('Enter')
  await expect(page.getByRole('dialog')).toContainText('Until somebody writes, TST-52 is put away.')
  await page.keyboard.type('On battery too?')
  await page.keyboard.press('Meta+Enter')
  await answered(page)
  await expect(sent(page).last()).toHaveText(said('TST-52', { ask_back: { question: 'On battery too?' } }))
  await expect(line(page, 'TST-51')).toBeFocused()

  await pause(page)
  await away.press('Enter')
  await expect(away).toHaveAttribute('aria-expanded', 'true')
  await page.clock.runFor(100)
  const list = page.getByRole('listbox', { name: 'Put away' })
  await expect(list.getByRole('option')).toHaveCount(4)
  await expect(line(page, 'TST-53')).toContainText('Comes back tomorrow')
  await expect(line(page, 'TST-52')).toContainText('Comes back when somebody writes')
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
  await button(page, 'Take it').click({ force: true })
  await answered(page)
  await expect(page.getByRole('tooltip')).toHaveText('Not while Nonlinear doesn’t answer')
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
  await expect(page.getByText('Right now that goes straight to To do')).toBeVisible()
  await meanwhile(page, 'fails')
  await button(page, 'Yes, let it wait here first').press('Enter')
  await answered(page)
  await expect(page.locator('.refused')).toContainText('Not changed. Nonlinear isn’t running.')
  await meanwhile(page, 'works')
  await button(page, 'Yes, let it wait here first').press('Enter')
  await answered(page)
  await expect(sent(page).last()).toHaveText(JSON.stringify({ agents_wait: true }))
  await expect(page.getByText('waits here, and no agent begins on it before your yes.')).toBeVisible()
  expect(await hasFocus(page)).toBe(true)
  // A press on the one that says no changes nothing for the agents.
  await openStill(page, 'TriageEmpty')
  await button(page, 'Leave it as it is').click()
  await answered(page)
  await expect(sent(page).last()).toHaveText(JSON.stringify({ agents_wait: false }))
  await expect(page.getByText('goes straight to To do. What somebody sends from outside waits here.')).toBeVisible()
})

test('the last one is answered: the focus is on the page, and nothing is left behind', async ({ page }) => {
  await openStill(page, 'Triage', { many: '1' })
  await pause(page)
  await expect(page.getByText('1 waits for your yes. No agent begins on it before that.')).toBeVisible()
  await button(page, 'Take it').press('Enter')
  await answered(page)
  await expect(page.getByRole('heading', { name: 'Nothing waits for your yes' })).toBeVisible()
  await expect(page.getByRole('main')).toBeFocused()
  await expect(heard(page)).toHaveText('TST-1000 goes to To do. Nothing else waits.')
})
