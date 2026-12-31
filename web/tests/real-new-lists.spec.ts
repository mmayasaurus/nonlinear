import type { Page } from '@playwright/test'
import type { NewIssue } from '../src/wire/NewIssue.ts'
import { oneLine } from '../src/screens/new/draft.ts'
import { LIKE_NOTE } from '../src/screens/team/new.tsx'
import { expect, expectWellMade, test, type Asks, type Nonlinear } from './nonlinear.ts'
import { selectAll } from './keys.ts'
import { statusNamed } from './real-parts.ts'

// Stage 9h tasks 3, 8 and 11 against the real server, each driven end-to-end by keyboard.

const asks = (title: string, more: Partial<NewIssue> = {}): NewIssue => ({
  team: 'TST', title, description: '', kind: 'feature', area: null, priority: 0, project: null, parent: null, labels: [],
  done_means: [], touches: [], outside: false, status: null, owners: [], due_on: null, files: [], ...more,
})
const file = (call: Asks['call'], title: string, more?: Partial<NewIssue>) => call({ create: { issue: asks(title, more), anyway: true } })
const currentRows = (nonlinear: Nonlinear, team = 'TST') => nonlinear.call({ window: { rows: { current: { team } } } })
const paste = async (page: Page, text: string) => {
  await page.evaluate((it) => {
    const data = new DataTransfer()
    data.setData('text/plain', it)
    // The browser puts the text into the field in the same moment, unless the page says no.
    const field = document.activeElement as HTMLInputElement | HTMLTextAreaElement
    if (field.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))) {
      field.setRangeText(it, field.selectionStart ?? 0, field.selectionEnd ?? 0, 'end')
      field.dispatchEvent(new InputEvent('input', { inputType: 'insertFromPaste', bubbles: true }))
    }
  }, text)
}

/** The line that the keys go to. A list that came with a paste takes them one picture later. */
const hasKeys = (page: Page) => page.getByRole('dialog', { name: 'New issues' }).locator('[role="row"]:focus')

