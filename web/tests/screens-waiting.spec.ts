import { expect, test, type Locator, type Page } from '@playwright/test'
import { expectNoBarriers, heldIn, inLooks, pointAt, press, twoPalettes, typeBehind, until } from './gallery.ts'
import { isOnlySlow } from './said.ts'
import { expectNothingCutOff } from './well-made.ts'

const all = ['WaitingAsk', 'WaitingCheck', 'WaitingGone', 'WaitingLines', 'WaitingSaid', 'WaitingNotice', 'WaitingEmpty', 'Inbox', 'InboxCircle', 'InboxEmpty', 'MyIssues', 'BrainPage', 'TeamSwitch', 'ProjectNew', 'ProjectSettings']

/** Opens one of the screens alone, and gives back everything that the page says. A press that
    was held back is said too: see src/parts/press.ts. */
async function open(page: Page, only: string, look: Record<string, string> = {}): Promise<string[]> {
  const said: string[] = []
  await page.addInitScript(() => {
    window.addEventListener('nonlinear-press-held', (event) => {
      const { why, on } = (event as CustomEvent<{ why: string; on: string }>).detail
      console.info(`A press was held back (${why}): ${on}`)
    })
  })
  page.on('console', (message) => { if (!isOnlySlow(message)) said.push(`${message.type()}: ${message.text()}`) })
  page.on('pageerror', (error) => said.push(`error: ${error.message}`))
  const query = new URLSearchParams({ only, ...look })
  await page.goto(`http://127.0.0.1:${process.env['GALLERY_PORT'] ?? ''}/gallery.html?${query.toString()}`)
  await expect(page.locator('.one-screen')).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  return said
}

/** The list at the left places its lines itself, and measures each one once it is drawn. Until
    they stand still, one can lie over another, and nobody can say what is behind its words. */
async function standsStill(page: Page) {
  await page.evaluate(
    () =>
      new Promise<void>((done) => {
        let [before, same] = ['', 0]
        const look = () => {
          const now = [...document.querySelectorAll('.pane-list [role=option]')].map((one) => Math.round(one.getBoundingClientRect().top)).join()
          same = now === before ? same + 1 : 0
          before = now
          if (same >= 3) done()
          else requestAnimationFrame(look)
        }
        requestAnimationFrame(look)
      }),
  )
}

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true })
const field = (page: Page, name: string) => page.getByRole('textbox', { name, exact: true })
const option = (page: Page, name: RegExp) => page.getByRole('option', { name })
const title = (page: Page, name: string) => expect(page.getByRole('heading', { level: 2, name, exact: true })).toBeVisible()
/** Everything that went to the server, in its order. */
const sent = (page: Page) => page.getByRole('list', { name: 'What was sent' }).getByRole('listitem')
/** What the window would say isn't saved. */
const notSaved = (page: Page) => page.getByRole('list', { name: 'What isn’t saved' }).getByRole('listitem')
const lost = (page: Page) => page.getByRole('region', { name: 'Unsent draft' })
/** Something that an agent or the server does meanwhile. */
const meanwhile = (page: Page, what: string) => page.evaluate((does) => window.dispatchEvent(new CustomEvent('gallery-do', { detail: does })), what)
/** The same while the owner types, and these letters come right behind it: see `typeBehind`. */
const typesOn = (page: Page, what: string, isDrawn: () => Promise<unknown>, letters: string) => typeBehind(page, () => meanwhile(page, what), isDrawn, letters)
/** The keys that got to the page itself, where one could be a shortcut. Call `hearsKeys` first. */
const hearsKeys = (page: Page) =>
  page.evaluate(() => {
    const got: string[] = []
    Object.assign(window, { keysOfThePage: got })
    window.addEventListener('keydown', ({ key, target }) => {
      if (target instanceof Element && !target.closest('input, textarea')) got.push(key)
    })
  })
const keysOfThePage = (page: Page) => page.evaluate(() => (window as unknown as { keysOfThePage: string[] }).keysOfThePage)
/** Something is on its way: its button says so. */
const working = (page: Page) => page.getByRole('progressbar', { name: 'Working on it' })
const lookAway = async (page: Page) => {
  await button(page, 'Look at something else').click()
  await button(page, 'Come back').click()
}
const answer = (ask: number, words: string) => JSON.stringify({ owner: { answer: { ask, answer: words } } })
const verdict = (pass: boolean, text: string) => JSON.stringify({ check: { id: 'TST-6', pass, text } })
const edit = (what: object, field: string, from: unknown, to: unknown) => JSON.stringify({ edit: [{ what, changes: [{ field, from, to }] }] })

/** How long the made-up server takes, in milliseconds, where a test does something while an
    answer is on its way. Long enough that a busy Mac still gets its keys in before it comes. */
const WHILE = '1200'

const question = 'Should answered questions stay in the inbox for a day?'
const own = 'Or write your own answer'

for (const { theme, mode } of twoPalettes) {
  test(`${theme}, ${mode}: the screens can be read, and have nothing to complain about`, async ({ page }) => {
    test.slow()
    for (const only of all) {
      const said = await open(page, only, { theme, mode })
      await standsStill(page)
      await expectNoBarriers(page)
      expect(said, only).toEqual([])
    }
    await open(page, 'WaitingCheck', { theme, mode })
    await button(page, 'Send back…').click()
    await field(page, 'What is missing?').fill('The card still shows it.')
    await expectNoBarriers(page)
  })
}

test('a choice is answered with its first line, the pick is marked, and what was passed on isn’t in the number', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await open(page, 'WaitingAsk')
  await expect(page.getByText('4 items, the oldest since yesterday')).toBeVisible()
  await expect(page.getByRole('option', { name: 'Answers relayed by agents' })).toBeDisabled()
  const pick = button(page, /^Keep them for a day/)
  await expect(pick).toContainText('agent-b’s pick')
  await expect(button(page, /^Remove them right away/)).not.toContainText('pick')
  // The field for own words ends where the choices end.
  const endOf = async (one: Locator) => {
    const box = await one.boundingBox()
    return Math.round((box?.x ?? 0) + (box?.width ?? -1))
  }
  expect(await endOf(page.locator('.question .field-box'))).toBe(await endOf(pick))
  // Words beside a choice aren't sent with it, and stay.
  await field(page, own).fill('Only for an hour')
  await pick.click()
  await expect(sent(page)).toHaveText([answer(15, 'Keep them for a day')])
  // One thing less waits. The next one has the keyboard and is open, and that is said.
  await expect(page.getByText('3 items, the oldest since yesterday')).toBeVisible()
  await expect(option(page, /The import failed/)).toBeFocused()
  await title(page, 'The import failed three times. Keep trying, or hand it over?')
  await expect(page.getByRole('status').filter({ hasText: 'Answer sent. Next: agent-c, The import failed three times.' })).toHaveCount(1)
  await expect(lost(page)).toContainText('Only for an hour')
  await expect(lost(page)).toContainText(`as an answer to “${question}”, which is over`)
  // The one before is over, and shows what was answered.
  await option(page, new RegExp(question.slice(0, 20))).click()
  await title(page, question)
  await expect(page.locator('.opened').getByText('Keep them for a day')).toBeVisible()
  await expect(page.locator('.opened').getByRole('textbox')).toHaveCount(0)

  // An answer that an agent passed on can be taken back, and then the question waits again.
  await option(page, /OK to remove 3 finished worktrees/).click()
  await button(page, 'That’s not what I said').click()
  await expect(field(page, 'Your answer')).toBeVisible()
  await expect(sent(page)).toHaveText([answer(15, 'Keep them for a day'), JSON.stringify({ owner: { reject_report: { ask: 6 } } })])
  await expect(page.getByText('4 items, the oldest since yesterday')).toBeVisible()
  await expect(page.getByRole('option', { name: 'Answers relayed by agents' })).toHaveCount(0)
})

test('“Yes, I said that” sends the same words as the owner’s own answer', async ({ page }) => {
  await open(page, 'WaitingSaid')
  await button(page, 'Yes, I said that').click()
  await expect(sent(page)).toHaveText([answer(6, 'Yes, remove them.')])
  await option(page, /OK to remove 3 finished worktrees/).click()
  await expect(page.getByText('You answered')).toBeVisible()
})

test('an agent that didn’t say what the answer was can’t have a sentence of the program’s confirmed as the owner’s', async ({ page }) => {
  await open(page, 'WaitingAsk')
  await field(page, own).fill('Only for an hour')
  await meanwhile(page, 'passed-on-no-words')
  await expect(page.getByText('agent-b says you answered in chat but didn’t include your answer.')).toBeVisible()
  await expect(button(page, 'Yes, I said that')).toHaveCount(0)
  await expect(page.locator('.opened')).not.toContainText('Answered in chat')
  // The owner says it themselves, with what they had begun to write.
  await expect(field(page, own)).toHaveValue('Only for an hour')
  await expect(lost(page)).toHaveCount(0)
  await button(page, 'Answer').click()
  await expect(sent(page)).toHaveText([answer(15, 'Only for an hour')])
  // Only once the next one has opened by itself.
  await expect(page.getByRole('heading', { name: /^The import failed three times/ })).toBeVisible()
  await option(page, new RegExp(question.slice(0, 20))).click()
  await expect(page.locator('.passed-on')).toContainText('You answered')
  await expect(page.locator('.passed-on')).toContainText('Only for an hour')
})

