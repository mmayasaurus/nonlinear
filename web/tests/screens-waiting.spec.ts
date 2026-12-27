import { expect, test, type Page } from '@playwright/test'
import { expectNoBarriers, palettes } from './gallery.ts'

const all = ['WaitingAsk', 'WaitingCheck', 'WaitingSaid', 'WaitingNotice', 'WaitingEmpty', 'Inbox', 'InboxEmpty', 'MyIssues', 'BrainPage', 'TeamSwitch', 'ProjectNew', 'ProjectSettings']

/** Opens one of the screens alone, and gives back everything that the page complains about. */
async function open(page: Page, only: string, look: Record<string, string> = {}): Promise<string[]> {
  const said: string[] = []
  page.on('console', (message) => said.push(`${message.type()}: ${message.text()}`))
  page.on('pageerror', (error) => said.push(`error: ${error.message}`))
  const query = new URLSearchParams({ only, ...look })
  await page.goto(`http://127.0.0.1:${process.env['GALLERY_PORT'] ?? ''}/gallery.html?${query.toString()}`)
  await expect(page.locator('.one-screen')).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  return said
}

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true })
const field = (page: Page, name: string) => page.getByRole('textbox', { name, exact: true })
const option = (page: Page, name: RegExp) => page.getByRole('option', { name })
const toast = (page: Page, text: string) => expect(page.locator('.toasts').getByText(text, { exact: true })).toBeVisible()
const title = (page: Page, name: string) => expect(page.getByRole('heading', { level: 2, name, exact: true })).toBeVisible()

const question = 'Should answered questions stay in the inbox for a day?'

for (const { theme, mode } of palettes) {
  test(`${theme}, ${mode}: every screen can be read, and has nothing to complain about`, async ({ page }) => {
    test.slow()
    for (const only of all) {
      const said = await open(page, only, { theme, mode })
      await expectNoBarriers(page)
      expect(said, only).toEqual([])
    }
    await open(page, 'WaitingCheck', { theme, mode })
    await button(page, 'Send back…').click()
    await field(page, 'What is missing?').fill('The card still shows it.')
    await expectNoBarriers(page)
  })
}

test('a choice is answered with its first line, and the pick is marked', async ({ page }) => {
  await open(page, 'WaitingAsk')
  await expect(page.getByText('4 things, the oldest since yesterday')).toBeVisible()
  const pick = button(page, /^Keep them for a day/)
  await expect(pick).toContainText('agent-b’s pick')
  await expect(button(page, /^Remove them right away/)).not.toContainText('pick')
  await pick.click()
  await toast(page, 'The answer was: Keep them for a day')
  // It stays open and is over now, and one thing less waits.
  await title(page, question)
  await expect(page.getByText('3 things, the oldest since yesterday')).toBeVisible()
  await expect(page.locator('.opened').getByText('Keep them for a day')).toBeVisible()
  await expect(page.locator('.opened').getByRole('textbox')).toHaveCount(0)
})

test('with the keyboard alone: to the list, along it, an answer in own words, and on to the next', async ({ page }) => {
  await open(page, 'WaitingAsk')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  await expect(option(page, /agent-b/)).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await title(page, 'The import failed three times. Keep trying, or hand it over?')
  await expect(page.locator('.way')).toHaveCount(0)
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  await expect(field(page, 'Your answer')).toBeFocused()
  await page.keyboard.type('Hand it over,')
  await page.keyboard.press('Enter')
  await page.keyboard.type('and write down why.')
  // The second press comes while the first one is on its way.
  await page.keyboard.press('Meta+Enter')
  await page.keyboard.press('Meta+Enter')
  await expect(page.locator('.toasts').getByText(/^The answer was: Hand it over/)).toHaveCount(1)
  // The field is gone. The line has the focus, and the arrow keys go on from there.
  await expect(option(page, /agent-c/)).toBeFocused()
  await expect(option(page, /agent-c/)).toContainText('You: “Hand it over')
})