test('pasting a list into New issue lets you toggle parents and parts, keep a draft, add with ⌘Enter and undo all at once by keyboard', async ({ nonlinear, openWindow }) => {
  const existing = await file(nonlinear.call, 'Wash the wool')
  const page = await openWindow({ path: '/drafts' })
  await expect(page.getByRole('heading', { name: 'Drafts', level: 1 })).toBeVisible()

  // Open New issue by keyboard and paste a nested list with a ticked line and a duplicate.
  await page.keyboard.press('c')
  const single = page.getByRole('dialog', { name: 'New issue' })
  await expect(single.getByRole('textbox', { name: 'Title' })).toBeFocused()
  const listText = [
    '- Prepare the dye bath',
    '  - Heat the water',
    '  - Dissolve the pigment',
    '- [x] Weigh the yarn',
    '- Wash the wool',
  ].join('\n')
  await paste(page, listText)

  const many = page.getByRole('dialog', { name: 'New issues' })
  await expect(many.getByRole('heading', { name: 'New issues in' })).toBeVisible()
  await expect(many.locator('.unseen[role="status"]')).toHaveText('5 lines in the list')
  const rows = many.getByRole('grid', { name: 'New issues' }).getByRole('row')
  await expect(rows).toHaveCount(5)
  await expect(rows.nth(0)).toHaveAttribute('aria-selected', 'true')
  await expect(rows.nth(1)).toHaveAttribute('aria-selected', 'true')
  await expect(rows.nth(2)).toHaveAttribute('aria-selected', 'true')
  await expect(rows.nth(3)).toHaveAttribute('aria-selected', 'false')
  await expect(rows.nth(3)).toContainText('Done already')
  await expect(rows.nth(4)).toHaveAttribute('aria-selected', 'true')
  await expect(rows.nth(4)).toContainText(`Looks like ${existing}: Wash the wool`)
  await expect(many.getByText('Nothing is added until you press the button.')).toBeVisible()
  await expect(many.getByRole('button', { name: 'Add 4 issues' })).toBeVisible()

  // Unticking a parent unticks its parts; ticking a part ticks its parent above it.
  await expect(rows.nth(0)).toBeFocused()
  await page.keyboard.press('Space')
  await expect(rows.nth(0)).toHaveAttribute('aria-selected', 'false')
  await expect(rows.nth(1)).toHaveAttribute('aria-selected', 'false')
  await expect(rows.nth(2)).toHaveAttribute('aria-selected', 'false')
  await expect(many.getByRole('button', { name: 'Add 1 issue' })).toBeVisible()

  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await expect(rows.nth(2)).toBeFocused()
  await page.keyboard.press('Space')
  await expect(rows.nth(0)).toHaveAttribute('aria-selected', 'true')
  await expect(rows.nth(1)).toHaveAttribute('aria-selected', 'false')
  await expect(rows.nth(2)).toHaveAttribute('aria-selected', 'true')
  await expect(many.getByRole('button', { name: 'Add 3 issues' })).toBeVisible()

  // Closing keeps the pasted list and its ticks as a draft and reopens them intact.
  await page.keyboard.press('Escape')
  await expect(many).toHaveCount(0)
  // The dialog closes before the browser finishes going back from /new.
  await expect(page).toHaveURL(/\/drafts$/)
  await page.keyboard.press('c')
  await expect(many.getByRole('heading', { name: 'New issues in' })).toBeVisible()
  await expect(rows).toHaveCount(5)
  await expect(rows.nth(0)).toHaveAttribute('aria-selected', 'true')
  await expect(rows.nth(1)).toHaveAttribute('aria-selected', 'false')
  await expect(rows.nth(2)).toHaveAttribute('aria-selected', 'true')
  await expect(rows.nth(3)).toHaveAttribute('aria-selected', 'false')
  await expect(rows.nth(4)).toHaveAttribute('aria-selected', 'true')
  await expect(many.getByRole('button', { name: 'Add 3 issues' })).toBeVisible()

  // "Write one instead" restores the pasted text into the ordinary dialog.
  await many.getByRole('button', { name: 'Write one instead' }).focus()
  await page.keyboard.press('Enter')
  await expect(single.getByRole('textbox', { name: 'Title' })).toBeFocused()
  await expect(single.getByRole('textbox', { name: 'Title' })).toHaveValue(oneLine(listText))
  await page.keyboard.press(selectAll)
  await page.keyboard.press('Backspace')
  await paste(page, listText)
  await expect(rows).toHaveCount(5)
  await expect(hasKeys(page)).toHaveCount(1)

  // Add all 4 ticked lines with ⌘Enter, verify parent-part links, then take all back with one Undo.
  await page.keyboard.press('Meta+Enter')
  await expect(many).toHaveCount(0)
  const toast = page.locator('.toast').filter({ hasText: '4 issues added' })
  await expect(toast).toBeVisible()

  await expect.poll(async () => (await currentRows(nonlinear)).rows.length).toBe(5)
  const created = (await currentRows(nonlinear)).rows
  const bath = created.find(({ title }) => title === 'Prepare the dye bath')
  const heat = created.find(({ title }) => title === 'Heat the water')
  const pigment = created.find(({ title }) => title === 'Dissolve the pigment')
  expect(bath).toBeDefined()
  expect(heat?.parent).toBe(bath?.id)
  expect(pigment?.parent).toBe(bath?.id)

  await page.keyboard.press('Meta+z')
  await expect.poll(async () => (await currentRows(nonlinear)).rows.map(({ id }) => id)).toEqual([existing])
})

/** What the page asks for with `has` in it waits until this is called. */
const hold = async (page: Page, has: string) => {
  let letGo: () => void = () => undefined
  const free = new Promise<void>((resolve) => { letGo = resolve })
  await page.route('**/v1/call', async (route) => {
    if ((route.request().postData() ?? '').includes(has)) await free
    await route.fallback()
  })
  return letGo
}

