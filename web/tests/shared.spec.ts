import { expect, test, type Locator, type Page } from '@playwright/test'
import { expectNoBarriers, openGallery, openStill, palettes, pointAt, twice, until } from './gallery.ts'
import { toEndOfLine, toEndOfText } from './keys.ts'

// What all screens share: the box of a question, the verdict, words whose place has gone,
// where the focus goes when something goes away, keys of an input method, and smaller parts.
// The server is made up: `slow` makes it take that long, and `refuse` makes it say no.

test.use({ viewport: { width: 1280, height: 1000 } })

const open = (page: Page, more: Record<string, string> = {}) => openStill(page, { only: 'shared', ...more })
const sent = (page: Page) => page.getByRole('list', { name: 'What was sent' }).getByRole('listitem')
const heard = (page: Page) => page.locator('.gallery-heard')
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const question = (page: Page) => page.getByRole('region', { name: 'agent-a is asking' })
const answerField = (page: Page) => question(page).getByRole('textbox', { name: 'Or say it your way' })
const verdict = (page: Page) => page.locator('.verdict')
const wereWriting = (page: Page) => page.getByRole('region', { name: 'You were writing' })
const agent = (page: Page, what: string, detail?: string) =>
  page.evaluate(([name, said]) => window.dispatchEvent(new CustomEvent(name, { detail: said })), [`gallery-${what}`, detail] as const)

/** A key as an input method leaves it, or as the keyboard sends it. Both are played back, so
    that one shows that the other would have been heard. */
interface Played {
  keyCode: number
  metaKey?: boolean
  isComposing?: boolean
}
const key = (one: Locator, name: string, more: Played) =>
  one.evaluate((at, [key, more]) => at.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...more })), [name, more] as const)
const TAKEN = 229