test('what is being written stays while something else is looked at', async ({ page }) => {
  await open(page, 'WaitingAsk')
  await expect(button(page, 'Answer')).toBeDisabled()
  await field(page, 'Or say it your way').fill('Only for an hour')
  await option(page, /Undo anything/).click()
  await field(page, 'What you saw').fill('It works')
  await option(page, new RegExp(question.slice(0, 20))).click()
  await expect(field(page, 'Or say it your way')).toHaveValue('Only for an hour')
  await option(page, /Undo anything/).click()
  await expect(field(page, 'What you saw')).toHaveValue('It works')
})

test('what doesn’t get there stays, and says why', async ({ page }) => {
  await open(page, 'WaitingAsk', { fails: '' })
  await field(page, 'Or say it your way').fill('Only for an hour')
  await button(page, 'Answer').click()
  const problem = page.getByRole('alert')
  await expect(problem).toHaveText('Nonlinear isn’t running. Try again in a moment. Your text is still here.')
  await expect(field(page, 'Or say it your way')).toHaveValue('Only for an hour')
  await expect(field(page, 'Or say it your way')).toBeEditable()
  // It is still said after a look at something else.
  await option(page, /Undo anything/).click()
  await expect(problem).toHaveCount(0)
  await option(page, new RegExp(question.slice(0, 20))).click()
  await expect(problem).toBeVisible()
})

