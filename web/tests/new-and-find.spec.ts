import { expect, test, type Locator, type Page } from '@playwright/test'
import { capsOfLine, keyGroups } from '../src/keys.ts'
import { enter, expectNoBarriers, middle, openGallery, openStill, pointAt, twice, twoPalettes, undoToast } from './gallery.ts'
import { selectAll } from './keys.ts'

const BIG = { width: 1440, height: 900 }
const SMALL = { width: 960, height: 640 }
/** All commands of an issue fit, and the gallery's own messages stand below them. */
const TALL = { width: 1440, height: 1100 }

/** With PICTURES=<folder> it leaves a picture of each screen there, to lay beside the drawing.
    Playwright adds a style sheet for it, which the page's policy refuses. So look at what the
    page complained about before. */
async function picture(page: Page, name: string) {
  const folder = process.env['PICTURES']
  if (folder) await page.screenshot({ path: `${folder}/${name}.png` })
}
const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click()
const lastDone = (page: Page) => page.locator('#last-shortcut')
/** Says what a test asks of the gallery: see `Tried` there. It is back once the page has drawn it,
    so whatever comes right behind it finds the page as it was asked for. */
const tryThis = (page: Page, detail: object) =>
  page.evaluate(
    (it) =>
      new Promise<void>((done) => {
        window.addEventListener('gallery-tried', () => { done() }, { once: true })
        window.dispatchEvent(new CustomEvent('gallery-try', { detail: it }))
      }),
    detail,
  )
/** A key as WebKit sends it while an input method takes it: with the code 229, and not as
    one that is being put together. */
const taken = (page: Page, key: string) =>
  page.evaluate((it) => {
    const event = new KeyboardEvent('keydown', { key: it, bubbles: true, cancelable: true })
    Object.defineProperty(event, 'keyCode', { value: 229 })
    document.activeElement?.dispatchEvent(event)
  }, key)
/** While the clock of the page stands still: goes on from picture to picture until this is
    gone. A dialog takes longer for that than `until` allows. */
const isGone = (page: Page, what: Locator) =>
  expect(async () => {
    await page.clock.runFor(8)
    await expect(what).toHaveCount(0, { timeout: 100 })
  }).toPass({ intervals: [5] })
const paste = (page: Page, text: string) =>
  page.evaluate((it) => {
    const data = new DataTransfer()
    data.setData('text/plain', it)
    document.activeElement?.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
  }, text)

for (const [size, name] of [[SMALL, 'ShortcutsSmall']] as const) {
  test(`${name}: every shortcut stands there with its keys, and the list scrolls to its end`, async ({ page }) => {
    await page.setViewportSize(size)
    const said = await openGallery(page)
    await press(page, 'See all shortcuts')
    const list = page.getByRole('dialog', { name: 'Shortcuts' })
    for (const { title, lines } of keyGroups) {
      await expect(list.getByRole('heading', { name: title })).toBeVisible()
      for (const line of lines) {
        const row = list.locator('.shortcuts-line', { has: page.getByText(line.words, { exact: true }) })
        await expect(row.locator('kbd')).toHaveText(capsOfLine(line))
      }
    }
    expect(await list.locator('.shortcuts').evaluate((one) => one.scrollWidth - one.clientWidth)).toBe(0)
    for (const side of await list.locator('.shortcuts-side').all()) {
      const last = side.locator('.shortcuts-line').last()
      await last.scrollIntoViewIfNeeded()
      await expect(last).toBeInViewport({ ratio: 1 })
    }
    await expectNoBarriers(page, '.dialog-frame')
    expect(said).toEqual([])
    await picture(page, name)
    await page.keyboard.press('Escape')
    await expect(list).toHaveCount(0)
  })
}