test.describe('an open question', () => {
  test('says what is asked, and a choice sends its first line', async ({ page }) => {
    await open(page)
    await expect(question(page).getByRole('heading', { level: 2 })).toHaveText('What should happen to finished issues?')
    // What comes after the first line is text, with its list as a list.
    await expect(question(page).getByRole('listitem')).toHaveText(['They stay for a day.', 'They go at once.'])
    const pick = button(page, 'Keep them for a day Greyed out at the bottom, then gone. Agent-a’s pick')
    await expect(pick).toBeVisible()
    await button(page, 'Remove them right away You can still find them on their issue.').click()
    await expect(sent(page)).toHaveText(['answer 12: Remove them right away'])
  })

  test('own words go with ⌘ Enter, and are put away once the server has them', async ({ page }) => {
    await open(page)
    await answerField(page).fill(' Only for an hour ')
    // Enter alone begins a new line.
    await page.keyboard.press('Enter')
    await expect(sent(page)).toHaveCount(0)
    await page.keyboard.press('Backspace')
    await page.keyboard.press('Meta+Enter')
    await expect(sent(page)).toHaveText(['answer 12: Only for an hour'])
    // Without the spaces around it, letter for letter.
    expect(await sent(page).first().evaluate((one) => one.textContent)).toBe('answer 12: Only for an hour')
    await expect(answerField(page)).toHaveValue('')
    // Until the page shows that it is answered, nothing can be sent again.
    await answerField(page).fill('Once more')
    await page.keyboard.press('Meta+Enter')
    await question(page).getByRole('button', { name: 'Answer' }).click({ force: true })
    await expect(sent(page)).toHaveCount(1)
  })

  test('a refusal keeps what was written, says so, and can be tried again', async ({ page }) => {
    await open(page, { refuse: '1' })
    await answerField(page).fill('Only for an hour')
    await question(page).getByRole('button', { name: 'Answer' }).click()
    await expect(question(page).getByRole('status')).toHaveText('Not sent. Nonlinear stopped answering. What you wrote is still here.')
    await expect(answerField(page)).toHaveValue('Only for an hour')
    await expect(sent(page)).toHaveCount(0)
    await expect(question(page).getByRole('button', { name: 'Answer' })).toBeEnabled()
  })

  test('what is written while an answer is on its way stays, and goes on from what was sent', async ({ page }) => {
    await open(page, { slow: '300' })
    await answerField(page).fill('first')
    await page.keyboard.press('Meta+Enter')
    // The field takes letters meanwhile, and nothing is sent a second time.
    await answerField(page).pressSequentially(' and more')
    await page.keyboard.press('Meta+Enter')
    await page.mouse.move(0, 0)
    await button(page, 'Remove them right away You can still find them on their issue.').click({ force: true })
    await page.clock.runFor(310)
    await expect(sent(page)).toHaveText(['answer 12: first'])
    await expect(answerField(page)).toHaveValue('first and more')
  })

  test('words written beside a choice are not sent with it, and show when the question is over', async ({ page }) => {
    await open(page)
    await answerField(page).fill('Only for an hour')
    await button(page, 'Keep them for a day Greyed out at the bottom, then gone. Agent-a’s pick').click()
    await expect(sent(page)).toHaveText(['answer 12: Keep them for a day'])
    await expect(answerField(page)).toHaveValue('Only for an hour')
    await expect(wereWriting(page)).toHaveCount(0)
    await agent(page, 'ask-over')
    await expect(wereWriting(page).getByRole('listitem')).toHaveText([/^as an answer to a question that is over\s*Only for an hour/])
  })

  test('an Enter that an input method took sends nothing', async ({ page }) => {
    await open(page)
    await answerField(page).fill('夜の')
    await key(answerField(page), 'Enter', { keyCode: TAKEN, metaKey: true })
    await expect(sent(page)).toHaveCount(0)
    await key(answerField(page), 'Enter', { keyCode: 13, metaKey: true })
    await expect(sent(page)).toHaveText(['answer 12: 夜の'])
  })

  test('while Nonlinear doesn’t answer, nothing is sent, and the field takes letters', async ({ page }) => {
    await open(page, { off: '1' })
    await answerField(page).fill('Only for an hour')
    await page.keyboard.press('Meta+Enter')
    await question(page).getByRole('button', { name: 'Answer' }).click({ force: true })
    await button(page, 'Remove them right away You can still find them on their issue.').click({ force: true })
    await expect(page.getByRole('tooltip')).toHaveText('Not while Nonlinear doesn’t answer')
    await expect(sent(page)).toHaveCount(0)
    await expect(answerField(page)).toHaveValue('Only for an hour')
  })

  test('if it goes away while somebody writes in it, the keys rest and the page has the focus', async ({ page }) => {
    await open(page)
    await answerField(page).pressSequentially('Only f')
    const before = await heard(page).innerText()
    await agent(page, 'ask-over')
    await until(page, () => expect(page.getByRole('main')).toBeFocused({ timeout: 100 }))
    // The rest of the word isn't keys of the page.
    await page.keyboard.type('or an hour')
    expect(await heard(page).innerText()).toBe(before)
    await page.clock.runFor(500)
    await page.keyboard.press('c')
    await expect(heard(page)).toHaveText(`${before} c`)
    // And the words are not lost.
    await expect(wereWriting(page)).toContainText('Only f')
  })

  test('after an answer that was refused, the keys rest when the question goes by itself', async ({ page }) => {
    await open(page, { refuse: '1' })
    await answerField(page).fill('Only for an hour')
    await question(page).getByRole('button', { name: 'Answer' }).click()
    await expect(question(page).getByRole('status')).toContainText('Not sent.')
    await expect(answerField(page)).toBeFocused()
    await page.clock.runFor(1500)
    const before = await heard(page).innerText()
    await agent(page, 'ask-over')
    await expect(page.getByRole('main')).toBeFocused()
    await page.keyboard.press('s')
    await page.keyboard.press('n')
    expect(await heard(page).innerText()).toBe(before)
  })

  for (const [over, slow, says] of [['', '0', 'the page shows it a moment later'], ['with', '0', 'the page shows it in the same turn'], ['before', '300', 'the page shows it before the yes is there']] as const) {
    test(`after one’s own answer by ⌘ Enter the keys go on at once: ${says}`, async ({ page }) => {
      await open(page, { slow, ...(over && { over }) })
      await answerField(page).fill('Only for an hour')
      await page.keyboard.press('Meta+Enter')
      const before = await heard(page).innerText()
      // Half of the server's time: with `before` the question has gone, and no yes has come.
      await page.clock.runFor(Number(slow) / 2)
      if (over !== 'before') await page.clock.runFor(Number(slow) / 2)
      if (!over) await agent(page, 'ask-over')
      await expect(page.getByRole('main')).toBeFocused()
      await page.keyboard.press('x')
      await expect(heard(page)).toHaveText(`${before} x`.trim())
      await page.clock.runFor(Number(slow))
      await expect(sent(page)).toHaveText(['answer 12: Only for an hour'])
    })
  }

  test('whoever writes on after sending is in the middle of a word when the question goes: the keys rest', async ({ page }) => {
    await open(page, { slow: '300' })
    await answerField(page).fill('Only for an hour')
    await page.keyboard.press('Meta+Enter')
    await page.keyboard.type(', and')
    await page.clock.runFor(310)
    await expect(sent(page)).toHaveText(['answer 12: Only for an hour'])
    const before = await heard(page).innerText()
    await agent(page, 'ask-over')
    await expect(page.getByRole('main')).toBeFocused()
    await page.keyboard.press('x')
    expect(await heard(page).innerText()).toBe(before)
  })

  test('the no of the server to one answer doesn’t stand at the next question, nor at the same one open again', async ({ page }) => {
    for (const comes of ['ask-next', 'ask-again']) {
      await open(page, { refuse: '1' })
      await button(page, 'Remove them right away You can still find them on their issue.').click()
      await expect(question(page).getByRole('status')).toContainText('Not sent.')
      await agent(page, comes)
      await expect(question(page).getByRole('heading', { level: 2 })).toHaveText(comes === 'ask-next' ? 'Merge it now?' : 'What should happen to finished issues?')
      await expect(question(page).getByText(comes === 'ask-next' ? 'Yes, merge it' : ', open again')).toBeVisible()
      await expect(question(page).getByRole('status'), comes).toHaveText('')
    }
  })

  test('two questions on one page: each has its own answer on its way', async ({ page }) => {
    await open(page, { two: '1', slow: '300' })
    await button(page, 'Remove them right away You can still find them on their issue.').click()
    await expect(sent(page)).toHaveCount(0)
    // The other one isn't busy, and takes its answer meanwhile.
    await button(page, 'No, keep them').click()
    await page.clock.runFor(310)
    await expect(sent(page)).toHaveText(['answer 12: Remove them right away', 'answer 14: No, keep them'])
  })

  test('two questions on one page: each has its own no', async ({ page }) => {
    await open(page, { two: '1', refuse: '1' })
    await button(page, 'No, keep them').click()
    await expect(page.getByRole('region', { name: 'agent-b is asking' }).getByRole('status')).toContainText('Not sent.')
    await expect(question(page).getByRole('status')).toHaveText('')
  })

  test('a question that is open again begins anew, also on a page that keeps the box around it', async ({ page }) => {
    await open(page, { plain: '1' })
    await button(page, 'Remove them right away You can still find them on their issue.').click()
    await expect(sent(page)).toHaveCount(1)
    await agent(page, 'ask-again')
    await expect(question(page).getByText(', open again')).toBeVisible()
    await page.mouse.move(5, 5)
    await button(page, 'Keep them for a day Greyed out at the bottom, then gone. Agent-a’s pick').click()
    await expect(sent(page)).toHaveText(['answer 12: Remove them right away', 'answer 12: Keep them for a day'])
  })

  test('an answer so far that is none of the choices is said in words', async ({ page }) => {
    await open(page)
    await button(page, 'Answer it again, after own words').click()
    await expect(question(page).getByText('Your answer so far: “Only for an hour”')).toBeVisible()
    await expect(question(page).getByText('your answer so far', { exact: true })).toHaveCount(0)
    // And a choice isn't said twice.
    await page.mouse.move(5, 5)
    await button(page, 'Answer it again').click()
    await expect(question(page).getByText(/^Your answer so far: /)).toHaveCount(0)
  })

  test('it says where the answer is kept: with the project, or with the team', async ({ page }) => {
    await open(page)
    await expect(question(page).getByText(/kept with the decisions of this project, where/)).toBeVisible()
    await open(page, { kept: 'team' })
    await expect(question(page).getByText(/kept with the decisions of this team, where/)).toBeVisible()
    await button(page, 'Answer it again').click()
    await expect(question(page).getByText(/also among the decisions of this team, and/)).toBeVisible()
  })

  test('if everything around it goes off while somebody writes, ⌘ Enter sends nothing, and the words stay', async ({ page }) => {
    await open(page)
    await answerField(page).fill('Only for an hour')
    await agent(page, 'all-off')
    await expect(question(page).getByRole('button', { name: 'Answer' })).toHaveAttribute('aria-disabled', 'true')
    await page.keyboard.press('Meta+Enter')
    await page.clock.runFor(100)
    await expect(sent(page)).toHaveCount(0)
    await expect(answerField(page)).toHaveValue('Only for an hour')
  })

  test('to answer it again, the answer so far is marked', async ({ page }) => {
    await open(page)
    await button(page, 'Answer it again').click()
    await expect(button(page, 'Remove them right away You can still find them on their issue. Your answer so far')).toBeVisible()
    await expect(question(page)).toContainText('It takes the place of your answer so far')
  })
})