test('what is written right after a paste stays, and a list that was added before is never added again', async ({ nonlinear, openWindow }) => {
  const page = await openWindow({ path: '/drafts', mayComplain: true, causes: [/^info: Web Inspector blocked /], size: 'least' })
  const letGo = await hold(page, '"read_list"')
  await expect(page.getByRole('heading', { name: 'Drafts', level: 1 })).toBeVisible()
  await page.keyboard.press('c')
  const single = page.getByRole('dialog', { name: 'New issue' })
  const title = single.getByRole('textbox', { name: 'Title' })
  await expect(title).toBeFocused()
  const asked = page.waitForRequest((request) => (request.postData() ?? '').includes('"read_list"'))
  // The answer about the list is still on its way when somebody writes on.
  await paste(page, '- Alpha\n- Beta')
  await page.keyboard.type(' and more')
  await asked
  const answered = page.waitForResponse((response) => (response.request().postData() ?? '').includes('"read_list"'))
  letGo()
  await answered
  await expect(title).toHaveValue('- Alpha - Beta and more')

  await page.keyboard.press(selectAll)
  await page.keyboard.press('Backspace')
  await paste(page, '- Alpha\n- Beta')
  const many = page.getByRole('dialog', { name: 'New issues' })
  const rows = many.getByRole('grid', { name: 'New issues' }).getByRole('row')
  await expect(rows).toHaveCount(2)

  // It is added, and the page is loaded anew before it hears of it.
  let isLost = true
  await page.route('**/v1/call', async (route) => {
    if (!isLost || !(route.request().postData() ?? '').includes('"create_many"')) return route.fallback()
    await route.fetch()
    await route.abort()
  })
  await expect(hasKeys(page)).toHaveCount(1)
  await page.keyboard.press('Meta+Enter')
  await expect.poll(async () => (await currentRows(nonlinear)).rows.length).toBe(2)
  await page.reload()
  isLost = false
  const names = (await currentRows(nonlinear)).rows.map(({ id }) => id)

  await expect(rows).toHaveCount(2)
  await expect(rows.nth(0)).toBeFocused()
  await page.keyboard.press('Space')
  const said = many.getByRole('alert').filter({ hasText: 'This list was already added.' })
  let sent = 0
  page.on('request', (request) => { if ((request.postData() ?? '').includes('"create_many"')) sent += 1 })
  for (let times = 0; times < 2; times += 1) {
    const looked = page.waitForResponse((response) => (response.request().postData() ?? '').includes('"made_by"'))
    await many.getByRole('button', { name: 'Add 1 issue' }).press('Enter')
    await looked
    await expect(many.getByRole('button', { name: 'Put the draft away' })).toBeFocused()
    await expect(said).toContainText(`2 issues: ${names.join(' and ')}. Nothing was added now.`)
  }
  expect(sent).toBe(0)
  expect((await currentRows(nonlinear)).rows).toHaveLength(2)
  await expectWellMade(page)

  // Only this button adds them once more, and only the ticked ones.
  await many.getByRole('button', { name: 'Create issues from selected lines' }).press('Enter')
  await expect(many).toHaveCount(0)
  await expect.poll(async () => (await currentRows(nonlinear)).rows.map((row) => row.title)).toEqual(['Alpha', 'Beta', 'Beta'])
})

test('a pasted list keeps a third of the smallest window beside forty files, and the keyboard gets to the last of them', async ({ nonlinear, openWindow }) => {
  const id = crypto.randomUUID()
  const files = Array.from({ length: 40 }, (_, i) => `file ${String(i).padStart(64, '0')} notes-${String(i + 1)}.txt`)
  const parts = {
    description: Array.from({ length: 30 }, (_, i) => `- Line ${String(i + 1)}`).join('\n'),
    picks: ['team TST', 'list title', ...files].join('\n'),
  }
  for (const [part, text] of Object.entries(parts)) {
    await nonlinear.call({ window: { set_draft: { key: `draft.new-${id}.${part}`, there: null, value: { from: '', text } } } })
  }
  await nonlinear.call({ window: { set_pref: { key: 'new.open', value: id } } })
  const page = await openWindow({ path: '/drafts', size: 'least' })
  await expect(page.getByRole('heading', { name: 'Drafts', level: 1 })).toBeVisible()
  await page.keyboard.press('c')
  const many = page.getByRole('dialog', { name: 'New issues' })
  await expect(many.getByRole('row').first()).toBeFocused()
  const [list, inner] = [await many.locator('.new-issue-list-box').boundingBox(), await page.evaluate(() => window.innerHeight)]
  expect(list?.height).toBeGreaterThanOrEqual(inner / 3)
  await expect(many.getByRole('button', { name: 'Add 30 issues' })).toBeInViewport({ ratio: 1 })
  const last = many.getByRole('button', { name: 'Take notes-40.txt off' })
  await last.focus()
  await expect(last).toBeInViewport({ ratio: 1 })
  await expect(many.getByRole('button', { name: 'Add 30 issues' })).toBeInViewport({ ratio: 1 })
})