test('keys do what the list says, and nothing while somebody types or something is open', async ({ page }) => {
  await openGallery(page)
  await press(page, 'Let shortcuts count')
  const last = lastDone(page)
  await page.keyboard.press('s')
  await expect(last).toHaveText('status')
  await page.keyboard.press('g')
  await page.keyboard.press('a')
  await expect(last).toHaveText('all')
  // After G a letter that leads nowhere is used up.
  await page.keyboard.press('g')
  await page.keyboard.press('s')
  await page.keyboard.press('p')
  await expect(last).toHaveText('priority')

  const title = page.getByRole('textbox', { name: 'Title', exact: true }).first()
  await title.fill('')
  await title.pressSequentially('gw cs/?')
  await expect(title).toHaveValue('gw cs/?')
  await expect(last).toHaveText('priority')
  await page.keyboard.press('Meta+k')
  await expect(last).toHaveText('command')
  await expect(page.getByRole('dialog', { name: 'Command menu' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('.veil')).toHaveCount(0)

  await page.getByRole('button', { name: 'Shortcuts count here' }).focus()
  await page.keyboard.press('?')
  await expect(page.getByRole('dialog', { name: 'Shortcuts' })).toBeVisible()
  await page.keyboard.press('s')
  await page.keyboard.press('Escape')
  await expect(page.locator('.veil')).toHaveCount(0)
  await expect(last).toHaveText('shortcuts')
  // Behind a menu of the page no key counts either.
  await press(page, 'A menu of the page')
  await expect(page.getByRole('menuitem', { name: 'Nothing to do' })).toBeVisible()
  await page.keyboard.press('s')
  await page.keyboard.press('Escape')
  await expect(page.locator('.pop')).toHaveCount(0)
  await expect(last).toHaveText('shortcuts')
  // A key that a part has used itself isn't a shortcut as well: a row of a list does
  // something of its own with S.
  await page.getByRole('button', { name: 'A row with a key of its own' }).focus()
  await page.keyboard.press('s')
  await expect(last).toHaveText('shortcuts')
  // Another letter counts there.
  await page.keyboard.press('p')
  await expect(last).toHaveText('priority')
  await page.keyboard.press('?')
  await expect(page.getByRole('dialog', { name: 'Shortcuts' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('.veil')).toHaveCount(0)
  await expect(last).toHaveText('shortcuts')
  // Neither is Space on a button, where Space picks a card up in a list.
  await tryThis(page, { where: 'list' })
  await page.getByRole('button', { name: 'See all shortcuts' }).focus()
  await page.keyboard.press('Space')
  await expect(page.getByRole('dialog', { name: 'Shortcuts' })).toBeVisible()
  await expect(last).toHaveText('shortcuts')
})

for (const { theme, mode } of twoPalettes) {
  test(`${theme}, ${mode}: the shortcuts can be read`, async ({ page }) => {
    await openGallery(page, { theme, mode })
    await press(page, 'See all shortcuts')
    await expectNoBarriers(page, '.dialog-frame')
  })
}

const newIssue = (page: Page) => page.getByRole('dialog', { name: 'New issue' })
const titleOf = (page: Page) => newIssue(page).getByRole('textbox', { name: 'Title' })
const textOf = (page: Page) => newIssue(page).getByRole('textbox', { name: 'Description' })
const drag = 'Drag a card between columns with the keyboard'

for (const [size, mode, name] of [[BIG, 'light', 'NewIssue'], [SMALL, 'dark', 'NewIssueDark']] as const) {
  test(`${name}: a draft with an issue that may be the same`, async ({ page }) => {
    await page.setViewportSize(size)
    const said = await openGallery(page, { mode })
    await press(page, 'Write a new issue')
    await expect(titleOf(page)).toHaveValue(drag)
    await expect(titleOf(page)).toBeFocused()
    await expect(newIssue(page).getByText('This issue may already exist')).toBeVisible()
    await expect(newIssue(page).getByRole('button', { name: 'Create issue' })).toBeInViewport({ ratio: 1 })
    await expectNoBarriers(page, '.dialog-frame')
    expect(said).toEqual([])
    await picture(page, name)
    await newIssue(page).getByRole('button', { name: 'TST-12' }).click()
    await expect(page.getByText('This would open TST-12')).toBeVisible()
  })
}

for (const [size, name] of [[SMALL, 'NewIssueNextSmall']] as const) {
  test(`${name}: with "Create another" the next one begins with its title`, async ({ page }) => {
    await page.setViewportSize(size)
    const said = await openGallery(page)
    await press(page, 'Write a new issue')
    await newIssue(page).getByText('Create another').click()
    await textOf(page).focus()
    await page.keyboard.press('Meta+Enter')
    await expect(newIssue(page).getByText('TST-37 is filed, and has no owner yet.')).toBeVisible()
    await expect(titleOf(page)).toBeFocused()
    await expect(titleOf(page)).toHaveValue('')
    await expectNoBarriers(page, '.dialog-frame')
    expect(said).toEqual([])
    await picture(page, name)
    // Without a title there is nothing to create, and the keyboard goes where it is missing.
    await textOf(page).focus()
    await page.keyboard.press('Meta+Enter')
    await expect(titleOf(page)).toBeFocused()
    await page.keyboard.type('One more')
    await page.keyboard.press('Meta+Enter')
    await expect(newIssue(page).getByText('TST-38 is filed')).toBeVisible()
    await newIssue(page).getByRole('button', { name: 'Open it' }).click()
    await expect(page.getByText('This would open TST-38')).toBeVisible()
  })
}

test('while an issue is being created, nothing that is typed is lost or becomes a shortcut', async ({ page }) => {
  await openStill(page)
  await tryThis(page, { lag: 600 })
  await press(page, 'Let shortcuts count')
  await press(page, 'Write a new issue')
  await titleOf(page).focus()
  // Two presses send one issue. Until the answer the fields rest, and keep the focus.
  await page.keyboard.press('Meta+Enter')
  await page.keyboard.press('Meta+Enter')
  await page.keyboard.type(' and more')
  await expect(titleOf(page)).toHaveValue(drag)
  await expect(titleOf(page)).toBeFocused()
  await expect(newIssue(page).getByRole('status').getByText('Creating the issue. You can continue writing when Nonlinear responds.')).toBeVisible()
  // That says it once. No note lies over what stands below the field.
  await expect(page.getByRole('tooltip')).toHaveCount(0)
  // All that can be picked is pale in the same way, and the team too.
  const pale = await newIssue(page).locator('.new-issue-picks button, .new-issue-head .picker button, .new-issue-means button').evaluateAll((all) => all.map((one) => getComputedStyle(one).opacity))
  expect(pale).toHaveLength(10)
  expect(new Set(pale)).toEqual(new Set(['0.42']))
  // "Add requirement" says why, too, and adds none.
  const add = newIssue(page).getByRole('button', { name: 'Add requirement' })
  await expect(add).toHaveAccessibleDescription('Creating issue…')
  const means = newIssue(page).getByRole('textbox', { name: /^Requirement \d+$/ })
  const count = await means.count()
  await add.dispatchEvent('click')
  await expect(means).toHaveCount(count)
  // VoiceOver hears that nothing can be written, and Backspace never means "one page back".
  await expect(titleOf(page)).toHaveAttribute('readonly', '')
  const goesOn = await titleOf(page).evaluate((field) => field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true, cancelable: true })))
  expect(goesOn).toBe(false)
  await picture(page, 'NewIssue-filing')
  // It closes by itself. Whoever types on is in the middle of a word: no letter is a
  // shortcut, and the space bar doesn't press the button that has the focus again. Neither
  // does a letter get into the next draft while the window is still there: when the answer
  // comes at once it still fades in, and it goes only after that.
  await page.locator('.veil').evaluate((veil) => veil.animate([{ opacity: 1 }, { opacity: 1 }], 60_000).id)
  await page.clock.runFor(600)
  await expect(page.getByText('TST-37 is filed')).toBeVisible()
  await page.keyboard.type('b')
  await expect(newIssue(page)).toHaveCount(1)
  await page.locator('.veil').evaluate((veil) => {
    for (const one of veil.getAnimations()) one.finish()
  })
  await isGone(page, newIssue(page))
  await page.keyboard.type('l s')
  await expect(page.getByText('TST-37 is filed')).toBeVisible()
  await expect(page.getByText('TST-38')).toHaveCount(0)
  await expect(lastDone(page)).toHaveText('')
  await expect(newIssue(page)).toHaveCount(0)
  await page.clock.runFor(500)
  await page.keyboard.press('s')
  await expect(lastDone(page)).toHaveText('status')

  // The server says no: all of it is still there, and can be changed again.
  await tryThis(page, { lag: 300, refuse: true })
  await enter(page, 'Write a new issue')
  await expect(titleOf(page)).toHaveValue('')
  await titleOf(page).fill('Say no to this')
  await page.keyboard.press('Meta+Enter')
  await page.clock.runFor(300)
  await expect(page.getByText('It wasn’t filed')).toBeVisible()
  await expect(titleOf(page)).toBeFocused()
  await page.keyboard.type(', please')
  await expect(titleOf(page)).toHaveValue('Say no to this, please')

  // With "Create another" the next one begins at the press, and keeps what is typed into it.
  await newIssue(page).getByText('Create another').click()
  await titleOf(page).focus()
  await page.keyboard.press('Meta+Enter')
  await expect(titleOf(page)).toHaveValue('')
  await page.keyboard.type('The next thought')
  await page.clock.runFor(300)
  await expect(titleOf(page)).toHaveValue('The next thought')
  // What the server refused is a draft of its own, with the server's words.
  await newIssue(page).getByRole('button', { name: '5 drafts' }).click()
  const refused = page.getByRole('dialog', { name: 'Drafts' }).getByRole('listitem').filter({ hasText: 'Say no to this, please' })
  await expect(refused).toContainText('It wasn’t filed: The server’s own sentence.')
  await picture(page, 'Drafts-refused')
  await page.keyboard.press('Escape')
  await isGone(page, page.getByRole('dialog', { name: 'Drafts' }))

  // Closed and opened again while one is on its way: an empty one, and it stays open.
  await tryThis(page, { lag: 5_000, refuse: false })
  await newIssue(page).getByText('Create another').click()
  await titleOf(page).focus()
  await page.keyboard.press('Meta+Enter')
  await page.keyboard.press('Escape')
  await isGone(page, newIssue(page))
  await enter(page, 'Write a new issue')
  await expect(titleOf(page)).toHaveValue('')
  await page.keyboard.type('Another thought')
  await page.clock.runFor(5_000)
  await expect(page.getByText('TST-38 is filed')).toBeVisible()
  await expect(titleOf(page)).toHaveValue('Another thought')
})

test('with "Create another" nothing is typed into the wrong place, however long the server takes', async ({ page }) => {
  await openStill(page)
  await tryThis(page, { lag: 1_000 })
  await press(page, 'Write a new issue')
  await newIssue(page).getByText('Create another').click()
  const answer = async (id: string) => {
    await page.clock.runFor(1_000)
    await expect(newIssue(page).getByText(`${id} is filed`)).toBeVisible()
  }
  // From the button, which goes off with the new draft because that has no title yet.
  const create = newIssue(page).getByRole('button', { name: 'Create issue' })
  const { x, y } = await middle(create)
  await page.mouse.click(x, y)
  await page.keyboard.type('After a press')
  await expect(titleOf(page)).toHaveValue('After a press')
  await answer('TST-37')
  let number = 38
  for (const key of ['Enter', 'Space', 'Meta+Enter']) {
    await create.focus()
    await page.keyboard.press(key)
    await page.keyboard.type(`After ${key}`)
    await expect(titleOf(page), key).toHaveValue(`After ${key}`)
    await answer(`TST-${String(number++)}`)
    await expect(titleOf(page), key).toBeFocused()
  }

  // In each of these the answer comes in the middle of a sentence.
  // The text of the next one.
  await page.keyboard.press('Meta+Enter')
  await page.keyboard.type('The next title')
  await page.keyboard.press('Enter')
  await page.keyboard.type('A long text')
  await answer('TST-41')
  await page.keyboard.type(' that goes on')
  await expect(textOf(page)).toHaveValue('A long text that goes on')
  await expect(titleOf(page)).toHaveValue('The next title')
  // Its title, sent from the text of the one before.
  await page.keyboard.press('Meta+Enter')
  await page.keyboard.type('A title')
  await answer('TST-42')
  await page.keyboard.type(' that goes on')
  await expect(titleOf(page)).toHaveValue('A title that goes on')
  await expect(textOf(page)).toHaveValue('')
  // A line of "Done means".
  await page.keyboard.press('Meta+Enter')
  await page.keyboard.type('With a line')
  await newIssue(page).getByRole('button', { name: 'List the requirements' }).click()
  await page.keyboard.type('A line')
  await answer('TST-43')
  await page.keyboard.type(' that goes on')
  await expect(newIssue(page).getByRole('textbox', { name: 'Requirement 1' })).toHaveValue('A line that goes on')
  await expect(titleOf(page)).toHaveValue('With a line')
  // Another draft from the list. It begins with its title too.
  await page.keyboard.press('Meta+Enter')
  await newIssue(page).getByRole('button', { name: /^\d drafts?$/ }).click()
  await page.getByRole('dialog', { name: 'Drafts' }).getByRole('button', { name: /^Show the night shift/ }).click()
  await expect(titleOf(page)).toHaveValue('Show the night shift on the calendar')
  await isGone(page, page.getByRole('dialog', { name: 'Drafts' }))
  await expect(titleOf(page)).toBeFocused()
  await page.keyboard.type(', too')
  await textOf(page).fill('Its text')
  await answer('TST-44')
  await page.keyboard.type(' goes on')
  await expect(textOf(page)).toHaveValue('Its text goes on')
  await expect(titleOf(page)).toHaveValue('Show the night shift on the calendar, too')
  // Esc closes the window at once, also while it waits.
  await create.focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await isGone(page, newIssue(page))
})

test('only the last size stays, in a kept draft and after another pick', async ({ page }) => {
  await openGallery(page)
  await press(page, 'Write a new issue')
  await press(page, '4 drafts')
  const drafts = page.getByRole('dialog', { name: 'Drafts' })
  await drafts.getByRole('button', { name: /^Show the night shift/ }).click()
  await expect(drafts).toHaveCount(0)
  const labels = newIssue(page).getByRole('button', { name: /Label/ })
  await expect(labels).toContainText('Big')
  await labels.click()
  const small = page.getByRole('option', { name: 'Small' })
  const big = page.getByRole('option', { name: 'Big' })
  await expect(big).toHaveAttribute('aria-selected', 'true')
  await expect(small).toHaveAttribute('aria-selected', 'false')
  await small.click()
  await expect(small).toHaveAttribute('aria-selected', 'true')
  await expect(big).toHaveAttribute('aria-selected', 'false')
  await page.keyboard.press('Escape')
  await expect(labels).toContainText('Small')
  await titleOf(page).press('Meta+Enter')
  const sent = JSON.parse((await page.locator('#last-sent').textContent()) ?? '') as Record<string, unknown>
  expect(sent['labels']).toEqual([3])
})

test('everything that is picked, pasted or attached is kept, and goes to the server', async ({ page }) => {
  await openGallery(page)
  await press(page, 'Write a new issue')
  const pick = async (button: RegExp, choice: string | RegExp) => {
    await newIssue(page).getByRole('button', { name: button }).click()
    await page.getByRole('option', { name: choice }).click()
  }
  // At most three issues that may be the same, and a title is one line.
  await titleOf(page).fill('Nearly the same')
  await expect(newIssue(page).locator('.new-issue-same')).toHaveCount(3)
  await titleOf(page).fill('Two\nlines')
  await expect(titleOf(page)).toHaveValue('Two lines')

  // A project belongs to its team.
  await expect(newIssue(page).getByRole('button', { name: /Project/ })).toContainText('Claims and status')
  await pick(/Team/, 'Website')
  await expect(newIssue(page).getByRole('button', { name: /Project/ })).not.toContainText('Claims and status')
  // And it doesn't come back with the team: the draft has no project any more.
  await pick(/Team/, 'Workshop')
  await expect(newIssue(page).getByRole('button', { name: /Team/ })).toContainText('Workshop')
  await expect(newIssue(page).getByRole('button', { name: /Project/ })).not.toContainText('Claims and status')
  await pick(/Project/, 'Look and feel')
  await expect(newIssue(page).getByRole('button', { name: /Project/ })).toContainText('Look and feel')
  await pick(/Project/, 'No project')
  await pick(/Status/, 'In review')
  await pick(/Priority/, 'High')
  await pick(/Label/, /^Board/)
  await page.keyboard.press('Escape')
  await newIssue(page).getByRole('button', { name: /Owner/ }).click()
  // The only team of agent-a is in the trash.
  await expect(page.getByRole('option', { name: 'agent-b' })).toBeVisible()
  await expect(page.getByRole('option', { name: 'agent-a' })).toHaveCount(0)
  await page.getByRole('option', { name: 'agent-b' }).click()
  await page.keyboard.press('Escape')
  await newIssue(page).getByRole('button', { name: 'Due' }).click()
  await page.getByRole('menuitemradio', { name: 'Tomorrow' }).click()

  // "Done means": Backspace takes a letter of a line with words, and a line only if it is
  // empty. A key that is held down does it once.
  const means = newIssue(page).getByRole('textbox', { name: /^Requirement \d+$/ })
  await means.nth(1).focus()
  await means.nth(1).evaluate((field: HTMLTextAreaElement) => {
    field.setSelectionRange(field.value.length, field.value.length)
  })
  await page.keyboard.press('Backspace')
  await expect(means).toHaveCount(2)
  await expect(means.nth(1)).toHaveValue('VoiceOver says where the card is no')
  for (let i = 0; i < 3; i++) await page.keyboard.down('Enter')
  await page.keyboard.up('Enter')
  await expect(means).toHaveCount(3)
  for (let i = 0; i < 4; i++) await page.keyboard.down('Backspace')
  await page.keyboard.up('Backspace')
  await expect(means).toHaveCount(2)
  await expect(means.nth(1)).toHaveValue('VoiceOver says where the card is no')
  // Each pasted line becomes a line.
  await page.keyboard.press('Enter')
  await paste(page, '- One\n- Two\r\n\n3. Three')
  await expect(means).toHaveCount(5)
  await expect(means.nth(2)).toHaveValue('One')
  await expect(means.nth(4)).toHaveValue('Three')
  await expect(means.nth(4)).toBeFocused()

  // One file is taken off, and the other stays. After the last one the keyboard is at "Attach".
  const attach = newIssue(page).getByRole('button', { name: 'Attach' })
  /** What the Mac's window to choose files gives back. */
  const choose = async (...names: string[]) => {
    const chooser = page.waitForEvent('filechooser')
    await attach.click()
    await (await chooser).setFiles(names.map((name) => ({ name, mimeType: 'text/plain', buffer: Buffer.from(name) })))
  }
  await choose('notes.txt', 'more.txt')
  const files = newIssue(page).getByRole('list', { name: 'Files' }).getByRole('listitem')
  await expect(files).toHaveCount(2)
  await files.first().getByRole('button').focus()
  await page.keyboard.press('Enter')
  await expect(files).toHaveCount(1)
  await expect(files).toBeFocused()

  await newIssue(page).getByText('Create another').click()
  await page.keyboard.press('Meta+Enter')
  await expect(newIssue(page).getByText('TST-37 is filed.')).toBeVisible()
  const sent = JSON.parse((await page.locator('#last-sent').textContent()) ?? '') as Record<string, unknown>
  expect(sent).toMatchObject({ team: 'TST', title: 'Two lines', project: null, status: 13, priority: 2, labels: [2], owners: ['agent-b'] })
  expect(sent['dueOn']).toMatch(/^\d{4}-\d\d-\d\d$/)
  expect(sent['files']).toHaveLength(1)
  expect((sent['doneMeans'] as { text: string }[]).map(({ text }) => text).slice(2)).toEqual(['One', 'Two', 'Three'])
  // The next one is as urgent, and in the same team. Nothing else is taken along.
  await expect(newIssue(page).getByRole('button', { name: /Priority/ })).toContainText('High')
  await expect(newIssue(page).getByRole('button', { name: /Owner/ })).not.toContainText('agent-b')
  await expect(files).toHaveCount(0)
  await choose('notes.txt')
  await files.getByRole('button').focus()
  await page.keyboard.press('Enter')
  await expect(files).toHaveCount(0)
  await expect(attach).toBeFocused()
})

test('of two files with the same contents only the one that was meant is taken off', async ({ page }) => {
  await openGallery(page)
  await press(page, 'Write a new issue')
  const attach = async () => {
    const chooser = page.waitForEvent('filechooser')
    await newIssue(page).getByRole('button', { name: 'Attach' }).click()
    await (await chooser).setFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('notes') })
  }
  await attach()
  await expect(newIssue(page).getByRole('list', { name: 'Files' }).getByRole('listitem')).toHaveCount(1)
  await tryThis(page, { twin: 'copy of notes.txt' })
  await attach()
  const files = newIssue(page).getByRole('list', { name: 'Files' }).getByRole('listitem')
  await expect(files).toHaveText(['notes.txt', 'copy of notes.txt'])
  await newIssue(page).getByRole('button', { name: 'Take copy of notes.txt off' }).press('Enter')
  await expect(files).toHaveText(['notes.txt'])
})