test.describe('a check', () => {
  const saw = (page: Page) => verdict(page).getByRole('textbox', { name: 'What you saw' })
  const missing = (page: Page) => verdict(page).getByRole('textbox', { name: 'What is missing?' })

  test('the owner sees who checked the work in the same run', async ({ page }) => {
    await open(page)
    await expect(page.locator('.only-you')).toHaveText('agent-b checked this in the same run that did the work. Only you can accept it.')
  })

  test('Accept needs no words, and says which lines it counts although nobody showed them', async ({ page }) => {
    await open(page)
    await expect(verdict(page)).toContainText('Accept puts it in Done, with or without words from you. 2 of 3 lines were shown. Accepting counts the other one too.')
    await button(page, 'Accept').click()
    await expect(sent(page)).toHaveText(['accept TST-14: Accepted.'])
  })

  test('what was seen goes along, and is put away once the server has it', async ({ page }) => {
    await open(page)
    await saw(page).fill(' The undo works on both ')
    await button(page, 'Accept').click()
    await expect(sent(page)).toHaveText(['accept TST-14: The undo works on both'])
    expect(await sent(page).first().evaluate((one) => one.textContent)).toBe('accept TST-14: The undo works on both')
    await expect(saw(page)).toHaveValue('')
    // Until the page shows that it is accepted, nothing can be sent again.
    await button(page, 'Accept').click({ force: true })
    await expect(sent(page)).toHaveCount(1)
  })

  test('sending back needs words, Cancel keeps them, and the button says so', async ({ page }) => {
    await open(page)
    // What was seen is another text, and is not what goes back.
    await saw(page).fill('The undo works')
    await button(page, 'Send back…').click()
    await expect(missing(page)).toBeFocused()
    await expect(button(page, 'Send it back')).toBeDisabled()
    await page.keyboard.press('Meta+Enter')
    await missing(page).fill('The board doesn’t say who has it')
    await button(page, 'Cancel').click()
    await expect(sent(page)).toHaveCount(0)
    const again = button(page, 'Go on writing what is missing')
    await expect(again).toHaveText('Go on writing')
    await until(page, () => expect(again).toBeFocused({ timeout: 100 }))
    // Accept would send what was seen, not the reason that was kept.
    await page.keyboard.press('Enter')
    await expect(missing(page)).toHaveValue('The board doesn’t say who has it')
    await page.keyboard.press('Meta+Enter')
    await expect(sent(page)).toHaveText(['send back TST-14: The board doesn’t say who has it'])
  })

  test('Accept sends what was seen, also if a reason for sending back was written and kept', async ({ page }) => {
    await open(page)
    await saw(page).fill('The undo works')
    await button(page, 'Send back…').click()
    await missing(page).fill('The board doesn’t say who has it')
    await button(page, 'Cancel').click()
    await button(page, 'Accept').click()
    await expect(sent(page)).toHaveText(['accept TST-14: The undo works'])
    // The reason wasn't sent, so it is still a draft.
    await expect(button(page, 'Go on writing what is missing')).toBeVisible()
  })

  test('Esc cancels, but not the Esc that an input method took', async ({ page }) => {
    await open(page)
    await button(page, 'Send back…').click()
    await missing(page).fill('夜の')
    await key(missing(page), 'Escape', { keyCode: TAKEN })
    await key(missing(page), 'Enter', { keyCode: TAKEN, metaKey: true })
    await expect(missing(page)).toBeVisible()
    await expect(sent(page)).toHaveCount(0)
    await key(missing(page), 'Escape', { keyCode: 27 })
    await expect(missing(page)).toHaveCount(0)
    await expect(button(page, 'Go on writing what is missing')).toBeVisible()
  })

  test('after an Accept that was refused, the keys rest when the check is over by itself', async ({ page }) => {
    await open(page, { refuse: '1' })
    await verdict(page).getByRole('textbox', { name: 'What you saw' }).fill('Both work')
    await button(page, 'Accept').click()
    await expect(verdict(page).getByRole('status')).toContainText('Not sent.')
    await verdict(page).getByRole('textbox', { name: 'What you saw' }).focus()
    await page.clock.runFor(1500)
    const before = await heard(page).innerText()
    await agent(page, 'check-over')
    await expect(page.getByRole('main')).toBeFocused()
    await page.keyboard.press('s')
    expect(await heard(page).innerText()).toBe(before)
  })

  test('after one’s own Accept by Enter the keys go on at once, also if the page shows it in the same turn', async ({ page }) => {
    await open(page, { over: 'with' })
    await button(page, 'Accept').focus()
    await page.keyboard.press('Enter')
    await expect(sent(page)).toHaveText(['accept TST-14: Accepted.'])
    const before = await heard(page).innerText()
    await expect(page.getByRole('main')).toBeFocused()
    await page.keyboard.press('x')
    await expect(heard(page)).toHaveText(`${before} x`.trim())
  })

  test('the no of the server to one check doesn’t stand at the next, nor at the check of another issue', async ({ page }) => {
    for (const comes of ['check-anew', 'check-other']) {
      await open(page, { refuse: '1' })
      await button(page, 'Accept').click()
      await expect(verdict(page).getByRole('status')).toContainText('Not sent.')
      await agent(page, comes)
      await expect(verdict(page).getByRole('status'), comes).toHaveText('')
    }
  })

  test('a check of another issue begins anew, also on a page that keeps the box around it', async ({ page }) => {
    await open(page, { plain: '1' })
    await button(page, 'Send back…').click()
    await expect(verdict(page).getByRole('textbox', { name: 'What is missing?' })).toBeVisible()
    await agent(page, 'check-other')
    await expect(button(page, 'Accept')).toBeVisible()
    await expect(verdict(page).getByRole('textbox', { name: 'What is missing?' })).toHaveCount(0)
    // And so does the same issue when it is finished anew.
    await page.mouse.move(5, 5)
    await button(page, 'Send back…').click()
    await agent(page, 'check-anew')
    await expect(button(page, 'Accept')).toBeVisible()
  })

  test('a refusal says that what was written is still there only if something was written', async ({ page }) => {
    await open(page, { refuse: '1' })
    await button(page, 'Accept').click()
    await expect(verdict(page).getByRole('status')).toHaveText('Not sent. Nonlinear stopped answering.')
    await page.mouse.move(5, 5)
    await button(page, 'Send back…').click()
    await expect(verdict(page).getByRole('status')).toHaveText('Not sent. Nonlinear stopped answering.')
    // It is about the field that shows: words in the other one are kept too, but not here.
    await page.keyboard.press('Escape')
    await page.clock.runFor(50)
    // The button has come up under the pointer again, so the hand aims anew.
    await page.mouse.move(5, 5)
    await saw(page).fill('Both work')
    await expect(verdict(page).getByRole('status')).toHaveText('Not sent. Nonlinear stopped answering. What you wrote is still here.')
    await button(page, 'Send back…').click()
    await expect(verdict(page).getByRole('status')).toHaveText('Not sent. Nonlinear stopped answering.')
  })

  test('if everything around it goes off while somebody writes what is missing, ⌘ Enter sends nothing back', async ({ page }) => {
    await open(page)
    await button(page, 'Send back…').click()
    await verdict(page).getByRole('textbox', { name: 'What is missing?' }).fill('The board')
    await agent(page, 'all-off')
    await expect(button(page, 'Send it back')).toHaveAttribute('aria-disabled', 'true')
    await page.keyboard.press('Meta+Enter')
    await page.clock.runFor(100)
    await expect(sent(page)).toHaveCount(0)
    await expect(verdict(page).getByRole('textbox', { name: 'What is missing?' })).toHaveValue('The board')
  })

  test('Esc in "What is missing?" stays there: the page behind hears nothing', async ({ page }) => {
    await open(page)
    await button(page, 'Send back…').click()
    await verdict(page).getByRole('textbox', { name: 'What is missing?' }).fill('The board')
    const before = await heard(page).innerText()
    await page.keyboard.press('Escape')
    // The button that opens it again is there one picture later.
    await page.clock.runFor(50)
    await expect(button(page, 'Go on writing what is missing')).toBeFocused()
    expect(await heard(page).innerText()).toBe(before)
  })

  test('a refusal keeps both texts and says so', async ({ page }) => {
    await open(page, { refuse: '1' })
    await saw(page).fill('The undo works on both')
    await button(page, 'Accept').click()
    await expect(verdict(page).getByRole('status')).toHaveText('Not sent. Nonlinear stopped answering. What you wrote is still here.')
    await expect(saw(page)).toHaveValue('The undo works on both')
    await expect(sent(page)).toHaveCount(0)
  })

  test('while it is on its way, Cancel and a second press do nothing', async ({ page }) => {
    await open(page, { slow: '300' })
    await button(page, 'Send back…').click()
    await missing(page).fill('The board doesn’t say who has it')
    await page.keyboard.press('Meta+Enter')
    await page.keyboard.press('Meta+Enter')
    await page.keyboard.press('Escape')
    await button(page, 'Cancel').click({ force: true })
    await expect(missing(page)).toBeVisible()
    await page.clock.runFor(310)
    await expect(sent(page)).toHaveText(['send back TST-14: The board doesn’t say who has it'])
  })

  test('words that were not sent stay when the check is over, and never come up at the next one', async ({ page }) => {
    await open(page)
    await saw(page).fill('The undo works on both')
    await button(page, 'Send back…').click()
    await missing(page).fill('The board doesn’t say who has it')
    await button(page, 'Cancel').click()
    // The same issue is finished once more.
    await agent(page, 'check-anew')
    await expect(saw(page)).toHaveValue('')
    await expect(button(page, 'Send back…')).toBeVisible()
    await expect(wereWriting(page).getByRole('listitem')).toHaveText([
      /^what you saw, at a check that is over\s*The undo works on both/,
      /^what is missing, at a check that is over\s*The board doesn’t say who has it/,
    ])
    await button(page, 'Accept').click()
    await expect(sent(page)).toHaveText(['accept TST-14: Accepted.'])
  })

  test('while Nonlinear doesn’t answer, nothing is sent', async ({ page }) => {
    await open(page, { off: '1' })
    await saw(page).fill('The undo works on both')
    await button(page, 'Accept').click({ force: true })
    await button(page, 'Send back…').click()
    await missing(page).fill('Nothing')
    await page.keyboard.press('Meta+Enter')
    await button(page, 'Send it back').click({ force: true })
    await expect(sent(page)).toHaveCount(0)
    await expect(missing(page)).toHaveValue('Nothing')
  })
})

