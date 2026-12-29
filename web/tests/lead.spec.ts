import { expect, test, type Page } from '@playwright/test'
import type { Others } from '../src/gallery/lead.tsx'
import { expectNoBarriers, palettes, paste } from './gallery.ts'
import { expectBigEnough, expectNothingCutOff } from './well-made.ts'

// A project's orchestrator with made-up data and no server: `gallery.html?only=lead`. Everything is
// done with the keys alone, unless a test is about the pointer.

const BIG = { width: 1440, height: 900 }
const SMALL = { width: 960, height: 640 }

declare global {
  interface Window {
    lead: Others
  }
}

async function open(page: Page, show: string, more: Record<string, string> = {}): Promise<string[]> {
  const said: string[] = []
  page.on('console', (message) => said.push(`${message.type()}: ${message.text()}`))
  page.on('pageerror', (error) => said.push(`error: ${error.message}`))
  const query = new URLSearchParams({ only: 'lead', show, mode: 'light', ...more })
  await page.goto(`http://127.0.0.1:${process.env['GALLERY_PORT'] ?? ''}/gallery.html?${query.toString()}`)
  await expect(page.getByRole('main')).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  return said
}
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
const press = async (page: Page, name: string | RegExp) => {
  await button(page, name).focus()
  await page.keyboard.press('Enter')
}
/** What the page was asked to do, by its handlers. */
const did = (page: Page) => page.evaluate(() => (window as unknown as { did?: unknown[] }).did ?? [])
/** The made-up server says yes, or says no with these words. Only with `wait`. */
const answer = (page: Page, no?: string) =>
  page.evaluate((words) => window.dispatchEvent(new CustomEvent('gallery-answer', { detail: words })), no)
const panel = (page: Page) => page.getByRole('complementary', { name: 'Talk with agent-e' })
const field = (page: Page) => panel(page).getByRole('textbox', { name: 'Write to agent-e' })

// ---------------------------------------------------------------- The panel

test('the panel says what it leads, opens and closes by the keys, and gives the focus back', async ({ page }) => {
  const said = await open(page, 'board', { closed: '1' })
  await expect(panel(page)).toHaveCount(0)
  await press(page, 'Ask about this')
  await expect(button(page, 'Ask about this')).toHaveAttribute('aria-expanded', 'true')
  await expect(field(page)).toBeFocused()
  await expect(panel(page)).toContainText('leads Claims and status')
  await press(page, 'Close the panel')
  await expect(panel(page)).toHaveCount(0)
  await expect(button(page, 'Ask about this')).toBeFocused()
  await expect(button(page, 'Ask about this')).toHaveAttribute('aria-expanded', 'false')
  expect(said).toEqual([])
})

test('what stands in its line is still there after it was closed', async ({ page }) => {
  await open(page, 'board')
  await field(page).fill('What comes after')
  await press(page, 'Close the panel')
  await press(page, 'Ask about this')
  await expect(field(page)).toBeFocused()
  await expect(field(page)).toHaveValue('What comes after')
  // With the caret at its end, so whoever goes on writing goes on there.
  await page.keyboard.type(' the import?')
  await expect(field(page)).toHaveValue('What comes after the import?')
})

test('the issues that it speaks of stand there as they are now, not as it said', async ({ page }) => {
  await open(page, 'board')
  const now = panel(page).getByRole('list', { name: 'How it is now' })
  await expect(now.getByRole('listitem')).toHaveCount(3)
  await expect(now.getByRole('link').nth(0)).toHaveText(/Bring issues over from another tracker\s*TST-21, agent-c\s*Stuck, 25 min/)
  await expect(now.getByRole('link').nth(1)).toHaveText(/TST-34, agent-d\s*Quiet for 2 hr/)
  await page.evaluate(() => {
    window.lead.issues((all) => all.map((row) => (row.id === 'TST-21' ? { ...row, flags: [], claim: null, status_kind: 'done', status: 7 } : row)))
  })
  await expect(now.getByRole('link').nth(0)).toHaveText(/Done$/)
  await expect(now.getByRole('link').nth(0)).not.toContainText('Stuck')
})

test('an answer that is older than 10 minutes says from when it is, and a newer one doesn’t', async ({ page }) => {
  await open(page, 'issue')
  const old = panel(page).getByText(/^Said at \d+:\d\d [AP]M\. The line above shows how it is now\.$/)
  await expect(old).toHaveCount(1)
  await open(page, 'board')
  await expect(panel(page).getByText(/^Said at/)).toHaveCount(0)
})

