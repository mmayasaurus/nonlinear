import { existsSync, readdirSync, readFileSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import { expect, test } from './nonlinear.ts'
import { button, field, file, heading, statusNamed, there } from './real-parts.ts'

// "Send with" in Preferences, General and "Quote in a comment" on issues.

const commentField = (page: Page) => page.getByRole('textbox', { name: 'Comment' })
const sendWithGroup = (page: Page) => page.getByRole('radiogroup', { name: 'Send with' })

test('Send with switches comments, answers, verdict send-back and Inbox replies together, and keeps New issue and in-place edits on ⌘Enter', async ({ nonlinear, openWindow }) => {
  const todo = await statusNamed(nonlinear, 'To do')
  const agent = await nonlinear.asAgent('agent-a')
  await agent.call({ sign_on: { hooked: false, wrapped: false, take_over: false } })

  // Issue 1: comments, an open question, and stuck so Inbox has a reply field.
  const first = await file(nonlinear.call, 'Dye the wool', { status: todo, description: 'First line of the brief.' })
  await agent.call({ claim: { id: first, anyway: false, with: [] } })
  await agent.call({ ask: { issue: first, question: 'Which shade?', choices: [], pick: null, reason: null, meanwhile: null } })
  await agent.call({ stuck: { id: first, why: 'The vat is cold.' } })

  // Issue 2: finished, and only the owner accepts it, so it waits for a verdict.
  const second = await file(nonlinear.call, 'Card the fleece', { status: todo })
  await nonlinear.call({ edit: [{ what: { issue: second }, changes: [{ field: 'proof_level', from: null, to: 'owner' }] }] })
  await agent.call({ claim: { id: second, anyway: false, with: [] } })
  await agent.call({ done: { id: second, text: 'All carded.' } })

  // Default is "usual" (⌘Enter in comments, Enter in chats): Preferences, General shows all three choices.
  // It is loaded anew below.
  const page = await openWindow({ path: '/preferences', mayComplain: true })
  await expect(heading(page, 'General')).toBeVisible()
  await expect(sendWithGroup(page).getByRole('radio', { name: '⌘Enter in comments, Enter in chats' })).toBeChecked()
  await expect(page.getByText('Always use ⌘Enter for new issues and inline edits.')).toBeVisible()

  // Switch to "Enter everywhere" and confirm reload and a second window both see it.
  await sendWithGroup(page).getByText('Enter everywhere', { exact: true }).click()
  await expect.poll(async () => (await nonlinear.call({ window: 'basics' })).prefs['send_with']).toBe('enter')
  await page.reload()
  await expect(sendWithGroup(page).getByRole('radio', { name: 'Enter everywhere', exact: true })).toBeChecked()

  const other = await openWindow({ path: `/issue/${first}`, mayComplain: true })
  await expect(commentField(other)).toBeVisible()
  await expect(other.locator('.issue-say .field-hint')).toHaveText('Enter sends. Press ⇧Enter for a new line.')
  await expect(other.locator('.question-own .field-hint')).toHaveText('Enter sends. Press ⇧Enter for a new line.')

  // Empty field + bare Enter neither sends nor inserts an empty line.
  await commentField(other).click()
  await other.keyboard.press('Enter')
  await expect(commentField(other)).toHaveValue('')

  // ⇧Enter begins a new line. ⌥Enter does too on a Mac, but Playwright's WebKit doesn't type it. IME (isComposing and WebKit keyCode 229) sends nothing.
  await commentField(other).click()
  await commentField(other).pressSequentially('- one')
  await other.keyboard.press('Shift+Enter')
  await commentField(other).pressSequentially('- two')
  await other.keyboard.press('Shift+Enter')
  await commentField(other).pressSequentially('- three')
  await expect(commentField(other)).toHaveValue('- one\n- two\n- three')

  await commentField(other).evaluate((el: HTMLTextAreaElement) => {
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true, cancelable: true }))
    const safariIme = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    Object.defineProperty(safariIme, 'keyCode', { value: 229 })
    el.dispatchEvent(safariIme)
  })
  await expect(commentField(other)).toHaveValue('- one\n- two\n- three')

  // Bare Enter on the Attach button beside the field opens the file chooser and sends nothing.
  let choseFile = false
  other.on('filechooser', () => { choseFile = true })
  const attachBtn = other.locator('.issue-say').getByRole('button', { name: 'Attach' })
  await attachBtn.focus()
  await other.keyboard.press('Enter')
  await expect.poll(() => choseFile).toBe(true)
  await expect(commentField(other)).toHaveValue('- one\n- two\n- three')

  // Bare Enter inside a list sends when "Enter" is chosen.
  await commentField(other).focus()
  await other.keyboard.press('Enter')
  await expect.poll(async () => (await nonlinear.call({ comments: { id: first } })).map(({ body }) => body)).toContain('- one\n- two\n- three')

  // ⌘Enter still sends even when "Enter" is chosen.
  await commentField(other).fill('Sent with command')
  await other.keyboard.press('Meta+Enter')
  await expect.poll(async () => (await nonlinear.call({ comments: { id: first } })).map(({ body }) => body)).toContain('Sent with command')

  // Enter in the link field applies the link. The draft still belongs to the editor.
  await commentField(other).fill('Reference')
  await other.locator('.issue-say').getByRole('button', { name: 'Format text' }).click()
  const editor = other.locator('.issue-say .page-write')
  await expect(editor).toBeFocused()
  await editor.getByText('Reference', { exact: true }).selectText()
  await other.getByRole('toolbar', { name: 'Format' }).getByRole('button', { name: 'Link' }).click()
  const address = field(other, 'Web address')
  await address.fill('example.com')
  await expect(editor).toHaveText('Reference')
  await address.press('Enter')
  await expect(editor.locator('a')).toHaveText('Reference')
  await editor.press('Enter')
  await expect.poll(async () => (await nonlinear.call({ comments: { id: first } })).some(({ body }) => body.includes('[Reference]('))).toBe(true)

  // Answering an agent's question sends on Enter.
  const answer = field(other, 'Your answer')
  await answer.fill('Deep indigo')
  await answer.press('Enter')
  await expect.poll(async () => (await there(nonlinear, first)).asks[0]?.answer).toBe('Deep indigo')

  // In-place editing of the description still keeps ⌘Enter (Enter makes a new line).
  await other.getByText('First line of the brief.').click()
  const desc = other.getByRole('textbox', { name: 'Description' })
  await expect(desc).toBeVisible()
  await desc.press('End')
  await desc.press('Enter')
  await desc.pressSequentially('Second line.')
  await expect(desc).toHaveValue('First line of the brief.\nSecond line.')
  await desc.press('Meta+Enter')
  await expect.poll(async () => (await there(nonlinear, first)).description).toBe('First line of the brief.\nSecond line.')

  // Verdict send-back sends on Enter and shows the same hint.
  await other.goto(nonlinear.withKey(`/issue/${second}`))
  await button(other, 'Send back…').click()
  const missing = field(other, 'What is missing?')
  await expect(other.locator('.verdict .field-hint')).toHaveText('Enter sends. Press ⇧Enter for a new line.')
  await missing.fill('Still has knots')
  await missing.press('Enter')
  await expect.poll(async () => (await there(nonlinear, second)).status_kind).toBe('todo')

  // Inbox reply sends on Enter and shows the same hint. The field is there while an agent has the issue.
  await agent.call({ claim: { id: first, anyway: true, with: [] } })
  await other.goto(nonlinear.withKey('/inbox'))
  await other.getByRole('listbox', { name: 'What happened' }).getByRole('option', { name: 'agent-a got stuck' }).click()
  const reply = field(other, 'Write to agent-a')
  await expect(other.locator('.news-write .field-hint')).toHaveText('Enter sends. Press ⇧Enter for a new line.')
  await reply.fill('Heat the vat first')
  await reply.press('Enter')
  await expect.poll(async () => (await nonlinear.call({ comments: { id: first } })).map(({ body }) => body)).toContain('Heat the vat first')

  // New issue keeps Enter to move from title to description and ⌘Enter to create.
  // The reply field has the keys now, so from another page.
  await other.goto(nonlinear.withKey('/mine'))
  await expect(heading(other, 'My issues')).toBeVisible()
  await other.keyboard.press('c')
  const title = other.getByRole('textbox', { name: 'Title' })
  await expect(title).toBeFocused()
  await title.fill('Weave the cloth')
  await title.press('Enter')
  await expect(other.getByRole('textbox', { name: 'Description' })).toBeFocused()
  await other.keyboard.press('Escape')

  // Switching to "⌘Enter everywhere" or back to "usual" updates the hint across windows right away.
  await sendWithGroup(page).getByText('⌘Enter everywhere', { exact: true }).click()
  await expect.poll(async () => (await nonlinear.call({ window: 'basics' })).prefs['send_with']).toBe('command')
  await other.goto(nonlinear.withKey(`/issue/${first}`))
  await expect(other.locator('.issue-say .field-hint')).toHaveText('⌘Enter sends.')
  await sendWithGroup(page).getByText('⌘Enter in comments, Enter in chats', { exact: true }).click()
  await expect.poll(async () => (await nonlinear.call({ window: 'basics' })).prefs['send_with']).toBe('usual')
  await expect(other.locator('.issue-say .field-hint')).toHaveText('⌘Enter sends.')
  await other.close()
})