test.describe('words whose place has gone', () => {
  const lines = (page: Page) => wereWriting(page).getByRole('listitem')

  test('say where they were written, and can be copied', async ({ page }) => {
    await open(page, { lost: '1' })
    await expect(lines(page)).toHaveCount(2)
    await expect(lines(page).first()).toContainText('as an answer to a question that is over')
    // It begins a sentence of its own, so it is shown with a big letter.
    expect(await lines(page).first().locator('.were-writing-where').evaluate((one) => getComputedStyle(one, '::first-letter').textTransform)).toBe('uppercase')
    // Line by line, as they were written.
    expect(await lines(page).first().locator('.were-writing-words').innerText()).toBe('Only for an hour,\nand then for a day.')
    await lines(page).first().getByRole('button', { name: 'Copy it' }).click()
    await expect(page.getByRole('status').filter({ hasText: 'Copied' })).toBeVisible()
  })

  test('"Throw mine away" is one press, with a way back', async ({ page }) => {
    await open(page, { lost: '1' })
    await lines(page).first().getByRole('button', { name: 'Throw mine away' }).click()
    await expect(lines(page)).toHaveText([/The undo works on both/])
    await button(page, 'Undo that').click()
    await expect(lines(page)).toHaveCount(2)
    await expect(lines(page).filter({ hasText: 'Only for an hour,' })).toHaveCount(1)
  })

  test('Undo keeps what was written in the same place since, below the words that come back', async ({ page }) => {
    await open(page, { lost: '1' })
    await lines(page).first().getByRole('button', { name: 'Throw mine away' }).click()
    await expect(lines(page)).toHaveCount(1)
    await agent(page, 'written', 'answer 7')
    await expect(lines(page).filter({ hasText: 'New words in the same place' })).toHaveCount(1)
    await button(page, 'Undo that').click()
    await expect(lines(page)).toHaveCount(2)
    // It has come back as the last one. Its words, line by line:
    expect(await lines(page).last().locator('.were-writing-words').innerText()).toBe('Only for an hour,\nand then for a day.\n\nNew words in the same place')
  })

  /** Each press after a move of the hand: the next line comes up where the last one was. */
  const throwAway = async (page: Page, words: string) => {
    await lines(page).filter({ hasText: words }).getByRole('button', { name: 'Throw mine away' }).click()
    await page.mouse.move(5, 5)
  }
  const messages = (page: Page) => page.getByRole('region', { name: 'Messages' }).locator('.toast')

  test('a message with an Undo isn’t pushed out by those that come after it', async ({ page }) => {
    await open(page, { lost: '5' })
    await throwAway(page, 'Only for an hour,')
    for (const words of ['The undo works on both', 'Words number 3', 'Words number 4', 'Words number 5']) {
      await lines(page).filter({ hasText: words }).getByRole('button', { name: 'Copy it' }).click()
      await page.mouse.move(5, 5)
    }
    await expect(button(page, 'Undo that')).toBeVisible()
    await expect(messages(page).filter({ hasText: 'Copied' })).toHaveCount(2)
  })

  test('"Throw mine away" several times is one message that counts, and its Undo brings all of them back', async ({ page }) => {
    await open(page, { lost: '5' })
    await throwAway(page, 'Only for an hour,')
    await expect(messages(page)).toHaveText([/^Your words were thrown away/])
    await throwAway(page, 'Words number 3')
    await expect(messages(page)).toHaveText([/^2 texts were thrown away/])
    await throwAway(page, 'Words number 5')
    await expect(messages(page)).toHaveText([/^3 texts were thrown away/])
    await expect(lines(page)).toHaveCount(2)
    await button(page, 'Undo that').click()
    await expect(lines(page)).toHaveCount(5)
    for (const words of ['Only for an hour,', 'Words number 3', 'Words number 5']) await expect(lines(page).filter({ hasText: words })).toHaveCount(1)
    await expect(messages(page)).toHaveCount(0)
  })

  test('the time of that message begins anew with each, and after it has gone the next one counts from one', async ({ page }) => {
    await open(page, { lost: '5' })
    await throwAway(page, 'Only for an hour,')
    await page.clock.runFor(10_000)
    await throwAway(page, 'Words number 3')
    await page.clock.runFor(10_000)
    // Twenty seconds after the first one, and both can still come back.
    await expect(messages(page)).toHaveText([/^2 texts were thrown away/])
    await page.clock.runFor(2_500)
    await expect(messages(page)).toHaveCount(0)
    await throwAway(page, 'Words number 4')
    await expect(messages(page)).toHaveText([/^Your words were thrown away/])
    await button(page, 'Undo that').click()
    await expect(lines(page)).toHaveCount(3)
    await expect(lines(page).filter({ hasText: 'Words number 4' })).toHaveCount(1)
  })

  test('each of several that come back keeps what was written in its place since', async ({ page }) => {
    await open(page, { lost: '5' })
    await throwAway(page, 'Only for an hour,')
    await throwAway(page, 'Words number 3')
    await agent(page, 'written', 'answer 100')
    await button(page, 'Undo that').click()
    await expect(lines(page)).toHaveCount(5)
    const words = (of: string) => lines(page).filter({ hasText: of }).locator('.were-writing-words').innerText()
    expect(await words('Words number 3')).toBe('Words number 3\n\nNew words in the same place')
    expect(await words('Only for an hour,')).toBe('Only for an hour,\nand then for a day.')
  })

  test('thrown away twice at the same place: one Undo brings both texts back, the older one first', async ({ page }) => {
    await open(page, { lost: '1' })
    await throwAway(page, 'Only for an hour,')
    await agent(page, 'written', 'answer 7: Second words')
    await throwAway(page, 'Second words')
    await expect(messages(page)).toHaveText([/^2 texts were thrown away/])
    await button(page, 'Undo that').click()
    await expect(lines(page)).toHaveCount(2)
    expect(await lines(page).last().locator('.were-writing-words').innerText()).toBe('Only for an hour,\nand then for a day.\n\nSecond words')
  })

  test('thrown away three times at the same place, and written there once more: all four are back in their order', async ({ page }) => {
    await open(page, { lost: '1' })
    await throwAway(page, 'Only for an hour,')
    await agent(page, 'written', 'answer 7: Second words')
    await throwAway(page, 'Second words')
    await agent(page, 'written', 'answer 7: Third words')
    await throwAway(page, 'Third words')
    await expect(messages(page)).toHaveText([/^3 texts were thrown away/])
    // Another one in between, so that the names are not all the same.
    await throwAway(page, 'The undo works on both')
    await agent(page, 'written', 'answer 7: Fourth words, not thrown away')
    await button(page, 'Undo that').click()
    await expect(lines(page)).toHaveCount(2)
    const words = (of: string) => lines(page).filter({ hasText: of }).locator('.were-writing-words').innerText()
    expect(await words('Second words')).toBe('Only for an hour,\nand then for a day.\n\nSecond words\n\nThird words\n\nFourth words, not thrown away')
    expect(await words('The undo works on both')).toBe('The undo works on both')
  })

  test('twelve changes quickly one after the other never leave more messages than those younger than five seconds, or three', async ({ page }) => {
    await open(page)
    for (let i = 0; i < 12; i++) {
      await button(page, 'A change with an Undo').click()
      await page.clock.runFor(500)
      // One each half second: nine of them are younger than five seconds. None of those is
      // pushed out, because nobody has read it yet.
      await expect(messages(page), `after change ${String(i + 1)}`).toHaveCount(Math.min(i + 1, 9))
    }
    // Later they are old enough, and the oldest go until three are left.
    await page.clock.runFor(5000)
    await expect(messages(page)).toHaveText([/^Change 10 is done/, /^Change 11 is done/, /^Change 12 is done/])
    // Those three have their whole time.
    await page.clock.runFor(5000)
    await expect(messages(page)).toHaveCount(3)
    await page.clock.runFor(2000)
    await expect(messages(page)).toHaveCount(0)
  })

  test('the newest message always comes, also when none of the others can go yet', async ({ page }) => {
    await open(page, { lost: '1' })
    for (let i = 0; i < 3; i++) await button(page, 'A change with an Undo').click()
    await lines(page).first().getByRole('button', { name: 'Copy it' }).click()
    // Three young ones with something to press, and still it says that the copy worked.
    await expect(messages(page)).toHaveText([/^Change 1 is done/, /^Change 2 is done/, /^Change 3 is done/, /^Copied/])
    // Five seconds later the oldest has made room.
    await page.clock.runFor(5000)
    await expect(messages(page)).toHaveText([/^Change 2 is done/, /^Change 3 is done/, /^Copied/])
  })

  test('a message that somebody is at stays, and makes room as soon as they leave it', async ({ page }) => {
    await open(page)
    await button(page, 'A change with an Undo').click()
    // At it with the keyboard: the pointer would lose it as soon as the next message moves it.
    await button(page, 'Undo it').focus()
    await page.clock.runFor(6000)
    for (let i = 0; i < 3; i++) await agent(page, 'changes')
    // Four: the oldest is old enough to go, but somebody is at it, and the others are young.
    await expect(messages(page)).toHaveText([/^Change 1 is done/, /^Change 2 is done/, /^Change 3 is done/, /^Change 4 is done/])
    await page.keyboard.press('Shift+Tab')
    await expect(messages(page)).toHaveText([/^Change 2 is done/, /^Change 3 is done/, /^Change 4 is done/])
  })

  test('the message about words that were thrown away stays its whole time, whatever comes after it', async ({ page }) => {
    await open(page, { lost: '5' })
    await throwAway(page, 'Only for an hour,')
    for (let i = 0; i < 12; i++) {
      await button(page, 'A change with an Undo').click()
      await page.clock.runFor(500)
    }
    await page.clock.runFor(5000)
    // Eleven seconds after it came. It has one of the three places, and its Undo works.
    await expect(messages(page)).toHaveText([/^Your words were thrown away/, /^Change 11 is done/, /^Change 12 is done/])
    await button(page, 'Undo that').click()
    await expect(lines(page)).toHaveCount(5)
  })

  test('the Undo goes with the page: from somewhere else nobody sees what it would write over', async ({ page }) => {
    await open(page, { lost: '5' })
    await throwAway(page, 'Only for an hour,')
    await expect(button(page, 'Undo that')).toBeVisible()
    await button(page, 'Look at something else').click()
    await expect(button(page, 'Undo that')).toHaveCount(0)
  })

  test('what comes back is what was thrown away, letter for letter', async ({ page }) => {
    await open(page, { lost: 'odd' })
    // As somebody gets it who marks the words by hand, with every space and every empty line.
    const words = () => lines(page).last().locator('.were-writing-words').innerText()
    const before = await lines(page).first().locator('.were-writing-words').innerText()
    expect(before).toBe('  It begins with two spaces,\n\nand ends with one. ')
    await throwAway(page, 'It begins with two spaces,')
    await button(page, 'Undo that').click()
    await expect(lines(page)).toHaveCount(2)
    expect(await words()).toBe(before)
  })

  test('each line of the words runs the way it was written', async ({ page }) => {
    await open(page, { lost: 'odd' })
    const runs = await lines(page).filter({ hasText: 'And this line is English' }).locator('.were-writing-words > *').evaluateAll((all) => all.map((one) => `${getComputedStyle(one).direction} ${getComputedStyle(one).display}`))
    expect(runs).toEqual(['rtl block', 'ltr block'])
  })

  test('without a clipboard the message says how to copy by hand', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', { value: undefined })
    })
    await open(page, { lost: '1' })
    await lines(page).first().getByRole('button', { name: 'Copy it' }).click()
    await expect(messages(page)).toHaveText([/^It couldn’t be copied\s*Mark the words with the pointer, and press ⌘C\./])
  })

  test('of many only the first five show, and a button shows the others', async ({ page }) => {
    await open(page, { lost: '42' })
    await expect(lines(page)).toHaveCount(5)
    const more = button(page, 'Show 37 more')
    await more.focus()
    await page.keyboard.press('Enter')
    await expect(lines(page)).toHaveCount(42)
    // The button has gone, and the focus is on the first one that came.
    await expect(lines(page).nth(5)).toBeFocused()
    await expect(wereWriting(page).getByRole('button', { name: /^Show/ })).toHaveCount(0)
  })

  test('by keyboard the focus goes to the next one, never to its button, and at last to the page', async ({ page }) => {
    await open(page, { lost: '1' })
    await lines(page).first().getByRole('button', { name: 'Throw mine away' }).focus()
    await page.keyboard.press('Enter')
    await expect(lines(page)).toHaveCount(1)
    await expect(lines(page).first()).toBeFocused()
    // A second Enter throws nothing away.
    await page.keyboard.press('Enter')
    await expect(lines(page)).toHaveCount(1)
    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab')
    await expect(lines(page).first().getByRole('button', { name: 'Throw mine away' })).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(wereWriting(page)).toHaveCount(0)
    await expect(page.getByRole('main')).toBeFocused()
  })
})