test('“Ask about this” on an issue puts its number into the line, and the words that stand there stay', async ({ page }) => {
  await open(page, 'issue', { closed: '1', typed: 'What is still missing here?' })
  await press(page, 'Ask about this')
  await expect(field(page)).toBeFocused()
  await expect(field(page)).toHaveValue('What is still missing here?')
  await expect(button(page, 'About TST-14. Take it out')).toBeVisible()
  await expect(panel(page).getByRole('status').filter({ hasText: 'Your next message is about TST-14.' })).toHaveCount(1)
  await page.keyboard.press('Enter')
  await expect(field(page)).toHaveValue('')
  await expect(button(page, 'About TST-14. Take it out')).toHaveCount(0)
  expect(await did(page)).toEqual([['say', 'TST-14 What is still missing here?']])
})

test('Backspace before the first letter takes the number out, and nothing else', async ({ page }) => {
  await open(page, 'issue', { closed: '1' })
  await press(page, 'Ask about this')
  await page.keyboard.type('ab')
  await page.keyboard.press('Backspace')
  await expect(button(page, /^About TST-14/)).toBeVisible()
  await page.keyboard.press('Backspace')
  await expect(button(page, /^About TST-14/)).toBeVisible()
  await page.keyboard.press('Backspace')
  await expect(button(page, /^About TST-14/)).toHaveCount(0)
  await expect(field(page)).toBeFocused()
})

test('two quick presses of Enter send one message, and a no keeps the words and the number', async ({ page }) => {
  await open(page, 'issue', { closed: '1', wait: '1' })
  await press(page, 'Ask about this')
  await page.keyboard.type('Is it done?')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  expect(await did(page)).toEqual([['say', 'TST-14 Is it done?']])
  await answer(page, 'The plan is used up until 5:10 PM.')
  await expect(panel(page)).toContainText('Not sent. The plan is used up until 5:10 PM. What you wrote is still here.')
  await expect(field(page)).toHaveValue('Is it done?')
  await expect(button(page, /^About TST-14/)).toBeVisible()
  await page.keyboard.press('Enter')
  await answer(page)
  await expect(field(page)).toHaveValue('')
  expect(await did(page)).toHaveLength(2)
})

test('a file that is pasted into its line goes along, and isn’t attached to the issue beside it', async ({ page }) => {
  await open(page, 'issue')
  await paste(page, ['who-has-it.png'], '.lead-talk textarea')
  await expect(panel(page).getByRole('list', { name: 'Goes along' })).toContainText('who-has-it.png')
  expect(await did(page)).toEqual([['files', ['who-has-it.png']]])
})

test('without a name of the owner’s it is “your orchestrator”', async ({ page }) => {
  await open(page, 'board', { unnamed: '1' })
  const its = page.getByRole('complementary', { name: 'Talk with your orchestrator' })
  await expect(its.getByRole('heading', { name: 'Your orchestrator' })).toBeVisible()
  await expect(its.getByRole('textbox', { name: 'Write to your orchestrator' })).toBeVisible()
})

test('while Nonlinear doesn’t answer nothing is sent, and what is written stays', async ({ page }) => {
  await open(page, 'board')
  await field(page).fill('Are you there?')
  await page.evaluate(() => { window.lead.off('Not while Nonlinear doesn’t answer') })
  await expect(field(page)).toHaveAttribute('readonly')
  await page.keyboard.press('Enter')
  expect(await did(page)).toEqual([])
  await page.evaluate(() => { window.lead.off(null) })
  await expect(field(page)).not.toHaveAttribute('readonly')
  await expect(field(page)).toHaveValue('Are you there?')
  await page.keyboard.press('Enter')
  await expect.poll(() => did(page)).toEqual([['say', 'Are you there?']])
})

test('in the smallest window the panel has the room, and the page is as it was once it closes', async ({ page }) => {
  await page.setViewportSize(SMALL)
  await open(page, 'board', { closed: '1' })
  const board = page.getByRole('button', { name: 'Filter' })
  await expect(board).toBeVisible()
  await press(page, 'Ask about this')
  await expect(field(page)).toBeFocused()
  await expect(board).toBeHidden()
  await press(page, 'Close the panel')
  await expect(board).toBeVisible()
})

// ---------------------------------------------------------------- What it changed

const changes = (page: Page) => panel(page).getByRole('region', { name: 'What agent-e changed' })
const row = (page: Page, words: string) => changes(page).getByRole('listitem').filter({ hasText: words })

test('each change says what it was and what it is now, and one that was taken back says so', async ({ page }) => {
  await open(page, 'board')
  await expect(changes(page).getByRole('heading')).toHaveText(/^Changed\s+TST-23\s*(?:\d+:\d\d [AP]M|Yesterday)$/)
  await expect(changes(page).getByRole('listitem')).toHaveText([/^Priority from Medium to High\s*Undo$/, /^Place in To do from 2 to 1\s*Undo$/, /^Owner from nobody to agent-b\s*Taken back$/])
})

