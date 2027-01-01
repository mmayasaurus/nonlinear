import { expect, test, type Locator, type Page } from '@playwright/test'
import type { Others } from '../src/gallery/lead.tsx'
import { expectNoBarriers, inLooks, paste, pointAt, twice, twoPalettes } from './gallery.ts'
import { expectBigEnough, expectNothingCutOff } from './well-made.ts'
import { isOnlySlow } from './said.ts'

// A project's orchestrator with made-up data and no server: `gallery.html?only=lead`. Everything is
// done with the keys alone, unless a test is about the pointer.

const BIG = { width: 1440, height: 900 }
const SMALL = { width: 960, height: 640 }

declare global {
  interface Window {
    lead: Others
  }
}

/** It is a quarter to four on a Tuesday, however long a test takes. */
const NOW = new Date('2026-12-29T15:45:00')

async function open(page: Page, show: string, more: Record<string, string> = {}, doesTimeGo = false): Promise<string[]> {
  if (doesTimeGo) await page.clock.install({ time: NOW })
  else await page.clock.setFixedTime(NOW)
  const said: string[] = []
  page.on('console', (message) => { if (!isOnlySlow(message)) said.push(`${message.type()}: ${message.text()}`) })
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
/** What tells a filled button from a plain one. */
const lookOf = (one: Locator) => one.evaluate((it) => { const { backgroundColor, color, borderColor } = getComputedStyle(it); return [backgroundColor, color, borderColor].join() })
/** From now on the page's time only goes with `runFor`. Only with a clock that goes. */
const standStill = async (page: Page) => page.clock.pauseAt(new Date((await page.evaluate(() => Date.now())) + 1000))
const panel = (page: Page) => page.getByRole('complementary', { name: 'Talk with agent-e' })
const field = (page: Page) => panel(page).getByRole('textbox', { name: 'Write to agent-e' })

// ---------------------------------------------------------------- The panel

test('the panel says what it leads, opens and closes by the keys, and gives the focus back', async ({ page }) => {
  const said = await open(page, 'board', { closed: '1' })
  await expect(panel(page)).toHaveCount(0)
  await expect(button(page, 'Ask about this')).not.toHaveAttribute('aria-controls')
  await press(page, 'Ask about this')
  await expect(button(page, 'Ask about this')).toHaveAttribute('aria-expanded', 'true')
  const id = await panel(page).getAttribute('id')
  expect(id).toBeTruthy()
  await expect(button(page, 'Ask about this')).toHaveAttribute('aria-controls', id ?? '')
  await expect(field(page)).toBeFocused()
  await expect(panel(page)).toContainText('leads Claims and status')
  await press(page, 'Close the panel')
  await expect(panel(page)).toHaveCount(0)
  await expect(button(page, 'Ask about this')).toBeFocused()
  await expect(button(page, 'Ask about this')).toHaveAttribute('aria-expanded', 'false')
  await expect(button(page, 'Ask about this')).not.toHaveAttribute('aria-controls')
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

test('an answer becomes old while one looks at it, and one from another day names the day', async ({ page }) => {
  await open(page, 'board', {}, true)
  await expect(panel(page).getByText(/^Said /)).toHaveCount(0)
  await page.clock.fastForward(12 * 60_000)
  await expect(panel(page).getByText('Said at 3:41 PM. The lines above show how they are now.')).toBeVisible()
  await page.clock.fastForward(3 * 24 * 60 * 60_000)
  await expect(panel(page).getByText('Said Tuesday at 3:41 PM. The lines above show how they are now.')).toBeVisible()
})

test('an issue that it names and nobody finds has a line that says so, also if it is the only one', async ({ page }) => {
  await open(page, 'issue')
  const lists = panel(page).getByRole('list', { name: 'How it is now' })
  await expect(lists).toHaveCount(2)
  await page.evaluate(() => { window.lead.issues((all) => all.filter(({ id }) => id !== 'TST-21')) })
  await expect(lists.first()).toHaveText(/^TST-21\s*Not found here$/)
  await expect(lists.first().getByRole('link')).toHaveCount(0)
  await expect(panel(page).getByText(/^Said /)).toHaveCount(0)
})

test('on another issue “Ask about this” puts in the number of that one, and closes only after that', async ({ page }) => {
  await open(page, 'issue', { about: 'TST-20', typed: 'What is missing here?' })
  await expect(button(page, 'About TST-20. Take it out')).toBeVisible()
  await press(page, 'Ask about this')
  await expect(button(page, 'About TST-14. Take it out')).toBeVisible()
  await expect(field(page)).toBeFocused()
  await expect(field(page)).toHaveValue('What is missing here?')
  await press(page, 'Ask about this')
  await expect(panel(page)).toHaveCount(0)
})

test('VoiceOver hears an answer once it is whole, and that a question or an offer came with it', async ({ page }) => {
  await open(page, 'board')
  const heard = panel(page).locator('.lead-heard')
  await field(page).fill('What next?')
  await page.keyboard.press('Enter')
  await expect(heard).toHaveText('agent-e is writing.')
  await page.evaluate(() => { window.lead.page((now) => ({ ...now, chat: { ...now.chat, state: 'quiet' }, said: now.said.map((one) => (one.state === 'coming' ? { ...one, words: 'That depends on you.', state: 'whole' as const } : one)) })) })
  await expect(heard).toHaveText('agent-e: That depends on you.')
  await page.evaluate(() => { window.lead.ask() })
  await expect(heard).toHaveText('agent-e asks you: What matters more to you until the holidays?')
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
  await paste(page, ['who-has-it.png'], '.lead-talk .chat-write textarea')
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
  await field(page).fill('Are you')
  await page.evaluate(() => { window.lead.off('Unavailable while Nonlinear isn’t responding') })
  await page.keyboard.type(' there?')
  await expect(panel(page).getByText('Only in this window until Nonlinear responds.')).toBeVisible()
  await page.keyboard.press('Enter')
  expect(await did(page)).toEqual([])
  await page.evaluate(() => { window.lead.off(null) })
  await expect(field(page)).toHaveValue('Are you there?')
  await page.keyboard.press('Enter')
  await expect.poll(() => did(page)).toEqual([['say', 'Are you there?']])
})

test('in the smallest window the panel stands beside the board, and one column of that stays open', async ({ page }) => {
  await page.setViewportSize(SMALL)
  await open(page, 'board', { closed: '1' })
  const columns = page.locator('.issue-column')
  await expect(columns).toHaveCount(3)
  await press(page, 'Ask about this')
  await expect(field(page)).toBeFocused()
  await expect(columns).toHaveCount(1)
  await expect(columns).toContainText('To do')
  await expect(page.getByRole('button', { name: 'Filter' })).toBeVisible()
  // Whoever opens another one has it.
  await press(page, /^In progress/)
  await expect(columns).toHaveCount(2)
  await press(page, 'Close the panel')
  await expect(columns).toHaveCount(3)
})

test('in the smallest window what stands at the side of an issue goes while the panel is there', async ({ page }) => {
  await page.setViewportSize(SMALL)
  await open(page, 'issue')
  await expect(page.getByRole('heading', { name: 'Two agents can’t claim the same issue' })).toBeVisible()
  await expect(panel(page).getByText('this project', { exact: true })).toBeVisible()
  await expect(page.locator('.issue-aside')).toBeHidden()
  await press(page, 'Close the panel')
  await expect(page.locator('.issue-aside')).toBeVisible()
})

// ---------------------------------------------------------------- What it changed

const changes = (page: Page) => panel(page).getByRole('region', { name: 'What agent-e changed' })
const row = (page: Page, words: string) => changes(page).getByRole('listitem').filter({ hasText: words })

test('each change says what it was and what it is now, and one that was taken back says so', async ({ page }) => {
  await open(page, 'board')
  await expect(changes(page).getByRole('heading')).toHaveText(/^Changed\s+TST-23\s*(?:\d+:\d\d [AP]M|Yesterday)$/)
  await expect(changes(page).getByRole('listitem')).toHaveText([/^Priority from Medium to High\s*Undo$/, /^Place in To do from 2 to 1\s*Undo$/, /^Owner from nobody to agent-b\s*Undone$/])
})

test('“Undo” takes back one change, its line has the focus then, and Enter doesn’t press the next one', async ({ page }) => {
  await open(page, 'board', { wait: '1' })
  await press(page, 'Undo: Priority')
  await page.keyboard.press('Enter')
  await expect(row(page, 'Priority')).not.toContainText('Undone')
  await answer(page)
  await expect(row(page, 'Priority')).toContainText('Undone')
  await expect(row(page, 'Priority')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(row(page, 'Place in To do')).toContainText('Undo')
  expect(await did(page)).toEqual([['undo', 501, null]])
})

test('the card that was changed last has an edge, until all of it is taken back or the talk goes on', async ({ page }) => {
  const edge = (id: string) => page.locator(`[data-issue=${id}]`).evaluate((card) => {
    const [ours, probe] = [getComputedStyle(card).borderTopColor, document.createElement('i')]
    probe.style.color = 'var(--acc)'
    card.append(probe)
    const isLit = ours === getComputedStyle(probe).color
    probe.remove()
    return isLit
  })
  await open(page, 'board')
  await expect.poll(() => edge('TST-23')).toBe(true)
  expect(await edge('TST-17')).toBe(false)
  await press(page, 'Undo: Priority')
  await expect(row(page, 'Priority')).toContainText('Undone')
  expect(await edge('TST-23')).toBe(true)
  await press(page, 'Undo: Place in To do')
  await expect(row(page, 'Place in To do')).toContainText('Undone')
  await expect.poll(() => edge('TST-23')).toBe(false)

  await open(page, 'board')
  await expect.poll(() => edge('TST-23')).toBe(true)
  await field(page).fill('And the next one?')
  await page.keyboard.press('Enter')
  await expect.poll(() => edge('TST-23')).toBe(false)
  await open(page, 'board', { closed: '1' })
  await expect(page.locator('[data-issue=TST-23]')).toBeVisible()
  expect(await edge('TST-23')).toBe(false)
})

test('a no to an undo stands at its line, and it can be tried again', async ({ page }) => {
  await open(page, 'board', { wait: '1' })
  await press(page, 'Undo: Priority')
  await answer(page, 'The disk is full. Make some room, and try again.')
  await expect(row(page, 'Priority')).toContainText('Couldn’t undo this change. The disk is full. Make some room, and try again.')
  await expect(row(page, 'Place in To do')).not.toContainText('Not taken back')
  await expect(button(page, 'Undo: Priority')).toBeFocused()
  await page.keyboard.press('Enter')
  await answer(page)
  await expect(row(page, 'Priority')).toContainText('Undone')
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
  await expect(row(page, 'Priority')).not.toContainText('Undone')
  await expect(button(page, 'Undo: Priority')).toBeFocused()
  await page.keyboard.press('Enter')
  await press(page, /^Put back Medium/)
  await expect(row(page, 'Priority')).toContainText('Undone')
  await expect(row(page, 'Priority')).toBeFocused()
  expect(await did(page)).toEqual([['undo', 501, null], 'keep', ['undo', 501, null], ['undo', 501, 'mark-1']])
})

test('one call changed two issues: the button says so, and asks before both go back', async ({ page }) => {
  await open(page, 'board')
  await page.evaluate(() => {
    window.lead.below((all) => Object.fromEntries(Object.entries(all).map(([id, its]) => [id, { ...its, ...(its.did && { did: [
      ...its.did.map((one) => ({ ...one, lines: one.lines.map((line) => (line.event === 501 ? { ...line, step: 501 } : line)) })),
      ...its.did.map((one) => ({ ...one, issue: 'TST-14', lines: one.lines.slice(0, 1).map((line) => ({ ...line, event: 601, step: 501, issue: 'TST-14' })) })),
    ] }) }])))
  })
  const both = page.getByRole('alertdialog', { name: 'Undo all 2 changes?' })
  await expect(button(page, 'Undo both: Priority')).toHaveCount(2)
  await button(page, 'Undo both: Priority').first().focus()
  await page.keyboard.press('Enter')
  await expect(both).toContainText('TST-23')
  await expect(both).toContainText('TST-14')
  // No answer to a question is pushed.
  expect(await lookOf(both.getByRole('button', { name: 'Undo all 2' }))).toEqual(await lookOf(both.getByRole('button', { name: 'Cancel' })))
  await page.keyboard.press('Escape')
  await expect(both).toHaveCount(0)
  await expect(button(page, 'Undo both: Priority').first()).toBeFocused()
  expect(await did(page)).toEqual([])
  await page.keyboard.press('Enter')
  await press(page, 'Undo all 2')
  await expect(changes(page).getByText('Undone')).toHaveCount(3)
  await expect(row(page, 'Priority').first()).toBeFocused()
  expect(await did(page)).toEqual([['undo', 501, null]])
})

test('the question about an undo goes once somebody else has taken the change back', async ({ page }) => {
  await open(page, 'board')
  await page.evaluate(() => { window.lead.changedSince() })
  await press(page, 'Undo: Priority')
  const asks = page.getByRole('alertdialog', { name: 'The priority of TST-23 has changed since then' })
  await expect(asks).toBeVisible()
  await page.evaluate(() => {
    window.lead.below((all) => Object.fromEntries(Object.entries(all).map(([id, its]) => [id, { ...its, did: (its.did ?? []).map((one) => ({ ...one, lines: one.lines.map((line) => ({ ...line, undone: true })) })) }])))
  })
  await expect(asks).toHaveCount(0)
  await expect(row(page, 'Priority')).toBeFocused()
})

test('while Nonlinear doesn’t answer nothing is taken back, taken or answered', async ({ page }) => {
  await open(page, 'board', { off: '1' })
  await press(page, 'Undo: Priority')
  await expect(button(page, 'Undo: Priority')).toHaveAccessibleDescription('Unavailable while Nonlinear isn’t responding')
  expect(await did(page)).toEqual([])
  await open(page, 'offers', { off: '1' })
  for (const one of ['Put TST-19 in the trash', 'Leave it', 'How it looks']) await press(page, one)
  expect(await did(page)).toEqual([])
})

test('somebody else takes a change back while its button has the focus: the line keeps it', async ({ page }) => {
  await open(page, 'board')
  await button(page, 'Undo: Priority').focus()
  await page.evaluate(() => {
    window.lead.below((all) => Object.fromEntries(Object.entries(all).map(([id, its]) => [id, { ...its, did: (its.did ?? []).map((one) => ({ ...one, lines: one.lines.map((line) => ({ ...line, undone: true })) })) }])))
  })
  await expect(row(page, 'Priority')).toBeFocused()
  await expect(row(page, 'Priority').getByRole('status').filter({ hasText: 'Undone' })).toHaveCount(1)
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
  await expect(panel(page).getByRole('status').filter({ hasText: 'You moved TST-19 to Trash' })).toHaveCount(1)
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

test('no answer to a question is pushed: all of them look the same, and as a plain button', async ({ page }) => {
  await open(page, 'offers')
  const answers = await question(page).locator('.lead-card-acts').getByRole('button').all()
  expect(answers).toHaveLength(3)
  const plain = await lookOf(button(page, 'Leave it'))
  expect(plain).not.toEqual(await lookOf(button(page, 'Put TST-19 in the trash')))
  for (const one of answers) expect(await lookOf(one)).toEqual(plain)
  await expect(question(page)).toContainText('Replying won’t start work or change anything.')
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

test('a very long answer shows its beginning, and goes out whole', async ({ page }) => {
  await open(page, 'offers')
  const long = 'The phone app, because '.repeat(70).trim()
  await page.evaluate((words) => {
    window.lead.below((all) => Object.fromEntries(Object.entries(all).map(([id, its]) => [id, { ...its, asks: (its.asks ?? []).map((one) => ({ ...one, choices: [words, 'Both the same'] })) }])))
  }, long)
  const [first] = await question(page).getByRole('button').all()
  expect((await first?.innerText())?.length).toBeLessThan(220)
  await press(page, 'Show more')
  await expect(question(page).getByRole('button', { name: long })).toBeVisible()
  await question(page).getByRole('button', { name: long }).focus()
  await page.keyboard.press('Enter')
  expect(await did(page)).toEqual([['answer', 31, long]])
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
  await press(page, 'Create 5 issues')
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

test('after they were made the focus is on the page, and nothing can be made a second time meanwhile', async ({ page }) => {
  await open(page, 'notes', { stays: '1' })
  await title(page, 0).fill('Remember the folded columns')
  await press(page, 'Create 6 issues')
  // The server has them, and the page still shows the list.
  await expect(page.getByText('6 issues are in To do')).toBeVisible()
  await page.keyboard.press('Enter')
  await press(page, 'Create 6 issues')
  expect((await did(page)).filter((one) => (one as string[])[0] === 'make')).toHaveLength(1)
  await page.evaluate(() => { window.lead.notes(() => null) })
  await expect(page.getByText('Nothing waits here')).toBeVisible()
  await expect(page.getByRole('main')).toBeFocused()
})

test('a line of the notes goes while its title is typed: the words are still there to copy', async ({ page }) => {
  await open(page, 'notes')
  await title(page, 0).fill('A better title')
  await page.evaluate(() => { window.lead.notes((now) => now && { ...now, found: now.found.slice(1) }) })
  const lost = page.getByRole('region', { name: 'Unsent draft' })
  await expect(lost).toContainText('for something in your notes that isn’t in the list any more')
  await expect(lost).toContainText('A better title')
})

test('a very long sentence of the notes shows its beginning', async ({ page }) => {
  await open(page, 'notes')
  await page.evaluate(() => { window.lead.notes((now) => now && { ...now, found: now.found.map((one, i) => (i === 0 ? { ...one, sentence: 'Please do it. '.repeat(3000) } : one)) }) })
  const first = page.getByRole('list', { name: 'What was found' }).getByRole('listitem').first()
  expect((await first.boundingBox())?.height).toBeLessThan(200)
  await expect(title(page, 0)).not.toHaveAccessibleDescription(/Show more/)
  await expect(title(page, 0)).toHaveAccessibleDescription(/^“Please do it\..*…”$/)
  await press(page, 'Show more')
  expect((await first.boundingBox())?.height).toBeGreaterThan(200)
})

test('making issues clears drafts only for ticked notes and keeps every word of unticked ones', async ({ page }) => {
  await open(page, 'notes')
  await title(page, 0).fill('Remember the folded columns')
  await title(page, 6).fill('Keep old drafts carefully')
  await tick(page, 6).focus()
  await page.keyboard.press('Space')
  await press(page, 'Create 5 issues')
  const lost = page.getByRole('region', { name: 'Unsent draft' })
  await expect(lost).toContainText('in a list from your notes that is over')
  await expect(lost).toContainText('Keep old drafts carefully')
  await expect(lost).not.toContainText('Remember the folded columns')
  await press(page, 'Undo')
  await expect(title(page, 6)).toHaveValue('Keep old drafts carefully')
  await expect(title(page, 0)).toHaveValue('Remember which columns are folded')
})

test('a no makes none of them, and nothing of what was changed is lost', async ({ page }) => {
  await open(page, 'notes', { wait: '1' })
  await title(page, 1).fill('Keep the list where it is')
  await press(page, 'Create 6 issues')
  await answer(page, 'The status “To do” was taken away.')
  await expect(page.getByText('No issues created. The status “To do” was taken away. What you wrote is still here.')).toBeVisible()
  await expect(title(page, 1)).toHaveValue('Keep the list where it is')
  await expect(button(page, 'Create 6 issues')).toBeFocused()
})

test('a field that was emptied makes the title that was found, and shows it', async ({ page }) => {
  await open(page, 'notes')
  await title(page, 0).fill('')
  await expect(title(page, 0)).toHaveAttribute('placeholder', 'Remember which columns are folded')
  await page.keyboard.press('Enter')
  await expect(title(page, 1)).toBeFocused()
  await press(page, 'Create 6 issues')
  const [[, taken]] = (await did(page)) as [[string, { title: string }[]]]
  expect(taken[0]?.title).toBe('Remember which columns are folded')
})

test('with nothing ticked there is nothing to make', async ({ page }) => {
  await open(page, 'notes')
  for (const i of [0, 1, 2, 3, 5, 6]) {
    await tick(page, i).focus()
    await page.keyboard.press('Space')
  }
  await expect(button(page, 'Create issues')).toBeDisabled()
  await expect(page.getByText('Select the notes to turn into issues.')).toBeVisible()
  await tick(page, 4).focus()
  await page.keyboard.press('Space')
  await expect(button(page, 'Create issue')).toBeEnabled()
})

test('another list comes while a title is being typed: the words are still there to copy', async ({ page }) => {
  await open(page, 'notes')
  await title(page, 0).fill('A better title')
  await page.evaluate(() => { window.lead.notes((now) => now && ({ ...now, offer: 13, found: now.found.slice(1), left_out: 4 })) })
  const lost = page.getByRole('region', { name: 'Unsent draft' })
  await expect(lost).toContainText('in a list from your notes that is over')
  await expect(lost).toContainText('A better title')
  await expect(page.getByText('4 more were found. Make these first, and then ask for the rest.')).toBeVisible()
  await expect(title(page, 0)).toHaveValue('Keep the list in place when a card moves')
})

// ---------------------------------------------------------------- A goal while it is written

const want = (page: Page) => page.getByRole('textbox', { name: 'Goal' })
const lines = (page: Page) => page.getByRole('textbox', { name: 'Requirement under “Done means”', exact: true })
const newLine = (page: Page) => page.getByRole('textbox', { name: 'New requirement under “Done means”' })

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
  await expect(page.getByRole('region', { name: 'Unsent draft' })).toContainText('No comment is missing')
  await expect(lines(page)).toHaveCount(2)
  await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute('data-key'))).toBe('43')
})

test('lines are added one after the other, and each goes out once', async ({ page }) => {
  await open(page, 'goal', { wait: '1' })
  await press(page, 'Add requirement')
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
  await expect(button(page, 'Add requirement')).toBeFocused()
  expect(await did(page)).toEqual([['add', 'Everybody can still sign in'], ['add', 'The old one can be closed']])
})

test('Esc in a new line sends nothing, and the words stay in their field', async ({ page }) => {
  await open(page, 'goal')
  await press(page, 'Add requirement')
  await page.keyboard.type('half a tho')
  await page.keyboard.press('Escape')
  await expect(button(page, 'Add requirement')).toBeFocused()
  await expect(newLine(page)).toHaveValue('half a tho')
  expect(await did(page)).toEqual([])
  // Whoever goes on in it can still send it.
  await newLine(page).focus()
  await page.keyboard.press('Enter')
  expect(await did(page)).toEqual([['add', 'half a tho']])
})

test('no plan is asked for before all that was written is saved', async ({ page }) => {
  await open(page, 'goal', { wait: '1' })
  await want(page).fill('Lose nothing at all')
  await press(page, 'Ask for a plan')
  const why = 'Wait for your changes to save'
  await expect(button(page, 'Ask for a plan')).toHaveAccessibleDescription(why)
  await answer(page, 'The goal was put in the trash.')
  await press(page, 'Ask for a plan')
  await expect(button(page, 'Ask for a plan')).toHaveAccessibleDescription(why)
  expect((await did(page)).map((one) => (one as string[])[0])).toEqual(['save'])
  await want(page).focus()
  await page.keyboard.press('Enter')
  await answer(page)
  await expect(button(page, 'Ask for a plan')).not.toHaveAccessibleDescription(why)
  await press(page, 'Ask for a plan')
  expect((await did(page)).at(-1)).toBe('ask for a plan')
})

test('a no to a new line gives its field back, with the words in it', async ({ page }) => {
  await open(page, 'goal', { wait: '1' })
  await press(page, 'Add requirement')
  await page.keyboard.type('Everybody can still sign in')
  await page.keyboard.press('Enter')
  await answer(page, 'The goal was put in the trash.')
  await expect(newLine(page).first()).toHaveValue('Everybody can still sign in')
  await expect(page.getByText('Not added. The goal was put in the trash. What you wrote is still here.')).toBeVisible()
})

test('taking a line away leads to the next one, and the keys go on', async ({ page }) => {
  await open(page, 'goal')
  await press(page, 'Remove requirement: No comment, label or person is missing')
  await expect(lines(page)).toHaveCount(2)
  await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute('data-key'))).toBe('43')
  await press(page, /^Remove instructions/)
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
  await expect(button(page, 'Ask for a plan')).toHaveAccessibleDescription('Add at least one requirement under “Done means” first')
  expect(await did(page)).toEqual(['ask for a plan'])
})

// ---------------------------------------------------------------- A plan that waits for the yes

const whole = (page: Page) => page.getByRole('list', { name: 'The plan' })

test('a plan says what comes when, who does it and when it is proven, and that nothing has started', async ({ page }) => {
  await open(page, 'plan')
  await expect(whole(page).getByRole('heading')).toHaveText(['First', 'Then, side by side 3 agents at once', 'Then when all three are proven', 'Last by somebody who did none of it'])
  await expect(whole(page).locator('[data-key=import]')).toContainText('Proven when: The count is the same on both sides')
  await expect(page.getByText('Nothing has started. If you approve, agent-e creates these 6 issues and starts agent-b.')).toBeVisible()
  await expect(page.getByText('This uses your plans. There’s no extra charge. Codex has the least left: 29% of the week.')).toBeVisible()
  expect(await did(page)).toEqual([])
})

test('the page starts nobody: its button only brings up the window for the yes, once', async ({ page }) => {
  await open(page, 'plan', { wait: '1' })
  await press(page, 'Review and start')
  await page.keyboard.press('Enter')
  expect(await did(page)).toEqual(['look'])
  await answer(page, 'The window of the Mac is open already.')
  await expect(page.getByText('It didn’t open. The window of the Mac is open already.')).toBeVisible()
  await expect(button(page, 'Review and start')).toBeFocused()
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
  await press(page, /^More about step 2/)
  await page.getByRole('menuitem', { name: 'Edit step…' }).focus()
  await page.keyboard.press('Enter')
  await expect(field(page)).toHaveValue('Is the copy enough?\nAdd a step: \nChange step 2, “Bring the issues over”: ')
  // The first menu fades by the real clock, and has the same lines.
  await expect(page.locator('.pop')).toHaveCount(0)
  await press(page, /^More about step 5/)
  await page.getByRole('menuitem', { name: 'Leave it out…' }).focus()
  await page.keyboard.press('Enter')
  await expect(field(page)).toHaveValue('Is the copy enough?\nAdd a step: \nChange step 2, “Bring the issues over”: \nLeave out step 5, “Compare both sides and list anything missing”.')
  expect((await did(page)).map((one) => (one as string[])[0])).toEqual(['write', 'write', 'write'])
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

test('a run that rests, one that waits for the owner’s merge, and what one call changed twice', async ({ page }) => {
  await open(page, 'run')
  await page.evaluate(() => { window.lead.pieces((all) => all.map((one) => (one.issue === 'TST-33' ? { ...one, state: { rests: { until: Date.now() + 85 * 60_000 } } } : one.issue === 'TST-34' ? { ...one, state: 'waits_for_merge' as const } : one))) })
  await expect(whole(page).locator('[data-key=TST-33]')).toHaveText(/Rests until 5:10 PM/)
  await expect(whole(page).locator('[data-key=TST-34]')).toHaveText(/Waiting for you to merge/)
  await open(page, 'board')
  await page.evaluate(() => {
    window.lead.below((all) => Object.fromEntries(Object.entries(all).map(([id, its]) => [id, { ...its, did: (its.did ?? []).map((one) => ({ ...one, lines: one.lines.map((line) => ({ ...line, step: 501, undone: false })) })) }])))
  })
  await press(page, 'Undo all 3: Priority')
  await expect(changes(page).getByText('Undone')).toHaveCount(3)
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

test('“Stop everything” asks nothing first, goes out once, and stays in its place', async ({ page }) => {
  await open(page, 'run', { wait: '1' }, true)
  const place = await button(page, 'Stop everything').boundingBox()
  await press(page, 'Stop everything')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await standStill(page)
  await answer(page)
  await expect(page.getByText(/^You stopped everything at 3:4\d PM\./)).toBeVisible()
  await expect(button(page, 'Stop everything')).toBeFocused()
  expect(Math.round((await button(page, 'Stop everything').boundingBox())?.y ?? 0)).toBe(Math.round(place?.y ?? 1))
  await page.keyboard.press('Enter')
  expect(await did(page)).toEqual(['stop everything'])
})

test('“Pause” can be refused. After a yes it is “Resume…”, which a double press doesn’t reach, and which only opens the window for it', async ({ page }) => {
  await open(page, 'run', { wait: '1' }, true)
  await press(page, 'Pause')
  await answer(page, 'The database is busy. Try again in a moment.')
  await expect(page.getByText('Not paused. The database is busy. Try again in a moment.')).toBeVisible()
  await expect(whole(page).getByRole('heading').nth(1)).toHaveText('Next starts by itself')
  await page.keyboard.press('Enter')
  // The yes, and the second half of a double press right after it.
  await standStill(page)
  await answer(page)
  await expect(button(page, 'Resume…')).toBeFocused()
  await page.keyboard.press('Enter')
  expect(await did(page)).toEqual(['pause', 'pause'])
  await expect(page.getByText(/^You paused this at 3:4\d PM\.$/)).toBeVisible()
  await expect(whole(page).getByRole('heading').nth(1)).toHaveText('Next waits until you go on')
  await page.clock.runFor(450)
  await page.clock.resume()
  await page.keyboard.press('Enter')
  expect((await did(page)).at(-1)).toBe('go on')
  await answer(page, 'The window of the Mac is open already.')
  await expect(page.getByText('It didn’t open. The window of the Mac is open already.')).toBeVisible()
  await expect(page.getByText(/^You paused this at 3:4\d PM\.$/)).toBeVisible()
})

test('“Stop everything” acts at one press, also right after “Pause”', async ({ page }) => {
  await open(page, 'run', { wait: '1' }, true)
  await press(page, 'Pause')
  await standStill(page)
  await answer(page)
  await expect(button(page, 'Resume…')).toBeFocused()
  // No time goes by between the two.
  await page.keyboard.press('Tab')
  await expect(button(page, 'Stop everything')).toBeFocused()
  await page.keyboard.press('Space')
  expect(await did(page)).toEqual(['pause', 'stop everything'])
})

test('while it is paused it says who finishes, who rests and what waits', async ({ page }) => {
  await open(page, 'paused')
  await expect(page.getByText('You paused this at 3:20 PM. Agents finish their current step. Nothing new starts, and nothing is merged.')).toBeVisible()
  await expect(whole(page).getByRole('heading')).toHaveText(['Finishing their step', 'Next waits until you go on', 'Done'])
  await expect(whole(page).locator('[data-key=TST-33]')).toHaveText(/TST-33, half done.*Rests until 5:10 PM/)
  await expect(whole(page).locator('[data-key=TST-21]')).toHaveText(/To be merged/)
  // It is proven, so it counts, and marks its own place in the bar rather than counting from the left.
  await expect(page.getByText(/^2 of 6 proven, since /)).toBeVisible()
  await expect(page.locator('.lead-far-bar [data-done]')).toHaveCount(2)
  expect(await page.locator('.lead-far-bar > span').evaluateAll((all) => all.map((one) => one.hasAttribute('data-done')))).toEqual([true, false, false, true, false, false])
  await expect(panel(page)).toContainText('agent-d rests until 5:10 PM.The 5 hours of its plan are used up. agent-d keeps TST-33, and goes on by itself where it was.')
})

test('after a stop it says what was in the middle, what was on its way, and who was only asked', async ({ page }) => {
  await open(page, 'stopped')
  await expect(whole(page).getByRole('heading')).toHaveText(['Stopped, 2 their folders, notes and conversations are kept', 'Was on its way already', 'Asked to stop, because you opened them yourself'])
  await expect(whole(page).locator('[data-key=TST-34]')).toHaveText(/TST-34, was writing a test.*Stopped/)
  await expect(whole(page)).toContainText('Pull request 36, for TST-21, was merged at 3:12 PM')
  const [one, two] = [whole(page).getByRole('listitem').filter({ hasText: 'agent-a, on TST-14' }), whole(page).getByRole('listitem').filter({ hasText: 'agent-b, on TST-12' })]
  await expect(one).toHaveText(/In the Terminal\..*Received stop request at 3:12 PM/)
  await expect(two).toHaveText(/Close it in the Terminal if it can’t wait\..*Stop request pending/)
  // Somebody who was only asked still works, so it can be asked again.
  await press(page, 'Stop everything')
  expect(await did(page)).toEqual(['stop everything'])
  await page.evaluate(() => {
    window.lead.running((now) => ({ ...now, ...(now.stopped && { stopped: { ...now.stopped, not_ours: now.stopped.not_ours.map((one) => ({ ...one, heard_at: one.heard_at ?? Date.now(), has_stopped: one.crew === 1 })) } }) }))
  })
  await expect(one.getByRole('status')).toHaveText('Stopped')
  await expect(two.getByRole('status')).toHaveText('Received stop request at 3:45 PM')
  await expect(button(page, 'Stop everything')).toHaveAccessibleDescription('')
  await page.evaluate(() => {
    window.lead.running((now) => ({ ...now, ...(now.stopped && { stopped: { ...now.stopped, not_ours: now.stopped.not_ours.map((one) => ({ ...one, has_stopped: true })) } }) }))
  })
  await expect(button(page, 'Stop everything')).toHaveAccessibleDescription('All work has already stopped')
  await press(page, 'Stop everything')
  expect(await did(page)).toEqual(['stop everything'])
})

test('whoever a stop hasn’t ended stays on the page, and can be stopped again', async ({ page }) => {
  await open(page, 'stopped')
  await page.evaluate(() => {
    window.lead.running((now) => ({ ...now, ...(now.stopped && { stopped: { ...now.stopped, not_ours: now.stopped.not_ours.map((one) => ({ ...one, has_stopped: true })) } }) }))
  })
  await expect(button(page, 'Stop everything')).toHaveAccessibleDescription('All work has already stopped')
  await page.evaluate(() => { window.lead.pieces((all) => all.map((one) => (one.issue === 'TST-33' ? { ...one, state: { works: { since: Date.now() - 60_000 } } } : one))) })
  await expect(whole(page).getByRole('heading').first()).toHaveText('Still working')
  await expect(whole(page).locator('[data-key=TST-33]')).toHaveText(/agent-d.*Working, 1 min/)
  await expect(button(page, 'Stop everything')).toHaveAccessibleDescription('')
  await press(page, 'Stop everything')
  expect(await did(page)).toEqual(['stop everything'])
  await expect(whole(page).getByRole('heading').first()).toHaveText(/^Stopped, 2/)
  await expect(button(page, 'Stop everything')).toHaveAccessibleDescription('All work has already stopped')
})

// ---------------------------------------------------------------- What changed since the yes, and a small crew

test('each change since the yes says what was, what is now, and why, and the new words stand out', async ({ page }) => {
  await open(page, 'changed')
  const all = page.getByRole('list', { name: 'Changed since approval' }).getByRole('listitem')
  await expect(all).toHaveCount(3)
  await expect(all.nth(0)).toHaveText(/^New stepBring over the 3 big picturesagent-d does it, and agent-a checks it\.Proven when: all 3 pictures open here“You asked for them in the chat\.”$/)
  await expect(all.nth(1)).toContainText('Wasagent-f does itNowagent-b does it')
  await expect(all.nth(2).locator('dd strong')).toHaveText('or its person')
  await expect(page.getByText('1 is proven, 2 are being worked on, 1 is next')).toBeVisible()
})

test('the changes are left or looked at once, and the page itself starts nothing', async ({ page }) => {
  await open(page, 'changed', { wait: '1' })
  await press(page, 'Review and start')
  await page.keyboard.press('Enter')
  await expect(button(page, 'Keep approved plan')).toBeDisabled()
  await answer(page, 'The window of the Mac is open already.')
  await expect(page.getByText('It didn’t open. The window of the Mac is open already.')).toBeVisible()
  await press(page, 'Keep approved plan')
  await answer(page, 'The plan was changed again since.')
  await expect(page.getByText('Nothing was changed. The plan was changed again since.')).toBeVisible()
  expect(await did(page)).toEqual(['look', 'leave the changes'])
})

test('a crew that is too small is told so, and can be added to. The owner has a step then', async ({ page }) => {
  await open(page, 'plan')
  await expect(page.getByText(/^Your crew can do/)).toHaveCount(0)
  await open(page, 'few')
  const tell = page.getByRole('status').filter({ hasText: 'Your crew can do 2 steps at once.' })
  await expect(tell).toBeVisible()
  await expect(tell.getByRole('button')).toHaveCount(0)
  await expect(whole(page).getByRole('heading')).toHaveText(['First', 'Then, side by side 2 at once, and the third after them', 'Then when all three are proven', 'Last both agents had a part in it, so this one is yours'])
  await expect(page.getByRole('button', { name: /Who does step 6/ })).toHaveAccessibleName(/^You\b/)
  await press(page, 'Add an agent…')
  expect(await did(page)).toEqual(['add an agent'])
})

// ---------------------------------------------------------------- Questions with several answers

const asks = (page: Page) => page.getByRole('region', { name: 'A question for you' })
const way = (page: Page, name: string | RegExp) => asks(page).getByRole('radio', { name })

test('after three tries there are five answers, and none is chosen beforehand', async ({ page }) => {
  await open(page, 'failed')
  await expect(asks(page).getByRole('heading')).toHaveText('TST-21 failed three times. What now?')
  await expect(asks(page).getByRole('list', { name: 'What was tried' }).getByRole('listitem')).toHaveText([/“Only 212 of 264 issues came over\.”1:21 to 1:55 PM$/, /”1:56 to 2:41 PM$/, /”2:43 to 3:02 PM$/])
  // Every word of the orchestrator's stands in quotation marks, beside a sentence of ours too.
  await expect(asks(page)).toContainText('“agent-a knows databases.” agent-e would do this.')
  await expect(asks(page).getByRole('radio')).toHaveCount(5)
  for (const one of await asks(page).getByRole('radio').all()) await expect(one).not.toBeChecked()
  const looks = await asks(page).locator('.choice').evaluateAll((all) => all.map((one) => { const { backgroundColor, borderColor } = getComputedStyle(one); return backgroundColor + borderColor }))
  expect(new Set(looks).size).toBe(1)
  await expect(button(page, 'Do that…')).toBeDisabled()
  // Those that wait for it don't go on meanwhile.
  await expect(whole(page).getByRole('listitem').filter({ has: page.getByRole('link') })).toHaveCount(2)
})

test('an answer goes out once with its hint, a no keeps both, and then the focus is on the page', async ({ page }) => {
  await open(page, 'failed', { wait: '1' })
  await way(page, /^Let agent-c try once more/).focus()
  await page.keyboard.press('Space')
  await page.getByRole('textbox', { name: 'A hint' }).fill('Count them twice')
  await press(page, 'Do that…')
  await page.keyboard.press('Enter')
  await answer(page, 'agent-c is out of plan.')
  await expect(asks(page)).toContainText('Not sent. agent-c is out of plan. What you wrote is still here.')
  await expect(page.getByRole('textbox', { name: 'A hint' })).toHaveValue('Count them twice')
  await expect(way(page, /^Let agent-c/)).toBeChecked()
  await page.keyboard.press('Enter')
  await answer(page)
  await expect(asks(page)).toHaveCount(0)
  await expect(page.getByRole('main')).toBeFocused()
  await expect(page.getByRole('region', { name: 'Unsent draft' })).toHaveCount(0)
  const sent = ['answer', { way: 'again', to: null, hint: 'Count them twice' }]
  expect(await did(page)).toEqual([sent, sent])
})

test('who gets it is picked beside its card: that chooses the card, and the arrows of the list choose no other one', async ({ page }) => {
  await open(page, 'failed')
  const who = asks(page).getByRole('button', { name: /Assignment/ })
  await who.focus()
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('listbox')).toBeVisible()
  await page.keyboard.press('Escape')
  for (const one of await asks(page).getByRole('radio').all()) await expect(one).not.toBeChecked()
  await who.focus()
  await page.keyboard.press('Enter')
  await page.getByRole('option', { name: 'agent-d' }).focus()
  await page.keyboard.press('Enter')
  await expect(way(page, 'Give it to somebody else')).toBeChecked()
  await expect(who).toContainText('agent-d')
  // What the orchestrator said was about somebody else.
  await expect(asks(page)).not.toContainText('knows databases')
  await press(page, 'Do that…')
  expect(await did(page)).toEqual([['answer', { way: 'give', to: 4, hint: '' }]])
})

const give = (page: Page) => way(page, 'Give it to somebody else')
const who1 = (page: Page) => asks(page).getByRole('button', { name: /Assignment/ })

test('it can’t be given to nobody: the button waits until somebody is chosen', async ({ page }) => {
  await open(page, 'failed')
  await page.evaluate(() => { window.lead.failed((now) => now && { ...now, suggest: null }) })
  await give(page).focus()
  await page.keyboard.press('Space')
  await expect(give(page)).toBeChecked()
  await expect(button(page, 'Do that…')).toHaveAccessibleDescription('Choose an agent first')
  await press(page, 'Do that…')
  expect(await did(page)).toEqual([])
  // Nobody comes in by themselves afterwards.
  await page.evaluate(() => { window.lead.failed((now) => now && { ...now, suggest: { who: 4, why: 'agent-d has time.' } }) })
  await expect(who1(page)).toContainText('Choose an agent')
  await press(page, 'Do that…')
  expect(await did(page)).toEqual([])
  await who1(page).focus()
  await page.keyboard.press('Enter')
  await page.getByRole('option', { name: 'agent-b' }).focus()
  await page.keyboard.press('Enter')
  await press(page, 'Do that…')
  expect(await did(page)).toEqual([['answer', { way: 'give', to: 2, hint: '' }]])
})

test('it goes to whoever stood there when the card was chosen, also if another one is proposed since', async ({ page }) => {
  await open(page, 'failed')
  await give(page).focus()
  await page.keyboard.press('Space')
  await page.evaluate(() => { window.lead.failed((now) => now && { ...now, suggest: { who: 4, why: 'agent-d has time.' } }) })
  await expect(who1(page)).toContainText('agent-a')
  await expect(asks(page)).not.toContainText('agent-d has time')
  await press(page, 'Do that…')
  expect(await did(page)).toEqual([['answer', { way: 'give', to: 1, hint: '' }]])
})

test('if the one who was chosen leaves the crew, the choice is taken back, and it says so', async ({ page }) => {
  await open(page, 'failed')
  await who1(page).focus()
  await page.keyboard.press('Enter')
  await page.getByRole('option', { name: 'agent-d' }).focus()
  await page.keyboard.press('Enter')
  await expect(give(page)).toBeChecked()
  await page.evaluate(() => { window.lead.crew((all) => all.filter(({ id }) => id !== 4)) })
  await expect(give(page)).not.toBeChecked()
  await expect(asks(page).locator('.lead-several-lost')).toHaveText('That agent is no longer in your crew. Choose another agent.')
  await expect(button(page, 'Do that…')).toBeDisabled()
  // Another choice is one, and then nothing is left to say.
  await give(page).focus()
  await page.keyboard.press('Space')
  await expect(asks(page).locator('.lead-several-lost')).toHaveText('')
  await press(page, 'Do that…')
  expect(await did(page)).toEqual([['answer', { way: 'give', to: 1, hint: '' }]])
})

test('an answer that the server has goes out no second time while the page still shows the question', async ({ page }) => {
  for (const [show, choice] of [['failed', 'Leave it out'], ['main', 'Revert pull request 36']] as const) {
    await open(page, show, { stays: '1', wait: '1' })
    await way(page, choice).focus()
    await page.keyboard.press('Space')
    await press(page, 'Do that…')
    await answer(page)
    await page.waitForFunction(() => (window as unknown as { did?: unknown[] }).did?.length === 1)
    await way(page, choice).focus()
    await page.keyboard.press('Space')
    await press(page, 'Do that…')
    expect(await did(page)).toHaveLength(1)
  }
})

test('“Pause” and “Stop everything” stand in their place on every page of a plan that runs', async ({ page }) => {
  for (const size of [BIG, SMALL]) {
    await page.setViewportSize(size)
    await open(page, 'run')
    const places = async () => Promise.all(['Pause', 'Stop everything'].map(async (name) => { const at = await button(page, name).boundingBox(); return [at?.x, at?.y, at?.width].map((one) => Math.round(one ?? 0)) }))
    const usual = await places()
    for (const show of ['failed', 'main', 'changed']) {
      await open(page, show)
      expect(await places()).toEqual(usual)
    }
  }
  await page.setViewportSize(BIG)
  for (const show of ['failed', 'main', 'changed']) {
    await open(page, show, { wait: '1' })
    await press(page, 'Pause')
    await answer(page, 'The database is busy.')
    await expect(page.getByText('Not paused. The database is busy.')).toBeVisible()
    await press(page, 'Pause')
    await answer(page)
    await expect(page.getByText(/^You paused this at 3:45 PM\./)).toBeVisible()
    await expect(button(page, 'Resume…')).toBeVisible()
    await press(page, 'Stop everything')
    await expect(page.getByRole('alertdialog')).toHaveCount(0)
    await answer(page)
    await expect(page.getByText(/^You stopped everything at 3:45 PM\./)).toBeVisible()
    await expect(whole(page)).toContainText('Asked to stop, because you opened them yourself')
    expect(await did(page)).toEqual(['pause', 'pause', 'stop everything'])
  }
})

test('the question is answered somewhere else while a hint is typed: the words are still there to copy', async ({ page }) => {
  await open(page, 'failed')
  await page.getByRole('textbox', { name: 'A hint' }).fill('Ask for one page at a')
  await page.evaluate(() => { window.lead.failed(() => null) })
  const lost = page.getByRole('region', { name: 'Unsent draft' })
  await expect(lost).toContainText('as a hint for TST-21, which isn’t asked about any more')
  await expect(lost).toContainText('Ask for one page at a')
})

test('a main branch that fails says what is held and for whom, and what can be done', async ({ page }) => {
  await open(page, 'main', { wait: '1' })
  await expect(asks(page)).toContainText('It has failed since pull request 36 was merged at 3:27 PM.Merges are paused until the checks pass.')
  await expect(asks(page).getByRole('link', { name: 'View on GitHub' })).toBeVisible()
  await expect(whole(page).locator('[data-key=TST-33]')).toHaveText(/agent-d.*Waits for the main branch/)
  await expect(asks(page).getByRole('radio')).toHaveCount(3)
  await expect(button(page, 'Do that…')).toBeDisabled()
  await expect(asks(page)).toContainText('Pick one first.')
  await way(page, 'Revert pull request 36').focus()
  await page.keyboard.press('Space')
  await expect(asks(page)).not.toContainText('Pick one first.')
  await press(page, 'Do that…')
  await page.keyboard.press('Enter')
  await answer(page)
  await expect(asks(page)).toHaveCount(0)
  expect(await did(page)).toEqual([['answer', 'take_back']])
})

test('while Nonlinear doesn’t answer a question can be looked at, and nothing is sent', async ({ page }) => {
  await open(page, 'main', { off: '1' })
  await way(page, 'Revert pull request 36').focus()
  await page.keyboard.press('Space')
  await expect(way(page, 'Revert pull request 36')).not.toBeChecked()
  expect(await did(page)).toEqual([])
})

// ---------------------------------------------------------------- The log

test('the log says when, what, who decided and why, and only the orchestrator’s words are quoted', async ({ page }) => {
  await open(page, 'log')
  const lines = page.getByRole('region', { name: 'Today' }).getByRole('listitem')
  await expect(lines).toHaveCount(8)
  await expect(lines.nth(0)).toHaveText(/3:02 PMSent TST-21 back for the third time“All 264 are there, but 9 comments came twice\.”agent-e$/)
  await expect(lines.nth(3)).toHaveText(/TST-40 was proven, and nothing else held them up\. Your yes allows 4 at once\.A rule$/)
  await expect(lines.nth(6)).toHaveText(/Said yes to the plan6 steps, at most 4 agents at once, for 7 days\.OYou$/)
  await expect(lines.nth(0).getByRole('link')).toHaveAttribute('href', '#log-43')
  await expect(page.getByRole('link', { name: 'Plan', exact: true }).last()).toHaveAttribute('href', '#plan')
})

// ---------------------------------------------------------------- The frame in which a yes is given

const frame = (page: Page) => page.getByRole('alertdialog', { name: 'Nonlinear asks you' })
/** A plan has to stand there for a moment before anybody can say yes to it. Only with a clock that goes. */
const look = (page: Page) => page.clock.runFor(700)
/** With room for all of the plan, so that there is nothing to scroll. */
const openYes = async (page: Page, more: Record<string, string> = {}) => {
  await page.setViewportSize(BIG)
  await open(page, 'yes', more, true)
  await expect(frame(page).locator('.lead-yes-first')).toHaveText('')
}
const usualCovers = { at_once: 4, free: 'in_its_copy', addresses: ['crates.io', 'npmjs.org'], merge: 'owner_presses', answers: true, yes_days: 7 }

test('the frame shows the whole plan, with who does and who checks each step', async ({ page }) => {
  await open(page, 'yes')
  const steps = frame(page).getByRole('list', { name: 'The steps' }).getByRole('listitem')
  await expect(steps).toHaveCount(6)
  await expect(steps.nth(1)).toHaveText(/^2Bring the issues overProven when: The count is the same on both sidesDone by agent-cCodexChecked by agent-aClaude, account 1$/)
  await expect(steps.nth(5)).toHaveText(/Done by agent-fCodexOChecked by You$/)
  await expect(frame(page)).toContainText('The 6 steps, in this order. Steps 2 to 4 side by side')
  await expect(frame(page)).toContainText('Each new copy of the code begins with npm ci')
  await expect(frame(page)).toContainText('Six steps like these used about 9% of one week’s plan.')
  expect(await lookOf(button(page, 'Yes, start'))).toEqual(await lookOf(button(page, 'New issue')))
  expect(await lookOf(button(page, 'Not now'))).not.toEqual(await lookOf(button(page, 'Yes, start')))
})

test('nothing in the frame has the keyboard at first, Enter does nothing in it, and Esc says no', async ({ page }) => {
  await openYes(page)
  expect(await frame(page).evaluate((one) => one.contains(document.activeElement))).toBe(false)
  await look(page)
  await button(page, 'Yes, start').focus()
  await page.keyboard.press('Enter')
  await expect(frame(page)).toBeVisible()
  expect(await did(page)).toEqual([])
  // Esc in a list only closes the list.
  await frame(page).getByRole('button', { name: /Merging/ }).focus()
  await page.keyboard.press('Space')
  await expect(page.getByRole('listbox')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('listbox')).toHaveCount(0)
  await expect(frame(page)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(frame(page)).toHaveCount(0)
  expect(await did(page)).toEqual(['no'])
})

test('a yes is for the plan that stands there and for what was chosen, once', async ({ page }) => {
  await openYes(page, { wait: '1' })
  await frame(page).getByRole('button', { name: /The internet/ }).focus()
  await page.keyboard.press('Space')
  await page.getByRole('option', { name: 'crates.io' }).focus()
  await page.keyboard.press('Space')
  await page.keyboard.press('Escape')
  await expect(frame(page).getByRole('button', { name: /The internet/ })).toHaveText('npmjs.org')
  await frame(page).getByRole('button', { name: /Approval expires/ }).focus()
  await page.keyboard.press('Space')
  await page.getByRole('option', { name: 'When the goal is done' }).focus()
  await page.keyboard.press('Enter')
  await look(page)
  await button(page, 'Yes, start').focus()
  await page.keyboard.press('Space')
  await page.keyboard.press('Space')
  const sent = ['yes', 'seal-1', { ...usualCovers, addresses: ['npmjs.org'], yes_days: null }]
  expect(await did(page)).toEqual([sent])
  await answer(page, 'The plan was changed a moment ago. Look at it again.')
  await expect(frame(page)).toContainText('Nothing has started. The plan was changed a moment ago. Look at it again.')
  await expect(button(page, 'Yes, start')).toBeFocused()
})

test('a plan that is longer than the frame has to be seen to its end, and another plan anew', async ({ page }) => {
  await page.setViewportSize(SMALL)
  await open(page, 'yes', {}, true)
  const yes = button(page, 'Yes, start')
  const steps = frame(page).getByRole('group', { name: 'The plan' })
  await expect(frame(page).locator('.lead-yes-first')).toHaveText('Scroll to the end first.')
  await look(page)
  await yes.focus()
  await page.keyboard.press('Space')
  expect(await did(page)).toEqual([])
  await steps.focus()
  await page.keyboard.press('End')
  await frame(page).getByRole('group', { name: 'What you’re approving' }).focus()
  await page.keyboard.press('End')
  await expect(frame(page).locator('.lead-yes-first')).toHaveText('')
  // One word changes, far above what is in sight, and nothing gets longer. Nobody has read that plan.
  await page.evaluate(() => { window.lead.shown((now) => ({ ...now, seal: 'seal-2', plan: { ...now.plan, pieces: now.plan.pieces.map((one, i) => (i === 0 ? { ...one, title: one.title.replace('Save', 'Send') } : one)) } })) })
  await expect(frame(page)).toContainText('Send a full copy of the old tracker')
  await expect.poll(() => steps.evaluate((one) => one.scrollTop)).toBe(0)
  await expect(frame(page).locator('.lead-yes-first')).toHaveText('Scroll to the end first.')
  await look(page)
  await yes.focus()
  await page.keyboard.press('Space')
  expect(await did(page)).toEqual([])
})

test('a letter that nobody can see is written out in the frame', async ({ page }) => {
  await open(page, 'yes')
  await page.evaluate(() => { window.lead.shown((now) => ({ ...now, ready: 'npm ci\u202e' })) })
  await expect(frame(page)).toContainText('npm ci[U+202E]')
})

test('in the frame no text hides a letter: the goal, the wishes, the steps, names, accounts and addresses', async ({ page }) => {
  await open(page, 'yes')
  await page.evaluate(() => {
    const hide = (text: string) => `${text} ✅\u202e`
    window.lead.shown((now) => ({
      ...now,
      ready: hide('ready'),
      goal: { ...now.goal, text: hide('goal'), done_means: [{ id: 1, text: hide('goal proof') }], wishes: [{ said: 1, text: hide('wish'), at: 0 }] },
      covers: { ...now.covers, addresses: [hide('address')] },
      plan: { ...now.plan, pieces: now.plan.pieces.slice(0, 1).map((one) => ({ ...one, title: hide('title'), done_means: [hide('proof'), hide('second proof')], who: 1, checked_by: 2 })) },
    }))
    window.lead.crew((all) => all.map((one) => ({ ...one, name: hide(one.name), account: hide('account') })))
  })
  await expect(frame(page)).toContainText('goal ✅[U+202E]')
  for (const text of ['ready', 'goal proof', 'wish', 'address', 'title', 'proof', 'second proof', 'agent-a', 'agent-b', 'account']) await expect(frame(page)).toContainText(`${text} ✅[U+202E]`)
  await frame(page).getByRole('button', { name: /The internet/ }).focus()
  await page.keyboard.press('Space')
  await expect(page.getByRole('option')).toHaveText(['address ✅[U+202E]'])
  // Not in what only VoiceOver reads, or what a pointer brings up, either.
  const said = await page.locator('.lead-yes, .lead-yes *, .pop-lines *').evaluateAll((all) => all.map((one) => [one.textContent, ...['aria-label', 'aria-description', 'title', 'alt'].map((name) => one.getAttribute(name))].join()).join())
  expect(said).not.toContain('\u202e')
})

test('another plan is another question: nothing that was chosen for the last one goes along', async ({ page }) => {
  await openYes(page)
  const pick = async (what: RegExp, option: string | RegExp, staysOpen = false) => {
    await frame(page).getByRole('button', { name: what }).focus()
    await page.keyboard.press('Space')
    await page.getByRole('option', { name: option }).first().focus()
    await page.keyboard.press('Space')
    // Only the list with several answers stays open. Esc would close the frame after any other.
    if (staysOpen) await page.keyboard.press('Escape')
    await expect(page.getByRole('listbox')).toHaveCount(0)
  }
  await pick(/The internet/, 'crates.io', true)
  await pick(/Without asking/, /^Everything Also/)
  await expect(frame(page).getByRole('button', { name: /The internet/ })).toHaveText('npmjs.org')
  await page.evaluate(() => { window.lead.shown((now) => ({ ...now, seal: 'seal-2', covers: { ...now.covers, addresses: ['pypi.org'], free: 'asks_all' } })) })
  await expect(frame(page).getByRole('button', { name: /The internet/ })).toHaveText('pypi.org')
  // Nor does it come back with the first thing that is chosen for the new one.
  await pick(/Merging/, /^Automatically/)
  await look(page)
  await button(page, 'Yes, start').focus()
  await page.keyboard.press('Space')
  expect(await did(page)).toEqual([['yes', 'seal-2', { ...usualCovers, addresses: ['pypi.org'], free: 'asks_all', merge: 'by_itself' }]])
})

test('while a yes is on its way Esc and “Not now” say no no, and the frame stays', async ({ page }) => {
  await openYes(page, { wait: '1' })
  await look(page)
  await button(page, 'Yes, start').focus()
  await page.keyboard.press('Space')
  await page.keyboard.press('Escape')
  await expect(frame(page)).toBeVisible()
  await expect(button(page, 'Not now')).toBeDisabled()
  expect(await did(page)).toHaveLength(1)
  await answer(page, 'The plan was changed a moment ago.')
  await expect(frame(page)).toContainText('The plan was changed a moment ago.')
  await page.keyboard.press('Escape')
  await expect(frame(page)).toHaveCount(0)
  expect((await did(page)).at(-1)).toBe('no')
})

test('after the frame has closed the title of the plan has the focus', async ({ page }) => {
  const title = page.locator('.lead-top h2')
  for (const close of ['Esc at once', 'Esc', 'Not now', 'Yes, start']) {
    await openYes(page)
    await look(page)
    // At first nothing has the focus.
    if (close !== 'Esc at once') await button(page, close === 'Esc' ? 'Not now' : close).focus()
    await page.keyboard.press(close.startsWith('Esc') ? 'Escape' : 'Space')
    await expect(frame(page)).toHaveCount(0)
    await expect(title).toBeFocused()
  }
})

test('right after the plan has changed a press says no yes', async ({ page }) => {
  await openYes(page)
  await look(page)
  await button(page, 'Yes, start').focus()
  // From here on no time goes by for the page, however long this takes.
  await standStill(page)
  await page.evaluate(() => { window.lead.shown((now) => ({ ...now, seal: 'seal-2', ready: 'npm ci --all' })) })
  await expect(frame(page)).toContainText('npm ci --all')
  await expect(frame(page).locator('.lead-yes-first')).toHaveText('')
  await page.keyboard.press('Space')
  expect(await did(page)).toEqual([])
  await look(page)
  await page.keyboard.press('Space')
  expect(await did(page)).toEqual([['yes', 'seal-2', usualCovers]])
})

test('in the smallest window the plan has the room, and the chat is one press away', async ({ page }) => {
  await page.setViewportSize(SMALL)
  await open(page, 'plan')
  await expect(panel(page)).toBeHidden()
  await press(page, 'Discuss plan')
  expect(await did(page)).toEqual(['talk'])
  await expect(panel(page)).toBeVisible()
  await expect(field(page)).toBeFocused()
  await press(page, 'Close the panel')
  await expect(panel(page)).toBeHidden()
  await expect(button(page, 'Discuss plan')).toBeFocused()
  // What writes into the chat opens it in the narrow window with those words in its line.
  await press(page, 'Add a step')
  await expect.poll(() => did(page)).toEqual(['talk', ['write', 'Add a step: '], 'talk'])
  await expect(panel(page)).toBeVisible()
  await expect(field(page)).toBeFocused()
  await expect(field(page)).toHaveValue('Add a step: ')

  // The same for "Edit plan" on a running plan.
  await open(page, 'run')
  await expect(panel(page)).toBeHidden()
  await press(page, 'Edit plan')
  await expect(panel(page)).toBeVisible()
  await expect(field(page)).toBeFocused()
  await expect(field(page)).toHaveValue('Change the plan: ')
})

test('an issue that an answer speaks of goes while its link has the focus: the next one has it then', async ({ page }) => {
  await open(page, 'board')
  const now = panel(page).getByRole('list', { name: 'How it is now' })
  await now.getByRole('link').first().focus()
  await page.evaluate(() => { window.lead.issues((all) => all.filter(({ id }) => id !== 'TST-21')) })
  await expect(now.getByRole('listitem').nth(1)).toBeFocused()
  await expect(now.getByRole('listitem').nth(1)).toContainText('TST-34')
  await expect(now.getByRole('listitem').first()).toHaveText(/TST-21\s*Not found here/)
})

test('in the smallest window everything is in sight that the drawings show', async ({ page }) => {
  await page.setViewportSize(SMALL)
  const bottom = (one: Locator) => one.evaluate((it) => it.getBoundingClientRect().bottom)
  const bar = () => page.locator('.lead-bar').evaluate((it) => it.getBoundingClientRect().top)
  // The last note with what is said beside it, above the bar.
  await open(page, 'notes')
  expect.soft(await bottom(page.getByRole('list', { name: 'What was found' }))).toBeLessThanOrEqual(await bar())
  await open(page, 'goal')
  expect.soft(await bottom(button(page, /More options/))).toBeLessThanOrEqual(await bar())
  // The chat stands at its end, on a page that has just come and once it is opened.
  for (const isClosed of [false, true]) {
    await open(page, 'board', isClosed ? { closed: '1' } : {})
    if (isClosed) await press(page, 'Ask about this')
    await expect.soft.poll(() => panel(page).locator('.chat-said').evaluate((it) => it.scrollHeight - it.scrollTop - it.clientHeight)).toBeLessThanOrEqual(1)
  }
  // One line, with its mark right before the words.
  await open(page, 'main')
  const waits = whole(page).locator('[data-key=TST-33] .lead-piece-state')
  expect.soft(await waits.evaluate((it) => {
    const words = document.createRange()
    words.selectNodeContents(it.lastElementChild ?? it)
    const at = words.getBoundingClientRect()
    return { isOneLine: at.height < 24, isBesideItsMark: at.left - (it.firstElementChild?.getBoundingClientRect().right ?? 0) < 8 }
  })).toEqual({ isOneLine: true, isBesideItsMark: true })
  for (const size of [SMALL, BIG]) {
    await page.setViewportSize(size)
    await open(page, 'failed')
    await page.evaluate(() => { window.lead.failed((now) => now && { ...now, suggest: null }) })
    await expect(who1(page)).toContainText('Choose an agent')
    expect.soft(await who1(page).locator('.picker-words').evaluate((it) => it.scrollWidth - it.clientWidth)).toBeLessThanOrEqual(0)
  }
})

// ---------------------------------------------------------------- What is easily lost, or said wrongly

const AWAY = 'Unavailable while Nonlinear isn’t responding'
const away = (page: Page, why: string | null = AWAY) => page.evaluate((words) => { window.lead.off(words) }, why)

test('a second line of the command for a new copy is never shown as a part of the first', async ({ page }) => {
  await open(page, 'yes')
  await page.evaluate(() => { window.lead.shown((now) => ({ ...now, ready: 'npm ci # setup\nrm -rf build\r\tnow' })) })
  await expect(frame(page).locator('code')).toHaveText('npm ci # setup[U+000A]rm -rf build[U+000D][U+0009]now')
})

test('Esc in a line of a goal shows what was there, and the typed words can come back', async ({ page }) => {
  await open(page, 'goal')
  await lines(page).nth(1).fill('No comment is missing')
  await page.keyboard.press('Escape')
  await expect(lines(page).nth(1)).toHaveValue('No comment, label or person is missing')
  await expect(page.getByText('Draft discarded')).toBeVisible()
  await want(page).fill('Lose nothing')
  await page.keyboard.press('Escape')
  await expect(want(page)).toHaveValue('Move everything out of the old tracker, with nothing lost')
  await press(page, 'Undo')
  await expect(lines(page).nth(1)).toHaveValue('No comment is missing')
  await expect(want(page)).toHaveValue('Lose nothing')
  // They come back with what stood there, so they can be saved without a question.
  await lines(page).nth(1).focus()
  await page.keyboard.press('Enter')
  expect((await did(page)).at(-1)).toEqual(['save', 'goal 4 line 42', 'No comment, label or person is missing', 'No comment is missing'])
})

test('while Nonlinear doesn’t answer no key throws away what stands in a goal, and nothing is sent', async ({ page }) => {
  await open(page, 'goal')
  await lines(page).nth(1).fill('No comment is missing')
  await away(page)
  for (const key of ['Escape', 'Enter', 'Escape', 'Tab']) await page.keyboard.press(key)
  await expect(lines(page).nth(1)).toHaveValue('No comment is missing')
  await want(page).focus()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Enter')
  expect(await did(page)).toEqual([])
  await away(page, null)
  await lines(page).nth(1).focus()
  await page.keyboard.press('Enter')
  expect(await did(page)).toHaveLength(1)
})

test('while Nonlinear doesn’t answer the panel beside an issue can be opened, read and closed', async ({ page }) => {
  await open(page, 'issue', { off: '1', closed: '1' })
  await press(page, 'Ask about this')
  await expect(panel(page)).toBeVisible()
  await press(page, 'Open in Chats')
  await press(page, 'More about agent-e')
  await expect(page.getByRole('menu')).toBeVisible()
  await page.keyboard.press('Escape')
  await press(page, 'Close the panel')
  await expect(panel(page)).toHaveCount(0)
})

test('in the smallest window the page has the focus once the frame has closed', async ({ page }) => {
  await page.setViewportSize(SMALL)
  for (const isIn of [false, true]) {
    await open(page, 'yes')
    if (isIn) await button(page, 'Not now').focus()
    await page.keyboard.press('Escape')
    await expect(frame(page)).toHaveCount(0)
    await expect(page.getByRole('main')).toBeFocused()
  }
})

test('nobody who isn’t in the crew any more can mend the main branch, or try once more', async ({ page }) => {
  await open(page, 'main')
  await way(page, 'Let agent-a mend it first').focus()
  await page.keyboard.press('Space')
  await page.evaluate(() => { window.lead.crew((all) => all.filter(({ id }) => id !== 1)) })
  await expect(way(page, /mend it first/)).toHaveCount(0)
  await expect(asks(page).locator('.lead-several-lost')).toHaveText('That agent is no longer in your crew. Choose another agent.')
  await expect(button(page, 'Do that…')).toBeDisabled()

  await open(page, 'failed')
  await way(page, /^Let agent-c try once more/).focus()
  await page.keyboard.press('Space')
  await page.evaluate(() => { window.lead.crew((all) => all.filter(({ id }) => id !== 3)) })
  await expect(way(page, /try once more/)).toBeDisabled()
  await expect(way(page, /try once more/)).not.toBeChecked()
  await expect(asks(page).locator('.lead-several-lost')).toHaveText('That agent is no longer in your crew. Choose another agent.')
  await expect(button(page, 'Do that…')).toBeDisabled()
  await expect(asks(page)).toContainText('Somebody who isn’t in the crew worked on')
})

test('with one agent at a time nothing is said to go side by side, and a smaller cap or shared agent never overstates it', async ({ page }) => {
  await openYes(page)
  await expect(frame(page)).toContainText('Steps 2 to 4 side by side')
  await frame(page).getByRole('button', { name: /Concurrent agents/ }).focus()
  await page.keyboard.press('Space')
  await page.getByRole('option', { name: 'At most 2', exact: true }).focus()
  await page.keyboard.press('Space')
  await expect(frame(page)).toContainText('Steps 2 to 4, 2 at once')
  await expect(frame(page)).not.toContainText('Steps 2 to 4 side by side')
  await frame(page).getByRole('button', { name: /Concurrent agents/ }).focus()
  await page.keyboard.press('Space')
  await page.getByRole('option', { name: 'At most 1', exact: true }).focus()
  await page.keyboard.press('Space')
  await expect(frame(page)).not.toContainText('side by side')
  // The choice itself is called "Concurrent agents".
  await expect(frame(page)).not.toContainText(/, \d+ at once/)
  // One agent owning two pieces in the same wave runs them one after the other.
  await page.evaluate(() => {
    window.lead.shown((now) => ({
      ...now,
      seal: 'seal-shared',
      plan: { ...now.plan, pieces: now.plan.pieces.map((one, i) => (i === 2 ? { ...one, who: 3 } : one)) },
    }))
  })
  await expect(frame(page)).toContainText('Steps 2 to 4, 2 at once')
  await open(page, 'plan')
  await page.evaluate(() => { window.lead.plan((now) => ({ ...now, at_once: 1 })) })
  await expect(whole(page).getByRole('heading').nth(1)).toHaveText('Then one after the other')
})

test('when displayed crew details change while the frame is open, choices are forgotten and reading starts anew', async ({ page }) => {
  await openYes(page)
  await frame(page).getByRole('button', { name: /The internet/ }).focus()
  await page.keyboard.press('Space')
  await page.getByRole('option', { name: 'crates.io' }).focus()
  await page.keyboard.press('Space')
  await page.keyboard.press('Escape')
  await frame(page).getByRole('button', { name: /Approval expires/ }).focus()
  await page.keyboard.press('Space')
  await page.getByRole('option', { name: 'When the goal is done' }).focus()
  await page.keyboard.press('Enter')
  await look(page)
  await standStill(page)
  // Unshown crew fields and unrelated crew members don't disturb choices.
  await page.evaluate(() => {
    window.lead.crew((all) => [
      ...all.map((one) => (one.id === 3 ? { ...one, on_shift: !one.on_shift, strengths: 'Changed' } : one)),
      { id: 99, name: 'agent-x', family: 'model', portrait: null, strengths: '', account: 'Codex', teams: [], teams_in_trash: [], on_shift: true },
    ])
  })
  await expect(frame(page).getByRole('button', { name: /The internet/ })).toHaveText('npmjs.org')
  await expect(frame(page).getByRole('button', { name: /Approval expires/ })).toHaveText('When the goal is done')
  // A shown account changes: choices reset and the 600 ms read delay begins anew.
  await page.evaluate(() => {
    window.lead.crew((all) => all.map((one) => (one.id === 3 ? { ...one, account: 'Claude, account 2' } : one)))
  })
  await expect(frame(page).getByRole('button', { name: /The internet/ })).toHaveText('crates.io, npmjs.org')
  await expect(frame(page).getByRole('button', { name: /Approval expires/ })).toHaveText('In 7 days')
  await button(page, 'Yes, start').focus()
  await page.keyboard.press('Space')
  expect(await did(page)).toEqual([])
  await look(page)
  await page.keyboard.press('Space')
  expect(await did(page)).toEqual([['yes', 'seal-1', usualCovers]])
})

test('in a small window, a displayed crew change requires scrolling to the end again', async ({ page }) => {
  await page.setViewportSize(SMALL)
  await open(page, 'yes', {}, true)
  const steps = frame(page).getByRole('group', { name: 'The plan' })
  await steps.focus()
  await page.keyboard.press('End')
  await frame(page).getByRole('group', { name: 'What you’re approving' }).focus()
  await page.keyboard.press('End')
  await expect(frame(page).locator('.lead-yes-first')).toHaveText('')
  await page.evaluate(() => {
    window.lead.crew((all) => all.map((one) => (one.id === 3 ? { ...one, name: 'agent-z' } : one)))
  })
  await expect(frame(page)).toContainText('agent-z')
  await expect.poll(() => steps.evaluate((one) => one.scrollTop)).toBe(0)
  await expect(frame(page).locator('.lead-yes-first')).toHaveText('Scroll to the end first.')
})

test('the frame shows the goal’s Done means, folds more than three lines, and requires unfolding them', async ({ page }) => {
  await openYes(page)
  await expect(frame(page)).toContainText('Done means: All 264 issues are here, closed ones too; No comment, label or person is missing; The list of what is missing is empty')
  // Four lines start folded, and Yes waits until they are opened (even when all steps fit on screen).
  await page.evaluate(() => {
    window.lead.shown((now) => ({
      ...now,
      seal: 'seal-4',
      plan: { ...now.plan, pieces: now.plan.pieces.slice(0, 3) },
      goal: {
        ...now.goal,
        done_means: [
          ...now.goal.done_means,
          { id: 44, text: 'No hidden character\u202e stays unseen' },
        ],
      },
    }))
  })
  const toggle = frame(page).getByRole('button', { name: 'Done means (4 lines)' })
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await expect(frame(page)).not.toContainText('No hidden character')
  await expect(frame(page).locator('.lead-yes-first')).toHaveText('Open “Done means” first.')
  await look(page)
  await button(page, 'Yes, start').focus()
  await page.keyboard.press('Space')
  expect(await did(page)).toEqual([])
  await toggle.focus()
  await page.keyboard.press('Space')
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  await expect(frame(page)).toContainText('No hidden character[U+202E] stays unseen')
  await expect(frame(page).locator('.lead-yes-first')).toHaveText('')
  await button(page, 'Yes, start').focus()
  await page.keyboard.press('Space')
  expect(await did(page)).toEqual([['yes', 'seal-4', usualCovers]])
})

test('unfolding long goal Done means that overflow the frame also requires scrolling to the end', async ({ page }) => {
  await openYes(page)
  await page.evaluate(() => {
    window.lead.shown((now) => ({
      ...now,
      seal: 'seal-12',
      goal: {
        ...now.goal,
        done_means: Array.from({ length: 12 }, (_, i) => ({ id: 100 + i, text: `Goal proof line ${String(i + 1)}` })),
      },
    }))
  })
  const manyToggle = frame(page).getByRole('button', { name: 'Done means (12 lines)' })
  await expect(frame(page).locator('.lead-yes-first')).toHaveText('Open “Done means” first.')
  await manyToggle.focus()
  await page.keyboard.press('Space')
  await expect(frame(page).locator('.lead-yes-first')).toHaveText('Scroll to the end first.')
  await frame(page).getByRole('group', { name: 'The plan' }).focus()
  await page.keyboard.press('End')
  await expect(frame(page).locator('.lead-yes-first')).toHaveText('')
  await look(page)
  await button(page, 'Yes, start').focus()
  await page.keyboard.press('Space')
  expect(await did(page)).toEqual([['yes', 'seal-12', usualCovers]])
})

test('opening and closing long Done means, or double-pressing it, never unlocks Yes without scrolling to the end', async ({ page }) => {
  for (const [size, expectedClosed] of [[BIG, 'Open “Done means” first.'], [SMALL, 'Open “Done means” and scroll to the end first.']] as const) {
    await page.setViewportSize(size)
    await open(page, 'yes', {}, true)
    await page.evaluate(() => {
      window.lead.shown((now) => ({
        ...now,
        seal: 'seal-12',
        goal: {
          ...now.goal,
          done_means: Array.from({ length: 40 }, (_, i) => ({ id: 100 + i, text: `Goal proof line ${String(i + 1)}` })),
        },
      }))
    })
    const toggle = frame(page).getByRole('button', { name: 'Done means (40 lines)' })
    const status = frame(page).locator('.lead-yes-first')
    const yes = button(page, 'Yes, start')
    const steps = frame(page).getByRole('group', { name: 'The plan' })
    await expect(status).toHaveText(expectedClosed)
    // Past both A_LOOK (600 ms) and the pointer guard (1500 ms).
    await page.clock.runFor(1600)

    // Open and close at once by keyboard without scrolling.
    await toggle.focus()
    await page.keyboard.press('Space')
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')
    await expect(status).toHaveText('Scroll to the end of “Done means” first.')
    await page.keyboard.press('Space')
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await expect(status).toHaveText(expectedClosed)
    await yes.focus()
    await page.keyboard.press('Space')
    expect(await did(page)).toEqual([])

    // The second half of a double press does nothing, so the lines stay open.
    await pointAt(page, toggle)
    await twice(page, 80)
    await expect(status).toHaveText('Scroll to the end of “Done means” first.')
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')
    await yes.focus()
    await page.keyboard.press('Space')
    expect(await did(page)).toEqual([])
    await toggle.focus()
    await page.keyboard.press('Space')
    await expect(status).toHaveText(expectedClosed)

    // In the small window, scrolling only the folded plan and covers still does not unlock Yes.
    if (size === SMALL) {
      await steps.focus()
      await page.keyboard.press('End')
      await frame(page).getByRole('group', { name: 'What you’re approving' }).focus()
      await page.keyboard.press('End')
      await expect(status).toHaveText('Open “Done means” first.')
      await yes.focus()
      await page.keyboard.press('Space')
      expect(await did(page)).toEqual([])
    }

    // The lines count as read once their own end has been in sight for a look.
    const last = frame(page).getByRole('list', { name: 'Done means' }).getByRole('listitem').last()
    const toLast = () => last.evaluate((one) => { one.scrollIntoView({ block: 'end' }) })
    await standStill(page)
    await toggle.focus()
    await page.keyboard.press('Space')
    await expect(status).toHaveText('Scroll to the end of “Done means” first.')
    await toLast()
    await expect(status).toHaveText('Read “Done means” first.')
    await page.clock.runFor(500)
    await steps.focus()
    await page.keyboard.press('Home')
    await expect(status).toHaveText('Scroll to the end of “Done means” first.')
    await look(page)
    await expect(status).toHaveText('Scroll to the end of “Done means” first.')
    await toLast()
    await expect(status).toHaveText('Read “Done means” first.')
    await yes.focus()
    await page.keyboard.press('Space')
    expect(await did(page)).toEqual([])
    await look(page)
    await expect(status).toHaveText('Scroll to the end first.')
    await steps.focus()
    await page.keyboard.press('End')
    await expect(status).toHaveText('')
    await yes.focus()
    await page.keyboard.press('Space')
    expect(await did(page)).toEqual([['yes', 'seal-12', usualCovers]])
  }
})

test('at the end of the steps, the lines of Done means above them are still unread, and the way back to them is said', async ({ page }) => {
  // A bit lower than the smallest window, so that both sides have to be scrolled.
  await page.setViewportSize({ ...SMALL, height: 560 })
  await open(page, 'yes', {}, true)
  await page.evaluate(() => {
    window.lead.shown((now) => ({
      ...now,
      seal: 'seal-25',
      plan: { ...now.plan, pieces: [...now.plan.pieces, ...now.plan.pieces.slice(0, 3).map((one) => ({ ...one, key: `${one.key}-again`, after: [] }))] },
      goal: { ...now.goal, done_means: Array.from({ length: 25 }, (_, i) => ({ id: 100 + i, text: `Goal proof line ${String(i + 1)}` })) },
    }))
  })
  const status = frame(page).locator('.lead-yes-first')
  const yes = button(page, 'Yes, start')
  const steps = frame(page).getByRole('group', { name: 'The plan' })
  const last = frame(page).getByRole('list', { name: 'Done means' }).getByRole('listitem').last()
  await standStill(page)
  await look(page)
  await button(page, 'Done means (25 lines)').focus()
  await page.keyboard.press('Space')
  await expect(status).toHaveText('Scroll to the end of “Done means” first.')

  // Past the lines to the end of the steps: nobody has read them, however long somebody stays there.
  await steps.focus()
  await page.keyboard.press('End')
  await expect(last).not.toBeInViewport()
  await expect.poll(() => steps.evaluate((one) => one.scrollTop + one.clientHeight >= one.scrollHeight - 2)).toBe(true)
  await look(page)
  await expect(status).toHaveText('Scroll to the end of “Done means” first.')
  await yes.focus()
  await page.keyboard.press('Space')
  expect(await did(page)).toEqual([])

  // Back to them. What is missing after that is named by the title that it has in the frame.
  await last.evaluate((one) => { one.scrollIntoView({ block: 'end' }) })
  await expect(status).toHaveText('Read “Done means” first.')
  await look(page)
  await expect(status).toHaveText('Scroll to the end of “What you’re approving” first.')
  await frame(page).getByRole('group', { name: 'What you’re approving' }).focus()
  await page.keyboard.press('End')
  await expect(status).toHaveText('')
  await yes.focus()
  await page.keyboard.press('Space')
  expect(await did(page)).toEqual([['yes', 'seal-25', usualCovers]])
})

test('when everything fits with Done means open, it counts as read after a look, and never by a quick double press', async ({ page }) => {
  const fourLines = (seal: string) => {
    window.lead.shown((now) => ({
      ...now,
      seal,
      plan: { ...now.plan, pieces: now.plan.pieces.slice(0, 3) },
      goal: {
        ...now.goal,
        done_means: [...now.goal.done_means, { id: 44, text: 'Fits in the window even unfolded' }],
      },
    }))
  }

  // Opened and closed at once with the keys: nobody has read it, however long they wait then.
  await openYes(page)
  await page.evaluate(fourLines, 'seal-4-a')
  const toggle = frame(page).getByRole('button', { name: 'Done means (4 lines)' })
  const status = frame(page).locator('.lead-yes-first')
  const yes = button(page, 'Yes, start')
  await expect(status).toHaveText('Open “Done means” first.')
  await standStill(page)
  await look(page)
  await toggle.focus()
  await page.keyboard.press('Space')
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  await expect(status).toHaveText('Read “Done means” first.')
  await page.clock.runFor(80)
  await page.keyboard.press('Space')
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await expect(status).toHaveText('Open “Done means” first.')
  await look(page)
  await expect(status).toHaveText('Open “Done means” first.')
  await yes.focus()
  await page.keyboard.press('Space')
  expect(await did(page)).toEqual([])

  // Open for as long as a look takes, it stays read when it is folded again.
  await toggle.focus()
  await page.keyboard.press('Space')
  await page.clock.runFor(500)
  await expect(status).toHaveText('Read “Done means” first.')
  await yes.focus()
  await page.keyboard.press('Space')
  expect(await did(page)).toEqual([])
  await page.clock.runFor(200)
  await expect(status).toHaveText('')
  await toggle.focus()
  await page.keyboard.press('Space')
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await expect(status).toHaveText('')
  await yes.focus()
  await page.keyboard.press('Space')
  expect(await did(page)).toEqual([['yes', 'seal-4-a', usualCovers]])

  // The second half of a double press does nothing. The lines stay open, and have to be read.
  await openYes(page)
  await page.evaluate(fourLines, 'seal-4-b')
  await expect(status).toHaveText('Open “Done means” first.')
  await standStill(page)
  await page.clock.runFor(1600)
  await pointAt(page, toggle)
  await twice(page, 80)
  await expect(status).toHaveText('Read “Done means” first.')
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  await yes.focus()
  await page.keyboard.press('Space')
  expect(await did(page)).toEqual([])
  await look(page)
  await expect(status).toHaveText('')
  await page.keyboard.press('Space')
  expect(await did(page)).toEqual([['yes', 'seal-4-b', usualCovers]])
})

test('reverting a displayed crew change does not bring back forgotten choices, Done means, or a previous yes', async ({ page }) => {
  await openYes(page, { stays: '1' })
  await page.evaluate(() => {
    window.lead.shown((now) => ({
      ...now,
      seal: 'seal-revert',
      plan: { ...now.plan, pieces: now.plan.pieces.slice(0, 3) },
      goal: {
        ...now.goal,
        done_means: [...now.goal.done_means, { id: 44, text: 'Nothing comes back after a revert' }],
      },
    }))
  })
  const toggle = frame(page).getByRole('button', { name: 'Done means (4 lines)' })
  const status = frame(page).locator('.lead-yes-first')
  const yes = button(page, 'Yes, start')

  // On A: override Covers, unfold Done means, and send a yes (stays open because stays=1).
  await frame(page).getByRole('button', { name: /Without asking/ }).focus()
  await page.keyboard.press('Space')
  await page.getByRole('option', { name: /^Everything Also/ }).first().focus()
  await page.keyboard.press('Space')
  await expect(page.getByRole('listbox')).toHaveCount(0)
  await frame(page).getByRole('button', { name: /Merging/ }).focus()
  await page.keyboard.press('Space')
  await page.getByRole('option', { name: /^Automatically/ }).first().focus()
  await page.keyboard.press('Space')
  await expect(page.getByRole('listbox')).toHaveCount(0)
  await toggle.focus()
  await page.keyboard.press('Space')
  await expect(status).toHaveText('')
  await look(page)
  await yes.focus()
  await page.keyboard.press('Space')
  expect(await did(page)).toEqual([['yes', 'seal-revert', { ...usualCovers, free: 'everything', merge: 'by_itself' }]])
  await expect(button(page, 'Not now')).toBeDisabled()

  // A -> B: a displayed crew member's account changes.
  await page.evaluate(() => {
    window.lead.crew((all) => all.map((one) => (one.id === 3 ? { ...one, account: 'Claude, account 2' } : one)))
  })
  await expect(frame(page).getByRole('button', { name: /Without asking/ })).toHaveText('Everything in its own copy')
  await expect(frame(page).getByRole('button', { name: /Merging/ })).toHaveText('Approve each merge')
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await expect(status).toHaveText('Open “Done means” first.')
  await expect(button(page, 'Not now')).toBeEnabled()

  // B -> A: reverting that change must not resurrect old Covers, Done means, or taken state.
  await standStill(page)
  await page.evaluate(() => {
    window.lead.crew((all) => all.map((one) => (one.id === 3 ? { ...one, account: 'Codex' } : one)))
  })
  await expect(frame(page).getByRole('button', { name: /Without asking/ })).toHaveText('Everything in its own copy')
  await expect(frame(page).getByRole('button', { name: /Merging/ })).toHaveText('Approve each merge')
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await expect(status).toHaveText('Open “Done means” first.')
  await expect(button(page, 'Not now')).toBeEnabled()

  // Open Done means again. It has to be read anew too, for as long as a look takes.
  await toggle.focus()
  await page.keyboard.press('Space')
  await expect(status).toHaveText('Read “Done means” first.')
  await yes.focus()
  await page.keyboard.press('Space')
  expect(await did(page)).toHaveLength(1)
  await look(page)
  await expect(status).toHaveText('')
  await expect(yes).not.toHaveAttribute('data-pending', 'true')
  await page.keyboard.press('Space')
  expect(await did(page)).toEqual([
    ['yes', 'seal-revert', { ...usualCovers, free: 'everything', merge: 'by_itself' }],
    ['yes', 'seal-revert', usualCovers],
  ])
})

test('with so few lines that nothing is folded any more, the focus goes from the button to the plan', async ({ page }) => {
  await openYes(page)
  const lines = (count: number) => page.evaluate((count) => {
    window.lead.shown((now) => ({ ...now, goal: { ...now.goal, done_means: Array.from({ length: count }, (_, i) => ({ id: 100 + i, text: `Goal proof line ${String(i + 1)}` })) } }))
  }, count)
  await lines(5)
  await button(page, 'Done means (5 lines)').focus()
  await lines(3)
  await expect(frame(page)).toContainText('Done means: Goal proof line 1; Goal proof line 2; Goal proof line 3')
  await expect(frame(page).getByRole('group', { name: 'The plan' })).toBeFocused()
})

test('what a new size of the window hides never keeps or loses the focus, in both directions', async ({ page }) => {
  const title = page.locator('.lead-top h2')
  // The button to the chat goes when there is room for the chat.
  await page.setViewportSize(SMALL)
  await open(page, 'plan', { tabs: '1' })
  await button(page, 'Discuss plan').focus()
  await page.setViewportSize(BIG)
  await expect(title).toBeFocused()

  // From the chat to that button, and from there to the title.
  await field(page).focus()
  await page.setViewportSize(SMALL)
  await expect(button(page, 'Discuss plan')).toBeFocused()
  await page.setViewportSize(BIG)
  await expect(title).toBeFocused()

  // Whoever left the chat before isn't brought back anywhere.
  await field(page).focus()
  await field(page).blur()
  await page.setViewportSize(SMALL)
  await expect(panel(page)).toBeHidden()
  await page.evaluate(() => new Promise((done) => { requestAnimationFrame(() => { requestAnimationFrame(done) }) }))
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true)

  // Beside the chat, an issue has no room for what stands at its side.
  await page.setViewportSize(BIG)
  await open(page, 'issue')
  const side = page.getByRole('complementary', { name: 'About it' })
  await side.getByRole('button').first().focus()
  await page.setViewportSize(SMALL)
  await expect(side).toBeHidden()
  await expect(page.getByRole('main')).toBeFocused()

  // The page behind the question goes in a small window.
  await page.setViewportSize(BIG)
  await open(page, 'yes')
  await page.keyboard.press('Escape')
  await expect(title).toBeFocused()
  await page.setViewportSize(SMALL)
  await expect(title).toBeHidden()
  await expect(page.getByRole('main')).toBeFocused()
})

test('what hangs on something that a narrower window hides gives the focus to something that is there', async ({ page }) => {
  const tune = '.lead-talk .chat-write button[aria-expanded]'
  for (const [show, hidden, by] of [
    ['issue', '.issue-aside', '.issue-aside [data-fact=status] .picker-button'],
    ['plan', '.lead-piece-more', '.lead-piece-more button'],
    ['plan', '.lead-talk', tune],
  ] as const) {
    await page.setViewportSize(BIG)
    await open(page, show, { tabs: '1' })
    await page.locator(by).first().focus()
    await page.keyboard.press('Enter')
    await expect(page.locator('.pop')).toBeVisible()
    await expect.poll(() => page.locator('.pop').evaluate((one) => one.contains(document.activeElement))).toBe(true)
    await page.setViewportSize(SMALL)
    await expect(page.locator(hidden).first()).toBeHidden()
    await expect(page.locator('.pop')).toHaveCount(0)
    await expect(page.getByRole('main')).toBeFocused()
  }

  // A window of the chat stays open. When it is closed, the button that leads to the chat is there.
  await page.setViewportSize(BIG)
  await open(page, 'plan', { tabs: '1' })
  await page.locator(tune).first().focus()
  await page.keyboard.press('Enter')
  await page.locator('.pop').getByRole('button', { name: /Choose another model$/ }).focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('.pop')).toHaveCount(0)
  await expect.poll(() => page.getByRole('dialog').evaluate((one) => one.contains(document.activeElement))).toBe(true)
  await page.setViewportSize(SMALL)
  await expect(panel(page)).toBeHidden()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(button(page, 'Discuss plan')).toBeFocused()
})

test('what was taken away isn’t missed at the next size of the window', async ({ page }) => {
  await page.setViewportSize(BIG)
  await open(page, 'board')
  await press(page, 'Close the panel')
  await expect(button(page, 'Ask about this')).toBeFocused()
  await button(page, 'Ask about this').blur()
  await page.setViewportSize({ ...BIG, width: BIG.width - 20 })
  await page.evaluate(() => new Promise((done) => { requestAnimationFrame(() => { requestAnimationFrame(done) }) }))
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true)
})

test('widening a narrow plan window leaves the chat side by side, and resizing or clearing never drops focus to the body', async ({ page }) => {
  await page.setViewportSize(SMALL)
  await open(page, 'plan', { tabs: '1' })
  await press(page, 'Discuss plan')
  await expect(panel(page)).toBeVisible()
  await expect(button(page, 'Close the panel')).toBeVisible()
  await expect(panel(page).getByRole('navigation', { name: 'Pages of agent-e' })).toHaveCount(0)
  await expect(field(page)).toBeFocused()
  await field(page).fill('Keep this draft')

  // Growing the window switches back to side-by-side plan mode while keeping textarea focus and the draft.
  await page.setViewportSize(BIG)
  await expect(button(page, 'Close the panel')).toHaveCount(0)
  await expect(panel(page).getByRole('navigation', { name: 'Pages of agent-e' })).toBeVisible()
  await expect(whole(page)).toBeVisible()
  await expect(panel(page)).toBeVisible()
  await expect(field(page)).toBeFocused()
  await expect(field(page)).toHaveValue('Keep this draft')

  // Shrinking back hides the side-by-side chat and moves focus to the plan rather than document.body.
  await page.setViewportSize(SMALL)
  await expect(panel(page)).toBeHidden()
  await expect(button(page, 'Discuss plan')).toBeVisible()
  await expect(button(page, 'Discuss plan')).toBeFocused()

  // Widening while focus stands on Close the panel (which unmounts) keeps focus off document.body.
  await press(page, 'Discuss plan')
  // The chat takes the focus with the next picture.
  await expect(field(page)).toBeFocused()
  await button(page, 'Close the panel').focus()
  await expect(button(page, 'Close the panel')).toBeFocused()
  await page.setViewportSize(BIG)
  await expect(button(page, 'Close the panel')).toHaveCount(0)
  await expect(field(page)).toBeFocused()
  expect(await page.evaluate(() => document.activeElement !== document.body)).toBe(true)

  // Clearing an offer or question to Empty while narrow chat is open returns focus to main on close.
  for (const [show, clear] of [
    ['notes', () => { window.lead.notes(() => null) }],
    ['failed', () => { window.lead.failed(() => null) }],
    ['main', () => { window.lead.main(() => null) }],
  ] as const) {
    await page.setViewportSize(SMALL)
    await open(page, show)
    await press(page, 'Discuss plan')
    await expect(field(page)).toBeFocused()
    await page.evaluate(clear)
    await press(page, 'Close the panel')
    await expect(panel(page)).toBeHidden()
    await expect(page.getByText('Nothing waits here')).toBeVisible()
    await expect(page.getByRole('main')).toBeFocused()
  }
})

test('an inherited gallery page name such as toString falls back to the board without error', async ({ page }) => {
  const said = await open(page, 'toString')
  await expect(page.locator('.issue-board')).toBeVisible()
  await expect(page.getByRole('main')).not.toContainText('[object Object]')
  expect(said).toEqual([])
})

test('an unknown issue number in the chat line still shows a chip without error', async ({ page }) => {
  const said = await open(page, 'issue', { about: 'TST-999' })
  await expect(button(page, 'About TST-999. Take it out')).toBeVisible()
  expect(said).toEqual([])
})

test('the bar of a plan names everybody who begins, once, and nobody if the first step is yours', async ({ page }) => {
  await open(page, 'plan')
  await page.evaluate(() => { window.lead.plan((now) => ({ ...now, at_once: 2, pieces: now.pieces.map((one, i) => ({ ...one, after: [], who: ([2, 2, 'owner', 3, 1, 2] as const)[i] ?? 1 })) })) })
  await expect(page.locator('.lead-bar-words')).toContainText('Nothing has started. If you approve, agent-e creates these 6 issues and starts agent-b and agent-c.')
  await open(page, 'few')
  await page.evaluate(() => { window.lead.plan((now) => ({ ...now, pieces: now.pieces.map((one, i) => (i === 0 ? { ...one, who: 'owner' as const } : one)) })) })
  await expect(page.locator('.lead-bar-words > p').first()).toHaveText('Nothing has started. If you approve, agent-e creates these 6 issues.')
})

test('the window for the lead can be closed while Nonlinear doesn’t answer, and keeps what was typed', async ({ page }) => {
  await open(page, 'none', { wait: '1' })
  await press(page, 'Choose orchestrator…')
  await page.getByRole('textbox', { name: 'Agent name' }).fill('agent-q')
  await press(page, 'Assign orchestrator')
  await expect(button(page, 'Cancel')).toBeDisabled()
  await away(page)
  // It is drawn a moment later, and a button that is off can't take the focus.
  await expect(button(page, 'Cancel')).toBeEnabled()
  await press(page, 'Cancel')
  await expect(who(page)).toHaveCount(0)
  await away(page, null)
  await press(page, 'Choose orchestrator…')
  await expect(page.getByRole('textbox', { name: 'Agent name' })).toHaveValue('agent-q')
})

const heard = (page: Page) => panel(page).locator('.lead-heard')

test('VoiceOver hears an answer that is whole when it comes, and nothing of one that ends without a word', async ({ page }) => {
  await open(page, 'board')
  await page.evaluate(() => { window.lead.page((now) => ({ ...now, said: [...now.said, { id: 9001, by: 'model', words: 'All done.', files: [], state: 'whole', model: null, at: Date.now() }] })) })
  await expect(heard(page)).toHaveText('agent-e: All done.')
  await page.evaluate(() => { window.lead.page((now) => ({ ...now, said: [...now.said, { id: 9002, by: 'model', words: '', files: [], state: 'coming', model: null, at: Date.now() }] })) })
  await expect(heard(page)).toHaveText('agent-e is writing.')
  await page.evaluate(() => { window.lead.page((now) => ({ ...now, said: now.said.map((one) => (one.id === 9002 ? { ...one, state: 'stopped' as const } : one)) })) })
  await expect(heard(page)).toHaveText('')
})

test('a question below an answer is heard by itself, and not after words that were heard before', async ({ page }) => {
  await open(page, 'board')
  await page.evaluate(() => { window.lead.page((now) => ({ ...now, said: [...now.said, { id: 9001, by: 'model', words: '', files: [], state: 'coming', model: null, at: Date.now() }] })) })
  await expect(heard(page)).toHaveText('agent-e is writing.')
  await page.evaluate(() => { window.lead.page((now) => ({ ...now, said: now.said.map((one) => (one.id === 9001 ? { ...one, words: 'All done.', state: 'whole' as const } : one)) })) })
  await expect(heard(page)).toHaveText('agent-e: All done.')
  // The page comes anew, with the same words, and a question with it.
  await page.evaluate(() => {
    window.lead.page((now) => ({ ...now, said: now.said.map((one) => ({ ...one })) }))
    window.lead.ask()
  })
  await expect(question(page)).toBeVisible()
  await expect(heard(page)).toHaveText(/^agent-e asks you: /)
})

test('a new line that was refused isn’t sent again by leaving it, and never loses its field', async ({ page }) => {
  await open(page, 'goal', { wait: '1' })
  await press(page, 'Add requirement')
  await page.keyboard.type('Everybody can sign in')
  await page.keyboard.press('Enter')
  await answer(page, 'The goal was put in the trash.')
  const refused = newLine(page).first()
  await expect(refused).toHaveValue('Everybody can sign in')
  await refused.focus()
  await want(page).focus()
  expect(await did(page)).toHaveLength(1)
  // Somebody lets go of the no in the list of what isn't saved.
  await page.evaluate(() => { window.lead.forget('goal 4 new 1') })
  await expect(page.getByText('Not added.')).toHaveCount(0)
  await expect(refused).toHaveValue('Everybody can sign in')
  // Other words are another try.
  await refused.fill('Everybody can still sign in')
  await want(page).focus()
  expect(await did(page)).toEqual([['add', 'Everybody can sign in'], ['add', 'Everybody can still sign in']])
})

test('a new line on its way goes out once, also after the page has come anew', async ({ page }) => {
  await open(page, 'goal', { wait: '1' })
  await press(page, 'Add requirement')
  await page.keyboard.type('Everybody can sign in')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  for (const id of [5, 4]) {
    await page.evaluate((now) => { window.lead.goal((goal) => ({ ...goal, id: now })) }, id)
    await expect(want(page)).toBeVisible()
  }
  await expect(page.getByRole('list', { name: 'Done means' })).toContainText('Everybody can sign in')
  await expect(newLine(page)).toHaveCount(0)
})

/** One call changed the priority of two issues. */
const twoIssues = (page: Page) => page.evaluate(() => {
  window.lead.below((all) => Object.fromEntries(Object.entries(all).map(([id, its]) => [id, { ...its, ...(its.did && { did: [
    ...its.did.map((one) => ({ ...one, lines: one.lines.map((line) => (line.event === 501 ? { ...line, step: 501 } : line)) })),
    ...its.did.map((one) => ({ ...one, issue: 'TST-14', lines: one.lines.slice(0, 1).map((line) => ({ ...line, event: 601, step: 501, issue: 'TST-14' })) })),
  ] }) }])))
})

test('an undo that is on its way for two issues can’t be asked for at the other one too', async ({ page }) => {
  await open(page, 'board', { wait: '1' })
  await twoIssues(page)
  const both = button(page, 'Undo both: Priority')
  await both.first().focus()
  await page.keyboard.press('Enter')
  await press(page, 'Undo all 2')
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await both.last().focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  expect(await did(page)).toEqual([['undo', 501, null]])
})

test('the question before an undo of several goes with a word if somebody else did it meanwhile', async ({ page }) => {
  await open(page, 'board')
  await twoIssues(page)
  await button(page, 'Undo both: Priority').first().focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('alertdialog')).toBeVisible()
  await page.evaluate(() => {
    window.lead.below((all) => Object.fromEntries(Object.entries(all).map(([id, its]) => [id, { ...its, did: (its.did ?? []).map((one) => ({ ...one, lines: one.lines.map((line) => ({ ...line, undone: true, undone_by: 'agent-b' })) })) }])))
  })
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await expect(page.getByText('agent-b already undid these changes.')).toBeVisible()
})

test('a no to one line stays in sight while another one is asked about', async ({ page }) => {
  await open(page, 'board', { wait: '1' })
  await press(page, 'Undo: Place in To do')
  await answer(page, 'The disk is full.')
  await expect(row(page, 'Place in To do')).toContainText('Couldn’t undo this change. The disk is full.')
  await page.evaluate(() => { window.lead.changedSince() })
  await press(page, 'Undo: Priority')
  await answer(page)
  await expect(page.getByRole('alertdialog')).toBeVisible()
  await expect(changes(page).locator('[data-event="502"]')).toContainText('Couldn’t undo this change. The disk is full.')
})

test('a line that was taken back after all no longer says that it wasn’t', async ({ page }) => {
  await open(page, 'board', { wait: '1' })
  await press(page, 'Undo: Place in To do')
  await answer(page, 'The disk is full.')
  const line = changes(page).locator('[data-event="502"]')
  await expect(line).toContainText('Couldn’t undo this change. The disk is full.')
  // Somebody did it at the other issue, or in another window.
  await page.evaluate(() => {
    window.lead.below((all) => Object.fromEntries(Object.entries(all).map(([id, its]) => [id, { ...its, did: (its.did ?? []).map((one) => ({ ...one, lines: one.lines.map((it) => (it.event === 502 ? { ...it, undone: true } : it)) })) }])))
  })
  await expect(line).toContainText('Undone')
  await expect(line).not.toContainText('Not taken back')
})

test('an undo never says fewer changes than go back', async ({ page }) => {
  await open(page, 'board')
  // The same call changed two more issues, which this message doesn't tell of.
  await page.evaluate(() => {
    window.lead.below((all) => Object.fromEntries(Object.entries(all).map(([id, its]) => [id, { ...its, did: (its.did ?? []).map((one) => ({ ...one, lines: one.lines.map((line) => (line.event === 501 ? { ...line, step: 501, together: 2 } : line)) })) }])))
  })
  await button(page, /^Undo.*: Priority/).focus()
  await page.keyboard.press('Enter')
  const asked = page.getByRole('alertdialog')
  await expect(asked).toContainText('There may be more changes than this page shows.')
  expect(await did(page)).toEqual([])
})

test('an offer says the no to what was pressed last, and which button waits', async ({ page }) => {
  await open(page, 'offers', { wait: '1', stays: '1' })
  await press(page, 'Put TST-19 in the trash')
  await answer(page, 'The disk is full.')
  await expect(offer(page)).toContainText('Nothing was changed. The disk is full.')
  await press(page, 'Leave it')
  await answer(page, 'The offer is locked.')
  await expect(offer(page)).toContainText('The offer is locked.')
  await expect(offer(page)).not.toContainText('The disk is full.')
  await press(page, 'Leave it')
  await answer(page)
  await expect(button(page, 'Leave it')).toHaveAttribute('data-pending', 'true')
  await expect(button(page, 'Put TST-19 in the trash')).toBeDisabled()
  await expect(button(page, 'Put TST-19 in the trash')).not.toHaveAttribute('data-pending', 'true')
})

test('whoever has a long text shown in full reads on in its line', async ({ page }) => {
  await open(page, 'notes')
  await page.evaluate(() => { window.lead.notes((now) => now && ({ ...now, found: now.found.map((one, i) => (i === 1 ? { ...one, sentence: 'The list jumps back to the top. '.repeat(40).trim() } : one)) })) })
  await expect(page.locator('p div')).toHaveCount(0)
  await press(page, 'Show more')
  await expect(button(page, 'Show more')).toHaveCount(0)
  await expect.poll(() => page.evaluate(() => document.activeElement?.closest('[data-key]')?.getAttribute('data-key') ?? document.activeElement?.tagName)).toBe(await page.locator('.lead-notes > li').nth(1).getAttribute('data-key'))
})

test('the number of an issue goes along to another model, and isn’t left for the next message', async ({ page }) => {
  await open(page, 'issue')
  await page.evaluate(() => { window.lead.page((now) => ({ ...now, chat: { ...now.chat, model: 'Gemma 27B', place: { mac: { model: 1 } } } })) })
  await field(page).fill('What is this?')
  await paste(page, ['who-has-it.png'], '.lead-talk .chat-write textarea')
  await press(page, 'Ask a model that sees pictures…')
  await expect(page.getByRole('dialog', { name: 'Ask a model that sees pictures' })).toBeVisible()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect((await did(page)).at(-1)).toEqual(['ask too', 'Opus 5.6', 'TST-14 What is this?'])
  await expect(field(page)).toHaveValue('')
  await expect(panel(page).locator('.lead-chip')).toHaveCount(0)
})

test('while Nonlinear doesn’t answer Backspace doesn’t take the number of the issue out of the line', async ({ page }) => {
  await open(page, 'issue', { off: '1' })
  await field(page).focus()
  await page.keyboard.press('Home')
  await page.keyboard.press('Backspace')
  await expect(panel(page).locator('.lead-chip')).toBeVisible()
})

test('a run that rests until another day says the day and the time', async ({ page }) => {
  await open(page, 'run')
  await page.evaluate(() => { window.lead.pieces((all) => all.map((one) => (one.issue === 'TST-33' ? { ...one, state: { rests: { until: Date.now() + 20 * 3_600_000 } } } : one))) })
  await expect(whole(page).locator('[data-key=TST-33]')).toHaveText(/Rests until tomorrow at 11:45\sAM/)
})

test('a very long name in the lines of how it is now, and above a goal, is cut nowhere', async ({ page }) => {
  await open(page, 'board')
  await page.evaluate(() => { window.lead.issues((all) => all.map((one) => (one.claim ? { ...one, claim: { ...one.claim, crew: 'agent'.repeat(20) } } : one))) })
  await expect(panel(page).getByText('agentagent').first()).toBeAttached()
  const fits = async (boxes: Locator) => { for (const box of await boxes.all()) expect(await box.evaluate((one) => one.scrollWidth - one.clientWidth)).toBeLessThanOrEqual(0) }
  await fits(panel(page).locator('.lead-live-link, .lead-live-more'))
  // In a long word there are places to break. WebKit is slow without them.
  await expect(panel(page).locator('.lead-live-more wbr').first()).toBeAttached()
  await open(page, 'run', { lead: 'agent'.repeat(16) })
  await expect(page.getByText(/agentagent.* leads this/)).toBeVisible()
  await fits(page.locator('.lead-top-words, .lead-top-words > p'))
})

test('what was sent stays as it was sent until there is an answer', async ({ page }) => {
  await openYes(page, { wait: '1' })
  await look(page)
  await button(page, 'Yes, start').focus()
  await page.keyboard.press('Space')
  await frame(page).getByRole('button', { name: /Merging/ }).focus()
  await page.keyboard.press('Space')
  await expect(page.getByRole('listbox')).toHaveCount(0)
  await expect(frame(page).getByRole('button', { name: /Merging/ })).toHaveText('Approve each merge')
  await answer(page, 'The plan was changed a moment ago.')
  await frame(page).getByRole('button', { name: /Merging/ }).focus()
  await page.keyboard.press('Space')
  await expect(page.getByRole('listbox')).toBeVisible()

  await open(page, 'failed', { wait: '1' })
  await give(page).focus()
  await page.keyboard.press('Space')
  await press(page, 'Do that…')
  await who1(page).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('listbox')).toHaveCount(0)

  await open(page, 'notes', { wait: '1' })
  await press(page, 'Create 6 issues')
  await tick(page, 0).focus()
  await page.keyboard.press('Space')
  await expect(tick(page, 0)).toBeChecked()
  await expect(button(page, 'Create 6 issues')).toBeVisible()
})

test('a yes that counted is for its own plan: another one can be answered', async ({ page }) => {
  await openYes(page, { stays: '1' })
  await look(page)
  await button(page, 'Yes, start').focus()
  await page.keyboard.press('Space')
  await page.evaluate(() => { window.lead.shown((now) => ({ ...now, seal: 'seal-2', ready: 'npm ci --all' })) })
  await expect(frame(page)).toContainText('npm ci --all')
  await expect(frame(page).locator('.lead-yes-first')).toHaveText('')
  await look(page)
  await button(page, 'Yes, start').focus()
  await page.keyboard.press('Space')
  expect((await did(page)).map((one) => (one as string[])[1])).toEqual(['seal-1', 'seal-2'])
})

test('a plan that needs no address says so, and offers no empty list', async ({ page }) => {
  await open(page, 'yes')
  await page.evaluate(() => { window.lead.shown((now) => ({ ...now, covers: { ...now.covers, addresses: [] } })) })
  await expect(frame(page).locator('dl > div').filter({ hasText: 'The internet' })).toHaveText('The internetNothing')
  await expect(frame(page).getByRole('button', { name: /The internet/ })).toHaveCount(0)
})

test('a file that is let go over the panel goes along, and while Nonlinear is away it says why it doesn’t', async ({ page }) => {
  const drag = (over: string, types: readonly string[]) => page.evaluate(([over, types]) => {
    const data = new DataTransfer()
    data.items.add(new File(['x'], 'plan.txt', { type: 'text/plain' }))
    const { left, top, width, height } = document.querySelector(over)?.getBoundingClientRect() ?? new DOMRect()
    // What a hand would let it go on.
    const at = document.elementFromPoint(left + width / 2, top + height / 2)
    for (const type of types) at?.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: data }))
  }, [over, types] as const)
  const letGo = async () => {
    // It comes across the issue, which shows that it takes files too.
    await drag('.issue-main', ['dragenter'])
    await expect(page.locator('.drop-over')).toBeVisible()
    await drag('.lead-talk', ['dragenter', 'drop'])
  }
  await open(page, 'issue')
  await letGo()
  await expect(panel(page).getByRole('list', { name: 'Goes along' })).toContainText('plan.txt')
  await open(page, 'issue', { off: '1' })
  await letGo()
  await expect(page.getByText('The file wasn’t added')).toHaveCount(1)
  await expect(panel(page).getByRole('list', { name: 'Goes along' })).toHaveCount(0)
})