test('a key that an input method takes does nothing here', async ({ page }) => {
  await openGallery(page)
  await press(page, 'Write a new issue')
  await titleOf(page).focus()
  await taken(page, 'Enter')
  await expect(titleOf(page)).toBeFocused()
  const means = newIssue(page).getByRole('textbox', { name: /^Requirement \d+$/ })
  await means.nth(1).focus()
  await taken(page, 'Enter')
  await expect(means).toHaveCount(2)
  await taken(page, 'Escape')
  await expect(newIssue(page)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(newIssue(page)).toHaveCount(0)

  await enter(page, 'Find or do something')
  await page.keyboard.type('trash')
  await expect(marked(page)).toHaveText('Trash')
  await taken(page, 'Enter')
  await expect(did(page)).toHaveCount(0)
  await expect(menu(page)).toBeVisible()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await expect(menu(page)).toHaveCount(0)

  await enter(page, 'Go to the search page')
  await expect(search(page)).toBeFocused()
  await taken(page, 'Escape')
  await expect(search(page)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(search(page)).toHaveCount(0)
})

test('nothing that was typed is lost by a key or a press', async ({ page }) => {
  await openGallery(page)
  await press(page, 'Write a new issue')
  await titleOf(page).fill('Say why a claim ended')
  await page.keyboard.press('Enter')
  await expect(textOf(page)).toBeFocused()
  // Behind what stands there.
  await page.keyboard.type(' And say why.')
  await newIssue(page).getByRole('button', { name: 'Add requirement' }).click()
  await page.keyboard.type('The reason stands there')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Backspace')
  await page.keyboard.type(', always')
  await page.keyboard.press('Enter')
  await page.keyboard.type('Also when it was me')

  const expectAll = async () => {
    await expect(titleOf(page)).toHaveValue('Say why a claim ended')
    await expect(textOf(page)).toHaveValue(/^Dragging needs a mouse.*arrow keys\. And say why\.$/)
    await expect(newIssue(page).getByRole('textbox', { name: 'Requirement 3' })).toHaveValue('The reason stands there, always')
    await expect(newIssue(page).getByRole('textbox', { name: 'Requirement 4' })).toHaveValue('Also when it was me')
  }
  await expectAll()
  // A press beside it does nothing. Esc and the cross close it, and it is all there again.
  await page.mouse.click(8, 8)
  await expectAll()
  // The press took the focus out of the window for a moment. On a slow Mac that moment is
  // long, and Esc has nowhere to go in it.
  await expect(newIssue(page).locator(':focus')).toHaveCount(1)
  await page.keyboard.press('Escape')
  await expect(newIssue(page)).toHaveCount(0)
  await press(page, 'Write a new issue')
  await expectAll()
  await press(page, 'Close and keep draft')
  await expect(newIssue(page)).toHaveCount(0)
  await press(page, 'Write a new issue')
  await expectAll()
  // To look at it, and back. Enter in the title goes on to the text from there too.
  await newIssue(page).getByRole('button', { name: 'Preview' }).click()
  await expect(newIssue(page).getByText('And say why.')).toBeVisible()
  await titleOf(page).focus()
  await page.keyboard.press('Enter')
  await expect(textOf(page)).toBeFocused()
  await newIssue(page).getByRole('button', { name: 'Preview' }).click()
  await newIssue(page).getByRole('button', { name: 'Write' }).click()
  // Another team keeps the words.
  await newIssue(page).getByRole('button', { name: /Team/ }).click()
  await page.getByRole('option', { name: 'Website' }).click()
  await expectAll()
  // Esc in a list that is open closes the list, and not what is being written.
  const priority = newIssue(page).getByRole('button', { name: /Priority/ })
  const list = page.getByRole('listbox', { name: /Priority/ })
  await priority.click()
  await expect(list.locator(':focus')).toHaveCount(1)
  await page.keyboard.press('Escape')
  await expect(list).toHaveCount(0)
  await expectAll()
  // ⌘Enter there is an Enter for the list, which closes too, and nothing is filed. An Esc after
  // it would be for this window. So each of the two keys has a list of its own here.
  await priority.press('Enter')
  await expect(list.locator(':focus')).toHaveCount(1)
  await page.keyboard.press('Meta+Enter')
  await expect(list).toHaveCount(0)
  await expectAll()
  await expect(page.locator('#last-sent')).toBeEmpty()
})

test('⌘Enter creates, also from a button, and only once', async ({ page }) => {
  await openGallery(page)
  await press(page, 'Write a new issue')
  await newIssue(page).getByRole('button', { name: 'Attach' }).focus()
  await page.keyboard.press('Meta+Enter')
  await expect(newIssue(page)).toHaveCount(0)
  await expect(page.getByText('TST-37 is filed')).toBeVisible()
  await expect(page.getByText('TST-38')).toHaveCount(0)
})

test('Drafts: another one opens, and what is thrown away can be put back', async ({ page }) => {
  await page.setViewportSize(BIG)
  const said = await openStill(page)
  await press(page, 'Write a new issue')
  await press(page, '4 drafts')
  const list = page.getByRole('dialog', { name: 'Drafts' })
  const lines = list.getByRole('listitem')
  const away = (name: string) => list.getByRole('button', { name: `Discard draft: ${name}` })
  await expect(lines).toHaveCount(4)
  await expect(list.getByText(/^\d min ago, when agent-a’s was kept$/)).toBeVisible()
  await expect(lines.nth(1)).toContainText('in Look and feel')
  expect(said).toEqual([])

  // A double press throws one away, and not the one that comes under the pointer then.
  await pointAt(page, away('Show the night shift on the calendar'))
  await twice(page, 60)
  await expect(lines).toHaveCount(3)
  // The keyboard is on the line that took its place.
  await expect(lines.nth(1)).toBeFocused()
  // Two more: there is one message for all of them, with one way back.
  await away('Untitled').focus()
  await page.keyboard.press('Enter')
  await away('Your text for TST-14').focus()
  await page.keyboard.press('Enter')
  await expect(lines).toHaveCount(1)
  await expect(page.getByText('Discarded 3 drafts')).toBeVisible()
  await expect(undoToast(page)).toHaveCount(1)
  await undoToast(page).click()
  await expect(page.getByRole('button', { name: '4 drafts' })).toBeVisible()
  if ((await list.count()) === 0) await press(page, '4 drafts')

  // The one that is open isn't opened again. Another one is.
  await list.getByRole('button', { name: /^Drag a card between columns/ }).click()
  await isGone(page, list)
  await expect(page.locator('#drafts-opened')).toHaveText('0')
  await press(page, '4 drafts')
  await list.getByRole('button', { name: /^Show the night shift/ }).click()
  await isGone(page, list)
  await expect(titleOf(page)).toHaveValue('Show the night shift on the calendar')
  await expect(page.locator('#drafts-opened')).toHaveText('1')
  await expect(titleOf(page)).toBeFocused()

  // The one that is being written: an empty one comes in its place, and it can be put back too.
  await press(page, '4 drafts')
  await away('Show the night shift on the calendar').focus()
  await page.keyboard.press('Enter')
  await expect(titleOf(page)).toHaveValue('')
  // The keyboard stays in the list, and Esc closes the list and not the window.
  await expect(list.locator(':focus')).toHaveCount(1)
  await page.keyboard.press('Escape')
  await isGone(page, list)
  // The focus goes back with the next picture.
  await page.clock.runFor(50)
  await expect(newIssue(page).getByRole('button', { name: /^\d drafts?$/ })).toBeFocused()
  await undoToast(page).click()
  await press(page, '4 drafts')
  await list.getByRole('button', { name: 'Your text for TST-14' }).first().click()
  await expect(page.getByText('This would open TST-14 with both texts')).toBeVisible()
})

test('while the server is away writing goes on, and it says where the text is', async ({ page }) => {
  await page.setViewportSize(BIG)
  await openGallery(page)
  await press(page, 'Write a new issue')
  // The list of drafts goes with the server, and so does the issue that may be the same.
  // The keyboard was in each of them, and is in the title then.
  await press(page, '4 drafts')
  await expect(page.getByRole('dialog', { name: 'Drafts' })).toBeVisible()
  await expectNoBarriers(page, '.pop')
  await picture(page, 'Drafts')
  await answers(page)
  await expect(page.getByRole('dialog', { name: 'Drafts' })).toHaveCount(0)
  await expect(titleOf(page)).toBeFocused()
  await answers(page)
  await newIssue(page).getByRole('button', { name: /TST-12/ }).focus()
  await answers(page)
  await expect(newIssue(page).getByRole('button', { name: /TST-12/ })).toHaveCount(0)
  // At once, and not a moment later: in between, Esc would go nowhere.
  expect(await page.evaluate(() => document.activeElement?.getAttribute('aria-label'))).toBe('Title')
  await expect(newIssue(page).getByRole('status').getByText('Only in this window until Nonlinear responds')).toBeVisible()
  await titleOf(page).fill('Written meanwhile')
  await page.keyboard.press('Meta+Enter')
  await expect(newIssue(page)).toBeVisible()
  await newIssue(page).getByRole('button', { name: 'Create issue' }).hover()
  await expect(page.getByRole('tooltip')).toHaveText('Unavailable while Nonlinear isn’t responding')
  await picture(page, 'NewIssue-away')
  // Nothing can be attached either. By the pointer: the keys may still rest, because the
  // issue that may be the same went by itself.
  const attach = await middle(newIssue(page).getByRole('button', { name: 'Attach' }))
  await page.mouse.click(attach.x, attach.y)
  await expect(newIssue(page).getByRole('list', { name: 'Files' })).toHaveCount(0)
  await page.evaluate(() => window.dispatchEvent(new Event('gallery-new-answers')))
  await expect(titleOf(page)).toHaveValue('Written meanwhile')
  await page.keyboard.press('Meta+Enter')
  await expect(page.getByText('TST-37 is filed')).toBeVisible()
})

test('Esc closes it from every place where somebody writes', async ({ page }) => {
  await openGallery(page)
  for (const name of ['Title', 'Description', 'Requirement 1']) {
    // By keyboard: the pointer would rest on the button that comes up again each time.
    await enter(page, 'Write a new issue')
    await newIssue(page).getByRole('textbox', { name }).focus()
    await page.keyboard.press('Escape')
    await expect(newIssue(page), name).toHaveCount(0)
  }
})

const menu = (page: Page) => page.getByRole('dialog', { name: 'Command menu' })
const line = (page: Page, name: string | RegExp) => menu(page).getByRole('menuitem', { name })
/** What the server finds now, for the words that stand there. */
const nowFound = (page: Page, ...ids: string[]) =>
  page.evaluate((detail) => window.dispatchEvent(new CustomEvent('gallery-found', { detail })), ids)

for (const [size, mode, name] of [[BIG, 'light', 'Command'], [SMALL, 'dark', 'CommandDark']] as const) {
  test(`${name}: everything that can be done here, with its keys`, async ({ page }) => {
    await page.setViewportSize(size)
    const said = await openGallery(page, { mode })
    await enter(page, 'Find or do something')
    await expect(menu(page).getByRole('searchbox')).toBeFocused()
    // The first line only opens a choice, so it is the one that Enter does.
    await expect(marked(page)).toHaveText(/^Change status/)
    await expect(menu(page).getByRole('group').first().getByRole('presentation').first()).toHaveText('TST-14, Two agents can’t claim the same issue')
    for (const words of ['Change status', 'Show history', 'Move to Trash…', 'New issue', 'Trash', 'Inbox']) {
      await expect(menu(page).getByRole('menuitem').getByText(words, { exact: true })).toHaveCount(1)
    }
    await expect(line(page, /^Inbox/).locator('kbd')).toHaveText(['G', 'I'])
    // The arrow keys go through all of it, and bring each line into sight.
    await page.keyboard.press('ArrowUp')
    await expect(line(page, /^Trash$/)).toBeInViewport({ ratio: 0.95 })
    await expect(line(page, /^Trash$/)).toHaveAttribute('data-focused', 'true')
    await page.keyboard.press('ArrowDown')
    await expect(line(page, /^Change status/)).toBeInViewport({ ratio: 0.95 })
    await expect(line(page, /^Change status/)).toHaveAttribute('data-focused', 'true')
    // With the title above them, which says which issue they change.
    await expect(menu(page).getByText('TST-14, Two agents can’t claim the same issue')).toBeInViewport({ ratio: 1 })
    // What would be undone stands there.
    await expect(line(page, /^Undo last change/)).toContainText('TST-21, status: To do → In progress')
    await expect(menu(page).getByRole('button', { name: 'All shortcuts' })).toBeInViewport({ ratio: 1 })
    await expectNoBarriers(page, '.dialog-frame')
    expect(said).toEqual([])
    await picture(page, name)
    if (size !== SMALL) return
    // The list scrolls, so Tab leads to it. There End goes to the last line.
    await page.keyboard.press('Tab')
    await expect(menu(page).getByRole('searchbox')).not.toBeFocused()
    await page.keyboard.press('End')
    await expect(marked(page)).toHaveText('Trash')
  })
}

test('CommandFind: issues, and what to do if it isn’t there', async ({ page }) => {
  await page.setViewportSize(BIG)
  const said = await openGallery(page)
  await press(page, 'Find or do something')
  await page.keyboard.type('tracker')
  await expect(menu(page).getByRole('menuitem')).toHaveText([/^TST-21/, /^TST-34/, /^TST-32/, /^Search everything for “tracker”/, 'New issue called “tracker”'])
  await expectNoBarriers(page, '.dialog-frame')
  expect(said).toEqual([])
  await picture(page, 'CommandFind')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(menu(page)).toHaveCount(0)
  await expect(page.getByText(/^This would open TST-/)).toBeVisible()
  // Its words become the title. The pointer still rests on the button, which has just come
  // back from under the menu, so a press there would be held back.
  await enter(page, 'Find or do something')
  await page.keyboard.type('something new')
  await line(page, 'New issue called “something new”').click()
  await expect(menu(page)).toHaveCount(0)
  await expect(titleOf(page)).toHaveValue('something new')
})

const marked = (page: Page) => menu(page).locator('[role=menuitem][data-focused]')
const did = (page: Page) => page.getByText(/^It would do this|^This would open/)

test('the line to search with names no line that is gone', async ({ page }) => {
  await openStill(page)
  await enter(page, 'Find or do something')
  /** VoiceOver reads out the line that the field names: the one that is marked. */
  const named = () =>
    menu(page).getByRole('searchbox').evaluate((field) => {
      const id = field.getAttribute('aria-activedescendant')
      return id === null ? '' : (document.getElementById(id)?.textContent ?? 'a line that is gone')
    })
  await expect.poll(named).toMatch(/^Change status/)

  // The answer comes between two letters, as for whoever types slowly. The next letter brings new
  // lines, and React Aria says only half a second later which one is marked.
  await page.keyboard.type('tracke')
  await page.clock.runFor(700)
  await expect.poll(named).toMatch(/^TST-21/)
  await page.keyboard.type('r')
  await expect(line(page, 'New issue called “tracker”')).toBeVisible()
  expect(await named()).toBe('')
  await page.clock.runFor(700)
  await expect.poll(named).toMatch(/^TST-21/)

  // Nothing is marked for these words, so the field names nothing, however long that is so.
  for (let left = 'tracker'.length; left > 0; left--) await page.keyboard.press('Backspace')
  await page.keyboard.type('claim')
  await expect(line(page, 'New issue called “claim”')).toBeVisible()
  await expect(marked(page)).toHaveCount(0)
  expect(await named()).toBe('')
  await page.clock.runFor(700)
  await expect(marked(page)).toHaveCount(0)
  expect(await named()).toBe('')
})

test('the command menu never does what nobody chose', async ({ page }) => {
  await page.setViewportSize(TALL)
  await openGallery(page)
  await press(page, 'Let shortcuts count')
  // The pointer was used last, and rests where the trash will be.
  await page.getByRole('button', { name: 'Shortcuts count here' }).focus()
  await page.keyboard.press('Meta+k')
  const trash = await middle(line(page, 'Move to Trash'))
  await page.keyboard.press('Escape')
  await expect(menu(page)).toHaveCount(0)
  await page.mouse.move(trash.x - 40, trash.y - 30)
  await page.mouse.move(trash.x, trash.y)
  await page.mouse.down()
  await page.mouse.up()

  await page.keyboard.press('Meta+k')
  await expect(marked(page)).toHaveText(/^Change status/)
  await expect(line(page, 'Move to Trash')).not.toHaveAttribute('data-focused')
  await page.keyboard.press('Enter')
  await expect(did(page)).toHaveText(['It would do this with TST-14: status'])
  // No shortcut counts until it has closed.
  await expect(menu(page)).toHaveCount(0)

  // What is typed never leads to a line that changes something at once. An arrow does.
  for (const [typed, words, done] of [
    ['claim', /^End agent-a’s claim/, 'It would do this with TST-14: end-claim of agent-a'],
    ['undo', /^Undo last change/, 'It would do this: undo 71'],
  ] as const) {
    await page.keyboard.press('Meta+k')
    await page.keyboard.type(typed)
    await expect(menu(page).getByRole('menuitem').first()).toHaveText(words)
    await expect(marked(page)).toHaveCount(0)
    await page.keyboard.press('Enter')
    await expect(menu(page)).toBeVisible()
    // Home and End are for the words that are typed.
    for (const key of ['Home', 'End']) {
      await page.keyboard.press(key)
      await expect(marked(page)).toHaveCount(0)
      await page.keyboard.press('Enter')
      await expect(menu(page)).toBeVisible()
    }
    await expect(page.getByText(done)).toHaveCount(0)
    await page.keyboard.press('ArrowDown')
    await expect(marked(page)).toHaveText(words)
    await page.keyboard.press('Enter')
    await expect(page.getByText(done)).toBeVisible()
    await expect(menu(page)).toHaveCount(0)
  }
  // "trash" is the place, and not what puts the issue there.
  await page.keyboard.press('Meta+k')
  await page.keyboard.type('trash')
  await expect(marked(page)).toHaveText('Trash')
  await page.keyboard.press('Enter')
  await expect(page.getByText('It would do this: trash')).toBeVisible()
  await expect(page.getByText('It would do this with TST-14: trash')).toHaveCount(0)
  await expect(menu(page)).toHaveCount(0)

  // The pointer goes to a line: now it is chosen, and a press on it counts at once.
  await page.keyboard.press('Meta+k')
  await page.mouse.move(trash.x - 40, trash.y - 70)
  await page.mouse.move(trash.x - 20, trash.y - 34)
  await page.mouse.move(trash.x, trash.y)
  await expect(marked(page)).toHaveText(/^Move to Trash/)
  await page.mouse.down()
  await page.mouse.up()
  await expect(page.getByText('It would do this with TST-14: trash')).toBeVisible()
  await expect(menu(page)).toHaveCount(0)

  // The first line changes something at once: then none is marked. Not the one under the
  // pointer either, which rests on a line again.
  await tryThis(page, { undoFirst: true })
  await page.keyboard.press('Meta+k')
  await expect(menu(page).getByRole('menuitem').first()).toHaveText('Undo it')
  // A pointer that rests: there is nothing to wait for but time.
  await page.waitForTimeout(300)
  await expect(marked(page)).toHaveCount(0)
  await page.keyboard.press('Enter')
  await expect(menu(page)).toBeVisible()
  await expect(page.getByText('It would do this: undo it')).toHaveCount(0)
})

/** The pointer goes to a line, as a hand does it, and rests there. */
const rest = async (page: Page, on: Locator) => {
  // What lies further down is rolled to first. The hand comes after the page has heard of that.
  await on.evaluate((line) => new Promise<void>((done) => {
    const list = line.closest('[role=menu]')
    const was = list?.scrollTop
    list?.addEventListener('scroll', () => { done() }, { once: true })
    line.scrollIntoView({ block: 'nearest' })
    if (list?.scrollTop === was) done()
  }))
  const { x, y } = await middle(on)
  await page.mouse.move(x - 40, y - 34)
  await page.mouse.move(x - 20, y - 3)
  await page.mouse.move(x, y)
  await expect(marked(page)).toHaveCount(1)
  await expect(on).toHaveAttribute('data-focused', 'true')
  return { x, y }
}
/** The menu closes and opens again, over the issue as it was at first. */
const again = async (page: Page) => {
  await page.keyboard.press('Escape')
  await isGone(page, menu(page))
  await tryThis(page, { row: {} })
  await enter(page, 'Find or do something')
  await page.clock.runFor(150)
}
/** The server goes away, or is back. */
const answers = (page: Page) => page.evaluate(() => window.dispatchEvent(new Event('gallery-new-answers')))

test('the mark stays on the line that was chosen, whatever moves under a pointer that rests', async ({ page }) => {
  await page.setViewportSize(BIG)
  await openStill(page)
  const copy = line(page, 'Copy as Markdown')
  /** The line under the pointer is this one now, and only one that was chosen is marked. */
  const slid = async (under: string | RegExp, chosen?: string) => {
    await expect(line(page, under)).toHaveAttribute('data-hovered', 'true')
    await expect(marked(page)).toHaveText(chosen === undefined ? [] : [chosen])
    await page.keyboard.press('Enter')
  }

  // A line above it goes: agent-a lets go of the issue.
  await enter(page, 'Find or do something')
  await rest(page, copy)
  await tryThis(page, { row: { claim: null } })
  await slid('Copy branch name', 'Copy as Markdown')
  await expect(did(page)).toHaveText(['It would do this with TST-14: copy'])

  // Lines come in above it: the answer of the server for what was typed.
  await isGone(page, menu(page))
  await tryThis(page, { row: {} })
  await enter(page, 'Find or do something')
  await page.keyboard.type('d')
  await rest(page, copy)
  await nowFound(page, 'TST-12')
  await expect(menu(page).getByRole('menuitem').first()).toHaveText(/^TST-12/)
  await slid('Copy issue ID', 'Copy as Markdown')
  await expect(did(page).last()).toHaveText('It would do this with TST-14: copy')
  await expect(page.getByText('This would open')).toHaveCount(0)

  // The chosen line itself goes: then none is marked, and Enter does nothing.
  await isGone(page, menu(page))
  await enter(page, 'Find or do something')
  await rest(page, line(page, /^End agent-a’s claim/))
  await tryThis(page, { row: { claim: { crew: 'agent-b', kind: 'work', since: 0, last_heard: 0, running_quiet: false } } })
  await slid(/^Flag issue/)
  await expect(menu(page)).toBeVisible()
  await expect(did(page).filter({ hasText: 'flag' })).toHaveCount(0)

  // Nobody went to a line: the pointer went over the menu and beside it, and then more was
  // found, so that the menu grew under it.
  await again(page)
  await page.keyboard.type('claim')
  await expect(menu(page).getByRole('menuitem')).toHaveCount(3)
  await pointAt(page, menu(page).getByRole('searchbox'))
  const end = await menu(page).boundingBox()
  if (!end) throw new Error('The menu isn’t there.')
  await page.mouse.move(end.x + 100, end.y + end.height + 30)
  await nowFound(page, 'TST-32', 'TST-14', 'TST-21', 'TST-34', 'TST-35')
  await expect(page.locator('.command [data-hovered]')).toHaveCount(1)
  await expect(marked(page)).toHaveCount(0)
  await page.keyboard.press('Enter')
  await expect(menu(page)).toBeVisible()
  await expect(did(page).filter({ hasText: 'end-claim' })).toHaveCount(0)
  // The first Esc empties the line.
  await page.keyboard.press('Escape')

  // Lines only get lower: the server is back, and nothing has to say that it is away.
  await again(page)
  await answers(page)
  await expect(line(page, /^Change status/)).toContainText('Unavailable while Nonlinear isn’t responding')
  await rest(page, line(page, 'Show history'))
  await answers(page)
  await expect(line(page, /^Change status/)).not.toContainText('Unavailable while Nonlinear isn’t responding')
  await expect(page.locator('.command [data-hovered]')).toHaveCount(1)
  await expect(line(page, 'Show history')).not.toHaveAttribute('data-hovered')
  await expect(marked(page)).toHaveText(['Show history'])

  // The lines are scrolled under it.
  await page.setViewportSize(SMALL)
  await again(page)
  await rest(page, line(page, 'Change priority'))
  await page.mouse.wheel(0, 100)
  await expect(line(page, 'Change priority')).not.toHaveAttribute('data-hovered')
  await expect(page.locator('.command [data-hovered]')).toHaveCount(1)
  await expect(marked(page)).toHaveText([/^Change priority/])
})

test('a hand that moves by a little while the lines move goes to none of them', async ({ page }) => {
  await page.setViewportSize(TALL)
  await openStill(page)
  const copy = line(page, 'Copy as Markdown')
  const branch = line(page, 'Copy branch name')
  const trash = line(page, 'Move to Trash')
  const history = line(page, 'Show history')

  // It opens over a pointer that rests. Going along a line that isn't marked marks it, but not
  // by the first few pixels.
  await enter(page, 'Find or do something')
  const over = await middle(trash)
  await page.keyboard.press('Escape')
  await isGone(page, menu(page))
  await page.mouse.move(over.x - 60, over.y - 60)
  await page.mouse.move(over.x, over.y)
  await enter(page, 'Find or do something')
  await expect(trash).toHaveAttribute('data-hovered', 'true')
  await page.mouse.move(over.x + 1, over.y)
  await page.mouse.move(over.x + 9, over.y)
  await expect(marked(page)).toHaveText([/^Change status/])
  await page.mouse.move(over.x + 11, over.y)
  await expect(marked(page)).toHaveText(['Move to Trash…'])
  await page.keyboard.press('Enter')
  await expect(did(page)).toHaveText(['It would do this with TST-14: trash'])
  await isGone(page, menu(page))

  // A line above goes, and the hand still moves in that moment.
  await enter(page, 'Find or do something')
  let { x, y } = await rest(page, copy)
  await tryThis(page, { row: { claim: null } })
  await expect(line(page, /^End agent/)).toHaveCount(0)
  await page.mouse.move(x + 1, y)
  await expect(branch).toHaveAttribute('data-hovered', 'true')
  await page.mouse.move(x + 9, y)
  await expect(marked(page)).toHaveText(['Copy as Markdown'])
  await page.keyboard.press('Enter')
  await expect(did(page).last()).toHaveText('It would do this with TST-14: copy')
  await isGone(page, menu(page))
  // Whoever goes on goes to what lies there now, and to another line at once.
  await tryThis(page, { row: {} })
  await enter(page, 'Find or do something')
  ;({ x, y } = await rest(page, copy))
  await tryThis(page, { row: { claim: null } })
  await expect(line(page, /^End agent/)).toHaveCount(0)
  await page.mouse.move(x + 1, y)
  await page.mouse.move(x + 12, y)
  await expect(marked(page)).toHaveText(['Copy branch name'])
  await page.mouse.move(x + 12, y - 34)
  await expect(marked(page)).toHaveText(['Copy as Markdown'])

  // An arrow leads away from the line under the pointer.
  await again(page)
  ;({ x, y } = await rest(page, trash))
  await page.keyboard.press('ArrowUp')
  await expect(marked(page)).toHaveText(['Copy branch name'])
  await page.mouse.move(x + 1, y)
  await page.mouse.move(x + 9, y)
  await expect(marked(page)).toHaveText(['Copy branch name'])
  // A letter begins anew, also if the same lines stay.
  const end = line(page, /^End agent-a’s claim/)
  await page.keyboard.type('clai')
  ;({ x, y } = await middle(end))
  await page.mouse.move(x - 30, y)
  await page.mouse.move(x, y)
  await expect(marked(page)).toHaveText([/^End agent-a’s claim/])
  await page.keyboard.type('m')
  await expect(marked(page)).toHaveCount(0)
  await page.mouse.move(x + 1, y)
  await page.mouse.move(x + 9, y)
  await expect(end).toHaveAttribute('data-hovered', 'true')
  await expect(marked(page)).toHaveCount(0)
  // The first Esc empties the line.
  await page.keyboard.press('Escape')

  // A note goes: the server is back. A line that is off is never marked.
  await again(page)
  await answers(page)
  await expect(line(page, /^Change status/)).toContainText('Unavailable while Nonlinear isn’t responding')
  const off = await middle(line(page, /^Change priority/))
  await rest(page, history)
  await page.mouse.move(off.x, off.y)
  await page.mouse.move(off.x + 30, off.y)
  await expect(marked(page)).toHaveText(['Show history'])
  ;({ x, y } = await rest(page, history))
  await answers(page)
  await expect(line(page, /^Change status/)).not.toContainText('Unavailable while Nonlinear isn’t responding')
  await page.mouse.move(x + 1, y)
  await expect(page.locator('.command [data-hovered]')).toHaveCount(1)
  await expect(history).not.toHaveAttribute('data-hovered')
  await page.mouse.move(x + 9, y)
  await expect(marked(page)).toHaveText(['Show history'])

  // The page scrolls them, and then the hand does. That one looks at what it moves.
  await page.setViewportSize(SMALL)
  await again(page)
  ;({ x, y } = await rest(page, line(page, 'Change priority')))
  await menu(page).getByRole('menu').evaluate(
    (list) =>
      new Promise((done) => {
        list.addEventListener('scroll', done, { once: true })
        list.scrollTop += 68
      }).then(() => undefined),
  )
  await page.mouse.move(x + 1, y)
  await expect(line(page, 'Change priority')).not.toHaveAttribute('data-hovered')
  await page.mouse.move(x + 9, y)
  await expect(marked(page)).toHaveText([/^Change priority/])
  await expect(line(page, 'Change project')).toHaveAttribute('data-hovered', 'true')
  await page.mouse.wheel(0, 34)
  await expect(line(page, /^Change owner/)).toHaveAttribute('data-hovered', 'true')
  // On a slow Mac the page hears only after the first pixel that it was scrolled.
  await expect(async () => {
    await page.mouse.move(x + 8, y)
    await page.mouse.move(x + 9, y)
    await expect(marked(page)).toHaveText([/^Change owner/], { timeout: 200 })
  }).toPass()
})

test('a line that goes while the list still rolls from the wheel leads the mark to no other line', async ({ page }) => {
  await page.setViewportSize(SMALL)
  await openStill(page)
  await enter(page, 'Find or do something')
  await page.clock.runFor(150)
  // It takes a moment until the page hears of the wheel. So this waits for it.
  const list = menu(page).getByRole('menu')
  const roll = async (by: number) => {
    const rolled = list.evaluate((one) => new Promise<void>((done) => { one.addEventListener('scroll', () => { done() }, { once: true }) }))
    // Asked for after that, so the page listens by now.
    await list.evaluate(() => undefined)
    await page.mouse.wheel(0, by)
    await rolled
  }
  const copy = line(page, 'Copy as Markdown')
  const first = await middle(line(page, 'Change owner'))
  await page.mouse.move(first.x - 20, first.y - 20)
  await page.mouse.move(first.x, first.y)
  await roll(34)
  const { x, y } = await rest(page, copy)
  await tryThis(page, { row: { claim: null } })
  await expect(line(page, /^End agent/)).toHaveCount(0)
  await roll(1)
  await page.mouse.move(x + 1, y)
  await expect(line(page, 'Copy branch name')).toHaveAttribute('data-hovered', 'true')
  await expect(marked(page)).toHaveText(['Copy as Markdown'])
  await page.keyboard.press('Enter')
  await expect(did(page)).toHaveText(['It would do this with TST-14: copy'])
})

test('the wheel counts as the hand also if the next picture comes late', async ({ page }) => {
  await page.setViewportSize(SMALL)
  await openGallery(page)
  await enter(page, 'Find or do something')
  const { x, y } = await rest(page, line(page, 'Change priority'))
  // A page hears that it was scrolled right before its next picture. On a slow Mac that takes half
  // a second. Here the page is held up for so long as soon as it has heard of the wheel.
  await page.evaluate(() => {
    window.addEventListener('wheel', () => {
      const turned = performance.now()
      while (performance.now() - turned < 500);
    }, { once: true, passive: true })
  })
  await page.mouse.wheel(0, 204)
  await expect(line(page, /^End agent-a’s claim/)).toHaveAttribute('data-hovered', 'true')
  await page.mouse.move(x + 1, y)
  await expect(marked(page)).toHaveText([/^End agent-a’s claim/])
})

test('the wheel counts as the hand also if the page was drawn once before it hears of the scroll', async ({ page }) => {
  await page.setViewportSize(SMALL)
  await openGallery(page)
  await enter(page, 'Find or do something')
  const { x, y } = await rest(page, line(page, 'Change priority'))
  // WebKit scrolls beside the page, and a slow computer can be late with that too. Here it always is:
  // the wheel is heard, half a second goes by, one picture is drawn, and only then the lines move.
  await menu(page).getByRole('menu').evaluate((list) => {
    list.dispatchEvent(new WheelEvent('wheel', { bubbles: true }))
    const turned = performance.now()
    while (performance.now() - turned < 500);
    return new Promise<void>((done) => {
      list.addEventListener('scroll', () => { done() }, { once: true })
      requestAnimationFrame(() => { list.scrollTop += 204 })
    })
  })
  await expect(line(page, /^End agent-a’s claim/)).toHaveAttribute('data-hovered', 'true')
  await page.mouse.move(x + 1, y)
  await expect(marked(page)).toHaveText([/^End agent-a’s claim/])
})

test('one turn of the wheel counts as the hand as long as it rolls on', async ({ page }) => {
  await page.setViewportSize(SMALL)
  await page.clock.install()
  // A turn says once that it has come to its end, after its last scroll. Here each step would.
  await page.addInitScript(() => {
    window.addEventListener('scrollend', (event) => { event.stopImmediatePropagation() }, true)
  })
  await openGallery(page)
  await enter(page, 'Find or do something')
  const { x, y } = await rest(page, line(page, 'Change priority'))
  // On Linux WebKit scrolls by a little in each picture. On a slow computer that goes on for a
  // while after the page has heard of the wheel. Here it takes more than half a second, by the
  // clock of the page, so no step can be late.
  await page.clock.pauseAt(Date.now() + 60_000)
  const list = menu(page).getByRole('menu')
  await list.evaluate((list) => list.dispatchEvent(new WheelEvent('wheel', { bubbles: true })))
  for (let i = 0; i < 12; i++) {
    await page.clock.runFor(100)
    await list.evaluate((list) => new Promise<void>((done) => {
      list.addEventListener('scroll', () => { done() }, { once: true })
      list.scrollTop += 17
    }))
  }
  await expect(line(page, /^End agent-a’s claim/)).toHaveAttribute('data-hovered', 'true')
  await page.mouse.move(x + 1, y)
  await expect(marked(page)).toHaveText([/^End agent-a’s claim/])
})

test('the wheel counts as the hand also if the page hears of it only after the scroll', async ({ page }) => {
  await page.setViewportSize(SMALL)
  // WebKit scrolls beside the page. So a busy page can hear of the two the wrong way around, once
  // in many turns of the wheel. Here it always does: `gallery-turn` says after how many scrolls.
  await page.addInitScript(() => {
    let left = 0
    window.addEventListener('gallery-turn', (event) => (left = (event as CustomEvent<number>).detail))
    window.addEventListener('wheel', (event) => {
      if (left > 0) event.stopImmediatePropagation()
    }, { capture: true, passive: true })
    window.addEventListener('scroll', ({ target }) => {
      if (left === 0) return
      left -= 1
      if (left > 0) return
      // Behind everything that listens at the window, as this does. And without a distance: WebKit
      // would scroll once more for it.
      target?.addEventListener('scroll', () => target.dispatchEvent(new WheelEvent('wheel', { bubbles: true })), { once: true })
    }, true)
  })
  await openStill(page)
  await enter(page, 'Find or do something')
  await page.clock.runFor(150)
  const hears = (kind: string) =>
    page.evaluate((kind) => new Promise<void>((done) => { window.addEventListener(kind, () => { done() }, { once: true, capture: true, passive: true }) }), kind)
  const turn = async (by: number, times = 1) => {
    const wheel = hears('wheel')
    await page.evaluate((times) => window.dispatchEvent(new CustomEvent('gallery-turn', { detail: times })), times)
    for (let i = 0; i < times; i++) {
      const scroll = hears('scroll')
      // Asked for after that, so the page listens by now.
      await page.evaluate(() => undefined)
      await page.mouse.wheel(0, by)
      await scroll
    }
    await wheel
  }
  const end = line(page, /^End agent-a’s claim/)
  let { x, y } = await rest(page, line(page, 'Change priority'))
  await turn(204)
  await expect(end).toHaveAttribute('data-hovered', 'true')
  await page.mouse.move(x + 1, y)
  await expect(marked(page)).toHaveText([/^End agent-a’s claim/])

  // Not if a line went right before: nobody looked at what lies there now.
  for (const times of [1, 2]) {
    await again(page)
    // By now the wheel was turned long ago.
    await page.clock.runFor(1000)
    ;({ x, y } = await rest(page, line(page, 'Copy as Markdown')))
    await tryThis(page, { row: { claim: null } })
    await expect(end).toHaveCount(0)
    await turn(1, times)
    await page.mouse.move(x + 1, y)
    await expect(line(page, 'Copy branch name')).toHaveAttribute('data-hovered', 'true')
    await expect(marked(page), `${String(times)} scrolls before the wheel`).toHaveText(['Copy as Markdown'])
  }
})

test('a line that means something else by now is gone, and several issues have their own lines', async ({ page }) => {
  await page.setViewportSize(BIG)
  await openGallery(page)
  const other = { crew: 'agent-b', kind: 'work', since: 0, last_heard: 0, running_quiet: false }
  // agent-b takes over while the press is on "End agent-a's claim".
  await enter(page, 'Find or do something')
  const { x, y } = await middle(line(page, /^End agent-a’s claim/))
  await page.mouse.move(x - 30, y - 60)
  await page.mouse.move(x, y)
  await page.mouse.down()
  await tryThis(page, { row: { claim: other } })
  await expect(line(page, /^End agent/)).toHaveCount(0)
  await page.mouse.up()
  await expect(menu(page)).toBeVisible()
  await expect(did(page)).toHaveCount(0)
  // The flag is put on in another window while its line is marked.
  await page.keyboard.type('flag')
  await page.keyboard.press('ArrowDown')
  await expect(marked(page)).toHaveText(/^Flag issue/)
  await tryThis(page, { row: { claim: other, flags: ['flagged'] } })
  await expect(line(page, /your flag/)).toHaveCount(0)
  await page.keyboard.press('Enter')
  await expect(did(page)).toHaveCount(0)
  // Something newer was changed while "Undo last change" is marked.
  await page.keyboard.press(selectAll)
  await page.keyboard.type('undo')
  await page.keyboard.press('ArrowDown')
  await expect(marked(page)).toHaveText(/^Undo last change/)
  await tryThis(page, { last: { event: 72, words: 'TST-14, title', values: ['One', 'Two'] } })
  await expect(line(page, /^Undo last change/)).toHaveCount(0)
  await page.keyboard.press('Enter')
  await expect(did(page)).toHaveCount(0)
  // The page behind shows another issue now.
  await page.keyboard.press(selectAll)
  await page.keyboard.press('Backspace')
  await expect(line(page, 'Move to Trash')).toHaveCount(1)
  await tryThis(page, { row: { id: 'TST-99', title: 'Another one' } })
  await expect(line(page, 'Move to Trash')).toHaveCount(0)
  await expect(line(page, /^Inbox/)).toHaveCount(1)
  await page.keyboard.press('Escape')
  await expect(menu(page)).toHaveCount(0)
  // A title of 500 letters takes two lines above its lines, and pushes none out of sight. So
  // does the last change, if it was one of such a title.
  const long = 'A long title of many words. '.repeat(18)
  await tryThis(page, { row: { title: long }, last: { event: 73, words: 'TST-14, title', values: [long, `Another one now. ${long}`] } })
  await enter(page, 'Find or do something')
  expect((await menu(page).getByRole('group').first().getByRole('presentation').first().boundingBox())?.height).toBeLessThan(60)
  await expect(line(page, /^Change status/)).toBeInViewport({ ratio: 1 })
  const note = line(page, /^Undo last change/).locator('.pop-note')
  await expect(note).toContainText('TST-14, title: A long title of many words.')
  await expect(note).toContainText('… → Another one now. A long title')
  // Two lines of 13 pixels, and all of it stands in them: also what the title is now.
  const { high, whole } = await note.evaluate((one) => ({ high: one.getBoundingClientRect().height, whole: one.scrollHeight }))
  expect(high).toBeLessThan(40)
  expect(whole).toBeLessThanOrEqual(Math.ceil(high))
  await picture(page, 'Command-long-title')
  await page.keyboard.press('Escape')
  await expect(menu(page)).toHaveCount(0)

  // Three issues are selected.
  await tryThis(page, { row: {}, several: true })
  await enter(page, 'Find or do something')
  await expect(menu(page).getByText('3 issues selected: TST-14, TST-21 and TST-34')).toBeVisible()
  await expect(line(page, /^Move to Trash…/)).toContainText('agent-a has TST-14 and TST-34 and agent-b has TST-21. You’re asked before a claim ends.')
  await picture(page, 'CommandSeveral')
  await page.keyboard.type('put them')
  await expect(marked(page)).toHaveText(/^Move to Trash…/)
  await page.keyboard.press('Enter')
  await expect(did(page)).toHaveText(['It would do this with TST-14, TST-21, TST-34: trash'])
})

test('Enter waits when another issue takes the mark in the command menu', async ({ page }) => {
  await openStill(page)
  await press(page, 'Find or do something')
  await page.keyboard.type('tracker')
  await page.clock.runFor(150)
  await expect(marked(page)).toHaveText(/^TST-21/)
  // Before an arrow or the pointer has chosen a line, the mark follows the first result.
  await nowFound(page, 'TST-32')
  await expect(marked(page)).toHaveText(/^TST-32/)
  await expect(menu(page).getByRole('searchbox')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(menu(page)).toBeVisible()
  await expect(did(page)).toHaveCount(0)
  await page.clock.runFor(450)
  await page.keyboard.press('Enter')
  await expect(did(page)).toHaveText('This would open TST-32')
})

test('Enter waits after an arrow when the issues in the command menu changed places', async ({ page }) => {
  await openStill(page)
  await press(page, 'Find or do something')
  await page.keyboard.type('tracker')
  await page.clock.runFor(1000)
  await page.keyboard.press('ArrowDown')
  await expect(marked(page)).toHaveText(/^TST-34/)
  await page.clock.runFor(1000)
  // TST-34 keeps the mark. Below it stood TST-32 a moment ago, and now it is TST-21.
  await nowFound(page, 'TST-34', 'TST-21', 'TST-32')
  await expect(menu(page).getByRole('menuitem').first()).toHaveText(/^TST-34/)
  await expect(marked(page)).toHaveText(/^TST-34/)
  await page.keyboard.press('ArrowDown')
  await expect(marked(page)).toHaveText(/^TST-21/)
  await page.keyboard.press('Enter')
  await expect(menu(page)).toBeVisible()
  await expect(did(page)).toHaveCount(0)
  await page.clock.runFor(450)
  await page.keyboard.press('Enter')
  await expect(did(page)).toHaveText('This would open TST-21')
})

test('a press counts for the line on which it began, or for none', async ({ page }) => {
  await openStill(page)
  await press(page, 'Find or do something')
  await page.keyboard.type('tracker')
  await page.clock.runFor(150)
  await expect(menu(page).getByRole('menuitem')).toHaveCount(5)
  // Until the server has answered for more words, only what fits them stays.
  await page.keyboard.type(' first')
  await expect(menu(page).getByRole('menuitem')).toHaveText([/^TST-32/, /^Search everything/, /^New issue called/])
  for (let i = 0; i < 6; i++) await page.keyboard.press('Backspace')
  await page.clock.runFor(150)
  const second = line(page, /TST-34/)
  const down = async () => {
    await expect(second).toBeVisible()
    const box = await second.boundingBox()
    if (!box) throw new Error('The line isn’t there.')
    const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    // From somewhere else each time: what comes up under a pointer that rests takes no press.
    await page.mouse.move(8, 8)
    await page.mouse.move(at.x, at.y)
    await page.mouse.down()
    return at
  }
  const nothingWasDone = async () => {
    await expect(menu(page)).toBeVisible()
    await expect(page.getByText(/^This would open|^It would/)).toHaveCount(0)
  }
  // It has gone, and another one stands there.
  await down()
  await nowFound(page, 'TST-21', 'TST-32')
  await expect(second).toHaveCount(0)
  await page.mouse.up()
  await nothingWasDone()
  // Somebody moves away from it on purpose.
  await nowFound(page, 'TST-21', 'TST-34', 'TST-32')
  const { x, y } = await down()
  await page.mouse.move(x, y - 34)
  await page.mouse.up()
  await nothingWasDone()
  // It has only moved down.
  await down()
  await nowFound(page, 'TST-21', 'TST-32', 'TST-35', 'TST-34')
  await expect(menu(page).getByRole('menuitem')).toHaveCount(6)
  await expect(line(page, /TST-35/)).toContainText('From outside')
  await page.mouse.up()
  await expect(page.getByText('This would open TST-34')).toBeVisible()
  await expect(page.getByText(/^This would open/)).toHaveCount(1)
  await isGone(page, menu(page))
})

test('the word of a flag can be read on the marked line', async ({ page }) => {
  await page.setViewportSize(BIG)
  await openGallery(page, { theme: 'madder' })
  await enter(page, 'Find or do something')
  await page.keyboard.type('tracker')
  // "Stuck", and then "Quiet".
  await expect(marked(page)).toHaveText(/^TST-21/)
  await expectNoBarriers(page, '.dialog-frame')
  await page.keyboard.press('ArrowDown')
  await expect(marked(page)).toHaveText(/^TST-34/)
  await expectNoBarriers(page, '.dialog-frame')
  await line(page, /^Search everything for/).click()
  await expect(hits(page)).toHaveCount(3)
  await page.keyboard.press('ArrowDown')
  await expect(hits(page).first()).toHaveAttribute('data-focused', 'true')
  await expectNoBarriers(page, '.search')
})

test('while the server is away the menu says what can’t be done, and does the rest', async ({ page }) => {
  await openGallery(page)
  await page.evaluate(() => window.dispatchEvent(new Event('gallery-new-answers')))
  await press(page, 'Find or do something')
  await expect(line(page, /^Change status/)).toContainText('Unavailable while Nonlinear isn’t responding')
  await expect(line(page, /^Change status/)).toBeDisabled()
  await page.keyboard.type('history')
  await expect(menu(page).getByRole('menuitem')).toHaveCount(3)
  await line(page, 'Show history').click()
  await expect(page.getByText('It would do this with TST-14: history')).toBeVisible()
})

const search = (page: Page) => page.getByRole('searchbox', { name: 'Search everything' })
const hits = (page: Page) => page.getByRole('listbox', { name: 'Search results' }).getByRole('option')

for (const [size, mode, name] of [[BIG, 'light', 'Search'], [SMALL, 'dark', 'Search-dark']] as const) {
  test(`${name}: everything that has the word, and where it was found`, async ({ page }) => {
    await page.setViewportSize(size)
    const said = await openGallery(page, { mode })
    await press(page, 'Go to the search page')
    await expect(search(page)).toBeFocused()
    await page.keyboard.type('marker')
    await expect(hits(page)).toHaveCount(8)
    await expect(page.getByRole('status').getByText('8 found')).toHaveCount(1)
    await expect(hits(page).first()).toContainText('TST-21, Bring issues over from another trackerDescription: …ask for the next page')
    await expect(hits(page).first().locator('mark')).toHaveText('marker')
    await page.setViewportSize({ width: size.width, height: 900 })
    await expectNoBarriers(page, '.search')
    await page.setViewportSize(size)
    expect(said).toEqual([])
    await picture(page, name)
  })
}

test('Enter waits when the last search hit goes and the one above it gets the mark', async ({ page }) => {
  await openStill(page)
  await press(page, 'Go to the search page')
  await tryThis(page, { many: 3 })
  await page.keyboard.type('marker')
  await expect(hits(page)).toHaveCount(3)
  await page.keyboard.press('ArrowUp')
  await expect(hits(page).nth(2)).toHaveAttribute('data-focused', 'true')
  await tryThis(page, { many: 2 })
  await expect(hits(page)).toHaveCount(2)
  await expect(hits(page).nth(1)).toHaveAttribute('data-focused', 'true')
  await expect(search(page)).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(did(page)).toHaveCount(0)
  await page.clock.runFor(450)
  await page.keyboard.press('Enter')
  await expect(did(page)).toHaveText(/^This would open TST-101,/)
})

test('Enter waits after an arrow when the search hits changed places', async ({ page }) => {
  await openStill(page)
  await press(page, 'Go to the search page')
  await tryThis(page, { many: 3 })
  await page.keyboard.type('marker')
  await expect(hits(page)).toHaveCount(3)
  const names = await hits(page).allInnerTexts()
  await expect(hits(page).first()).toHaveAttribute('data-focused', 'true')
  await page.clock.runFor(1000)
  // The first one stays and keeps the mark. The two below it change places.
  await tryThis(page, { order: [0, 2, 1] })
  await expect.poll(() => hits(page).allInnerTexts()).toEqual([names[0], names[2], names[1]])
  await page.keyboard.press('ArrowDown')
  await expect(hits(page).nth(1)).toHaveAttribute('data-focused', 'true')
  await page.keyboard.press('Enter')
  await expect(did(page)).toHaveCount(0)
  await page.clock.runFor(450)
  await page.keyboard.press('Enter')
  await expect(did(page)).toHaveCount(1)
})

test('Enter right after the words opens what was found for them', async ({ page }) => {
  await openStill(page)
  await press(page, 'Find or do something')
  await page.keyboard.type('tracker')
  await page.clock.runFor(120)
  await expect(marked(page)).toHaveText(/^TST-21/)
  await page.keyboard.press('Enter')
  await expect(did(page)).toHaveText('This would open TST-21')
})

test('Search by keyboard alone: the arrows go through what was found, and Esc goes back', async ({ page }) => {
  await openGallery(page)
  await press(page, 'Go to the search page')
  await tryThis(page, { reported: true })
  await page.keyboard.type('marker')
  await expect(hits(page)).toHaveCount(8)
  // An issue shows who has it now, and not who wrote it.
  await expect(hits(page).first().locator('.search-who')).toHaveText('agent-b')
  await page.keyboard.press('ArrowUp')
  await expect(hits(page).last()).toHaveAttribute('data-focused', 'true')
  await expect(hits(page).last()).toBeInViewport({ ratio: 0.95 })
  await expect(hits(page).last()).toContainText('An agent relayed this answer. You haven’t confirmed it yet.')
  // Backspace takes a letter away, and doesn't go to the list, where it means "one page back".
  await page.keyboard.press('Backspace')
  await expect(search(page)).toHaveValue('marke')
  await page.keyboard.type('r')
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('Enter')
  await expect(page.getByText('This would open The other tracker sends issues')).toBeVisible()
  // Only the comments.
  await page.getByRole('radio', { name: 'Comments 3' }).click()
  await expect(hits(page)).toHaveCount(3)
  await expect(hits(page).nth(2)).toContainText('From outside')
  await page.getByRole('radio', { name: 'Everything 8' }).click()
  await search(page).focus()
  await page.keyboard.press('Escape')
  await expect(search(page)).toHaveCount(0)
  // What was typed is still there.
  await press(page, 'Go to the search page')
  await expect(search(page)).toHaveValue('marker')

  // While the server hasn't answered for the new words, it says so. What it found before
  // stays only as far as it fits, and nothing says that nothing was found.
  await tryThis(page, { late: true })
  await page.keyboard.type(' page')
  await expect(page.getByRole('status').getByText('Searching…')).toBeVisible()
  await expect(hits(page)).toHaveCount(5)
  await picture(page, 'Search-searching')
  await page.keyboard.type('zz')
  await expect(hits(page)).toHaveCount(0)
  await expect(page.getByRole('status').getByText('Searching…')).toBeVisible()
  await expect(page.getByRole('heading', { name: /^Nothing found/ })).toHaveCount(0)
  // Of very many, the first 200 are shown, and it says that there are more.
  await tryThis(page, { late: false, many: 250 })
  await page.keyboard.type('z')
  await expect(hits(page)).toHaveCount(200)
  await expect(page.getByText('These are the first 200. Add a word to find the others.')).toBeVisible()
  // A title of 500 letters takes two lines, and a hit stays about as high as the others.
  expect((await hits(page).first().boundingBox())?.height).toBeLessThan(110)
  await picture(page, 'Search-200')
  await expect(page.getByRole('status').getByText('More than 200 found')).toHaveCount(1)
  await expect(page.getByRole('radio', { name: 'Everything 200+' })).toBeVisible()
})

for (const [size, name] of [[SMALL, 'SearchEmptySmall']] as const) {
  test(`${name}: nothing was found, and the words can become an issue`, async ({ page }) => {
    await page.setViewportSize(size)
    const said = await openGallery(page)
    await press(page, 'Go to the search page')
    await expect(page.getByText('Search covers issues, comments, pages, notes in folders, filenames, and the shared brain.')).toBeVisible()
    await page.keyboard.type('markr')
    await expect(page.getByRole('heading', { name: 'Nothing found for “markr”' })).toBeVisible()
    await expectNoBarriers(page, '.search')
    expect(said).toEqual([])
    await picture(page, name)
    await page.getByRole('button', { name: 'New issue called “markr”' }).click()
    await expect(titleOf(page)).toHaveValue('markr')
  })
}

test('the command menu goes on to Search with the same words', async ({ page }) => {
  await openGallery(page)
  await press(page, 'Find or do something')
  await page.keyboard.type('marker')
  await line(page, /^Search everything for/).click()
  await expect(search(page)).toHaveValue('marker')
  await expect(hits(page)).toHaveCount(8)
})

test('while nothing of it is open, the rest of the gallery is as it was', async ({ page }) => {
  await openGallery(page)
  // Other tests look for the only status, and for the only search page or dialog.
  await expect(page.getByRole('status')).toHaveCount(1)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('.search, .new-issue, .command, .shortcuts')).toHaveCount(0)
})