test('“Undo” takes back one change, its line has the focus then, and Enter doesn’t press the next one', async ({ page }) => {
  await open(page, 'board', { wait: '1' })
  await press(page, 'Undo: Priority')
  await page.keyboard.press('Enter')
  await expect(row(page, 'Priority')).not.toContainText('Taken back')
  await answer(page)
  await expect(row(page, 'Priority')).toContainText('Taken back')
  await expect(row(page, 'Priority')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(row(page, 'Place in To do')).toContainText('Undo')
  expect(await did(page)).toEqual([['undo', 501, null]])
})

test('a no to an undo stands at its line, and it can be tried again', async ({ page }) => {
  await open(page, 'board', { wait: '1' })
  await press(page, 'Undo: Priority')
  await answer(page, 'The disk is full. Make some room, and try again.')
  await expect(row(page, 'Priority')).toContainText('Not taken back. The disk is full. Make some room, and try again.')
  await expect(row(page, 'Place in To do')).not.toContainText('Not taken back')
  await expect(button(page, 'Undo: Priority')).toBeFocused()
  await page.keyboard.press('Enter')
  await answer(page)
  await expect(row(page, 'Priority')).toContainText('Taken back')
  await expect(row(page, 'Priority')).not.toContainText('disk')
})

test('if somebody changed it since, both values are shown, and nothing is written over by itself', async ({ page }) => {
  await open(page, 'board')
  await page.evaluate(() => { window.lead.changedSince() })
  await press(page, 'Undo: Priority')
  const asks = page.getByRole('alertdialog', { name: 'The priority of TST-23 has changed since then' })
  await expect(asks).toBeVisible()
  await press(page, /^Keep Urgent/)
  await expect(asks).toHaveCount(0)
  await expect(row(page, 'Priority')).not.toContainText('Taken back')
  await expect(button(page, 'Undo: Priority')).toBeFocused()
  await page.keyboard.press('Enter')
  await press(page, /^Put back Medium/)
  await expect(row(page, 'Priority')).toContainText('Taken back')
  expect(await did(page)).toEqual([['undo', 501, null], 'keep', ['undo', 501, null], ['undo', 501, 'mark-1']])
})

test('somebody else takes a change back while its button has the focus: the line keeps it', async ({ page }) => {
  await open(page, 'board')
  await button(page, 'Undo: Priority').focus()
  await page.evaluate(() => {
    window.lead.below((all) => Object.fromEntries(Object.entries(all).map(([id, its]) => [id, { ...its, did: (its.did ?? []).map((one) => ({ ...one, lines: one.lines.map((line) => ({ ...line, undone: true })) })) }])))
  })
  await expect(row(page, 'Priority')).toBeFocused()
  await expect(row(page, 'Priority').getByRole('status').filter({ hasText: 'Taken back' })).toHaveCount(1)
  expect(await did(page)).toEqual([])
})

// ---------------------------------------------------------------- What it offers, and what it asks

const offer = (page: Page) => panel(page).getByRole('region', { name: 'agent-e offers something' })
const question = (page: Page) => panel(page).getByRole('region', { name: 'agent-e asks you' })

test('an offer says what its button does, and below that why, in the orchestrator’s words', async ({ page }) => {
  await open(page, 'offers')
  await expect(offer(page)).toMatchAriaSnapshot(`
    - region "agent-e offers something":
      - heading "TST-19, “Look for duplicates before filing a new issue”" [level=3]
      - paragraph: It goes to the trash. Nobody has it, and you can take it out again.
      - paragraph:
        - img "agent-e"
        - text: “The window for a new issue shows them already, so nothing is left to do.”
      - button "Put TST-19 in the trash"
      - button "Leave it"
  `)
})

test('taking an offer twice does it once, and then it says what was done', async ({ page }) => {
  await open(page, 'offers', { wait: '1' })
  await press(page, 'Put TST-19 in the trash')
  await page.keyboard.press('Enter')
  await expect(button(page, 'Leave it')).toBeDisabled()
  await answer(page)
  await expect(offer(page)).toHaveCount(0)
  await expect(panel(page).getByRole('status').filter({ hasText: 'You put TST-19 in the trash' })).toHaveCount(1)
  await expect(field(page)).toBeFocused()
  expect(await did(page)).toEqual([['take', 7]])
})

test('a no to an offer stands at it, and its button can be pressed again', async ({ page }) => {
  await open(page, 'offers', { wait: '1' })
  await press(page, 'Put TST-19 in the trash')
  await answer(page, 'agent-b has it since a minute ago.')
  await expect(offer(page)).toContainText('Nothing was changed. agent-b has it since a minute ago.')
  await expect(button(page, 'Put TST-19 in the trash')).toBeFocused()
  await press(page, 'Leave it')
  await answer(page)
  await expect(panel(page)).toContainText('You left it as it is')
  expect(await did(page)).toEqual([['take', 7], ['leave', 7]])
})

test('writing “yes” takes no offer', async ({ page }) => {
  await open(page, 'offers')
  await field(page).fill('yes')
  await page.keyboard.press('Enter')
  expect(await did(page)).toEqual([['say', 'yes']])
  await expect(offer(page)).toBeVisible()
})

test('no answer to a question is pushed: all of them look the same', async ({ page }) => {
  await open(page, 'offers')
  const looks = await question(page).getByRole('button').evaluateAll((all) => all.map((one) => { const { backgroundColor, color, borderColor } = getComputedStyle(one); return [backgroundColor, color, borderColor].join() }))
  expect(looks).toHaveLength(3)
  expect(new Set(looks).size).toBe(1)
  await expect(question(page)).toContainText('An answer is only an answer. It starts nothing and changes nothing.')
})

test('an answer goes out once, the others wait with it, and a no gives all of them back', async ({ page }) => {
  await open(page, 'offers', { wait: '1' })
  await press(page, 'How it looks')
  await page.keyboard.press('Enter')
  await expect(button(page, 'The phone app')).toBeDisabled()
  await answer(page, 'The question was closed meanwhile.')
  await expect(question(page)).toContainText('Not sent. The question was closed meanwhile.')
  await expect(button(page, 'The phone app')).toBeEnabled()
  await press(page, 'The phone app')
  await answer(page)
  await expect(question(page)).toHaveCount(0)
  await expect(panel(page)).toContainText('You answered agent-e“The phone app”')
  await expect(field(page)).toBeFocused()
  expect(await did(page)).toEqual([['answer', 31, 'How it looks'], ['answer', 31, 'The phone app']])
})

test('an offer that is over while its button has the focus says why, and the focus goes to the line', async ({ page }) => {
  await open(page, 'offers')
  await button(page, 'Leave it').focus()
  await page.evaluate(() => {
    window.lead.below((all) => Object.fromEntries(Object.entries(all).map(([id, its]) => [id, { ...its, offers: (its.offers ?? []).map((one) => ({ ...one, state: { over: 'agent-b took TST-19 since.' } })) }])))
  })
  await expect(offer(page)).toHaveCount(0)
  await expect(panel(page).getByRole('status').filter({ hasText: 'This isn’t offered any more' })).toContainText('agent-b took TST-19 since.')
  await expect(field(page)).toBeFocused()
})

// ---------------------------------------------------------------- Notes become issues

const title = (page: Page, i: number) => page.getByRole('textbox', { name: 'Title' }).nth(i)
const tick = (page: Page, i: number) => page.getByRole('list', { name: 'What was found' }).getByRole('checkbox').nth(i)

test('each thing names the sentence that it comes from, and what is there already isn’t ticked', async ({ page }) => {
  await open(page, 'notes')
  await expect(page.getByRole('heading', { name: '6 new issues, and 1 that is there already' })).toBeVisible()
  await expect(title(page, 0)).toHaveValue('Remember which columns are folded')
  await expect(title(page, 0)).toHaveAccessibleDescription('“The board should remember which columns I folded.”')
  await expect(tick(page, 0)).toBeChecked()
  await expect(tick(page, 4)).not.toBeChecked()
  await expect(page.getByText('Looks like TST-23')).toBeVisible()
  // An order in the notes orders nothing.
  await expect(page.getByText('Nothing is deleted. It’s only an issue.')).toBeVisible()
  expect(await did(page)).toEqual([])
})

test('a title can be changed, one can be unticked, and only what is ticked is made, once', async ({ page }) => {
  await open(page, 'notes', { wait: '1' })
  await title(page, 0).fill('Remember the folded columns')
  await tick(page, 6).focus()
  await page.keyboard.press('Space')
  await expect(page.getByText('All 5 go to To do in Claims and status.')).toBeVisible()
  await press(page, 'Make these 5')
  await page.keyboard.press('Enter')
  await answer(page)
  await expect(page.getByText('5 issues are in To do')).toBeVisible()
  expect(await did(page)).toHaveLength(1)
  const [[what, taken]] = (await did(page)) as [[string, { key: string; title: string }[]]]
  expect(what).toBe('make')
  expect(taken.map(({ key }) => key)).toEqual(['1', '2', '3', '4', '6'])
  expect(taken[0]?.title).toBe('Remember the folded columns')
  await press(page, 'Undo')
  expect((await did(page)).at(-1)).toBe('undo all')
})

test('a no makes none of them, and nothing of what was changed is lost', async ({ page }) => {
  await open(page, 'notes', { wait: '1' })
  await title(page, 1).fill('Keep the list where it is')
  await press(page, 'Make these 6')
  await answer(page, 'The status “To do” was taken away.')
  await expect(page.getByText('Nothing was made. The status “To do” was taken away. What you wrote is still here.')).toBeVisible()
  await expect(title(page, 1)).toHaveValue('Keep the list where it is')
  await expect(button(page, 'Make these 6')).toBeFocused()
})

test('a field that was emptied makes the title that was found, and shows it', async ({ page }) => {
  await open(page, 'notes')
  await title(page, 0).fill('')
  await expect(title(page, 0)).toHaveAttribute('placeholder', 'Remember which columns are folded')
  await page.keyboard.press('Enter')
  await expect(title(page, 1)).toBeFocused()
  await press(page, 'Make these 6')
  const [[, taken]] = (await did(page)) as [[string, { title: string }[]]]
  expect(taken[0]?.title).toBe('Remember which columns are folded')
})

test('with nothing ticked there is nothing to make', async ({ page }) => {
  await open(page, 'notes')
  for (const i of [0, 1, 2, 3, 5, 6]) {
    await tick(page, i).focus()
    await page.keyboard.press('Space')
  }
  await expect(button(page, 'Make them')).toBeDisabled()
  await expect(page.getByText('Tick what you want to have as an issue.')).toBeVisible()
  await tick(page, 4).focus()
  await page.keyboard.press('Space')
  await expect(button(page, 'Make this one')).toBeEnabled()
})

test('another list comes while a title is being typed: the words are still there to copy', async ({ page }) => {
  await open(page, 'notes')
  await title(page, 0).fill('A better title')
  await page.evaluate(() => { window.lead.notes((now) => ({ ...now, offer: 13, found: now.found.slice(1), left_out: 4 })) })
  const lost = page.getByRole('region', { name: 'You were writing' })
  await expect(lost).toContainText('in a list from your notes that is over')
  await expect(lost).toContainText('A better title')
  await expect(page.getByText('4 more were found. Make these first, and then ask for the rest.')).toBeVisible()
  await expect(title(page, 0)).toHaveValue('Keep the list in place when a card moves')
})

// ---------------------------------------------------------------- A goal while it is written

const want = (page: Page) => page.getByRole('textbox', { name: 'What you want in the end' })
const lines = (page: Page) => page.getByRole('textbox', { name: 'A line of Done means' })
const newLine = (page: Page) => page.getByRole('textbox', { name: 'A new line of Done means' })

test('Enter saves a line with what stood there when the writing began', async ({ page }) => {
  await open(page, 'goal')
  await lines(page).nth(1).fill('No comment or label is missing')
  await page.keyboard.press('Enter')
  expect(await did(page)).toEqual([['save', 'goal 4 line 42', 'No comment, label or person is missing', 'No comment or label is missing']])
  await want(page).fill('Lose nothing')
  await page.keyboard.press('Tab')
  expect((await did(page)).at(-1)).toEqual(['save', 'goal 4 text', 'Move everything out of the old tracker, with nothing lost', 'Lose nothing'])
})

test('somebody else changes the line that is being typed in: the typed words stay', async ({ page }) => {
  await open(page, 'goal')
  await lines(page).nth(2).fill('The list is empty, or I accept it')
  await page.evaluate(() => { window.lead.goal((now) => ({ ...now, done_means: now.done_means.map((line) => (line.id === 43 ? { ...line, text: 'Nothing is missing' } : line)) })) })
  await expect(lines(page).nth(2)).toHaveValue('The list is empty, or I accept it')
  await page.keyboard.press('Enter')
  await expect(page.getByText('It was changed while you were writing')).toBeVisible()
  await expect(lines(page).nth(2)).toHaveValue('The list is empty, or I accept it')
  expect(await did(page)).toEqual([['save', 'goal 4 line 43', 'The list of what is missing is empty', 'The list is empty, or I accept it']])
})

test('the line that is being typed in is taken away by somebody else: the words are there to copy, and the focus isn’t lost', async ({ page }) => {
  await open(page, 'goal')
  await lines(page).nth(1).fill('No comment is missing')
  await page.evaluate(() => { window.lead.goal((now) => ({ ...now, done_means: now.done_means.filter(({ id }) => id !== 42) })) })
  await expect(page.getByRole('region', { name: 'You were writing' })).toContainText('No comment is missing')
  await expect(lines(page)).toHaveCount(2)
  await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute('data-key'))).toBe('43')
})