test.describe('a line that goes', () => {
  const files = (page: Page) => page.getByRole('list', { name: 'Files on their way' })
  const file = (page: Page, name: string) => files(page).getByRole('listitem', { name, exact: true })

  test('by a press in it: the next line has the focus, and the keys go on at once', async ({ page }) => {
    await open(page)
    await button(page, 'Stop notes.md').focus()
    await page.keyboard.press('Enter')
    await expect(file(page, 'board.png')).toBeFocused()
    // Enter twice doesn't stop two.
    await page.keyboard.press('Enter')
    await expect(sent(page)).toHaveText(['stop notes.md'])
    // That Enter was heard at once: nothing rests after one's own press.
    await expect(heard(page)).toHaveText('Enter')
    // The last one goes: the one before it. The only one goes: the page.
    await button(page, 'Stop film.mov').focus()
    await page.keyboard.press('Enter')
    await expect(file(page, 'claims.rs')).toBeFocused()
    await button(page, 'Stop claims.rs').focus()
    await page.keyboard.press('Enter')
    await expect(file(page, 'board.png')).toBeFocused()
    await button(page, 'Stop board.png').focus()
    await page.keyboard.press('Enter')
    await expect(page.getByText('No file is on its way.')).toBeVisible()
    await expect(page.getByRole('main')).toBeFocused()
  })

  test('by a press, but something was typed before the server answered: the keys rest', async ({ page }) => {
    await open(page, { slow: '300' })
    await button(page, 'Stop board.png').focus()
    await page.keyboard.press('Enter')
    // Whoever writes isn't waiting for what the press did.
    await page.keyboard.press('s')
    const before = await heard(page).innerText()
    await page.clock.runFor(310)
    await expect(file(page, 'claims.rs')).toBeFocused()
    await page.keyboard.press('x')
    expect(await heard(page).innerText()).toBe(before)
    await page.clock.runFor(500)
    await page.keyboard.press('x')
    await expect(heard(page)).toHaveText(`${before} x`.trim())
  })

  test('by a press, and the server takes its time: the keys go on at once', async ({ page }) => {
    await open(page, { slow: '300' })
    await button(page, 'Stop board.png').focus()
    await page.keyboard.press('Enter')
    const before = await heard(page).innerText()
    await page.clock.runFor(310)
    await expect(file(page, 'claims.rs')).toBeFocused()
    await page.keyboard.press('x')
    await expect(heard(page)).toHaveText(`${before} x`.trim())
  })

  test('by an agent: the next line has the focus, and the keys rest', async ({ page }) => {
    await open(page)
    await button(page, 'Stop board.png').focus()
    const before = await heard(page).innerText()
    await agent(page, 'file-goes', 'board.png')
    await expect(file(page, 'claims.rs')).toBeFocused()
    await page.keyboard.press('Enter')
    await page.keyboard.press('s')
    expect(await heard(page).innerText()).toBe(before)
    await page.clock.runFor(500)
    await page.keyboard.press('s')
    await expect(heard(page)).toHaveText(`${before} s`.trim())
    await expect(sent(page)).toHaveCount(0)
  })

  test('another line than the one with the focus: nothing moves', async ({ page }) => {
    await open(page)
    await button(page, 'Stop board.png').focus()
    await agent(page, 'file-goes', 'notes.md')
    await agent(page, 'file-goes', 'film.mov')
    await expect(button(page, 'Stop board.png')).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(sent(page)).toHaveText(['stop board.png'])
  })

  test('if something else takes the focus in the moment the line goes, it keeps it', async ({ page }) => {
    await open(page)
    await button(page, 'Stop board.png').focus()
    await agent(page, 'file-named', 'board.png')
    await expect(file(page, 'board.png')).toHaveCount(0)
    await expect(page.getByRole('textbox', { name: 'A new name for board.png' })).toBeFocused()
    await page.clock.runFor(100)
    await expect(page.getByRole('textbox', { name: 'A new name for board.png' })).toBeFocused()
  })

  test('the last line goes and the list stays: the list has the focus', async ({ page }) => {
    await open(page, { lines: 'stay' })
    for (const name of ['notes.md', 'claims.rs', 'film.mov']) await agent(page, 'file-goes', name)
    await button(page, 'Stop board.png').focus()
    await agent(page, 'file-goes', 'board.png')
    await expect(file(page, 'board.png')).toHaveCount(0)
    await expect(files(page)).toBeFocused()
  })

  test('in a window that has just opened, the last line goes: the window has the focus, and Esc closes it', async ({ page }) => {
    await open(page)
    await button(page, 'Files in a window').click()
    const files = page.getByRole('dialog', { name: 'Files on their way' })
    // Right away: nothing in the window has had the time to look after the focus yet.
    await files.getByRole('button', { name: 'Stop only.txt' }).focus()
    await page.keyboard.press('Enter')
    await expect(files.getByText('No file is on its way.')).toBeVisible()
    await expect(files).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(files).toBeHidden()
  })

  test('a screen that knows who took a line away says so, and is believed', async ({ page }) => {
    await open(page, { lines: 'never' })
    await button(page, 'Stop board.png').focus()
    await page.keyboard.press('Enter')
    await expect(file(page, 'claims.rs')).toBeFocused()
    // It says that nobody here did it, so the keys rest although Enter was pressed on the line.
    const before = await heard(page).innerText()
    await page.keyboard.press('x')
    expect(await heard(page).innerText()).toBe(before)
  })

  test('whoever pressed on an empty place meanwhile isn’t called back', async ({ page }) => {
    await open(page)
    await button(page, 'Stop board.png').focus()
    // Beside the page, at the edge of the window: nothing there takes a press or the focus.
    await page.mouse.click(3, 300)
    expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true)
    await agent(page, 'file-goes', 'board.png')
    await expect(file(page, 'board.png')).toHaveCount(0)
    await page.clock.runFor(100)
    expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true)
  })

  test('whoever went somewhere else meanwhile isn’t called back', async ({ page }) => {
    await open(page)
    await button(page, 'Stop board.png').focus()
    await page.getByRole('textbox', { name: 'A name' }).focus()
    await agent(page, 'file-goes', 'board.png')
    await expect(file(page, 'board.png')).toHaveCount(0)
    await expect(page.getByRole('textbox', { name: 'A name' })).toBeFocused()
  })
})