test('an answer comes from an agent while one is written here: the words are kept, and the keys do nothing else', async ({ page }) => {
  await open(page, 'WaitingAsk')
  await field(page, 'Or say it your way').click()
  await page.keyboard.type('Only for an h')
  await page.evaluate(() => window.dispatchEvent(new Event('gallery-passed-on')))
  // The line has the focus now. Without a pause these letters would lead to another one.
  await page.keyboard.type('agent-c')
  await expect(option(page, /agent-b/)).toBeFocused()
  await title(page, question)
  await expect(page.getByText('agent-b passed on an answer of yours')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Not sent' })).toContainText('Only for an h')
  await button(page, 'That’s not what I said').click()
  await expect(field(page, 'Or say it your way')).toHaveValue('Only for an h')
})

test('a new question at the top leaves what is open where it is', async ({ page }) => {
  await open(page, 'WaitingAsk')
  await field(page, 'Or say it your way').click()
  await page.keyboard.type('Only for ')
  await page.evaluate(() => window.dispatchEvent(new Event('gallery-another')))
  await expect(page.getByText('5 things, the oldest since yesterday')).toBeVisible()
  await page.keyboard.type('an hour')
  await title(page, question)
  await expect(field(page, 'Or say it your way')).toHaveValue('Only for an hour')
})

test('an answer that was passed on isn’t in the number, and can be taken back', async ({ page }) => {
  await open(page, 'WaitingSaid')
  await expect(page.getByRole('group', { name: 'Passed on for you' }).getByRole('option')).toHaveCount(1)
  await expect(page.getByText('4 things, the oldest since yesterday')).toBeVisible()
  await button(page, 'That’s not what I said').click()
  await expect(field(page, 'Your answer')).toBeVisible()
  await expect(page.getByText('5 things, the oldest since yesterday')).toBeVisible()
  await expect(page.getByRole('group', { name: 'Passed on for you' })).toHaveCount(0)
})

test('accepting needs no words, and says what it does', async ({ page }) => {
  await open(page, 'WaitingCheck')
  await expect(page.getByText('Accept puts it in Done, with or without words from you.')).toBeVisible()
  await expect(page.getByText('Only you can accept it')).toBeVisible()
  await button(page, 'Accept').click()
  await toast(page, 'Accepted: Accepted.')
  await expect(page.getByText('This doesn’t wait for you any more.')).toBeVisible()
  // Its line is gone too, so the first one has the focus. It isn't opened by that.
  await expect(page.getByRole('option').first()).toBeFocused()
})

test('sending back needs words, and takes along what is written already', async ({ page }) => {
  await open(page, 'WaitingCheck')
  await field(page, 'What you saw').fill('The card still shows it')
  await button(page, 'Send back…').click()
  const missing = field(page, 'What is missing?')
  await expect(missing).toBeFocused()
  await expect(missing).toHaveValue('The card still shows it')
  await expect(page.getByText('It goes back to To do with these words, for whoever takes it next.')).toBeVisible()
  await missing.fill('  ')
  await expect(button(page, 'Send it back')).toBeDisabled()
  await missing.fill('The card still shows it.')
  await page.keyboard.press('Escape')
  await expect(button(page, 'Send back…')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(missing).toHaveValue('The card still shows it.')
  await button(page, 'Send it back').click()
  await toast(page, 'Sent back: The card still shows it.')
})

test('a notice of Nonlinear itself has advice and no field, and what closed by itself isn’t the owner’s answer', async ({ page }) => {
  await open(page, 'WaitingNotice')
  await title(page, 'The second backup folder can’t be reached')
  await expect(page.locator('.opened')).toContainText('Connect the disk it’s on.')
  await expect(page.locator('.opened').getByRole('textbox')).toHaveCount(0)
  const over = page.getByRole('group', { name: 'Over' })
  await expect(over.getByRole('option', { name: /last backup/ })).toContainText('This works again.')
  await expect(over.getByRole('option', { name: /last backup/ })).not.toContainText('You:')
  await expect(over.getByRole('option', { name: /two labels/ })).toContainText('You: “Yes, if the name is the same.”')
  await over.getByRole('option', { name: /last backup/ }).click()
  await expect(page.getByText('You answered')).toHaveCount(0)
  await option(page, /second backup/).click()
  await button(page, 'Close it for now').click()
  await expect(page.getByRole('group', { name: 'From Nonlinear' })).toHaveCount(0)
})

test('while Nonlinear doesn’t answer, words can be written and nothing is sent', async ({ page }) => {
  await open(page, 'WaitingAsk', { away: '' })
  await field(page, 'Or say it your way').fill('Only for an hour')
  await page.keyboard.press('Meta+Enter')
  // Playwright itself wouldn't press what says that it is off.
  await button(page, 'Answer').click({ force: true })
  await button(page, /^Keep them for a day/).click({ force: true })
  await expect(page.getByRole('tooltip')).toHaveText('Not while Nonlinear doesn’t answer')
  await expect(page.locator('.toasts').getByText('This was sent, although nothing answers')).toHaveCount(0)
  await expect(field(page, 'Or say it your way')).toHaveValue('Only for an hour')
})

test('the Inbox has what may need a look first, and nothing that waits for an answer', async ({ page }) => {
  await open(page, 'Inbox')
  const list = page.getByRole('listbox', { name: 'What happened' })
  await expect(list.getByRole('option')).toHaveCount(12)
  await expect(list.getByRole('option').first()).toContainText('agent-c is stuck')
  await expect(list).not.toContainText('asks something')
  await expect(page.getByText('While you were away')).toBeVisible()
  await expect(page.locator('.news-flags')).toHaveText('Waiting on youOverdue by 2 daysFlagged by you')
  await expect(list.getByRole('img', { name: 'New' })).toHaveCount(11)

  // Going on marks both as read: the first one had opened by itself.
  await list.getByRole('option').first().click()
  await page.keyboard.press('ArrowDown')
  await title(page, 'agent-d sent it back')
  await expect(list.getByRole('img', { name: 'New' })).toHaveCount(9)
  // Nobody has this one, so there is nobody to write to.
  await expect(page.locator('.opened').getByRole('textbox')).toHaveCount(0)
  await button(page, 'Mark all as read').click()
  await expect(list.getByRole('img', { name: 'New' })).toHaveCount(0)
  await expect(list.getByRole('option').first()).toContainText('agent-c is stuck')
})

test('writing to an agent from the Inbox says where it goes', async ({ page }) => {
  await open(page, 'Inbox')
  await expect(page.getByText('agent-c reads it at its next step. It is kept on the issue as a comment.')).toBeVisible()
  await field(page, 'Write to agent-c').fill('Try one page only.')
  await button(page, 'Send').click()
  await toast(page, 'Written on TST-21: Try one page only.')
  await expect(field(page, 'Write to agent-c')).toHaveValue('')
})

test('My issues has each issue once, and Enter opens one', async ({ page }) => {
  await open(page, 'MyIssues')
  for (const [name, count] of [['You own', 2], ['Flagged by you', 2], ['Filed by you', 4], ['Done in the last 2 weeks', 2]] as const) {
    await expect(page.getByRole('group', { name }).getByRole('option'), name).toHaveCount(count)
  }
  await option(page, /TST-18/).focus()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/#TST-21$/)
})

test('how to work here is changed in its place, by mouse and by keyboard', async ({ page }) => {
  await open(page, 'BrainPage')
  await page.locator('.agreement').click()
  const text = field(page, 'How to work here')
  await expect(text).toBeFocused()
  await expect(button(page, 'Save')).toBeDisabled()
  await text.fill('Write in plain English.')
  await button(page, 'Save').click()
  await expect(page.locator('.agreement')).toHaveText('Write in plain English.')
  await expect(button(page, 'Change it')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(text).toHaveValue('Write in plain English.')
  await text.fill('Something else')
  await button(page, 'Cancel').click()
  await expect(page.locator('.agreement')).toHaveText('Write in plain English.')
})

test('a rule is added, a decision leads to its question, is checked, and goes to the trash', async ({ page }) => {
  await open(page, 'BrainPage')
  await button(page, 'Add a rule').click()
  await field(page, 'Add a rule').fill('Never ask twice.')
  await button(page, 'Add it').click()
  await expect(page.locator('.brain-lines').first().getByRole('listitem').first()).toContainText('Never ask twice.')

  const line = page.getByRole('listitem').filter({ hasText: 'Undo covers one agent' })
  await expect(line).not.toContainText('Everyone at once?')
  await expect(line.getByRole('link', { name: 'asked by agent-a' })).toHaveAttribute('href', '#ask-3')
  const more = line.getByRole('button', { name: /^More about/ })
  await more.click()
  await expect(page.getByRole('menuitem', { name: 'Show the question' })).toBeVisible()
  await page.getByRole('menuitem', { name: 'I checked it: still right' }).click()
  await expect(line).toContainText('Checked by you, today')

  await more.click()
  await page.getByRole('menuitem', { name: 'Check it again by…' }).click()
  await page.getByRole('textbox', { name: 'Type a day' }).fill('tomorrow')
  await page.keyboard.press('Enter')
  await expect(line).toContainText('Check again by tomorrow')
  await expect(more).toBeFocused()

  await more.click()
  await page.getByRole('menuitem', { name: 'Put it in the trash' }).click()
  await expect(line).toHaveCount(0)
})

test('what is due for a new check says so, and a line nobody used does too', async ({ page }) => {
  await open(page, 'BrainPage')
  await expect(page.getByText('Due for a new check since yesterday')).toBeVisible()
  await expect(page.getByRole('listitem').filter({ hasText: 'Undo covers' })).toContainText('Not used yet')
})

test('the menu at the team leads to another one, and says what waits there', async ({ page }) => {
  await open(page, 'TeamSwitch')
  await button(page, 'Test, go to another team').click()
  const website = page.getByRole('menuitemradio', { name: /Website/ })
  await expect(website).toContainText('9 open, 1 waits for you')
  await expect(page.getByRole('menuitemradio', { name: /Recipe book/ })).not.toContainText('wait')
  await expect(page.getByRole('menuitemradio', { name: /^TST/ })).toHaveAttribute('aria-checked', 'true')
  await expectNoBarriers(page, '.pop')
  await website.click()
  await expect(button(page, 'Website, go to another team')).toBeVisible()
})

test('a project is made, and what is written stays unless somebody cancels', async ({ page }) => {
  await open(page, 'ProjectNew')
  await expect(field(page, 'Name')).toBeFocused()
  await expect(button(page, 'Make it')).toBeDisabled()
  await page.keyboard.type('Night shift')
  await page.keyboard.press('Escape')
  await button(page, 'Make a project').click()
  await expect(field(page, 'Name')).toHaveValue('Night shift')
  await field(page, 'What it is for').fill('In the morning I see what they did.')
  await page.getByRole('radio', { name: 'Moss' }).click()
  await page.getByRole('dialog').getByRole('button', { name: /Who leads it/ }).click()
  await page.getByRole('option', { name: 'agent-b' }).click()
  await button(page, 'Make it').click()
  await toast(page, 'Made: ["Night shift","In the morning I see what they did.","done","agent-b"]')
  await button(page, 'Make a project').click()
  await expect(field(page, 'Name')).toHaveValue('')
  await field(page, 'Name').fill('Something')
  await button(page, 'Cancel').click()
  await button(page, 'Make a project').click()
  await expect(field(page, 'Name')).toHaveValue('')
})

test('each setting of a project is saved at once, and a text when its field is left', async ({ page }) => {
  await open(page, 'ProjectSettings')
  const status = page.locator('.settings-saved')
  await expect(status).toHaveText('Everything is saved')
  const name = field(page, 'Name')
  await name.fill('Look')
  await expect(status).toHaveText('Not everything is saved')
  await page.keyboard.press('Tab')
  await toast(page, 'name: "Look"')
  await expect(status).toHaveText('Everything is saved')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Settings of Look')
  // Without a name it isn't saved.
  await name.fill('')
  await page.keyboard.press('Tab')
  await expect(page.getByText('A project needs a name. Until it has one, the old one stays.')).toBeVisible()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Settings of Look')
  await name.fill('Look')
  await page.keyboard.press('Enter')
  await expect(status).toHaveText('Everything is saved')

  await page.getByRole('radio', { name: 'Paused' }).click()
  await toast(page, 'state: "paused"')
  // The last of two counts, also while the first one is on its way.
  await page.getByRole('radio', { name: 'Moss' }).click()
  await page.getByRole('radio', { name: 'Rust' }).click()
  await toast(page, 'color: "stuck"')
  await expect(page.locator('.settings-word').first()).toHaveText('Rust')

})

test('the end of a project can be chosen before the server has its beginning', async ({ page }) => {
  await open(page, 'ProjectSettings', { slow: '' })
  await button(page, /From, to/).click()
  await page.getByRole('textbox', { name: 'From', exact: true }).fill('2026-12-03')
  await page.keyboard.press('Enter')
  await expect(page.locator('.settings-days')).toHaveText('December 3, no end yet')
  // Now, and not only once it is gone again: the server hasn't answered yet.
  expect(await page.locator('.toasts').getByText(/starts_on/).count()).toBe(0)
  await page.getByRole('textbox', { name: 'To', exact: true }).fill('2026-12-30')
  await page.keyboard.press('Enter')
  await toast(page, 'due_on: "2026-12-30"')
  await expect(button(page, /From, to/)).toContainText('December 3 to December 30')
})

test('a setting that can’t be saved says why, and the text stays', async ({ page }) => {
  await open(page, 'ProjectSettings', { fails: '' })
  await field(page, 'Name').fill('Look')
  await page.keyboard.press('Tab')
  await expect(page.getByRole('alert')).toHaveText(/^Nonlinear isn’t running/)
  await expect(field(page, 'Name')).toHaveValue('Look')
  await expect(page.locator('.settings-saved')).toHaveText('Not everything is saved')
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
        if (!one.matches('button, a, [role=link], input, textarea') || !one.checkVisibility()) continue
        const { width, height } = (one.closest('.field-box') ?? one).getBoundingClientRect()
        if (width < 24 || height < 23.5) found.push(`small: ${String(width)} by ${String(height)} ${one.outerHTML.slice(0, 80)}`)
      }
      return found
    })
    expect(wrong, only).toEqual([])
  }
})