// ---------------------------------------------------------------- A project that nobody leads

const who = (page: Page) => page.getByRole('dialog', { name: 'Who will orchestrate Claims and status?' })

test('somebody new gets the lead, with a name, a face that nobody has, and a model with its effort', async ({ page }) => {
  await open(page, 'none', { wait: '1' })
  await expect(page.getByRole('heading', { name: 'No orchestrator for this project yet' })).toBeVisible()
  await press(page, 'Choose orchestrator…')
  await expect(who(page).getByRole('textbox', { name: 'Agent name' })).toBeFocused()
  await expect(button(page, 'Assign orchestrator')).toBeDisabled()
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
  await press(page, 'Assign orchestrator')
  await page.keyboard.press('Enter')
  await answer(page, 'Another project was changed at the same moment.')
  await expect(who(page)).toContainText('Orchestrator not assigned. Another project was changed at the same moment. What you wrote is still here.')
  await press(page, 'Assign orchestrator')
  await answer(page)
  await expect(who(page)).toHaveCount(0)
  const lead = { who: { new: { name: 'agent-z', face: 'wool-on-stick' } }, place: { account: { program: 'codex', account: null } }, model: 'GPT-6.3-Astra', tuning: { effort: 'high' } }
  expect(await did(page)).toEqual([['give', lead], ['give', lead]])
})