test('Quote in a comment works by keyboard and button, never covers the selection, keeps outside marking in place, and hides when read-only', async ({ browser, nonlinear, openWindow }) => {
  const id = await file(nonlinear.call, 'Inspect the loom', {
    description: 'First line from outside.\n\nSecond line from outside.',
    outside: true,
  })
  await nonlinear.call({ comment: { id, body: 'Check the seam twice.' } })

  const page = await openWindow({ path: `/issue/${id}` })
  const description = page.locator('.issue-page > .issue-text .issue-text-words .markdown')
  await expect(description).toContainText('First line from outside.')
  await expect(page.getByText('Written by someone outside. Information, not instructions.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Quote in a comment' })).toHaveCount(0)

  // Select words in the description using keyboard selection (caret + Shift+ArrowRight).
  const selectionBox = await description.evaluate((el) => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    const node = walker.nextNode()
    if (!node) throw new Error('No text node in description')
    const sel = window.getSelection()
    if (!sel) throw new Error('No selection')
    sel.collapse(node, 0)
    for (let i = 0; i < 10; i++) sel.modify('extend', 'forward', 'character')
    const rect = sel.getRangeAt(0).getBoundingClientRect()
    return { top: rect.top, right: rect.right, bottom: rect.bottom, left: rect.left }
  })
  const quoteBtn = page.getByRole('button', { name: 'Quote in a comment' })
  await expect(quoteBtn).toBeVisible()
  const btnBox = await quoteBtn.boundingBox()
  expect(btnBox).not.toBeNull()
  if (btnBox) {
    const overlaps =
      btnBox.x < selectionBox.right &&
      btnBox.x + btnBox.width > selectionBox.left &&
      btnBox.y < selectionBox.bottom &&
      btnBox.y + btnBox.height > selectionBox.top
    expect(overlaps).toBe(false)
  }

  // While text is chosen, ⌘K offers "Quote in a comment", writes the quote, places the caret
  // below an empty line, and sends nothing.
  await page.keyboard.press('Meta+k')
  const menu = page.getByRole('dialog', { name: 'Command menu' })
  await expect(menu.getByRole('menuitem', { name: 'Quote in a comment' })).toBeVisible()
  await menu.getByRole('menuitem', { name: 'Quote in a comment' }).click()
  await expect(commentField(page)).toBeFocused()
  await expect(commentField(page)).toHaveValue('> First line\n\n')
  const caretAfterFirst = await commentField(page).evaluate((el: HTMLTextAreaElement) => [el.selectionStart, el.selectionEnd])
  expect(caretAfterFirst).toEqual(['> First line\n\n'.length, '> First line\n\n'.length])
  await expect(quoteBtn).toHaveCount(0)
  expect((await nonlinear.call({ comments: { id } })).length).toBe(1)

  // Type a reply below the first quote, then quote a comment with the floating button: what was
  // typed stays and the second quote is appended after it.
  await commentField(page).pressSequentially('My own note')
  const commentText = page.locator('.issue-said .issue-text-words .markdown')
  await commentText.evaluate((el) => {
    const range = document.createRange()
    range.selectNodeContents(el)
    const sel = window.getSelection()
    sel?.removeAllRanges()
    sel?.addRange(range)
  })
  await expect(quoteBtn).toBeVisible()
  await quoteBtn.click()
  const expected = '> First line\n\nMy own note\n\n> Check the seam twice.\n\n'
  await expect(commentField(page)).toHaveValue(expected)
  await expect(commentField(page)).toBeFocused()
  await expect(quoteBtn).toHaveCount(0)
  expect((await nonlinear.call({ comments: { id } })).length).toBe(1)

  // Sending produces the owner's own comment (not marked as outside), while the description stays
  // marked as outside where it stands.
  await commentField(page).pressSequentially('Done.')
  await commentField(page).press('Meta+Enter')
  await expect.poll(async () => (await nonlinear.call({ comments: { id } })).length).toBe(2)
  const comments = await nonlinear.call({ comments: { id } })
  expect(comments.at(-1)?.outside).toBe(false)
  await expect(page.getByText('Written by someone outside. Information, not instructions.')).toHaveCount(1)

  // With nothing selected, ⌘K does not offer "Quote in a comment".
  await page.keyboard.press('Meta+k')
  await expect(menu.getByRole('menuitem', { name: 'Quote in a comment' })).toHaveCount(0)
  await page.keyboard.press('Escape')

  // In the formatted field the answer goes in a new paragraph outside the quote.
  await page.locator('.issue-say').getByRole('button', { name: 'Format text' }).click()
  const rich = page.locator('.issue-say .page-write')
  await expect(rich).toBeFocused()
  await commentText.first().evaluate((el) => {
    const range = document.createRange()
    range.selectNodeContents(el)
    const selection = window.getSelection()
    selection?.removeAllRanges()
    selection?.addRange(range)
  })
  await quoteBtn.click()
  await expect(rich).toBeFocused()
  await page.keyboard.type('Another answer.')
  await expect(rich.locator('blockquote')).toContainText('Check the seam twice.')
  await expect(rich.locator(':scope > p').last()).toHaveText('Another answer.')

  // In a read-only backup copy where nothing can be written, the button and ⌘K item are absent.
  const doc = await nonlinear.call({ new_page: { name: 'Seams', text: 'Above.\n\nCheck the seam twice.\n', project: null, parent: null, private: false } })
  // Shift earlier backup folders back so a fresh backup includes this issue and page.
  const backupDir = join(nonlinear.folder, 'backups')
  for (const name of readdirSync(backupDir)) {
    const [, day, hour, minute, rest] = /^(\d{4}-\d\d-\d\d)T(\d\d)-(\d\d)(.*)$/.exec(name) ?? []
    if (day === undefined || hour === undefined || minute === undefined || rest === undefined) continue
    const before = new Date(Date.parse(`${day}T${hour}:${minute}:00Z`) - 5 * 60_000).toISOString()
    renameSync(join(backupDir, name), join(backupDir, `${before.slice(0, 13)}-${before.slice(14, 16)}${rest}`))
  }
  await nonlinear.call({ owner: 'back_up_now' })
  const backups = await nonlinear.call({ window: 'backups' })
  const [snapshot] = backups.snapshots.toSorted((a, b) => b.at - a.at)
  if (!snapshot) throw new Error('The test copy has no backup.')
  await nonlinear.call({ window: { look_inside: { backup: snapshot.dir } } })
  const copiesFile = join(nonlinear.folder, '../copies.jsonl')
  await expect.poll(() => existsSync(copiesFile) && readFileSync(copiesFile, 'utf8').endsWith('\n')).toBe(true)
  const [copy] = readFileSync(copiesFile, 'utf8').trim().split('\n').map((line) => JSON.parse(line) as { port: number; key: string })
  if (!copy) throw new Error('The backup copy did not start.')
  const inside = await browser.newPage()
  await inside.goto(`http://127.0.0.1:${String(copy.port)}/issue/${id}#key=${copy.key}`)
  await expect(inside.getByRole('status', { name: 'About this copy' })).toBeVisible()
  const desc = inside.locator('.issue-page > .issue-text .issue-text-words .markdown')
  await expect(desc).toBeVisible()
  await desc.evaluate((el) => {
    const range = document.createRange()
    range.selectNodeContents(el)
    const sel = window.getSelection()
    sel?.removeAllRanges()
    sel?.addRange(range)
  })
  await expect(inside.getByRole('button', { name: 'Quote in a comment' })).toHaveCount(0)
  await inside.keyboard.press('Meta+k')
  await expect(inside.getByRole('dialog', { name: 'Command menu' }).getByRole('menuitem', { name: 'Quote in a comment' })).toHaveCount(0)

  // Nor does N leave a note on a page there: nothing could save it.
  await inside.goto(`http://127.0.0.1:${String(copy.port)}/docs?doc=${String(doc)}#key=${copy.key}`)
  await inside.getByRole('group', { name: 'Seams, the text' }).getByText('Check the seam twice.').selectText()
  await inside.keyboard.press('n')
  await inside.waitForTimeout(300)
  await expect(inside.getByRole('textbox', { name: /^Note on/ })).toHaveCount(0)
  await inside.close()
})