test('a button that is pressed by keyboard never leaves the focus on nothing', async ({ page }) => {
  const enter = async (name: string) => {
    await button(page, name).focus()
    await page.keyboard.press('Enter')
  }
  await open(page, 'WaitingSaid')
  await enter('Yes, I said that')
  // Nothing waits below it, so the nearest one above has the focus.
  await expect(option(page, /Undo anything/)).toBeFocused()
  await option(page, /OK to remove 3 finished worktrees/).click()
  await expect(page.locator('.passed-on')).toContainText('You answered')
  // One button that changes its words keeps the focus.
  await enter('Change answer')
  await expect(button(page, 'Leave it as it is')).toBeFocused()
  // What has opened comes next, and not the way out of the page.
  await page.keyboard.press('Tab')
  await expect(page.locator('.question').getByRole('link')).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(field(page, 'Your answer')).toBeFocused()
  await enter('Leave it as it is')
  await expect(button(page, 'Change answer')).toBeFocused()

  await open(page, 'WaitingNotice')
  await enter('Close for now')
  await expect(page.getByRole('option', { name: 'From Nonlinear' })).toHaveCount(0)
  await expect(option(page, /agent-b/)).toBeFocused()

  // What is open again waits again, so its own line has the focus.
  await open(page, 'WaitingSaid')
  await enter('That’s not what I said')
  await expect(field(page, 'Your answer')).toBeVisible()
  await expect(option(page, /OK to remove 3 finished worktrees/)).toBeFocused()
})

test('with the keyboard alone: to the list, along it, and an answer in own words that is sent once', async ({ page }) => {
  await open(page, 'WaitingAsk', { slow: WHILE })
  for (let i = 0; i < 6 && !(await option(page, /agent-b/).evaluate((one) => one === document.activeElement)); i++) await page.keyboard.press('Tab')
  await expect(option(page, /agent-b/)).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await title(page, 'The import failed three times. Keep trying, or hand it over?')
  await expect(page.locator('.choice')).toHaveCount(0)
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  await expect(field(page, 'Your answer')).toBeFocused()
  await page.keyboard.type('Hand it over,')
  await page.keyboard.press('Enter')
  await page.keyboard.type('and write down why.')
  // The second press comes while the first one is on its way. What is typed then is a new draft.
  await page.keyboard.press('Meta+Enter')
  await page.keyboard.press('Meta+Enter')
  await page.keyboard.type(' And tell me.')
  await expect(option(page, /agent-c/)).toContainText('You: “Hand it over')
  // Not at the end of the list, among what is over: on the next one that waits.
  await expect(option(page, /agent-e/)).toBeFocused()
  await expect(sent(page)).toHaveText([answer(21, 'Hand it over,\nand write down why.')])
  await expect(lost(page)).toContainText('Hand it over,and write down why. And tell me.')
})

test('what is being written stays: beside another thing, on another page, and when the server says no', async ({ page }) => {
  await open(page, 'WaitingAsk')
  await expect(button(page, 'Answer')).toBeDisabled()
  await field(page, own).fill('Only for an hour')
  // A press on a line and then on a field: the keys are the owner's at once, and don't rest.
  await option(page, /Undo anything/).click()
  await field(page, 'What you saw').click()
  await page.keyboard.type('It works')
  await button(page, 'Look at something else').click()
  await button(page, 'Come back').click()
  await expect(field(page, 'What you saw')).toHaveValue('It works')
  await option(page, new RegExp(question.slice(0, 20))).click()
  await expect(field(page, own)).toHaveValue('Only for an hour')

  await meanwhile(page, 'fails')
  await button(page, 'Answer').click()
  const said = page.locator('.refused')
  await expect(said).toHaveText('Not sent. Nonlinear isn’t running. Try again in a moment. What you wrote is still here.')
  await expect(field(page, own)).toHaveValue('Only for an hour')
  await expect(field(page, own)).toBeEditable()
  // The no of one question never stands at another one, or at a check.
  await option(page, /The import failed/).click()
  await expect(said).toHaveText('')
  await option(page, /Undo anything/).click()
  await button(page, 'Accept').click()
  await expect(page.locator('.refused')).toContainText('Not sent. Nonlinear isn’t running.')
  await expect(field(page, 'What you saw')).toHaveValue('It works')
  // What was refused isn't on its way any more, so it can be sent again.
  await meanwhile(page, 'works')
  await option(page, new RegExp(question.slice(0, 20))).click()
  await button(page, 'Answer').click()
  await expect(sent(page).last()).toHaveText(answer(15, 'Only for an hour'))
  await expect(option(page, /The import failed/)).toBeFocused()
  await option(page, new RegExp(question.slice(0, 20))).click()
  await expect(page.locator('.passed-on')).toContainText('Only for an hour')
})

test('what is on its way stays so after a look at something else: it shows what was chosen, and nothing goes out twice', async ({ page }) => {
  await open(page, 'WaitingAsk')
  await meanwhile(page, 'holds')
  const first = option(page, new RegExp(question.slice(0, 20)))
  await button(page, /^Keep them for a day/).click()
  await option(page, /The import failed/).click()
  await field(page, 'Your answer').fill('Hand it over')
  await page.keyboard.press('Meta+Enter')
  const all = [answer(15, 'Keep them for a day'), answer(21, 'Hand it over')]
  await first.click()
  await expect(page.locator('.opened')).toContainText('On its way: “Keep them for a day”')
  await button(page, /^Remove them right away/).click({ force: true })
  await field(page, own).fill('Only for an hour')
  await page.keyboard.press('Meta+Enter')
  await lookAway(page)
  await option(page, /The import failed/).click()
  await expect(field(page, 'Your answer')).toHaveValue('Hand it over')
  await field(page, 'Your answer').press('Meta+Enter')
  await expect(sent(page)).toHaveText(all)
  // Whoever writes on still reads what went out.
  await field(page, 'Your answer').fill('Keep trying')
  await expect(page.locator('.opened')).toContainText('On its way: “Hand it over”')

  // A check that was sent back shows that, and Accept isn't there to be pressed.
  await option(page, /Undo anything/).click()
  await button(page, 'Send back…').click()
  await field(page, 'What is missing?').fill('The card still shows it.')
  await button(page, 'Send back').click()
  await lookAway(page)
  await expect(field(page, 'What is missing?')).toHaveValue('The card still shows it.')
  await expect(field(page, 'What is missing?')).not.toBeFocused()
  await field(page, 'What is missing?').press('Meta+Enter')
  all.push(verdict(false, 'The card still shows it.'))

  // The same for an answer that was passed on.
  await option(page, /OK to remove 3 finished worktrees/).click()
  await button(page, 'That’s not what I said').click()
  all.push(JSON.stringify({ owner: { reject_report: { ask: 6 } } }))
  await first.click()
  await option(page, /OK to remove 3 finished worktrees/).click()
  await button(page, 'Yes, I said that').click({ force: true })
  await button(page, 'That’s not what I said').click({ force: true })
  await expect(sent(page)).toHaveText(all)

  await meanwhile(page, 'answers')
  await expect(field(page, 'Your answer')).toBeVisible()
  await expect(working(page)).toHaveCount(0)
  await expect(lost(page)).toContainText('Only for an hour')
  await expect(lost(page)).toContainText('Keep trying')
  await expect(lost(page)).not.toContainText('The card still shows it.')

  // And for one that is accepted.
  await meanwhile(page, 'check-anew')
  await meanwhile(page, 'holds')
  await option(page, /Undo anything/).click()
  await button(page, 'Accept').click()
  await lookAway(page)
  await expect(button(page, 'Send back…')).toBeDisabled()
  await button(page, 'Accept').click({ force: true })
  all.push(verdict(true, 'Accepted.'))
  await expect(sent(page)).toHaveText(all)
})

test('a choice that the server refused takes the next press at once, also from a pointer that rests', async ({ page }) => {
  const said = await open(page, 'WaitingAsk')
  await meanwhile(page, 'fails')
  await pointAt(page, button(page, /^Remove them right away/))
  await press(page)
  await expect(page.locator('.refused')).toContainText('Not sent.')
  await meanwhile(page, 'works')
  // The pointer stays where it is: that is what is tried here.
  await press(page)
  await expect(sent(page)).toHaveText([answer(15, 'Remove them right away'), answer(15, 'Remove them right away')])
  expect(heldIn(said)).toEqual([])
})

test('an answer comes from an agent while one is written here: the words are kept, and neither keys nor a resting pointer do anything else', async ({ page }) => {
  await page.clock.install()
  const said = await open(page, 'WaitingAsk')
  const reject = JSON.stringify({ owner: { reject_report: { ask: 15 } } })
  await field(page, own).click()
  await page.keyboard.type('Only for an h')
  // Without a pause these letters would lead to another line of the list.
  await typesOn(page, 'passed-on', () => expect(page.getByText('agent-b passed on an answer of yours')).toBeVisible({ timeout: 100 }), 'agent-c')
  await title(page, question)
  await expect(lost(page)).toContainText('Only for an h')
  // Two presses on the same button are one, and the answers that come up then take none.
  const yes = await pointAt(page, button(page, 'Yes, I said that'))
  await button(page, 'That’s not what I said').dblclick()
  await expect(field(page, own)).toHaveValue('Only for an h')
  await expect(sent(page)).toHaveText([reject])
  await expect(lost(page)).toHaveCount(0)

  // The pointer rests where "Yes, I said that" comes up when the agent passes it on again. A
  // press there would make the agent's words the owner's own. It does nothing.
  await page.mouse.move(yes.x, yes.y)
  await meanwhile(page, 'passed-on')
  await expect(button(page, 'Yes, I said that')).toBeVisible()
  await press(page)
  await press(page)
  await expect(sent(page)).toHaveText([reject])
  expect(heldIn(said)).toContainEqual(expect.stringContaining('Yes, I said that'))
  // Once the pointer has moved, it is the owner's press.
  await page.mouse.move(yes.x + 14, yes.y)
  await press(page)
  await expect(sent(page)).toHaveText([reject, answer(15, 'Keep them for a day')])
})