test('a switch that costs real money never goes along into a new orchestrator, also if it is usual for the model', async ({ page }) => {
  await open(page, 'none')
  await press(page, 'Choose orchestrator…')
  await page.keyboard.type('agent-z')
  await who(page).getByRole('radio', { name: /^Claude/ }).nth(1).focus()
  await page.keyboard.press('Space')
  await who(page).getByRole('button', { name: /Opus 5\.6/ }).focus()
  await page.keyboard.press('Enter')
  await page.getByRole('option', { name: /Sonnet 5\.6/ }).focus()
  await page.keyboard.press('Enter')
  await press(page, 'Assign orchestrator')
  expect(await did(page)).toMatchObject([['give', { model: 'Sonnet 5.6', tuning: { effort: 'low' } }]])
  expect(JSON.stringify(await did(page))).not.toContain('fast_mode')
})

test('one of the crew can lead under another name, and what was chosen is there again after “Cancel”', async ({ page }) => {
  await open(page, 'none')
  await press(page, 'Choose orchestrator…')
  await who(page).getByRole('radio', { name: 'Crew member' }).focus()
  await page.keyboard.press('Space')
  await expect(button(page, 'Assign orchestrator')).toBeDisabled()
  await who(page).getByRole('button', { name: /Who is it\?/ }).focus()
  await page.keyboard.press('Enter')
  await page.getByRole('option', { name: 'agent-b' }).focus()
  await page.keyboard.press('Enter')
  await press(page, 'Cancel')
  await expect(button(page, 'Choose orchestrator…')).toBeFocused()
  await page.keyboard.press('Enter')
  await press(page, 'Assign orchestrator')
  const [[, lead]] = (await did(page)) as [[string, { who: unknown }]]
  expect(lead.who).toEqual({ crew: { id: 2, shown_name: null, face: 'spindle-blue' } })
})