test('lines are added one after the other, and each goes out once', async ({ page }) => {
  await open(page, 'goal', { wait: '1' })
  await press(page, 'Add a line')
  await expect(newLine(page)).toBeFocused()
  await page.keyboard.type('Everybody can still sign in')
  await page.keyboard.press('Enter')
  // The first one is still on its way.
  await expect(newLine(page)).toBeFocused()
  await expect(newLine(page)).toHaveValue('')
  await page.keyboard.type('The old one can be closed')
  await page.keyboard.press('Enter')
  await answer(page)
  await answer(page)
  await expect(lines(page)).toHaveCount(5)
  await page.keyboard.press('Escape')
  await expect(newLine(page)).toHaveCount(0)
  await expect(button(page, 'Add a line')).toBeFocused()
  expect(await did(page)).toEqual([['add', 'Everybody can still sign in'], ['add', 'The old one can be closed']])
})

test('a no to a new line gives its field back, with the words in it', async ({ page }) => {
  await open(page, 'goal', { wait: '1' })
  await press(page, 'Add a line')
  await page.keyboard.type('Everybody can still sign in')
  await page.keyboard.press('Enter')
  await answer(page, 'The goal was put in the trash.')
  await expect(newLine(page).first()).toHaveValue('Everybody can still sign in')
  await expect(page.getByText('Not added. The goal was put in the trash. What you wrote is still here.')).toBeVisible()
})