test.describe('something that closes with the focus in it', () => {
  const words = (page: Page) => page.getByRole('textbox', { name: 'Words that close' })

  test('by a press in it: the button that opens it again has the focus, and the keys go on', async ({ page }) => {
    await open(page)
    await button(page, 'Write something').click()
    await expect(words(page)).toBeFocused()
    await button(page, 'Cancel').focus()
    await page.keyboard.press('Enter')
    await until(page, () => expect(button(page, 'Write something')).toBeFocused({ timeout: 100 }))
    await page.keyboard.press('Enter')
    await expect(words(page)).toBeFocused()
  })

  test('by itself, while somebody writes: the same button, and the keys rest', async ({ page }) => {
    await open(page)
    await button(page, 'Write something').click()
    await words(page).pressSequentially('half a wo')
    await agent(page, 'box-goes')
    await until(page, () => expect(button(page, 'Write something')).toBeFocused({ timeout: 100 }))
    // The rest of the word, and the Enter after it, would open it again.
    await page.keyboard.type('rd')
    await page.keyboard.press('Enter')
    await expect(words(page)).toHaveCount(0)
    await page.clock.runFor(500)
    await page.keyboard.press('Enter')
    await expect(words(page)).toBeFocused()
  })
})

test.describe('keys of an input method', () => {
  test('never reach the page', async ({ page }) => {
    await open(page)
    const name = page.getByRole('textbox', { name: 'A name' })
    await name.focus()
    for (const one of ['Enter', 'Escape', 'Tab', 'ArrowDown']) await key(name, one, { keyCode: TAKEN })
    await key(name, 'Enter', { keyCode: 13, isComposing: true })
    await expect(heard(page)).toHaveText('')
    await key(name, 'Enter', { keyCode: 13 })
    await expect(heard(page)).toHaveText('Enter')
  })

  test('a key that an input method took isn’t heard when it comes up either', async ({ page }) => {
    await open(page)
    await page.evaluate(() => {
      const up = window as unknown as { cameUp: string[] }
      up.cameUp = []
      document.addEventListener('keyup', ({ key }) => up.cameUp.push(key))
    })
    const comesUp = (name: string, more: Played) =>
      answerField(page).evaluate((at, [key, more]) => at.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true, cancelable: true, ...more })), [name, more] as const)
    await comesUp('Enter', { keyCode: TAKEN })
    await comesUp('Escape', { keyCode: 27, isComposing: true })
    await comesUp('a', { keyCode: 65 })
    expect(await page.evaluate(() => (window as unknown as { cameUp: string[] }).cameUp)).toEqual(['a'])
  })

  test('Esc doesn’t close a window, and Enter picks no line of a menu', async ({ page }) => {
    await open(page)
    await button(page, 'Open a window').click()
    const its = page.getByRole('textbox', { name: 'Its name' })
    await expect(its).toBeFocused()
    await its.fill('夜の')
    await key(its, 'Escape', { keyCode: TAKEN })
    await expect(page.getByRole('dialog', { name: 'A new project' })).toBeVisible()
    await key(its, 'Escape', { keyCode: 27 })
    await expect(page.getByRole('dialog')).toHaveCount(0)

    await page.mouse.move(0, 0)
    await button(page, 'Give it to…').click()
    const search = page.getByRole('searchbox', { name: 'Find somebody' })
    await search.fill('agent-2')
    // The arrow goes through what the input method proposes, and not through the lines.
    await key(search, 'ArrowDown', { keyCode: TAKEN })
    await key(search, 'Enter', { keyCode: TAKEN })
    await expect(page.getByRole('menu')).toBeVisible()
    await expect(sent(page)).toHaveCount(0)
    await page.keyboard.press('Enter')
    await expect(sent(page)).toHaveText(['give it to agent-2'])
  })
})