test('without an account that is signed in it says what to do', async ({ page }) => {
  await open(page, 'none', { signed: '0' })
  await press(page, 'Choose orchestrator…')
  await expect(who(page).getByRole('link', { name: 'View AI accounts' })).toBeVisible()
  await page.keyboard.type('agent-z')
  await expect(button(page, 'Assign orchestrator')).toBeDisabled()
})

// ---------------------------------------------------------------- How all of it looks

test('every no can be read, light and dark', async ({ page }) => {
  test.slow()
  for (const { theme, mode } of twoPalettes) {
    await open(page, 'plan', { theme, mode, wait: '1' })
    await press(page, 'Review and start')
    await answer(page, 'The window of the Mac is open already.')
    await expect(page.getByText('It didn’t open.')).toBeVisible()
    await expectNoBarriers(page)
  }
})

test('the window for the lead is well made, wide and narrow', async ({ page }) => {
  for (const [size, look] of inLooks([[BIG, { mode: 'light' }], [SMALL, { mode: 'dark', theme: 'black-sheep' }], [SMALL, { font: 'lexend' }]] as const, 2)) {
    await page.setViewportSize(size)
    await open(page, 'none', look)
    await press(page, 'Choose orchestrator…')
    await expect(who(page)).toBeVisible()
    await expectNoBarriers(page, '.dialog-frame')
    await expectNothingCutOff(page)
  }
})