test('taking a line away leads to the next one, and the keys go on', async ({ page }) => {
  await open(page, 'goal')
  await press(page, 'Take this line away: No comment, label or person is missing')
  await expect(lines(page)).toHaveCount(2)
  await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute('data-key'))).toBe('43')
  await press(page, /^Take these words out/)
  await expect(page.getByRole('heading', { name: /^Your words/ })).toHaveCount(0)
  expect(await did(page)).toEqual([['take line', 42], ['take wish', 900]])
})

test('a plan is asked for once, and only for a goal that says what it wants', async ({ page }) => {
  await open(page, 'goal', { wait: '1' })
  await press(page, 'Ask for a plan')
  await page.keyboard.press('Enter')
  await answer(page)
  expect(await did(page)).toEqual(['ask for a plan'])
  await page.evaluate(() => { window.lead.goal((now) => ({ ...now, done_means: [] })) })
  await press(page, 'Ask for a plan')
  await expect(button(page, 'Ask for a plan')).toHaveAccessibleDescription('Say first what “Done” means, in at least one line')
  expect(await did(page)).toEqual(['ask for a plan'])
})

// ---------------------------------------------------------------- A plan that waits for the yes

const whole = (page: Page) => page.getByRole('list', { name: 'The plan' })

test('a plan says what comes when, who does it and when it is proven, and that nothing has started', async ({ page }) => {
  await open(page, 'plan')
  await expect(whole(page).getByRole('heading')).toHaveText(['First', 'Then, side by side 3 agents at once', 'Then when all three are proven', 'Last by somebody who did none of it'])
  await expect(whole(page).locator('[data-key=import]')).toContainText('Proven when: The count is the same on both sides')
  await expect(page.getByText('Nothing has started. With your yes agent-e makes these 6 issues and starts agent-b.')).toBeVisible()
  await expect(page.getByText('It uses your plans, never money. Codex has the least left: 29% of the week.')).toBeVisible()
  expect(await did(page)).toEqual([])
})