test('a new question at the top leaves what is open where it is, and one that goes away leaves its words', async ({ page }) => {
  await open(page, 'WaitingAsk')
  await field(page, own).click()
  await page.keyboard.type('Only for ')
  await meanwhile(page, 'another')
  await expect(page.getByText('5 items, the oldest since yesterday')).toBeVisible()
  await page.keyboard.type('an hour')
  await title(page, question)
  await expect(field(page, own)).toHaveValue('Only for an hour')
  // Its issue goes into the trash. The words are still on the page.
  // As long as the page doesn't know all questions, it doesn't say of any that it is gone.
  await meanwhile(page, 'knows-less')
  await meanwhile(page, 'ask-gone')
  await expect(page.getByText('This item no longer needs your attention.')).toBeVisible()
  await expect(lost(page)).toHaveCount(0)
  await meanwhile(page, 'knows-all')
  await expect(lost(page)).toContainText('Only for an hour')
  await expect(lost(page)).toContainText('as an answer to a question about TST-15 that isn’t here any more')
  await expect(page.locator('body')).not.toBeFocused()
})

test('a question of several lines is a heading and a text, and takes two lines in the list', async ({ page }) => {
  await open(page, 'WaitingAsk')
  await meanwhile(page, 'long-ask')
  const line = page.locator('.pane-item').filter({ hasText: 'I found two ways' })
  await expect(page.getByRole('heading', { level: 2 })).toHaveText(/^I found two ways to do it, and .* many words\.$/)
  await expect(page.locator('.opened ol > li')).toHaveText(['Keep them.', 'Remove them.'])
  await expect(page.locator('.opened')).toContainText('Which one do you want?')
  // In the list it is its first paragraph, cut after two lines, however long it is.
  await expect(line).not.toContainText('Which one do you want?')
  expect((await line.boundingBox())?.height).toBeLessThan(90)
  // A notice of Nonlinear's own names each file on a line of its own.
  await meanwhile(page, 'files-notice')
  await option(page, /Three files couldn’t be copied/).click()
  await expect(page.locator('.opened .advice li')).toHaveText(['notes.md', 'board.png', 'film.mov'])
})

test('an own answer can be given again, and nothing says that it can’t be undone', async ({ page }) => {
  await open(page, 'WaitingAsk')
  await expect(page.locator('.opened')).not.toContainText('undone')
  await button(page, /^Keep them for a day/).click()
  await expect(option(page, /The import failed/)).toBeFocused()
  await option(page, new RegExp(question.slice(0, 20))).click()
  await expect(page.locator('.passed-on')).toContainText('Keep them for a day')
  await button(page, 'Change answer').click()
  await expect(button(page, /^Keep them for a day/)).toContainText('agent-b’s pick, and your answer so far')
  await expect(page.getByText('This replaces your previous answer')).toBeVisible()
  // What is written there has its place, so it doesn't show a second time. Without its field it does.
  await field(page, own).fill('Only for an hour')
  await expect(lost(page)).toHaveCount(0)
  await button(page, 'Leave it as it is').click()
  await expect(lost(page)).toContainText('Only for an hour')
  await button(page, 'Change answer').click()
  await expect(field(page, own)).toHaveValue('Only for an hour')
  await expect(lost(page)).toHaveCount(0)
  await button(page, /^Remove them right away/).click()
  await expect(sent(page)).toHaveText([answer(15, 'Keep them for a day'), answer(15, 'Remove them right away')])
  await expect(page.locator('.passed-on')).toContainText('Remove them right away')

  // While another one is on its way, its words aren't over, and the question shows them by itself.
  await meanwhile(page, 'holds')
  await button(page, 'Change answer').click()
  await field(page, own).press('Meta+Enter')
  await expect(working(page)).toHaveCount(1)
  await option(page, /The import failed/).click()
  await expect(field(page, 'Your answer')).toBeVisible()
  await expect(lost(page)).toHaveCount(0)
  await option(page, new RegExp(question.slice(0, 20))).click()
  await expect(field(page, own)).toHaveValue('Only for an hour')
  await expect(button(page, 'Leave it as it is')).toBeDisabled()
  await field(page, own).press('Meta+Enter')
  await expect(sent(page)).toHaveCount(3)
  // The server says no. The field stays as it is, and can send again.
  await meanwhile(page, 'fails')
  await meanwhile(page, 'answers')
  await expect(working(page)).toHaveCount(0)
  await expect(button(page, 'Leave it as it is')).toBeEnabled()
  await expect(field(page, own)).toHaveValue('Only for an hour')
  await meanwhile(page, 'works')
  await meanwhile(page, 'holds')
  await field(page, own).press('Meta+Enter')
  await expect(working(page)).toHaveCount(1)
  // The page can have it a moment before the store knows. Then it is answered, and stays shut.
  await meanwhile(page, 'answer-shows')
  await expect(page.locator('.passed-on')).toContainText('Only for an hour')
  await expect(field(page, own)).toHaveCount(0)
  await meanwhile(page, 'answers')
  await expect(field(page, own)).toHaveCount(0)
  await expect(lost(page)).toHaveCount(0)
  await expect(sent(page).nth(3)).toHaveText(answer(15, 'Only for an hour'))
  // How a notice ended, or what an agent passed on, is no answer of the owner's to give again.
  await option(page, /last backup/).click()
  await expect(button(page, 'Change answer')).toHaveCount(0)
})

test('accepting needs no words, takes the owner’s along, and says what it does', async ({ page }) => {
  await open(page, 'WaitingCheck')
  await expect(page.getByText('agent-a finished this')).toBeVisible()
  await expect(page.locator('.opened')).toContainText('Every change in the history has an Undo now.')
  await expect(page.getByText('Accepting moves the issue to Done. Feedback is optional.')).toBeVisible()
  await expect(page.getByText('Only you can accept it: that was chosen for this issue')).toBeVisible()
  await expect(page.locator('.opened-main .outside-mark')).toHaveCount(0)
  await button(page, 'Accept').click()
  await expect(sent(page)).toHaveText([verdict(true, 'Accepted.')])
  // Nothing waits below it, so it is the nearest one above.
  await expect(option(page, /agent-e/)).toBeFocused()
  await expect(page.getByRole('status').filter({ hasText: 'You accepted it. Next: agent-e, ' })).toHaveCount(1)

  // The same issue is finished once more, with a line that nobody showed.
  await meanwhile(page, 'check-anew')
  await option(page, /Undo anything/).click()
  await expect(page.locator('.opened')).toContainText('Now with the claims too.')
  // It came in from outside this time: its words are somebody else's, and the page says so.
  await expect(page.locator('.opened-main .outside-mark')).toHaveText('From outside')
  await expect(page.getByText('2 of 3 requirements are marked as met. Accepting marks the remaining one as met too.')).toBeVisible()
  await field(page, 'What you saw').fill('The undo works on both')
  await button(page, 'Accept').click()
  await expect(sent(page)).toHaveText([verdict(true, 'Accepted.'), verdict(true, 'The undo works on both')])
  await expect(lost(page)).toHaveCount(0)

  await expect(option(page, /agent-e/)).toBeFocused()
  // It is finished anew while the owner writes about it. It still waits, so its own line has
  // the focus, and not another question.
  await meanwhile(page, 'check-anew')
  await option(page, /Undo anything/).click()
  await field(page, 'What you saw').click()
  await page.keyboard.type('Half of it')
  await meanwhile(page, 'check-anew')
  await expect(lost(page)).toContainText('Half of it')
  await expect(option(page, /Undo anything/)).toBeFocused()
})

test('sending back needs words, Cancel keeps them, and words about one check never stand at the next', async ({ page }) => {
  await open(page, 'WaitingCheck')
  await field(page, 'What you saw').fill('It looks right')
  await button(page, 'Send back…').click()
  const missing = field(page, 'What is missing?')
  await expect(missing).toBeFocused()
  await expect(page.getByText('The issue returns to To do with your feedback for the next person or agent.')).toBeVisible()
  await missing.fill('  ')
  await expect(button(page, 'Send back')).toBeDisabled()
  await missing.fill('The card still shows it.')
  await page.keyboard.press('Escape')
  // What was seen is back in its own field, and the reason waits behind its button.
  await expect(field(page, 'What you saw')).toHaveValue('It looks right')
  await expect(button(page, 'Resume feedback')).toBeFocused()
  await expect(button(page, 'Resume feedback')).toHaveText('Resume draft')
  // Somebody else checks it meanwhile. Both texts are still on the page.
  await meanwhile(page, 'check-over')
  await expect(lost(page)).toContainText('The card still shows it.')
  await expect(lost(page)).toContainText('what is missing, at a check of TST-6 that is over')
  await expect(lost(page)).toContainText('It looks right')
  // It is finished anew. The old words don't stand there, and don't go out with it.
  await meanwhile(page, 'check-anew')
  await option(page, /Undo anything/).click()
  await expect(field(page, 'What you saw')).toHaveValue('')
  // What was seen isn't what is missing: only the reason goes back.
  await field(page, 'What you saw').fill('Half of it works')
  await button(page, 'Send back…').click()
  await expect(missing).toHaveValue('')
  await missing.fill('The claims are missing.')
  // The server says no first. The reason is still there, and goes out at the next try.
  await meanwhile(page, 'fails')
  await button(page, 'Send back').click()
  await expect(page.locator('.refused')).toContainText('Not sent.')
  await expect(missing).toHaveValue('The claims are missing.')
  await meanwhile(page, 'works')
  await page.keyboard.press('Meta+Enter')
  await expect(sent(page)).toHaveText([verdict(false, 'The claims are missing.'), verdict(false, 'The claims are missing.')])
  await expect(lost(page)).toContainText('The card still shows it.')
})

