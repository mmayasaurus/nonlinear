import { expect, test, type Page } from '@playwright/test'
import { capsOfLine, keyGroups } from '../src/keys.ts'
import { enter, expectNoBarriers, middle, openGallery, palettes } from './gallery.ts'

const BIG = { width: 1440, height: 900 }
const SMALL = { width: 960, height: 640 }

/** With PICTURES=<folder> it leaves a picture of each screen there, to lay beside the drawing.
    Playwright adds a style sheet for it, which the page's policy refuses. So look at what the
    page complained about before. */
async function picture(page: Page, name: string) {
  const folder = process.env['PICTURES']
  if (folder) await page.screenshot({ path: `${folder}/${name}.png` })
}
const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click()
const lastDone = (page: Page) => page.locator('#last-shortcut')

for (const [size, name] of [[BIG, 'Shortcuts'], [SMALL, 'ShortcutsSmall']] as const) {
  test(`${name}: every shortcut stands there with its keys, and all of it fits`, async ({ page }) => {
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
    expect(await list.locator('.shortcuts').evaluate((one) => one.scrollHeight - one.clientHeight)).toBe(0)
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
})

for (const { theme, mode } of palettes) {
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

for (const [size, mode, name] of [[BIG, 'light', 'NewIssue'], [SMALL, 'light', 'NewIssueSmall'], [BIG, 'dark', 'NewIssueDark']] as const) {
  test(`${name}: a draft with an issue that may be the same`, async ({ page }) => {
    await page.setViewportSize(size)
    const said = await openGallery(page, { mode })
    await press(page, 'Write a new issue')
    await expect(titleOf(page)).toHaveValue(drag)
    await expect(titleOf(page)).toBeFocused()
    await expect(newIssue(page).getByText('This looks like it is filed already')).toBeVisible()
    await expect(newIssue(page).getByRole('button', { name: 'Create issue' })).toBeInViewport({ ratio: 1 })
    await expectNoBarriers(page, '.dialog-frame')
    expect(said).toEqual([])
    await picture(page, name)
    await newIssue(page).getByRole('button', { name: 'TST-12' }).click()
    await expect(page.getByText('This would open TST-12')).toBeVisible()
  })
}

for (const [size, name] of [[BIG, 'NewIssueNext'], [SMALL, 'NewIssueNextSmall']] as const) {
  test(`${name}: with "Create another" the next one begins with its title`, async ({ page }) => {
    await page.setViewportSize(size)
    const said = await openGallery(page)
    await press(page, 'Write a new issue')
    await newIssue(page).getByText('Create another').click()
    await textOf(page).focus()
    await page.keyboard.press('Meta+Enter')
    await expect(newIssue(page).getByText('TST-37 is filed, and nobody has it yet.')).toBeVisible()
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
  })
}

test('nothing that was typed is lost by a key or a press', async ({ page }) => {
  await openGallery(page)
  await press(page, 'Write a new issue')
  await titleOf(page).fill('Say why a claim ended')
  await page.keyboard.press('Enter')
  await expect(textOf(page)).toBeFocused()
  // Behind what stands there.
  await page.keyboard.type(' And say why.')
  await newIssue(page).getByRole('button', { name: 'Add a line' }).click()
  await page.keyboard.type('The reason stands there')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Backspace')
  await page.keyboard.type(', always')
  await page.keyboard.press('Enter')
  await page.keyboard.type('Also when it was me')

  const expectAll = async () => {
    await expect(titleOf(page)).toHaveValue('Say why a claim ended')
    await expect(textOf(page)).toHaveValue(/^Dragging needs a mouse.*arrow keys\. And say why\.$/)
    await expect(newIssue(page).getByRole('textbox', { name: 'Done means, line 3' })).toHaveValue('The reason stands there, always')
    await expect(newIssue(page).getByRole('textbox', { name: 'Done means, line 4' })).toHaveValue('Also when it was me')
  }
  await expectAll()
  // A press beside it does nothing. Esc and the cross close it, and it is all there again.
  await page.mouse.click(8, 8)
  await expectAll()
  await page.keyboard.press('Escape')
  await expect(newIssue(page)).toHaveCount(0)
  await press(page, 'Write a new issue')
  await expectAll()
  await press(page, 'Close, and keep the draft')
  await expect(newIssue(page)).toHaveCount(0)
  await press(page, 'Write a new issue')
  await expectAll()
  // To look at it, and back.
  await newIssue(page).getByRole('button', { name: 'Preview' }).click()
  await expect(newIssue(page).getByText('And say why.')).toBeVisible()
  await newIssue(page).getByRole('button', { name: 'Write' }).click()
  // Another team keeps the words.
  await newIssue(page).getByRole('button', { name: /Team/ }).click()
  await page.getByRole('option', { name: 'Website' }).click()
  await expectAll()
  // Esc in a list that is open closes the list, and not what is being written.
  await newIssue(page).getByRole('button', { name: /Priority/ }).click()
  await page.keyboard.press('Meta+Enter')
  await page.keyboard.press('Escape')
  await expectAll()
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

test('Drafts: another one opens, and one that is thrown away can be put back', async ({ page }) => {
  await page.setViewportSize(BIG)
  const said = await openGallery(page)
  await press(page, 'Write a new issue')
  await press(page, '4 drafts')
  const list = page.getByRole('dialog', { name: 'Drafts' })
  await expect(list.getByRole('listitem')).toHaveCount(4)
  await expect(list.getByText('4 min ago, when agent-a’s was kept')).toBeVisible()
  await expectNoBarriers(page, '.pop')
  expect(said).toEqual([])
  await picture(page, 'Drafts')

  await list.getByRole('button', { name: 'Throw this draft away: Show the night shift on the calendar' }).click()
  await expect(list.getByRole('listitem')).toHaveCount(3)
  // The keyboard is still in the list.
  await expect(page.locator('.pop :focus, .pop:focus')).toHaveCount(1)
  await page.getByRole('button', { name: 'Put it back' }).click()
  await expect(page.getByRole('button', { name: '4 drafts' })).toBeVisible()
  if ((await list.count()) === 0) await press(page, '4 drafts')
  await list.getByRole('button', { name: /^Show the night shift/ }).click()
  await expect(list).toHaveCount(0)
  await expect(titleOf(page)).toHaveValue('Show the night shift on the calendar')

  // The one that is being written: an empty one comes in its place, and it can be put back too.
  await press(page, '4 drafts')
  await list.getByRole('button', { name: 'Throw this draft away: Show the night shift on the calendar' }).click()
  await expect(titleOf(page)).toHaveValue('')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Put it back' }).click()
  await press(page, '4 drafts')
  await list.getByRole('button', { name: 'Your text for TST-14' }).first().click()
  await expect(page.getByText('This would open TST-14 with both texts')).toBeVisible()
})

test('while the server is away writing goes on, and it says where the text is', async ({ page }) => {
  await page.setViewportSize(BIG)
  await openGallery(page)
  await press(page, 'Write a new issue')
  await page.evaluate(() => window.dispatchEvent(new Event('gallery-new-answers')))
  await expect(newIssue(page).getByRole('status').getByText('Kept only in this window until Nonlinear answers')).toBeVisible()
  await titleOf(page).fill('Written meanwhile')
  await page.keyboard.press('Meta+Enter')
  await expect(newIssue(page)).toBeVisible()
  await newIssue(page).getByRole('button', { name: 'Create issue' }).hover()
  await expect(page.getByRole('tooltip')).toHaveText('Not while Nonlinear doesn’t answer')
  await picture(page, 'NewIssue-away')
  await page.evaluate(() => window.dispatchEvent(new Event('gallery-new-answers')))
  await expect(titleOf(page)).toHaveValue('Written meanwhile')
  await page.keyboard.press('Meta+Enter')
  await expect(page.getByText('TST-37 is filed')).toBeVisible()
})

test('Esc closes it from every place where somebody writes', async ({ page }) => {
  await openGallery(page)
  for (const name of ['Title', 'Description', 'Done means, line 1']) {
    await press(page, 'Write a new issue')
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

for (const [size, mode, name] of [[BIG, 'light', 'Command'], [SMALL, 'light', 'CommandSmall'], [BIG, 'dark', 'CommandDark']] as const) {
  test(`${name}: everything that can be done here, with its keys`, async ({ page }) => {
    await page.setViewportSize(size)
    const said = await openGallery(page, { mode })
    await enter(page, 'Find or do something')
    await expect(menu(page).getByRole('searchbox')).toBeFocused()
    // The first line only opens a choice, so it is the one that Enter does.
    await expect(marked(page)).toHaveText(/^Change the status/)
    await expect(menu(page).getByRole('group').first().getByRole('presentation').first()).toHaveText('TST-14, Two agents can’t claim the same issue')
    for (const words of ['Change the status', 'Show the history', 'Put it in the trash', 'New issue', 'Trash', 'Inbox']) {
      await expect(menu(page).getByRole('menuitem').getByText(words, { exact: true })).toHaveCount(1)
    }
    await expect(line(page, /^Inbox/).locator('kbd')).toHaveText(['G', 'I'])
    // The arrow keys go through all of it, and bring each line into sight.
    await page.keyboard.press('ArrowUp')
    await expect(line(page, /^Trash$/)).toBeInViewport({ ratio: 0.95 })
    await expect(line(page, /^Trash$/)).toHaveAttribute('data-focused', 'true')
    await page.keyboard.press('ArrowDown')
    await expect(line(page, /^Change the status/)).toBeInViewport({ ratio: 0.95 })
    await expect(line(page, /^Change the status/)).toHaveAttribute('data-focused', 'true')
    await expect(menu(page).getByRole('button', { name: 'All shortcuts' })).toBeInViewport({ ratio: 1 })
    await expectNoBarriers(page, '.dialog-frame')
    expect(said).toEqual([])
    await picture(page, name)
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

/** Says what a test asks of the gallery: see `Tried` there. */
const tryThis = (page: Page, detail: object) => page.evaluate((it) => window.dispatchEvent(new CustomEvent('gallery-try', { detail: it })), detail)
const marked = (page: Page) => menu(page).locator('[role=menuitem][data-focused]')
const did = (page: Page) => page.getByText(/^It would do this|^This would open/)

test('the command menu never does what nobody chose', async ({ page }) => {
  await page.setViewportSize(BIG)
  await openGallery(page)
  await press(page, 'Let shortcuts count')
  // The pointer was used last, and rests where the trash will be.
  await page.getByRole('button', { name: 'Shortcuts count here' }).focus()
  await page.keyboard.press('Meta+k')
  const trash = await middle(line(page, 'Put it in the trash'))
  await page.keyboard.press('Escape')
  await expect(menu(page)).toHaveCount(0)
  await page.mouse.move(trash.x - 40, trash.y - 30)
  await page.mouse.move(trash.x, trash.y)
  await page.mouse.down()
  await page.mouse.up()

  await page.keyboard.press('Meta+k')
  await expect(marked(page)).toHaveText(/^Change the status/)
  await expect(line(page, 'Put it in the trash')).not.toHaveAttribute('data-focused')
  await page.keyboard.press('Enter')
  await expect(did(page)).toHaveText(['It would do this with TST-14: status'])
  // No shortcut counts until it has closed.
  await expect(menu(page)).toHaveCount(0)

  // What is typed never leads to a line that changes something at once. An arrow does.
  for (const [typed, words, done] of [
    ['claim', /^End agent-a’s claim/, 'It would do this with TST-14: end-claim of agent-a'],
    ['undo', /^Undo the last change/, 'It would do this: undo'],
  ] as const) {
    await page.keyboard.press('Meta+k')
    await page.keyboard.type(typed)
    await expect(menu(page).getByRole('menuitem').first()).toHaveText(words)
    await expect(marked(page)).toHaveCount(0)
    await page.keyboard.press('Enter')
    await expect(menu(page)).toBeVisible()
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
  await expect(marked(page)).toHaveText(/^Put it in the trash/)
  await page.mouse.down()
  await page.mouse.up()
  await expect(page.getByText('It would do this with TST-14: trash')).toBeVisible()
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
  await expect(marked(page)).toHaveText(/^Put your flag on it/)
  await tryThis(page, { row: { claim: other, flags: ['flagged'] } })
  await expect(line(page, /your flag/)).toHaveCount(0)
  await page.keyboard.press('Enter')
  await expect(did(page)).toHaveCount(0)
  // The page behind shows another issue now.
  await page.keyboard.press('Meta+a')
  await page.keyboard.press('Backspace')
  await expect(line(page, 'Put it in the trash')).toHaveCount(1)
  await tryThis(page, { row: { id: 'TST-99', title: 'Another one' } })
  await expect(line(page, 'Put it in the trash')).toHaveCount(0)
  await expect(line(page, /^Inbox/)).toHaveCount(1)
  await page.keyboard.press('Escape')

  // Three issues are selected.
  await tryThis(page, { row: {}, several: true })
  await enter(page, 'Find or do something')
  await expect(menu(page).getByText('3 issues selected: TST-14, TST-21 and TST-34')).toBeVisible()
  await expect(line(page, /^Put them in the trash/)).toContainText('agent-a has TST-14 and TST-34 and agent-b has TST-21. You’re asked before a claim ends.')
  await page.keyboard.type('put them')
  await expect(marked(page)).toHaveText(/^Put them in the trash/)
  await page.keyboard.press('Enter')
  await expect(did(page)).toHaveText(['It would do this with TST-14, TST-21, TST-34: trash'])
})

test('a press counts for the line on which it began, or for none', async ({ page }) => {
  await openGallery(page)
  await press(page, 'Find or do something')
  await page.keyboard.type('tracker')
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
  await page.mouse.up()
  await expect(page.getByText('This would open TST-34')).toBeVisible()
  await expect(page.getByText(/^This would open/)).toHaveCount(1)
  await expect(menu(page)).toHaveCount(0)
})

test('while the server is away the menu says what can’t be done, and does the rest', async ({ page }) => {
  await openGallery(page)
  await page.evaluate(() => window.dispatchEvent(new Event('gallery-new-answers')))
  await press(page, 'Find or do something')
  await expect(line(page, /^Change the status/)).toContainText('Not while Nonlinear doesn’t answer')
  await expect(line(page, /^Change the status/)).toBeDisabled()
  await page.keyboard.type('history')
  await expect(menu(page).getByRole('menuitem')).toHaveCount(3)
  await line(page, 'Show the history').click()
  await expect(page.getByText('It would do this with TST-14: history')).toBeVisible()
})

const search = (page: Page) => page.getByRole('searchbox', { name: 'Search everything' })
const hits = (page: Page) => page.getByRole('listbox', { name: 'What was found' }).getByRole('option')

for (const [size, mode, name] of [[BIG, 'light', 'Search'], [SMALL, 'light', 'SearchSmall'], [BIG, 'dark', 'Search-dark']] as const) {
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

test('Search by keyboard alone: the arrows go through what was found, and Esc goes back', async ({ page }) => {
  await openGallery(page)
  await press(page, 'Go to the search page')
  await page.keyboard.type('marker')
  await expect(hits(page)).toHaveCount(8)
  await page.keyboard.press('ArrowUp')
  await expect(hits(page).last()).toHaveAttribute('data-focused', 'true')
  await expect(hits(page).last()).toBeInViewport({ ratio: 0.95 })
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
})

for (const [size, name] of [[BIG, 'SearchEmpty'], [SMALL, 'SearchEmptySmall']] as const) {
  test(`${name}: nothing was found, and the words can become an issue`, async ({ page }) => {
    await page.setViewportSize(size)
    const said = await openGallery(page)
    await press(page, 'Go to the search page')
    await expect(page.getByText('Search looks in issues, comments, the names of files and the shared brain.')).toBeVisible()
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