test('the page starts nobody: its button only brings up the window for the yes, once', async ({ page }) => {
  await open(page, 'plan', { wait: '1' })
  await press(page, 'Look at it and start')
  await page.keyboard.press('Enter')
  expect(await did(page)).toEqual(['look'])
  await answer(page, 'The window of the Mac is open already.')
  await expect(page.getByText('It didn’t open. The window of the Mac is open already.')).toBeVisible()
  await expect(button(page, 'Look at it and start')).toBeFocused()
})

test('somebody else does a step: it shows at once, and a no takes it back and says why', async ({ page }) => {
  await open(page, 'plan', { wait: '1' })
  const who = page.getByRole('button', { name: /Who does step 2, “Bring the issues over”/ })
  await who.focus()
  await page.keyboard.press('Enter')
  await page.getByRole('option', { name: 'agent-d' }).focus()
  await page.keyboard.press('Enter')
  await expect(who).toContainText('agent-d')
  await expect(who).toBeFocused()
  await answer(page, 'agent-d may not work in this team.')
  await expect(who).toContainText('agent-c')
  await expect(whole(page).locator('[data-key=import]')).toContainText('Not changed. agent-d may not work in this team.')
  expect(await did(page)).toEqual([['who', 'import', 3, 4]])
})

test('“Add a step” and the menu of a step write into the chat, below what stands there, and send nothing', async ({ page }) => {
  await open(page, 'plan', { typed: 'Is the copy enough?' })
  await press(page, 'Add a step')
  await expect(field(page)).toBeFocused()
  await expect(field(page)).toHaveValue('Is the copy enough?\nAdd a step: ')
  await press(page, /^More about step 5/)
  await page.getByRole('menuitem', { name: 'Leave it out…' }).focus()
  await page.keyboard.press('Enter')
  await expect(field(page)).toHaveValue('Is the copy enough?\nAdd a step: \nLeave out step 5, “Compare both sides and list anything missing”.')
  expect((await did(page)).map((one) => (one as string[])[0])).toEqual(['write', 'write'])
})

test('the plan changes while a step has the focus: it goes to the next step, not out of the page', async ({ page }) => {
  await open(page, 'plan')
  await page.getByRole('button', { name: /Who does step 3/ }).focus()
  await page.evaluate(() => { window.lead.plan((now) => ({ ...now, version: 2, pieces: now.pieces.filter(({ key }) => key !== 'closed') })) })
  await expect(whole(page).locator('[data-key=labels]')).toBeFocused()
  await expect(whole(page).getByRole('heading').nth(1)).toHaveText('Then, side by side 2 agents at once')
})