test('a notice of Nonlinear itself has advice and no field, and what closed by itself isn’t the owner’s answer', async ({ page }) => {
  await open(page, 'WaitingNotice')
  await title(page, 'The second backup folder can’t be reached')
  await expect(page.locator('.opened')).toContainText('Connect the disk it’s on.')
  await expect(page.locator('.opened').getByRole('textbox')).toHaveCount(0)
  await expect(option(page, /last backup/)).toContainText('This works again.')
  await expect(option(page, /last backup/)).not.toContainText('You:')
  await expect(option(page, /two labels/)).toContainText('You: “Yes, if the name is the same.”')
  await option(page, /last backup/).click()
  await expect(page.getByText('You answered')).toHaveCount(0)
  await option(page, /second backup/).click()
  await meanwhile(page, 'holds')
  await button(page, 'Close for now').click()
  // It isn't closed a second time by whoever looks at something else and comes back.
  await lookAway(page)
  await button(page, 'Close for now').click({ force: true })
  // It ends by itself meanwhile. It is no question, so nothing opens to answer it again.
  await meanwhile(page, 'notice-over')
  await expect(page.locator('.opened')).toContainText('Nonlinear had trouble')
  await expect(page.locator('.opened').getByRole('textbox')).toHaveCount(0)
  await meanwhile(page, 'answers')
  await expect(page.getByRole('option', { name: 'From Nonlinear' })).toHaveCount(0)
  await expect(sent(page)).toHaveText([answer(40, 'You closed it.')])
})

test('while Nonlinear doesn’t answer, words can be written and nothing is sent', async ({ page }) => {
  await open(page, 'WaitingAsk', { away: '' })
  await field(page, own).fill('Only for an hour')
  await page.keyboard.press('Meta+Enter')
  // Playwright itself wouldn't press what says that it is off.
  await button(page, 'Answer').click({ force: true })
  await button(page, /^Keep them for a day/).click({ force: true })
  await expect(page.getByRole('tooltip')).toHaveText('Unavailable while Nonlinear isn’t responding')
  await option(page, /Undo anything/).click()
  await field(page, 'What you saw').fill('It works')
  await button(page, 'Accept').click({ force: true })
  await button(page, 'Send back…').click()
  await field(page, 'What is missing?').fill('The card')
  await page.keyboard.press('Meta+Enter')
  await button(page, 'Send back').click({ force: true })
  await option(page, /OK to remove 3 finished worktrees/).click()
  await button(page, 'Yes, I said that').click({ force: true })
  await button(page, 'That’s not what I said').click({ force: true })
  await expect(sent(page)).toHaveCount(0)
  await option(page, new RegExp(question.slice(0, 20))).click()
  await expect(field(page, own)).toHaveValue('Only for an hour')

  await open(page, 'Inbox', { away: '' })
  await field(page, 'Write to agent-c').fill('Try one page only.')
  await page.keyboard.press('Meta+Enter')
  await button(page, 'Send').click({ force: true })
  await button(page, 'Mark all as read').click({ force: true })
  await expect(page.getByRole('img', { name: 'New' })).toHaveCount(11)
  await expect(sent(page)).toHaveCount(0)

  await open(page, 'ProjectNew', { away: '' })
  await page.keyboard.type('Night shift')
  await page.keyboard.press('Enter')
  await button(page, 'Add Night shift').click({ force: true })
  await expect(page.getByRole('dialog')).toBeVisible()
  await expect(sent(page)).toHaveCount(0)

  // Nonlinear stops answering while a name is half written. Neither Enter nor leaving the field sends it.
  await open(page, 'ProjectSettings')
  await field(page, 'Name').click()
  await page.keyboard.type(' all')
  await meanwhile(page, 'away')
  // The page knows it once it says so. Before that, Enter rightly sends the name.
  await expect(button(page, 'Move project to Trash…')).toBeDisabled()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Tab')
  await expect(page.locator('.project-saved')).toHaveText('Not everything is saved')
  await page.getByRole('radio', { name: 'Paused' }).click({ force: true })
  await button(page, /^More options/).click()
  await page.getByRole('radio', { name: 'Moss' }).click({ force: true })
  await button(page, 'Move project to Trash…').click({ force: true })
  await expect(page.locator('.toasts')).toHaveText('')
  await expect(sent(page)).toHaveCount(0)
})

test('the Inbox has what may need a look first, and nothing that waits for an answer', async ({ page }) => {
  await page.clock.install()
  await open(page, 'Inbox')
  const list = page.getByRole('listbox', { name: 'What happened' })
  const lines = list.locator('.pane-item')
  await expect(lines).toHaveCount(12)
  await expect(lines.first()).toContainText('agent-c got stuck')
  await expect(list).not.toContainText('asks something')
  await expect(page.getByText('While you were away')).toBeVisible()
  await expect(page.locator('.news-flags')).toHaveText('Waiting on youOverdue by 2 daysFlagged by you')
  await expect(list.getByRole('img', { name: 'New' })).toHaveCount(11)
  await expect(lines.filter({ hasText: 'TST-30' })).toContainText('agent-d checked it, and it passed')

  // The first one opened by itself. Enter on it reads it, although it is open already.
  await lines.first().focus()
  await page.keyboard.press('Enter')
  await expect(list.getByRole('img', { name: 'New' })).toHaveCount(10)
  // So does a press on a line that is open.
  await page.keyboard.press('ArrowDown')
  await title(page, 'agent-d sent work back')
  await expect(list.getByRole('img', { name: 'New' })).toHaveCount(9)
  await page.reload()
  await expect(list.getByRole('img', { name: 'New' })).toHaveCount(11)
  await lines.first().click()
  await expect(list.getByRole('img', { name: 'New' })).toHaveCount(10)
  await lines.nth(1).click()
  // A title of any length takes two lines.
  await meanwhile(page, 'long-title')
  await expect(lines.first()).toContainText('Bring issues over from another tracker, and')
  expect((await lines.first().boundingBox())?.height).toBeLessThan(90)
  // The claim ends while the owner is in the empty field. The field goes, and the focus doesn't.
  // A comment that was sent before says nothing about whose doing that is: the keys rest.
  await lines.first().click()
  await field(page, 'Write to agent-c').click()
  await page.keyboard.type('Stop')
  await page.keyboard.press('Meta+Enter')
  await expect(field(page, 'Write to agent-c')).toHaveValue('')
  await hearsKeys(page)
  await typesOn(page, 'claim-ends', () => expect(page.locator('.opened').getByRole('textbox')).toHaveCount(0, { timeout: 100 }), 'cs')
  expect(await keysOfThePage(page)).toEqual([])
  await expect(page.locator('body')).not.toBeFocused()
  // After the pause they are the page's again.
  await page.keyboard.type('c')
  expect(await keysOfThePage(page)).toEqual(['c'])
  // Nobody has this one, so there is nobody to write to.
  await expect(page.locator('.opened').getByRole('textbox')).toHaveCount(0)
  await button(page, 'Mark all as read').click()
  await expect(list.getByRole('img', { name: 'New' })).toHaveCount(0)
  await expect(lines.first()).toContainText('agent-c got stuck')
})

test('a long Inbox draws only what is in sight, and a line that goes by itself lets the keys rest', async ({ page }) => {
  await page.clock.install()
  await open(page, 'Inbox', { many: '2000' })
  await page.clock.pauseAt(Date.now() + 60_000)
  const lines = page.locator('.pane-item')
  await expect(page.getByRole('listbox', { name: 'What happened' })).toContainText('Went well 81')
  expect(await lines.count()).toBeLessThan(60)
  await lines.first().click()
  await page.keyboard.press('ArrowDown')
  await until(page, () => expect(lines.nth(1)).toBeFocused({ timeout: 100 }))
  await until(page, () => expect(page.getByRole('heading', { level: 2, name: 'agent-d sent work back' })).toBeVisible({ timeout: 100 }))
  // An agent takes the line away that has the focus. The next one gets it, and the Enter that
  // was meant for the old one doesn't open the new one.
  await meanwhile(page, 'second-gone')
  await until(page, () => expect(page.getByText('This item is no longer available.')).toBeVisible({ timeout: 100 }))
  await page.keyboard.press('Enter')
  await page.keyboard.press(' ')
  await page.clock.runFor(100)
  await expect(page.getByText('This item is no longer available.')).toBeVisible()
  await expect(page.locator('body')).not.toBeFocused()
  // After a pause the keys are the owner's again.
  await page.clock.runFor(500)
  await page.keyboard.press('Enter')
  await until(page, () => expect(page.getByRole('heading', { level: 2, name: 'An issue was left unclaimed' })).toBeVisible({ timeout: 100 }))
})