test.describe('smaller parts', () => {
  test('the head of a screen says which of its pages is open', async ({ page }) => {
    await open(page)
    const tabs = page.getByRole('navigation', { name: 'Pages of Usage and stats' })
    await expect(tabs.getByRole('link', { name: 'Work' })).toHaveAttribute('aria-current', 'page')
    await expect(tabs.getByRole('link', { name: 'AI plans' })).not.toHaveAttribute('aria-current')
    await expect(page.getByRole('heading', { level: 1, name: 'Usage and stats' })).toBeVisible()
  })

  test('Tab gets to a list that scrolls below a line to search with, and a section has its mark', async ({ page }) => {
    await open(page)
    await button(page, 'Give it to…').click()
    await expect(page.getByRole('searchbox', { name: 'Find somebody' })).toBeFocused()
    await expect(page.locator('.pop-title svg')).toHaveCount(1)
    // It says so once it has found out that it scrolls.
    const list = page.getByRole('menu', { name: 'Give it to' })
    await expect(list).toHaveAttribute('tabindex', '0')
    await page.keyboard.press('Tab')
    await expect(list).toBeFocused()
    // The keys go on there: the arrows through the lines, and Enter takes one.
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await expect(sent(page)).toHaveCount(1)
    await expect(page.getByRole('menu')).toHaveCount(0)
  })

  test('a list that doesn’t scroll stays out of the way of Tab', async ({ page }) => {
    await open(page)
    await button(page, 'Give it to…').click()
    await page.getByRole('searchbox', { name: 'Find somebody' }).fill('agent-30')
    await expect(page.getByRole('menuitem')).toHaveCount(1)
    await expect(page.getByRole('menu', { name: 'Give it to' })).toHaveAttribute('tabindex', '-1')
  })

  test('nothing about such a list is in anybody’s way', async ({ page }) => {
    await openGallery(page, { only: 'shared' })
    await button(page, 'Give it to…').click()
    await expect(page.getByRole('searchbox', { name: 'Find somebody' })).toBeFocused()
    await expectNoBarriers(page, '.pop')
  })

  test('a long title ends after as many lines as it may have, and shows all of it when pointed at', async ({ page }) => {
    await open(page)
    const titles = page.locator('.gallery-shared-narrow .title')
    for (const [i, lines] of [[0, 1], [1, 2], [2, 3], [3, 1]] as const) {
      const tall = await titles.nth(i).evaluate((one) => one.clientHeight / parseFloat(getComputedStyle(one).lineHeight))
      expect(Math.round(tall), `the ${String(i + 1)}. one`).toBe(lines)
    }
    await titles.nth(1).hover()
    await expect(titles.nth(1)).toHaveAttribute('title', /^Nobody can say in one line.*went on and on\.$/)
    await titles.nth(3).hover()
    await expect(titles.nth(3)).not.toHaveAttribute('title')
    // Nothing is taken out of the page: VoiceOver reads all of it.
    await expect(titles.nth(0)).toHaveText(/went on and on\.$/)
  })

  test('a flag about other issues names one of them, and counts more', async ({ page }) => {
    await open(page)
    await expect(page.getByRole('list', { name: 'What a flag says' }).getByRole('listitem')).toHaveText([
      'Stuck', 'Blocked by TST-21', 'Blocked by 3 issues', 'Same files as TST-3',
    ])
  })

  test('a day window that hangs on a line closes after a choice', async ({ page }) => {
    await open(page)
    await button(page, 'Choose a day').click()
    const days = page.getByRole('dialog', { name: 'Check it again by' })
    await expect(days).toBeVisible()
    await days.getByRole('menuitemradio', { name: 'Tomorrow' }).click()
    await expect(days).toHaveCount(0)
    await expect(page.getByText('Check it again by 2026-12-27')).toBeVisible()
  })

  test('the line of settings that is being looked at stands out', async ({ page }) => {
    await open(page)
    const line = (name: string) => page.getByRole('list', { name: 'Hooks' }).getByRole('listitem').filter({ hasText: name })
    const ground = (name: string) => line(name).evaluate((one) => getComputedStyle(one).backgroundColor)
    await expect(line('Codex')).toHaveAttribute('data-now')
    await expect(line('Claude Code')).not.toHaveAttribute('data-now')
    expect(await ground('Codex')).not.toBe(await ground('Claude Code'))
  })

  test('an empty place can have the color of something done, and settings are a list', async ({ page }) => {
    await open(page)
    const [icon, done] = await page.locator('.empty svg').evaluate((one) => {
      const probe = document.createElement('span')
      probe.style.color = 'var(--done)'
      document.body.append(probe)
      const colors = [getComputedStyle(one).color, getComputedStyle(probe).color]
      probe.remove()
      return colors
    })
    expect(icon).toBe(done)
    const hooks = page.getByRole('list', { name: 'Hooks' })
    await expect(hooks.getByRole('listitem')).toHaveCount(2)
    await expect(hooks.getByRole('heading', { level: 2 })).toHaveText(['Claude Code', 'Codex'])
    await expect(hooks.getByRole('button', { name: 'Add them…' })).toBeVisible()
  })
})