// ---------------------------------------------------------------- A plan while it runs

test('a plan that runs says of each piece who does it, on what, and what it does or waits for', async ({ page }) => {
  await open(page, 'run')
  await expect(whole(page).getByRole('heading')).toHaveText(['Working now 3 agents, each in its own copy of the code', 'Next starts by itself', 'Done'])
  const one = (id: string) => whole(page).locator(`[data-key=${id}]`)
  await expect(one('TST-21')).toHaveText(/TST-21, second try.*agent-c.*GPT-6.3-Astra.*Asked its room for help/)
  await expect(one('TST-33')).toHaveText(/agent-d.*Working, 6 min/)
  await expect(one('TST-35')).toHaveText(/Blocked by 3 issues/)
  await expect(one('TST-40')).toHaveText(/264 issues in the copy.*Proven/)
  await expect(page.getByText(/^1 of 6 proven, since /)).toBeVisible()
})

test('a piece that is proven while its link has the focus keeps it, and VoiceOver hears of it', async ({ page }) => {
  await open(page, 'run')
  const link = whole(page).getByRole('link', { name: /^Bring over closed and archived issues/ })
  await link.focus()
  await page.evaluate(() => { window.lead.pieces((all) => all.map((one) => (one.issue === 'TST-33' ? { ...one, status_kind: 'done', state: { proven: { at: Date.now() } } } : one))) })
  await expect(page.getByRole('status').filter({ hasText: 'TST-33: Proven.' })).toHaveCount(1)
  await expect(link).toBeFocused()
  await expect(page.getByText(/^2 of 6 proven/)).toBeVisible()
  await expect(whole(page).getByRole('listitem').last()).toContainText('TST-33')
})

test('“Stop all agents” asks nothing first, goes out once, and both buttons stay in their place', async ({ page }) => {
  await open(page, 'run', { wait: '1' })
  const place = await button(page, 'Stop all agents').boundingBox()
  await press(page, 'Stop all agents')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await answer(page)
  await expect(page.getByText('agent-e leads this, stopped')).toBeVisible()
  await expect(button(page, 'Stop all agents')).toBeFocused()
  await expect(button(page, 'Stop all agents')).toHaveAccessibleDescription('Everything is stopped already')
  expect(await button(page, 'Stop all agents').boundingBox()).toEqual(place)
  await page.keyboard.press('Enter')
  expect(await did(page)).toEqual(['stop all'])
})

test('a pause can be refused, and then it says so and everything goes on', async ({ page }) => {
  await open(page, 'run', { wait: '1' })
  await press(page, 'Pause')
  await answer(page, 'The database is busy. Try again in a moment.')
  await expect(page.getByText('Not paused. The database is busy. Try again in a moment.')).toBeVisible()
  await expect(whole(page).getByRole('heading').nth(1)).toHaveText('Next starts by itself')
  await press(page, 'Pause')
  await answer(page)
  await expect(page.getByText('agent-e leads this, paused')).toBeVisible()
  await expect(whole(page).getByRole('heading').nth(1)).toHaveText('Next')
})

test('in the smallest window the plan has the room, and the chat is one press away', async ({ page }) => {
  await page.setViewportSize(SMALL)
  await open(page, 'plan')
  await expect(panel(page)).toBeHidden()
  await press(page, 'Talk about it')
  expect(await did(page)).toEqual(['talk'])
  // What would write into the chat beside it leads there as well, and says that in the same way.
  await press(page, 'Add a step')
  await expect.poll(() => did(page)).toEqual(['talk', ['write', 'Add a step: '], 'talk'])
})

test('an issue that an answer speaks of goes while its link has the focus: the next one has it then', async ({ page }) => {
  await open(page, 'board')
  const now = panel(page).getByRole('list', { name: 'How it is now' })
  await now.getByRole('link').first().focus()
  await page.evaluate(() => { window.lead.issues((all) => all.filter(({ id }) => id !== 'TST-21')) })
  await expect(now.getByRole('listitem').first()).toBeFocused()
  await expect(now.getByRole('listitem').first()).toContainText('TST-34')
})

// ---------------------------------------------------------------- A project that nobody leads

const who = (page: Page) => page.getByRole('dialog', { name: 'Who leads Claims and status?' })