test('a comment from the Inbox says where it goes, is sent once, and stays if its line or the server goes', async ({ page }) => {
  await page.clock.install()
  await open(page, 'Inbox')
  await meanwhile(page, 'holds')
  await expect(page.getByText('agent-c will see your message at the next step. It’s also saved as a comment on the issue.')).toBeVisible()
  const write = field(page, 'Write to agent-c')
  await write.click()
  await page.keyboard.type('Try one page only.')
  await page.keyboard.press('Tab')
  await expect(button(page, 'Send')).toBeFocused()
  await page.keyboard.press('Enter')
  // The field takes letters while it is on its way, and they are a new draft.
  await expect(write).toBeFocused()
  await page.keyboard.type(' Then stop.')
  await option(page, /agent-d sent work back/).click()
  await option(page, /agent-c got stuck/).click()
  await expect(write).toHaveValue('Try one page only. Then stop.')
  await expect(working(page)).toHaveCount(1)
  await write.press('Meta+Enter')
  await expect(sent(page)).toHaveText([JSON.stringify({ comment: { id: 'TST-21', body: 'Try one page only.' } })])
  // The answer comes, and takes only what it was for: the new words are still there.
  await meanwhile(page, 'answers')
  await expect(working(page)).toHaveCount(0)
  await expect(write).toHaveValue(' Then stop.')
  await expect(write).toBeFocused()
  // Another line is looked at while the next one is on its way. It doesn't go out again.
  await meanwhile(page, 'holds')
  await page.keyboard.press('Meta+Enter')
  await option(page, /agent-d sent work back/).click()
  await option(page, /agent-c got stuck/).click()
  await expect(write).toHaveValue(' Then stop.')
  await expect(working(page)).toHaveCount(1)
  await write.press('Meta+Enter')
  await meanwhile(page, 'answers')
  await expect(write).toHaveValue('')
  await expect(sent(page)).toHaveCount(2)
  await expect(sent(page).last()).toHaveText(JSON.stringify({ comment: { id: 'TST-21', body: 'Then stop.' } }))
  await write.click()
  await page.keyboard.type('Try one page only. Then stop.')

  await meanwhile(page, 'fails')
  await page.keyboard.press('Meta+Enter')
  await expect(page.locator('.refused')).toContainText('Not sent. Nonlinear isn’t running.')
  await expect(write).toHaveValue('Try one page only. Then stop.')
  // The line goes while the owner writes. The words are on the page, and the keys rest.
  await hearsKeys(page)
  await typesOn(page, 'line-gone', () => expect(write).toHaveCount(0, { timeout: 100 }), 'cs')
  expect(await keysOfThePage(page)).toEqual([])
  await expect(lost(page)).toContainText('Try one page only. Then stop.')
  await expect(lost(page)).not.toContainText('Then stop.cs')
  await expect(lost(page)).toContainText('a comment on TST-21, whose line isn’t here any more')
  await expect(page.locator('body')).not.toBeFocused()
})

test('My issues has each issue once, and Enter opens one', async ({ page }) => {
  await open(page, 'MyIssues')
  const list = page.getByRole('grid', { name: 'My issues' })
  await expect(list.getByRole('row')).toHaveCount(14)
  for (const [name, count] of [['Owned by you', 2], ['Flagged by you', 2], ['Created by you', 4], ['Completed in the last 2 weeks', 2]] as const) {
    await expect(list.getByRole('row', { name: new RegExp(`^${name}, ${String(count)}`) }), name).toHaveCount(1)
  }
  await list.getByRole('row', { name: /TST-18/ }).focus()
  // The head of a group is no line to stop at.
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/#TST-21$/)
})

test('an agent takes the issue away that has the focus in My issues: the next one gets it, and the Enter for the old one opens nothing', async ({ page }) => {
  await page.clock.install()
  await open(page, 'MyIssues')
  await page.clock.pauseAt(Date.now() + 60_000)
  const issue = (id: string) => page.getByRole('grid', { name: 'My issues' }).getByRole('row', { name: new RegExp(id) })
  await issue('TST-18').focus()
  await page.clock.runFor(1000)
  await meanwhile(page, 'mine-gone')
  await until(page, () => expect(issue('TST-18')).toHaveCount(0, { timeout: 100 }))
  await until(page, () => expect(page.locator('[data-issue]:focus')).toHaveCount(1, { timeout: 100 }))
  const next = await page.locator('[data-issue]:focus').getAttribute('data-issue')
  await page.keyboard.press('Enter')
  await page.clock.runFor(100)
  expect(new URL(page.url()).hash).toBe('')
  // After a pause the keys are the owner's again.
  await page.clock.runFor(500)
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(new RegExp(`#${next ?? 'none'}$`))
})

test('whoever takes the last flag off an issue in My issues goes on at the next one', async ({ page }) => {
  await open(page, 'MyIssues')
  const issue = (id: string) => page.getByRole('grid', { name: 'My issues' }).getByRole('row', { name: new RegExp(id) })
  const all = issue('TST-21').getByRole('button', { name: /more, show all/ })
  await issue('TST-21').focus()
  // The box and the menu stand before it in the line.
  await expect(async () => {
    await page.keyboard.press('ArrowRight')
    await expect(all).toBeFocused({ timeout: 200 })
  }).toPass()
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: 'Take it off' }).press('Enter')
  await expect(issue('TST-21')).toHaveCount(0)
  await expect(page.locator('[data-issue]:focus')).toHaveCount(1)
  // Their own press took it away, so the next key is heard at once.
  const next = await page.locator('[data-issue]:focus').getAttribute('data-issue')
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(new RegExp(`#${next ?? 'none'}$`))
})

