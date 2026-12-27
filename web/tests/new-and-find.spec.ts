import { expect, test, type Page } from '@playwright/test'
import { capsOfLine, keyGroups } from '../src/keys.ts'
import { expectNoBarriers, openGallery, palettes } from './gallery.ts'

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
const lastDone = (page: Page) => page.getByRole('status', { name: 'The last shortcut' })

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