test('somebody new gets the lead, with a name, a face that nobody has, and a model with its effort', async ({ page }) => {
  await open(page, 'none', { wait: '1' })
  await expect(page.getByRole('heading', { name: 'Nobody leads this project yet' })).toBeVisible()
  await press(page, 'Choose an orchestrator…')
  await expect(who(page).getByRole('textbox', { name: 'What is it called?' })).toBeFocused()
  await expect(button(page, 'Give it the lead')).toBeDisabled()
  await expect(who(page).getByRole('radio', { name: 'Red skein' })).toHaveCount(0)
  await page.keyboard.type('agent-z')
  await who(page).getByRole('radio', { name: 'Wool on a stick' }).focus()
  await page.keyboard.press('Space')
  await who(page).getByRole('radio', { name: /^Codex/ }).focus()
  await page.keyboard.press('Space')
  await who(page).getByRole('button', { name: /^Medium Effort|Effort/ }).focus()
  await page.keyboard.press('Enter')
  await page.getByRole('option', { name: 'High', exact: true }).focus()
  await page.keyboard.press('Enter')
  await press(page, 'Give it the lead')
  await page.keyboard.press('Enter')
  await answer(page, 'Another project was changed at the same moment.')
  await expect(who(page)).toContainText('It didn’t get the lead. Another project was changed at the same moment. What you wrote is still here.')
  await press(page, 'Give it the lead')
  await answer(page)
  await expect(who(page)).toHaveCount(0)
  const lead = { who: { new: { name: 'agent-z', face: 'wool-on-stick' } }, place: { account: { program: 'codex', account: null } }, model: 'GPT-6.3-Astra', tuning: { effort: 'high' } }
  expect(await did(page)).toEqual([['give', lead], ['give', lead]])
})

test('one of the crew can lead under another name, and what was chosen is there again after “Cancel”', async ({ page }) => {
  await open(page, 'none')
  await press(page, 'Choose an orchestrator…')
  await who(page).getByRole('radio', { name: 'One of my crew' }).focus()
  await page.keyboard.press('Space')
  await expect(button(page, 'Give it the lead')).toBeDisabled()
  await who(page).getByRole('button', { name: /Who is it\?/ }).focus()
  await page.keyboard.press('Enter')
  await page.getByRole('option', { name: 'agent-b' }).focus()
  await page.keyboard.press('Enter')
  await press(page, 'Cancel')
  await expect(button(page, 'Choose an orchestrator…')).toBeFocused()
  await page.keyboard.press('Enter')
  await press(page, 'Give it the lead')
  const [[, lead]] = (await did(page)) as [[string, { who: unknown }]]
  expect(lead.who).toEqual({ crew: { id: 2, shown_name: null, face: 'spindle-blue' } })
})

test('without an account that is signed in it says what to do', async ({ page }) => {
  await open(page, 'none', { signed: '0' })
  await press(page, 'Choose an orchestrator…')
  await expect(who(page).getByRole('link', { name: 'Look at AI accounts' })).toBeVisible()
  await page.keyboard.type('agent-z')
  await expect(button(page, 'Give it the lead')).toBeDisabled()
})

// ---------------------------------------------------------------- How all of it looks

test('every no can be read in every theme', async ({ page }) => {
  test.slow()
  for (const { theme, mode } of palettes) {
    await open(page, 'plan', { theme, mode, wait: '1' })
    await press(page, 'Look at it and start')
    await answer(page, 'The window of the Mac is open already.')
    await expect(page.getByText('It didn’t open.')).toBeVisible()
    await expectNoBarriers(page)
  }
})

test('the window for the lead is well made, wide and narrow', async ({ page }) => {
  for (const [size, look] of [[BIG, { mode: 'light' }], [SMALL, { mode: 'dark', theme: 'black-sheep' }], [SMALL, { font: 'lexend' }]] as const) {
    await page.setViewportSize(size)
    await open(page, 'none', look)
    await press(page, 'Choose an orchestrator…')
    await expect(who(page)).toBeVisible()
    await expectNoBarriers(page, '.dialog-frame')
    await expectNothingCutOff(page)
  }
})

const everything = ['board', 'issue', 'offers', 'notes', 'goal', 'plan', 'run', 'none']
for (const show of everything) {
  test(`${show}: nothing keeps anybody out in any theme`, async ({ page }) => {
    test.slow()
    await page.setViewportSize(BIG)
    for (const { theme, mode } of palettes) {
      const said = await open(page, show, { theme, mode })
      await expectNoBarriers(page)
      expect(said).toEqual([])
    }
  })
  test(`${show}: nothing is cut off, and all of it can be pressed`, async ({ page }) => {
    for (const [size, font] of [[BIG, 'atkinson'], [SMALL, 'atkinson'], [SMALL, 'lexend']] as const) {
      await page.setViewportSize(size)
      await open(page, show, { font })
      if (show === 'issue') await expect.poll(() => page.locator('.issue-page').evaluate((one) => one.scrollWidth - one.clientWidth)).toBeLessThanOrEqual(0)
      // The page of an issue has tests of its own, and in a small window the page is out of sight.
      if (show === 'issue' || (show === 'board' && size === SMALL)) await page.evaluate(() => { document.querySelector<HTMLElement>('.lead-page')?.style.setProperty('display', 'none') })
      await expectNothingCutOff(page)
      await expectBigEnough(page)
    }
  })
}