test('how to work here is changed in its place, Cancel keeps the words, and nothing of an agent’s is written over', async ({ page }) => {
  await open(page, 'BrainPage')
  const was = 'No two agents ever do the same work, and the owner can always see who has what. Write in plain English. If you need a technical word, explain it.'
  await page.locator('.agreement').click()
  const text = field(page, 'How to work here')
  await expect(text).toBeFocused()
  await expect(button(page, 'Save')).toBeDisabled()
  // It can be emptied: then nothing is written down, and the page says so.
  await text.fill('')
  await button(page, 'Save').click()
  await expect(page.getByText('No instructions yet.')).toBeVisible()
  await button(page, 'Write').click()
  await text.fill('Write in plain English.')
  await button(page, 'Save').click()
  await expect(sent(page)).toHaveText([edit({ project: 1 }, 'agreement', was, ''), edit({ project: 1 }, 'agreement', '', 'Write in plain English.')])
  await expect(page.locator('.agreement')).toHaveText('Write in plain English.')
  await expect(button(page, 'Edit')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(text).toHaveValue('Write in plain English.')
  await text.fill('Something else')
  await button(page, 'Cancel').click()
  await expect(page.locator('.agreement')).toHaveText('Write in plain English.')
  await expect(button(page, 'Resume draft')).toBeFocused()

  // On another page meanwhile, an agent changes it. What the owner began with is still said.
  await button(page, 'Look at something else').click()
  await meanwhile(page, 'agent-changes')
  await button(page, 'Come back').click()
  await button(page, 'Resume draft').click()
  await expect(text).toHaveValue('Something else')
  await page.keyboard.press('Meta+Enter')
  await expect(sent(page).last()).toHaveText(edit({ project: 1 }, 'agreement', 'Write in plain English.', 'Something else'))
  await expect(notSaved(page)).toContainText(['Somebody changed the agreement of this project meanwhile.'])
  await expect(page.locator('.agreement')).toHaveText('New words of agent-a, all of them.')
  await expect(button(page, 'Resume draft')).toBeVisible()
})

test('a rule and a decision are added as what they are, a line is checked, and one goes to the trash', async ({ page }) => {
  await open(page, 'BrainPage', { slow: '250' })
  await button(page, 'Add a rule').click()
  await field(page, 'Add a rule').fill('Never ask twice.')
  await button(page, 'Cancel').click()
  await expect(button(page, 'Resume draft: add a rule')).toHaveText('Resume draft')
  await button(page, 'Resume draft: add a rule').click()
  await expect(field(page, 'Add a rule')).toHaveValue('Never ask twice.')
  await button(page, 'Add it').click()
  await expect(page.locator('.brain-lines').first().getByRole('listitem').first()).toContainText('Never ask twice.')
  await button(page, 'Add one').click()
  await field(page, 'Add one').fill('Only one undo at a time.')
  await page.keyboard.press('Meta+Enter')
  const learn = (kind: string, words: string) => JSON.stringify({ learn: { kind, text: words, source: null, project: 1 } })
  await expect(sent(page)).toHaveText([learn('rule', 'Never ask twice.'), learn('decision', 'Only one undo at a time.')])
  // It closes with the answer, and all below it moves up, an open menu too: a press then would miss.
  await expect(field(page, 'Add one')).toHaveCount(0)

  const line = page.locator('.brain-lines').getByRole('listitem').filter({ hasText: 'Undo covers one agent' })
  await expect(line).not.toContainText('Everyone at once?')
  await expect(line).toContainText('Not used yet')
  await expect(page.getByText('Due for review since yesterday')).toBeVisible()
  await expect(line.getByRole('link', { name: 'asked by agent-a' })).toHaveAttribute('href', '#ask-3')
  const more = line.getByRole('button', { name: /^More about/ })
  await more.click()
  await expect(page.getByRole('menuitem', { name: 'Show the question' })).toBeVisible()
  await page.getByRole('menuitem', { name: 'Confirm still accurate' }).click()
  // Right after it, before the server has the first: both go out, and neither is dropped.
  await more.click()
  await page.getByRole('menuitem', { name: 'Check again by…' }).click()
  await page.getByRole('textbox', { name: 'Enter a date' }).fill('2026-12-31')
  await page.keyboard.press('Enter')
  await expect(more).toBeFocused()
  await expect(sent(page)).toHaveText([/learn/, /learn/, edit({ fact: 4 }, 'checked_by', null, 'owner'), edit({ fact: 4 }, 'check_again_on', null, '2026-12-31')])

  await more.click()
  await page.getByRole('menuitem', { name: 'Edit text' }).click()
  await field(page, 'This decision').fill('Undo covers one agent at a time')
  await page.keyboard.press('Meta+Enter')
  await expect(sent(page).last()).toContainText('"field":"text","from":"Undo covers one agent at a time, never everyone')
  await more.click()
  await page.getByRole('menuitem', { name: 'Move to Trash' }).click()
  await expect(line).toHaveCount(0)
  await expect(sent(page).last()).toHaveText('trash fact 4')
  // The next line has the focus, and not the page as a whole.
  await expect(page.locator('.brain-lines').getByRole('listitem').filter({ hasText: 'It stays on the Mac' })).toBeFocused()
})

test('a field stays open for whoever writes on while its words are on their way', async ({ page }) => {
  await page.clock.install()
  await open(page, 'BrainPage')
  await hearsKeys(page)
  await meanwhile(page, 'holds')
  const rule = field(page, 'Add a rule')
  const rules = page.locator('.brain-lines').first()
  await button(page, 'Add a rule').click()
  await page.keyboard.type('Never touch the database')
  await page.keyboard.press('Meta+Enter')
  await page.keyboard.type(' by hand')
  await meanwhile(page, 'answers')
  await expect(rules.getByRole('listitem')).toHaveCount(3)
  await expect(working(page)).toHaveCount(0)
  // The words that were sent are away, and those that weren't are still in the field.
  await expect(rule).toHaveValue('Never touch the database by hand')
  await expect(rule).toBeFocused()
  await page.keyboard.type(', ever')
  expect(await keysOfThePage(page)).toEqual([])
  // Nobody writes on this time, so the field closes.
  await page.keyboard.press('Meta+Enter')
  await expect(rule).toHaveCount(0)
  await expect(button(page, 'Add a rule')).toBeFocused()

  // Closed while it is on its way, opened again, and another one is written.
  await meanwhile(page, 'holds')
  await page.keyboard.press('Enter')
  await expect(rule).toBeFocused()
  await page.keyboard.type('One rule')
  await page.keyboard.press('Meta+Enter')
  await page.keyboard.press('Escape')
  await expect(button(page, 'Resume draft: add a rule')).toBeFocused()
  await page.keyboard.press('Enter')
  await rule.fill('Another rule')
  await meanwhile(page, 'answers')
  await expect(rules).toContainText('One rule')
  await expect(working(page)).toHaveCount(0)
  await expect(rule).toHaveValue('Another rule')
  await expect(rule).toBeFocused()
  // Something else is looked at while it is on its way. It doesn't go out again.
  await meanwhile(page, 'holds')
  await page.keyboard.press('Meta+Enter')
  await lookAway(page)
  await button(page, 'Resume draft: add a rule').click()
  await expect(working(page)).toHaveCount(1)
  await rule.press('Meta+Enter')
  await expect(sent(page)).toHaveCount(4)
  // Not with other words either: the first ones would be there twice.
  await rule.press('End')
  await page.keyboard.type('s')
  await expect(working(page)).toHaveCount(1)
  await page.keyboard.press('Meta+Enter')
  await expect(sent(page)).toHaveCount(4)
  await page.keyboard.press('Backspace')
  await meanwhile(page, 'answers')

  // It closes while somebody types, because they took back what they had written on. The next
  // letters are no keys of the page.
  const decision = field(page, 'Add one')
  await button(page, 'Add one').click()
  await page.keyboard.type('Settled')
  await meanwhile(page, 'holds')
  await page.keyboard.press('Meta+Enter')
  await page.keyboard.type('x')
  await page.keyboard.press('Backspace')
  await typesOn(page, 'answers', () => expect(decision).toHaveCount(0, { timeout: 100 }), 'cs')
  expect(await keysOfThePage(page)).toEqual([])
})

test('the small window for a project stays open for whoever writes on, and for another team', async ({ page }) => {
  await open(page, 'ProjectNew')
  await hearsKeys(page)
  await meanwhile(page, 'holds')
  const made = page.getByRole('list', { name: 'What was made', includeHidden: true }).getByRole('listitem', { includeHidden: true })
  await page.keyboard.type('Night shift')
  await page.keyboard.press('Enter')
  await page.keyboard.type(' and day')
  await meanwhile(page, 'answers')
  await expect(made).toHaveText(['Night shift'])
  await expect(working(page)).toHaveCount(0)
  await expect(field(page, 'Name')).toHaveValue('Night shift and day')
  await expect(field(page, 'Name')).toBeFocused()
  expect(await keysOfThePage(page)).toEqual([])
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(made).toHaveText(['Night shift', 'Night shift and day'])

  // The team changes while a project is made. The window is about the new team's by then.
  await meanwhile(page, 'holds')
  await button(page, 'Add a project').click()
  await page.keyboard.type('Third')
  await page.keyboard.press('Enter')
  await meanwhile(page, 'other-team')
  await expect(field(page, 'Name')).toHaveValue('')
  // Back at the first team it is still on its way, and isn't made a second time.
  await meanwhile(page, 'first-team')
  await expect(field(page, 'Name')).toHaveValue('Third')
  await expect(working(page)).toHaveCount(1)
  await field(page, 'Name').press('Enter')
  await expect(page.getByRole('list', { name: 'What was sent', includeHidden: true }).getByRole('listitem', { includeHidden: true })).toHaveCount(3)
  await meanwhile(page, 'other-team')
  await meanwhile(page, 'answers')
  await expect(made).toHaveCount(3)
  await expect(field(page, 'Name')).toHaveValue('')
})

test('another project takes nothing over from the one before, and the day window sends nothing while Nonlinear is away', async ({ page }) => {
  await page.clock.install()
  await open(page, 'BrainPage')
  // An answer is taken back, and its decision goes with it, while the owner writes new words for it.
  const decision = page.locator('.brain-lines').getByRole('listitem').filter({ hasText: 'Undo covers one agent' })
  await decision.getByRole('button', { name: /^More about/ }).click()
  await page.getByRole('menuitem', { name: 'Edit text' }).click()
  await field(page, 'This decision').fill('Undo covers everybody')
  await hearsKeys(page)
  await typesOn(page, 'line-gone', () => expect(field(page, 'This decision')).toHaveCount(0, { timeout: 100 }), 'cs')
  expect(await keysOfThePage(page)).toEqual([])
  await expect(lost(page)).toContainText('Undo covers everybody')
  await expect(lost(page)).toContainText('new words for a line that was taken away since')
  await expect(page.locator('body')).not.toBeFocused()
  await lookAway(page)
  await expect(lost(page)).toContainText('Undo covers everybody')
  await expect(button(page, 'Copy draft')).toBeVisible()
  await button(page, 'Discard my draft').click()
  await expect(lost(page)).toHaveCount(0)
  await button(page, 'Undo').click()
  await expect(lost(page)).toContainText('Undo covers everybody')
  await button(page, 'Add a rule').click()
  await page.keyboard.type('Never change the ')
  await typesOn(page, 'other-project', () => expect(page.locator('.agreement')).toHaveText('Of the other project. Keep it calm.', { timeout: 100 }), 'database by hand')
  await expect(page.getByRole('textbox')).toHaveCount(0)
  await expect(page.locator('.agreement')).toHaveText('Of the other project. Keep it calm.')
  await expect(lost(page)).toHaveCount(0)
  await expect(page.locator('body')).not.toBeFocused()
  await expect(sent(page)).toHaveCount(0)
  await button(page, 'Look and feel').click()
  await page.getByRole('menuitem', { name: 'Move to Trash…' }).click()
  await expect(page.locator('.toasts')).toContainText('This would open: the question before the trash')

  // The window for a day is open when Nonlinear stops answering. It sends nothing after that.
  await open(page, 'BrainPage')
  const line = page.locator('.brain-lines').getByRole('listitem').filter({ hasText: 'Undo covers one agent' })
  await line.getByRole('button', { name: /^More about/ }).click()
  await page.getByRole('menuitem', { name: 'Check again by…' }).click()
  await expect(page.getByRole('textbox', { name: 'Enter a date' })).toBeFocused()
  await meanwhile(page, 'away')
  // The page behind the small window says when it knows. "Add a rule" stays: that only writes.
  await expect(page.getByRole('button', { name: 'New issue', exact: true, includeHidden: true })).toBeDisabled()
  await page.keyboard.type('tomorrow')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  // Neither does anything else of the page.
  await line.getByRole('button', { name: /^More about/ }).click()
  await page.getByRole('menuitem', { name: 'Check again by…' }).click({ force: true })
  await page.getByRole('menuitem', { name: 'Confirm still accurate' }).click({ force: true })
  await page.keyboard.press('Escape')
  await page.locator('.agreement').click()
  await expect(sent(page)).toHaveCount(0)
  // What is written can still be written, and only saving waits.
  await button(page, 'Add a rule').click()
  await page.keyboard.type('Never by hand')
  await expect(page.getByRole('textbox').last()).toHaveValue('Never by hand')
  await expect(page.getByText('Only in this window until Nonlinear responds.').first()).toBeVisible()
  await page.keyboard.press('Meta+Enter')
  await expect(sent(page)).toHaveCount(0)
})

test('the menu at the team leads to another one, and says what waits there', async ({ page }) => {
  await open(page, 'TeamSwitch')
  await button(page, 'Test, go to another team').click()
  const website = page.getByRole('menuitemradio', { name: /Website/ })
  await expect(website).toContainText('9 open, 1 waits for you')
  await expect(page.getByRole('menuitemradio', { name: /Recipe book/ })).not.toContainText('wait')
  await expect(page.getByRole('menuitemradio', { name: /^TST/ })).toHaveAttribute('aria-checked', 'true')
  await expectNoBarriers(page, '.pop')
  await page.getByRole('menuitem', { name: 'Add a team' }).click()
  await expect(page.locator('.toasts')).toContainText('This would open: Add a team')
  await button(page, 'Test, go to another team').click()
  await website.click()
  await expect(button(page, 'Website, go to another team')).toBeVisible()
})

test('a project is made with all that was chosen, and Esc and Cancel keep it', async ({ page }) => {
  await open(page, 'ProjectNew', { slow: WHILE })
  await expect(field(page, 'Name')).toBeFocused()
  await expect(button(page, 'Add project')).toBeDisabled()
  await page.keyboard.type('Night shift')
  await page.getByRole('radio', { name: 'Moss' }).click()
  await page.getByRole('dialog').getByRole('button', { name: /Lead/ }).click()
  await page.getByRole('option', { name: 'agent-b' }).click()
  // The menu has closed, and its button has the focus again.
  await expect(page.getByRole('dialog').getByRole('button', { name: /Lead/ })).toBeFocused()
  await page.keyboard.press('Escape')
  await button(page, 'Go on writing the project').click()
  await expect(field(page, 'Name')).toHaveValue('Night shift')
  await expect(page.getByRole('radio', { name: 'Moss' })).toBeChecked()
  await field(page, 'Description').fill('In the morning I see what they did.')
  await button(page, 'Cancel').click()
  await button(page, 'Go on writing the project').click()
  await expect(field(page, 'Description')).toHaveValue('In the morning I see what they did.')
  // The Enter that takes a word of an input method doesn't make the project.
  await field(page, 'Name').focus()
  await field(page, 'Name').dispatchEvent('keydown', { key: 'Enter', keyCode: 229, bubbles: true })
  await expect(sent(page)).toHaveCount(0)
  // The server says no first. All of it is still there.
  await meanwhile(page, 'fails')
  await page.keyboard.press('Enter')
  await expect(page.locator('.refused')).toContainText('Not added. Nonlinear isn’t running.')
  await expect(field(page, 'Name')).toHaveValue('Night shift')
  await meanwhile(page, 'works')
  await page.keyboard.press('Enter')
  // It may be closed while it is being made. That goes on, and nothing is made twice.
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const made = { team: 'TST', name: 'Night shift', goal: 'In the morning I see what they did.', color: 'done', state: null, priority: 0, lead: 'agent-b', starts_on: null, due_on: null }
  await expect(sent(page)).toHaveText([JSON.stringify({ owner: { add_project: made } }), JSON.stringify({ owner: { add_project: made } })])
  await button(page, 'Add a project').click()
  await expect(field(page, 'Name')).toHaveValue('')
  // The window shows another team meanwhile. What was begun for the first one stays with that one.
  await page.keyboard.type('Half a na')
  await meanwhile(page, 'other-team')
  await expect(field(page, 'Name')).toHaveValue('')
  await expect(sent(page)).toHaveCount(2)
})

test('each setting of a project is saved at once, a text when its field is left, and each says what stood there', async ({ page }) => {
  await open(page, 'ProjectSettings', { slow: '250' })
  const what = { project: 3 }
  const status = page.locator('.project-saved')
  await expect(status).toHaveText('Everything is saved')
  const name = field(page, 'Name')
  await name.fill('Look')
  await expect(status).toHaveText('Not everything is saved')
  await page.keyboard.press('Tab')
  await expect(sent(page)).toHaveText([edit(what, 'name', 'Look and feel', 'Look')])
  await expect(status).toHaveText('Everything is saved')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Look settings')
  // Without a name it isn't saved.
  await name.fill('')
  await page.keyboard.press('Tab')
  await expect(page.getByText('Enter a project name. Until then, the current name won’t change.')).toBeVisible()
  await name.fill('Look')
  await page.keyboard.press('Enter')
  await expect(status).toHaveText('Everything is saved')
  await expect(sent(page)).toHaveCount(1)

  await button(page, /^More options/).click()
  // Two right after each other: the second one goes on from the first, not from what shows.
  await page.getByRole('radio', { name: 'Moss' }).click()
  await page.getByRole('radio', { name: 'Rust' }).click()
  await expect(sent(page)).toHaveText([/name/, edit(what, 'color', 'check', 'done'), edit(what, 'color', 'done', 'stuck')])
  await expect(page.locator('.project-set-word').first()).toHaveText('Rust')
  await page.getByRole('radio', { name: 'Paused' }).click()
  await button(page, /Priority/).click()
  await page.getByRole('option', { name: 'Urgent' }).click()
  // Labels name only what is put on and taken off, so neither of two is lost.
  await button(page, /Label/).click()
  await page.getByRole('option', { name: 'Database' }).click()
  await page.getByRole('option', { name: 'Old idea' }).click()
  await page.keyboard.press('Escape')
  // Whom to ask is one choice. Who gives out its work is another, and isn't made here.
  await button(page, /Lead/).click()
  await page.getByRole('option', { name: 'agent-b' }).click()
  await expect(sent(page)).toHaveText([
    /name/, /color/, /color/,
    edit(what, 'state', 'started', 'paused'),
    edit(what, 'priority', 3, 1),
    // Screens and Database are of one group that takes one label: the other one goes with it.
    // What was shown goes along, so that the server can ask if another one came meanwhile.
    edit(what, 'labels', { add: [1], remove: [] }, { add: [2], remove: [1] }),
    edit(what, 'labels', { add: [2], remove: [] }, { add: [3], remove: [] }),
    edit(what, 'lead', 'agent-e', 'agent-b'),
  ])
  await expect(notSaved(page)).toHaveCount(0)
  await expect(status).toHaveText('Everything is saved')
  await expect(button(page, /Label/)).toContainText('Database')
  await expect(button(page, /Label/)).not.toContainText('Screens')
  await button(page, 'Move project to Trash…').click()
  await expect(page.locator('.toasts')).toContainText('This would open: the question before the trash')
})

test('the name that is used only in a project is its own setting, and is there only for who gives out its work', async ({ page }) => {
  await open(page, 'ProjectSettings')
  await button(page, /^More options/).click()
  await field(page, 'Lead’s name in this project').fill('Painter')
  await page.keyboard.press('Enter')
  await expect(sent(page)).toHaveText([edit({ project: 3 }, 'shown_name', '', 'Painter')])
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Look and feel settings')
  // Somebody else leads it now. That one doesn't give out its work, so it has no name here.
  await button(page, /Lead/).click()
  await page.getByRole('option', { name: 'agent-b' }).click()
  await expect(field(page, 'Lead’s name in this project')).toHaveCount(0)
  await expect(sent(page)).toHaveCount(2)
})

test('the end of a project can be chosen before the server has its beginning', async ({ page }) => {
  await open(page, 'ProjectSettings', { slow: '' })
  await button(page, /Dates/).click()
  await page.getByRole('textbox', { name: 'From', exact: true }).fill('2026-12-03')
  await page.keyboard.press('Enter')
  await expect(page.locator('.project-set-days')).toHaveText('December 3, no end yet')
  await page.getByRole('textbox', { name: 'To', exact: true }).fill('2026-12-30')
  await page.keyboard.press('Enter')
  await expect(button(page, /Dates/)).toContainText('December 3 to December 30')
  await expect(sent(page)).toHaveText([edit({ project: 3 }, 'starts_on', '2026-12-01', '2026-12-03'), edit({ project: 3 }, 'due_on', null, '2026-12-30')])
})

test('when the lead goes, its name can still be copied or put away after another visit', async ({ page }) => {
  await open(page, 'ProjectSettings')
  await button(page, /^More options/).click()
  const name = field(page, 'Lead’s name in this project')
  await name.fill('A local name')
  await expect(lost(page)).toHaveCount(0)
  await meanwhile(page, 'lead-gone')
  await expect(name).toHaveCount(0)
  await expect(lost(page)).toContainText('A local name')
  await lookAway(page)
  await expect(lost(page)).toContainText('A local name')
  await expect(button(page, 'Copy draft')).toBeVisible()
  await button(page, 'Discard my draft').click()
  await expect(lost(page)).toHaveCount(0)
  await button(page, 'Undo').click()
  await expect(lost(page)).toContainText('A local name')
  await meanwhile(page, 'other-project')
  await expect(lost(page)).toHaveCount(0)
})

test('what a project is for keeps its lines: Enter begins a new one, and leaving or ⌘Enter saves', async ({ page }) => {
  await open(page, 'ProjectSettings')
  const goal = field(page, 'Description')
  await goal.fill('Read the plan first.\nThen ask.')
  await expect(goal).toHaveValue('Read the plan first.\nThen ask.')
  await goal.press('Meta+ArrowDown')
  await goal.press('Enter')
  await page.keyboard.type('Then begin.')
  await expect(sent(page)).toHaveCount(0)
  await goal.press('Meta+Enter')
  const [first, second] = ['Read the plan first.\nThen ask.\nThen begin.', 'Read the plan first.\nThen ask.\nThen begin!']
  await expect(sent(page).last()).toHaveText(edit({ project: 3 }, 'goal', 'It is pleasant to look at all day, in light and in dark.', first))
  // The made-up store takes one save after the other, and drops one that comes too early.
  await expect(page.locator('.project-saved')).toHaveText('Everything is saved')
  // One letter that is mended later joins nothing together.
  await expect(goal).toHaveValue(first)
  await goal.press('Meta+ArrowDown')
  await goal.press('Backspace')
  await page.keyboard.type('!')
  await page.keyboard.press('Tab')
  await expect(sent(page).last()).toHaveText(edit({ project: 3 }, 'goal', first, second))
})

test('a setting that isn’t saved says so with a way to save it, and another project takes nothing over', async ({ page }) => {
  await page.clock.install()
  await open(page, 'ProjectSettings')
  await meanwhile(page, 'fails')
  const goal = field(page, 'Description')
  await goal.fill('Calm to look at.')
  await page.keyboard.press('Tab')
  await expect(notSaved(page)).toContainText(['Nonlinear isn’t running. Try again in a moment.'])
  await expect(goal).toHaveValue('Calm to look at.')
  await expect(page.locator('.project-saved')).toHaveText('Not everything is saved')
  await meanwhile(page, 'works')
  // An agent changes it meanwhile. The owner's change says what it began with, so the server can ask.
  await meanwhile(page, 'agent-changes')
  await button(page, 'Save').click()
  await expect(sent(page).last()).toHaveText(edit({ project: 3 }, 'goal', 'It is pleasant to look at all day, in light and in dark.', 'Calm to look at.'))
  await expect(notSaved(page).last()).toContainText('Somebody changed the goal of this project meanwhile.')

  const name = field(page, 'Name')
  await name.click()
  await page.keyboard.type(' all')
  await typesOn(page, 'other-project', () => expect(page.getByRole('heading', { level: 1 })).toHaveText('Claims and status settings', { timeout: 100 }), ' of it')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Claims and status settings')
  await expect(name).toHaveValue('Claims and status')
  await expect(name).not.toBeFocused()
  await expect(page.locator('.project-set-days')).toHaveText('November 2 to November 20')
  await expect(sent(page).filter({ hasText: '"project":1' })).toHaveCount(0)
})

test('in the smallest window nothing is cut off, and all can be pressed', async ({ page }) => {
  test.slow()
  await page.setViewportSize({ width: 960, height: 640 })
  for (const only of all) {
    await open(page, only)
    const wrong = await page.evaluate(() => {
      const found: string[] = []
      if (document.documentElement.scrollWidth > innerWidth) found.push('the page is too wide')
      for (const one of document.querySelectorAll<HTMLElement>('main *')) {
        const style = getComputedStyle(one)
        const isWide = one.scrollWidth > one.clientWidth + 1 && one.clientWidth > 1 && style.overflowX !== 'visible' && style.textOverflow !== 'ellipsis'
        if (isWide) found.push(`cut: ${one.className} ${one.innerText.slice(0, 60)}`)
        // A row of issues is the list screen's, and that one's own tests measure it.
        if (!one.matches('button, a, [role=link], input, textarea') || !one.checkVisibility() || one.closest('.issue-row')) continue
        // A tick is pressed on its label. The field in it is only for the keys.
        const { width, height } = (one.closest('label, .field-box') ?? one).getBoundingClientRect()
        if (width < 24 || height < 23.5) found.push(`small: ${String(width)} by ${String(height)} ${one.outerHTML.slice(0, 80)}`)
      }
      return found
    })
    expect(wrong, only).toEqual([])
    if (only !== 'WaitingCheck') continue
    // The field and both buttons stand in one line, so what shows that it works has its room.
    const tops = await Promise.all([field(page, 'What you saw'), button(page, 'Send back…'), button(page, 'Accept')].map(async (one) => {
      const box = await one.boundingBox()
      return (box?.y ?? 0) + (box?.height ?? 0) / 2
    }))
    expect(Math.max(...tops) - Math.min(...tops)).toBeLessThan(3)
  }
})

test('a file that showed something and isn’t there any more says so at its line', async ({ page }) => {
  await open(page, 'WaitingGone')
  const lines = page.locator('.means li')
  await expect(lines.nth(0)).toContainText(/Demonstrated by agent-a, yesterday, with\s+a file that was permanently removed/)
  await expect(lines.nth(1)).toContainText('Demonstrated by agent-a, yesterday: “40 changes, each one back and forth.”')
  await expect(lines.nth(2)).toContainText(/Demonstrated by agent-a, yesterday, with\s+a file that is in Trash/)
  // Neither is among the files that can be looked at, and none is a link to nowhere.
  await expect(page.getByRole('list', { name: 'Proof files' })).toHaveCount(0)
  await expect(lines.getByRole('link')).toHaveCount(0)
})

test('a check says which lines an agent wrote, because the owner accepts the work by them', async ({ page }) => {
  await open(page, 'WaitingLines')
  const lines = page.locator('.means li')
  await expect(lines.nth(0)).toContainText('Every change in the history has an Undo')
  await expect(lines.nth(0)).not.toContainText('Written by')
  await expect(lines.nth(1)).toContainText('Written by agent-a')
  await expect(lines.nth(2)).toContainText('Written by agent-b')
  await expect(page.locator('.means > .means-by')).toHaveCount(0)
  // One agent filed it and wrote all of them: that is said once.
  await open(page, 'WaitingCheck')
  await expect(page.locator('.means > .means-by')).toHaveText('agent-a wrote these lines.')
  await expect(lines.getByText('Written by')).toHaveCount(0)
})

test('that nothing was refused takes no room and has no edge', async ({ page }) => {
  // Two parts say a no, each in its own look. One look must not come over the other.
  await open(page, 'WaitingAsk')
  const quiet = page.locator('.refused').first()
  await expect(quiet).toBeAttached()
  expect(await quiet.evaluate((one) => [one.getBoundingClientRect().height, getComputedStyle(one).borderTopWidth])).toEqual([0, '0px'])
})

test('two agents that went back and forth: what they said last, a way to their room, and “Leave it”', async ({ page }) => {
  await open(page, 'InboxCircle')
  await option(page, /Went back and forth 3 times .* agent-g and agent-f, in the room of TST-34 New/).click()
  await title(page, 'agent-g and agent-f went back and forth 3 times')
  const said = page.getByRole('list', { name: 'Recent messages' }).getByRole('listitem')
  await expect(said).toHaveCount(6)
  await expect(said.last()).toContainText('Both can’t be right. Which one counts?')
  await expect(page.locator('.opened')).toContainText('Nothing has changed on TST-34 in between.')
  await expect(page.getByRole('link', { name: 'Say something' })).toHaveAttribute('href', '#room-TST-34')
  await button(page, 'Leave it').focus()
  await page.keyboard.press('Enter')
  await expect(option(page, /in the room of TST-34/)).toHaveCount(0)
  // The next line has the focus. That one is in a room that is no issue's.
  await expect(option(page, /in the room of Everyone/)).toBeFocused()
  // Right after a line has gone, presses rest for a moment.
  await expect(async () => {
    await option(page, /in the room of Everyone/).click()
    await expect(page.locator('.opened')).toContainText('Nothing else happened there in between.', { timeout: 500 })
  }).toPass()
  await expect(page.getByRole('link', { name: 'Everyone', exact: true })).toBeVisible()
})

test('“Leave it” in the Inbox goes out once, and a no is said beside it', async ({ page }) => {
  await open(page, 'InboxCircle')
  await option(page, /in the room of TST-34/).click()
  await title(page, 'agent-g and agent-f went back and forth 3 times')
  await meanwhile(page, 'holds')
  await button(page, 'Leave it').focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await expect(sent(page).filter({ hasText: 'leave_circle' })).toHaveCount(1)
  await meanwhile(page, 'fails')
  await meanwhile(page, 'answers')
  await expect(page.locator('.opened')).toContainText('Not left.')
  await expect(button(page, 'Leave it')).toBeFocused()
  await meanwhile(page, 'works')
  await page.keyboard.press('Enter')
  await expect(option(page, /in the room of TST-34/)).toHaveCount(0)
})

test('“Leave it” in the Inbox isn’t sent again before the line goes', async ({ page }) => {
  await open(page, 'InboxCircle', { late: '1' })
  await option(page, /in the room of TST-34/).click()
  await title(page, 'agent-g and agent-f went back and forth 3 times')
  await button(page, 'Leave it').focus()
  await page.keyboard.press('Enter')
  await expect(sent(page).filter({ hasText: 'leave_circle' })).toHaveCount(1)
  // The server has answered, and the line is still there.
  await page.evaluate(() => new Promise((done) => setTimeout(done, 700)))
  await page.keyboard.press('Enter')
  await page.evaluate(() => new Promise((done) => setTimeout(done, 200)))
  await expect(sent(page).filter({ hasText: 'leave_circle' })).toHaveCount(1)
  await meanwhile(page, 'shows')
  await expect(option(page, /in the room of TST-34/)).toHaveCount(0)
})

for (const [look, size] of inLooks([[{ mode: 'light' }, { width: 1280, height: 720 }], [{ mode: 'dark' }, { width: 1280, height: 720 }], [{ font: 'lexend' }, { width: 960, height: 640 }]] as const, 2)) {
  test(`what two agents said when they went back and forth can be read, ${JSON.stringify(look)}`, async ({ page }) => {
    await page.setViewportSize(size)
    await open(page, 'InboxCircle', look)
    await option(page, /in the room of TST-34/).click()
    await title(page, 'agent-g and agent-f went back and forth 3 times')
    await standsStill(page)
    await expectNoBarriers(page)
    await expectNothingCutOff(page, '.opened')
  })
}