test('status time on an issue page fetches lazily and opens the breakdown in team order with keyboard', async ({ nonlinear, openWindow }) => {
  const id = await file(nonlinear.call, 'Card the fleece', { status: await statusNamed(nonlinear, 'To do') })
  for (const [from, to] of [['To do', 'In progress'], ['In progress', 'In review']] as const) {
    await nonlinear.call({ edit: [{ what: { issue: id }, changes: [{ field: 'status', from: await statusNamed(nonlinear, from), to: await statusNamed(nonlinear, to) }] }] })
  }

  const page = await openWindow({ path: `/issue/${id}`, mayComplain: true })
  let asked = 0
  page.on('request', (req) => {
    if ((req.postData() ?? '').includes('"in_statuses"')) asked += 1
  })
  // Reload with the listener attached so any eager fetch on load is caught.
  await page.reload()

  const statusFact = page.locator('[data-fact="status"]')
  await expect(statusFact).toContainText('In review')
  await expect(statusFact).toContainText('today')
  expect(asked).toBe(0)

  // Move from Status picker to the time button by keyboard and open the popup.
  await statusFact.locator('.picker-button').focus()
  await page.keyboard.press('Tab')
  const trigger = statusFact.getByRole('button', { name: /show time in each status/ })
  await expect(trigger).toBeFocused()
  await page.keyboard.press('Enter')

  const pop = page.getByRole('dialog', { name: 'Time in each status' })
  await expect(pop).toBeVisible()
  expect(asked).toBeGreaterThan(0)
  const items = pop.getByRole('list', { name: 'Time in each status' }).getByRole('listitem')
  await expect(items).toHaveCount(3)
  await expect(items.nth(0)).toContainText('To do')
  await expect(items.nth(1)).toContainText('In progress')
  await expect(items.nth(2)).toContainText('In review')
  await expect(items.nth(2)).toContainText('now')

  await page.keyboard.press('Escape')
  await expect(pop).toHaveCount(0)
  await expect(trigger).toBeFocused()
})

test('Add a team lets you start Like another team by keyboard and copies its statuses, labels and proof rules', async ({ nonlinear, openWindow }) => {
  await nonlinear.call({ owner: { add_status: { team: 'TST', name: 'Ready', kind: 'todo' } } })
  await nonlinear.call({ owner: { add_label_to_team: { team: 'TST', group: null, name: 'Wool', color: null } } })

  const page = await openWindow({ path: '/team/TST/issues' })
  await expect(page.getByRole('heading', { name: 'All issues', level: 1 })).toBeVisible()

  // Open Add a team from the command menu by keyboard.
  await page.keyboard.press('Meta+k')
  const command = page.getByRole('dialog', { name: 'Command menu' })
  await expect(command).toBeVisible()
  await page.keyboard.type('Add a team')
  await expect(command.getByRole('menuitem', { name: 'Add a team', exact: true })).toBeVisible()
  await page.keyboard.press('Enter')

  const dialog = page.getByRole('dialog', { name: 'Add a team' })
  await expect(dialog.getByRole('textbox', { name: 'Team name' })).toBeFocused()
  await page.keyboard.type('Dye house')

  // Tab to Like, pick Test by keyboard, verify the soft explanation line, then Tab to prefix and submit.
  await page.keyboard.press('Tab')
  const like = dialog.getByRole('button', { name: /Copy settings from/ })
  await expect(like).toBeFocused()
  await expect(like).toContainText('None (default statuses)')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('listbox')).toBeVisible()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(like).toContainText('Test')
  await expect(dialog.getByText(LIKE_NOTE)).toBeVisible()
  // The list closes with a short fade, and only then does the button have the focus again.
  await expect(like).toBeFocused()

  await page.keyboard.press('Tab')
  const prefix = dialog.getByRole('textbox', { name: 'Issue ID prefix' })
  await expect(prefix).toBeFocused()
  await expect(prefix).toHaveValue('DYE')
  await page.keyboard.press('Enter')

  await expect(page.locator('.toast').filter({ hasText: 'Dye house added.' })).toContainText('Statuses, labels and proof rules came along.')
  await expect(page).toHaveURL(/\/team\/DYE\/issues/)

  const after = await nonlinear.call({ window: 'basics' })
  const dye = after.teams.find(({ prefix: p }) => p === 'DYE')
  expect(dye?.statuses.map(({ name }) => name)).toContain('Ready')
  expect(after.labels.some(({ team, name }) => team === 'DYE' && name === 'Wool')).toBe(true)
})