test.describe('pressed twice, as a hand does it', () => {
  const gaps = [30, 200, 500, 1000]
  const away = 'Remove them right away You can still find them on their issue.'

  for (const slow of ['0', '300']) {
    test(`a choice, Accept and "Stop" each take one press, with a server that takes ${slow} ms`, async ({ page }) => {
      for (const gap of gaps) {
        await open(page, { slow })
        const each = async (name: string) => {
          await pointAt(page, button(page, name))
          await twice(page, gap)
          await page.clock.runFor(Number(slow) + 10)
        }
        await each(away)
        await expect(sent(page), `a choice, ${String(gap)} ms apart`).toHaveText(['answer 12: Remove them right away'])
        await each('Accept')
        await expect(sent(page), `Accept, ${String(gap)} ms apart`).toHaveText(['answer 12: Remove them right away', 'accept TST-14: Accepted.'])
        // The line goes, and the next one moves up under the pointer.
        await each('Stop notes.md')
        await expect(sent(page), `Stop, ${String(gap)} ms apart`).toHaveText(['answer 12: Remove them right away', 'accept TST-14: Accepted.', 'stop notes.md'])
      }
    })

    test(`"Send it back" takes one press, with a server that takes ${slow} ms`, async ({ page }) => {
      for (const gap of gaps) {
        await open(page, { slow })
        await button(page, 'Send back…').click()
        await verdict(page).getByRole('textbox', { name: 'What is missing?' }).fill('The board doesn’t say who has it')
        await pointAt(page, button(page, 'Send it back'))
        await twice(page, gap)
        await page.clock.runFor(Number(slow) + 10)
        await expect(sent(page), `${String(gap)} ms apart`).toHaveText(['send back TST-14: The board doesn’t say who has it'])
      }
    })
  }

  test('"Throw mine away" throws one away, and not the next one that moves up', async ({ page }) => {
    for (const gap of gaps) {
      await open(page, { lost: '1' })
      const lines = wereWriting(page).getByRole('listitem')
      await pointAt(page, lines.first().getByRole('button', { name: 'Throw mine away' }))
      await twice(page, gap)
      await expect(lines, `${String(gap)} ms apart`).toHaveText([/The undo works on both/])
    }
  })
})

test.describe('something else is looked at while an answer is on its way', () => {
  test('what is written on after coming back to a question is kept', async ({ page }) => {
    await open(page, { slow: '300' })
    await answerField(page).fill('first')
    await page.keyboard.press('Meta+Enter')
    await button(page, 'Look at something else').click()
    await expect(question(page)).toHaveCount(0)
    await button(page, 'Come back').click()
    await expect(answerField(page)).toHaveValue('first')
    await answerField(page).press(toEndOfText)
    await answerField(page).pressSequentially(' and more')
    await page.clock.runFor(310)
    await expect(sent(page)).toHaveText(['answer 12: first'])
    await expect(answerField(page)).toHaveValue('first and more')
  })

  test('and so is what is written on at a check', async ({ page }) => {
    await open(page, { slow: '300' })
    const saw = verdict(page).getByRole('textbox', { name: 'What you saw' })
    await saw.fill('The undo works')
    await button(page, 'Accept').click()
    await button(page, 'Look at something else').click()
    await expect(verdict(page)).toHaveCount(0)
    await button(page, 'Come back').click()
    await saw.press(toEndOfLine)
    await saw.pressSequentially(' on both')
    await page.clock.runFor(310)
    await expect(sent(page)).toHaveText(['accept TST-14: The undo works'])
    await expect(saw).toHaveValue('The undo works on both')
  })
})

test.describe('a list below a line to search with', () => {
  /** Whether the line that the keys are at is in sight, in what scrolls around it. */
  const isInSight = (page: Page) =>
    page.locator('.pop-line[data-focused]').evaluate((line) => {
      const [it, box] = [line.getBoundingClientRect(), line.closest('.pop-lines')?.getBoundingClientRect()]
      return box !== undefined && it.top >= box.top - 1 && it.bottom <= box.bottom + 1
    })

  for (const [what, name, line] of [['a menu', 'Give it to…', 'agent-25'], ['a picker', 'Nobody has it', 'agent-25']] as const) {
    test(`the arrow keys take the list along in ${what}`, async ({ page }) => {
      await openGallery(page, { only: 'shared' })
      await page.getByRole('button', { name }).click()
      await expect(page.getByRole('searchbox')).toBeFocused()
      for (let i = 0; i < 25; i++) await page.keyboard.press('ArrowDown')
      await expect(page.locator('.pop-line[data-focused]')).toHaveText(line)
      await expect.poll(() => isInSight(page)).toBe(true)
      for (let i = 0; i < 20; i++) await page.keyboard.press('ArrowUp')
      await expect(page.locator('.pop-line[data-focused]')).toHaveText('agent-5')
      await expect.poll(() => isInSight(page)).toBe(true)
    })
  }
})

for (const { theme, mode } of palettes) {
  test(`nothing of it is hard to read or to reach, ${theme} ${mode}`, async ({ page }) => {
    await openGallery(page, { only: 'shared', lost: '1', refuse: '1', theme, mode })
    await expect(page.locator('html')).toHaveAttribute('data-theme', `${theme}-${mode}`)
    // With everything showing that can: a refusal in both boxes, and the field for what is missing.
    await page.getByRole('textbox', { name: 'Or say it your way' }).fill('Only for an hour')
    await page.keyboard.press('Meta+Enter')
    await page.getByRole('button', { name: 'Accept' }).click()
    await expect(page.getByText('Not sent.')).toHaveCount(2)
    await page.getByRole('button', { name: 'Send back…' }).click()
    await expectNoBarriers(page)
  })
}

test('an infinite draft count leaves no lost drafts', async ({ page }) => {
  await open(page, { lost: 'Infinity' })
  await expect(wereWriting(page)).toHaveCount(0)
})

test('the keys the page heard are text outside a live region', async ({ page }) => {
  await open(page)
  await page.locator('main').focus()
  await page.keyboard.press('x')
  await expect(heard(page)).toHaveText('x')
  expect(await heard(page).evaluate((one) => one.closest('[role=log], [role=status], [role=alert], [aria-live]') === null)).toBe(true)
})