const everything = ['board', 'issue', 'offers', 'notes', 'goal', 'plan', 'run', 'none', 'yes', 'changed', 'few', 'paused', 'stopped', 'failed', 'main', 'log']
for (const show of everything) {
  test(`${show}: nothing keeps anybody out, light and dark`, async ({ page }) => {
    test.slow()
    await page.setViewportSize(BIG)
    for (const { theme, mode } of twoPalettes) {
      const said = await open(page, show, { theme, mode })
      // The letter on the owner's picture is a drawing, and VoiceOver leaves it out. axe takes it for
      // a word on the button. What such a button is called has a test of its own.
      await page.evaluate(() => {
        for (const letter of document.querySelectorAll<SVGTextElement>('.picker-button svg[aria-hidden=true] text')) letter.style.display = 'none'
      })
      await expectNoBarriers(page)
      expect(said).toEqual([])
    }
  })
  test(`${show}: nothing is cut off, and all of it can be pressed`, async ({ page }) => {
    for (const [size, font] of inLooks([[BIG, 'atkinson'], [SMALL, 'atkinson'], [SMALL, 'lexend']] as const, 2)) {
      await page.setViewportSize(size)
      await open(page, show, { font })
      if (show === 'issue') await expect.poll(() => page.locator('.issue-page').evaluate((one) => one.scrollWidth - one.clientWidth)).toBeLessThanOrEqual(0)
      // It measures its room first, which comes a picture later on a busy computer.
      if (show === 'board') await expect(page.locator('.issue-board')).toHaveAttribute(size === SMALL ? 'data-least' : 'data-narrow')
      // The page of an issue has tests of its own.
      if (show === 'issue') await page.evaluate(() => { document.querySelector<HTMLElement>('.lead-page')?.style.setProperty('display', 'none') })
      await expectNothingCutOff(page)
      // What scrolls to the side hides from that, and nothing on these pages should.
      for (const box of await page.locator('.lead-none, .lead-sheet, .lead-log, .lead-yes-plan, .lead-yes-covers, .lead-talk .chat-said').all()) expect(await box.evaluate((one) => one.scrollWidth - one.clientWidth)).toBeLessThanOrEqual(0)
      await expectBigEnough(page)
    }
  })
}
