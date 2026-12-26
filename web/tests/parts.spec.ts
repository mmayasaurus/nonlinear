import { expect, test, type Page } from '@playwright/test'
import { enter, openGallery } from './gallery.ts'

// Everything here is done with the keys alone, unless a test is about the pointer.

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const keys = async (page: Page, ...pressed: string[]) => {
  for (const key of pressed) await page.keyboard.press(key)
}

test('a menu: arrows, a menu beside it, Esc, and back to its button', async ({ page }) => {
  await openGallery(page)
  const more = page.getByRole('region', { name: 'Menus' }).getByRole('button', { name: 'More' })
  await more.focus()
  await keys(page, 'Enter')
  await expect(page.getByRole('menuitem', { name: 'Change its name' })).toBeFocused()
  await keys(page, 'ArrowDown', 'ArrowDown', 'ArrowRight')
  await expect(page.getByRole('menuitem', { name: 'Area' })).toBeFocused()
  await keys(page, 'ArrowLeft')
  await expect(page.getByRole('menuitem', { name: 'Move it to a group' })).toBeFocused()
  // What can't be used is passed by, and says why.
  await keys(page, 'ArrowDown', 'ArrowDown')
  await expect(page.getByRole('menuitem', { name: 'Put it in the trash' })).toBeFocused()
  await expect(page.getByRole('menuitem', { name: 'Give it to a team' })).toContainText('It has only one place already')
  // Letters lead to a line.
  await page.keyboard.type('join')
  await expect(page.getByRole('menuitem', { name: 'Join it with another label…' })).toBeFocused()
  await keys(page, 'Escape')
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect(more).toBeFocused()
})

test('a menu with a line to search with, and one beside it with several to tick', async ({ page }) => {
  await openGallery(page)
  await enter(page, 'Filter')
  const search = page.getByRole('searchbox', { name: 'Filter by' })
  await expect(search).toBeFocused()
  await page.keyboard.type('prio')
  await expect(page.getByRole('menuitem')).toHaveText(['Priority'])
  await page.keyboard.type('zzz')
  await expect(page.getByRole('menu', { name: 'Filter' })).toHaveText('Nothing has this name.')
  // Backspace takes back a letter. It doesn't lead back to the page before.
  await keys(page, ...Array<string>(7).fill('Backspace'))
  await expect(search).toHaveValue('')
  await expect(page.getByRole('menuitem')).toHaveCount(4)
  await keys(page, 'ArrowDown')
  await expect(page.getByRole('menuitem', { name: 'Flag' })).toHaveAttribute('data-focused')
  await keys(page, 'ArrowRight')
  const stuck = page.getByRole('menuitemcheckbox', { name: 'Stuck' })
  await expect(stuck).toBeFocused()
  await expect(stuck).toBeChecked()
  await keys(page, 'Space')
  await expect(stuck).not.toBeChecked()
  // What stands above the lines can be reached too.
  await keys(page, 'Shift+Tab')
  const isNot = page.getByRole('radio', { name: 'is not' })
  await expect(isNot).toBeFocused()
  await expect(isNot).not.toBeChecked()
  await keys(page, 'Space')
  await expect(isNot).toBeChecked()
  await keys(page, 'Escape')
  await expect(search).toBeFocused()
  await keys(page, 'Escape')
  await expect(button(page, 'Filter')).toBeFocused()
})

test('a picker: one of a list, and several', async ({ page }) => {
  await openGallery(page)
  const part = page.getByRole('region', { name: 'Pickers' })
  // VoiceOver hears what it is, and what is chosen.
  const status = part.getByRole('button', { name: 'In progress Status' }).first()
  await status.focus()
  await keys(page, 'Enter')
  await expect(page.getByRole('option', { name: 'In progress' })).toBeFocused()
  await page.keyboard.type('done')
  await keys(page, 'Enter')
  await expect(part.getByRole('button', { name: 'Done Status' }).first()).toBeFocused()

  await part.getByRole('button', { name: 'Label Labels' }).focus()
  await keys(page, 'Enter')
  await page.keyboard.type('scr')
  await keys(page, 'Enter')
  await keys(page, 'Backspace', 'Backspace', 'Backspace')
  await expect(page.getByRole('searchbox', { name: 'Find a label' })).toHaveValue('')
  await page.keyboard.type('big')
  await keys(page, 'Enter')
  // Esc takes back what was typed, and then closes.
  await keys(page, 'Escape')
  await expect(page.getByRole('listbox').getByRole('option')).toHaveCount(5)
  await keys(page, 'Escape')
  await expect(part.getByRole('button', { name: 'Screens and 1 more Labels' })).toBeFocused()

  // What isn't in the list can't be typed.
  await part.getByRole('button', { name: 'Nobody yet Which one leads it?' }).focus()
  await keys(page, 'Enter')
  await page.keyboard.type('somebody else')
  await keys(page, 'Enter')
  await expect(part.getByRole('button', { name: 'Nobody yet Which one leads it?' })).toBeVisible()
})

test('a picker keeps what isn\'t in its list, and counts it', async ({ page }) => {
  await openGallery(page)
  const labels = page.getByRole('button', { name: 'One in the trash' })
  await expect(labels).toHaveText('1 not in the list')
  await labels.focus()
  await keys(page, 'Enter')
  await page.getByRole('option', { name: 'Database' }).click()
  await page.getByRole('option', { name: 'Small' }).click()
  await keys(page, 'Escape')
  await expect(labels).toHaveText('Database and 2 more')
  await labels.click()
  await page.getByRole('option', { name: 'Database' }).click()
  await page.getByRole('option', { name: 'Small' }).click()
  await keys(page, 'Escape')
  await expect(labels).toHaveText('1 not in the list')
  // Somebody who isn't there any more isn't nobody.
  await expect(page.getByRole('button', { name: 'Owner who has left' })).toHaveText('Not in the list')
})

test('a question hangs on what it is about, and Enter alone picks no answer', async ({ page }) => {
  await openGallery(page)
  await enter(page, 'Move the card')
  const ask = page.getByRole('dialog', { name: 'agent-a has this' })
  await expect(ask).toBeFocused()
  await keys(page, 'Enter', 'Space')
  await expect(ask).toBeVisible()
  await keys(page, 'Tab')
  await expect(button(page, 'Move it, end the claim')).toBeFocused()
  // Tab goes around in it, and not to what lies behind.
  await keys(page, 'Tab', 'Tab')
  await expect(button(page, 'Move it, end the claim')).toBeFocused()
  await keys(page, 'Escape')
  await expect(ask).toHaveCount(0)
  await expect(button(page, 'Move the card')).toBeFocused()
})

test('a dialog keeps the keyboard until it is closed, and gives it back', async ({ page }) => {
  await openGallery(page)
  await enter(page, 'With buttons')
  const dialog = page.getByRole('dialog', { name: 'Add an account' })
  await expect(dialog).toBeVisible()
  await expect(dialog).toBeFocused()
  for (const name of ['Cancel', 'Add and sign in…']) {
    await expect(dialog.getByRole('button', { name })).toBeVisible()
  }
  await keys(page, 'Tab')
  await expect(page.getByRole('textbox', { name: 'What do you want to call it?' })).toBeFocused()
  await keys(page, 'Tab', 'Tab', 'Tab')
  await expect(page.getByRole('textbox', { name: 'What do you want to call it?' })).toBeFocused()
  // What lies behind can't be found meanwhile, not by VoiceOver either.
  const behind = () => button(page, 'A dialog').evaluate((one) => one.closest('[inert]') !== null)
  expect(await behind()).toBe(true)
  await keys(page, 'Escape')
  await expect(dialog).toHaveCount(0)
  await expect(button(page, 'With buttons')).toBeFocused()
  expect(await behind()).toBe(false)
})

test('a press beside a dialog closes it, unless it stays for an answer', async ({ page }) => {
  await openGallery(page)
  await button(page, 'A dialog').click()
  await expect(page.getByRole('dialog', { name: 'Shortcuts' })).toBeVisible()
  await page.mouse.click(5, 5)
  await expect(page.getByRole('dialog')).toHaveCount(0)

  await button(page, 'Both values, short').click()
  const stays = page.getByRole('alertdialog')
  await expect(stays).toBeVisible()
  await page.mouse.click(5, 5)
  // What closes is gone after a few frames.
  await page.evaluate(async () => {
    for (let i = 0; i < 20; i++) await new Promise(requestAnimationFrame)
  })
  await expect(stays).toBeVisible()
})

test('a long text scrolls inside its dialog, and the buttons stay', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 640 })
  await openGallery(page)
  await button(page, 'With a long text').click()
  await expect(button(page, 'Remove 5 things for good')).toBeInViewport({ ratio: 1 })
  await expect(page.getByText('Line 40 of')).not.toBeInViewport()
  // Tab reaches the text, and the keys scroll it.
  await keys(page, 'Tab')
  await expect(page.getByRole('group', { name: 'Remove these for good?' })).toBeFocused()
  await keys(page, ...Array<string>(12).fill('PageDown'))
  await expect(page.getByText('Line 40 of')).toBeInViewport()
  await expect(button(page, 'Remove 5 things for good')).toBeInViewport({ ratio: 1 })
})

test('both values: neither goes by Enter alone, and what differs is marked', async ({ page }) => {
  await openGallery(page)
  await enter(page, 'Both values, long')
  const both = page.getByRole('alertdialog', { name: 'agent-a changed the description while you were writing' })
  await expect(both).toBeFocused()
  await keys(page, 'Enter', 'Enter', 'Space')
  await expect(both).toBeVisible()
  await expect(both.locator('mark')).toHaveText([
    'The database decides who was first, so it also holds when the app closes halfway.',
    'Also tell the second one what else is free, so that it doesn’t stand still.',
  ])
  await keys(page, 'Escape')
  await expect(both).toHaveCount(0)

  await enter(page, 'Both values, short')
  const answers = page.getByRole('alertdialog')
  await expect(answers).toBeFocused()
  await keys(page, 'Enter')
  await expect(answers).toBeVisible()
  await keys(page, 'Tab')
  await expect(answers.getByRole('button', { name: /^Keep High/ })).toBeFocused()
  await keys(page, 'Enter')
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
})

test('ticks, switches, segments and answers go by the keys', async ({ page }) => {
  await openGallery(page)
  const tick = page.getByRole('checkbox', { name: 'Not ticked' })
  await tick.focus()
  await keys(page, 'Space')
  await expect(tick).toBeChecked()
  await expect(page.getByRole('checkbox', { name: 'Some of them' })).toHaveJSProperty('indeterminate', true)
  await expect(page.getByRole('checkbox', { name: 'Only the box' })).toBeChecked()

  const onOff = page.getByRole('switch', { name: 'Create another' }).first()
  await onOff.focus()
  await keys(page, 'Space')
  await expect(onOff).toBeChecked()
  await expect(page.getByRole('switch', { name: 'Agents check each other’s work' })).toBeChecked()

  await page.getByRole('radio', { name: 'Board' }).focus()
  await keys(page, 'ArrowRight', 'Space')
  await expect(page.getByRole('radio', { name: 'List' })).toBeChecked()

  await page.getByRole('radio', { name: 'iCloud Drive' }).focus()
  await keys(page, 'ArrowDown')
  await expect(page.getByRole('radio', { name: 'Another folder' })).toBeChecked()
})

test('a field says what is wrong with it', async ({ page }) => {
  await openGallery(page)
  const wrong = page.getByRole('textbox', { name: 'And a name' })
  await expect(wrong).toHaveAttribute('aria-invalid', 'true')
  await expect(wrong).toHaveAccessibleDescription('Somebody has this name already. Take another one.')
  await expect(page.getByRole('textbox', { name: 'What do its issues begin with?' })).toHaveAccessibleDescription(
    /^The first one will be called TST-1/,
  )
  // Several lines grow with what is written.
  const long = page.getByRole('textbox', { name: 'Description' })
  const before = (await long.boundingBox())?.height ?? 0
  await long.fill('one line\n'.repeat(9))
  expect((await long.boundingBox())?.height).toBeGreaterThan(before + 60)
})

test('a button that is busy keeps the focus and can\'t be pressed', async ({ page }) => {
  await openGallery(page)
  const busy = page.getByRole('button', { name: 'Saving' }).first()
  await busy.focus()
  await expect(busy).toBeFocused()
  await expect(busy).toHaveAttribute('aria-disabled', 'true')
  await expect(page.getByRole('button', { name: 'Can’t now' }).first()).toBeDisabled()
})

test.describe('with a clock of our own', () => {
  test.beforeEach(async ({ page }) => {
    await page.clock.install({ time: new Date('2026-12-26T12:00:00') })
  })

  test('times move on without a call', async ({ page }) => {
    const said = await openGallery(page)
    const ago = page.locator('time')
    const calls: string[] = []
    page.on('request', (request) => calls.push(request.url()))
    await expect(ago.nth(0)).toHaveText('less than a minute ago')
    await expect(ago.nth(1)).toHaveText('1 minute ago')
    await page.clock.runFor('02:00')
    await expect(ago.nth(0)).toHaveText('2 minutes ago')
    await expect(ago.nth(1)).toHaveText('3 minutes ago')
    expect(calls).toEqual([])
    expect(said).toEqual([])
  })

  test('a toast goes by itself, but not while somebody is at it', async ({ page }) => {
    await openGallery(page)
    const toasts = page.getByRole('status')
    await enter(page, 'Something happened')
    await expect(toasts).toHaveText('TST-14 is in To do now.')
    await page.clock.runFor(6_100)
    await expect(toasts).toHaveText('')

    // With something to press there is more time, and none runs while the focus is there.
    await enter(page, 'With something to press')
    await page.clock.runFor(6_100)
    await button(page, 'Undo that').focus()
    await page.clock.runFor(60_000)
    await expect(button(page, 'Undo that')).toBeFocused()
    await keys(page, 'Enter')
    await expect(toasts).toHaveText('It is back.')
    // The toast is gone, and the focus is back where it was before.
    await expect(button(page, 'With something to press')).toBeFocused()

    await page.locator('.toast').hover()
    await page.clock.runFor(60_000)
    await expect(toasts).toHaveText('It is back.')
    await page.mouse.move(5, 5)
    await page.clock.runFor(6_100)
    await expect(toasts).toHaveText('')

    await enter(page, 'One that stays')
    await page.clock.runFor(600_000)
    await expect(toasts).toContainText('This couldn’t be saved')
    await page.getByRole('region', { name: 'Messages' }).getByRole('button', { name: 'Close' }).focus()
    await keys(page, 'Escape')
    await expect(toasts).toHaveText('')
    await expect(button(page, 'One that stays')).toBeFocused()
  })

  test('four toasts at once leave three, and what stays is never pushed out', async ({ page }) => {
    await openGallery(page)
    for (const name of ['One that stays', 'Something happened', 'With something to press', 'Something happened']) {
      await enter(page, name)
    }
    await expect(page.locator('.toast-words')).toHaveText([
      /^This couldn’t be saved/, 'The label “Database” is off again.', 'TST-14 is in To do now.',
    ])
  })

  test('a toast is read out and can be used while a dialog is open', async ({ page }) => {
    await openGallery(page)
    await enter(page, 'With something to press')
    await enter(page, 'With buttons')
    await expect(page.getByRole('dialog', { name: 'Add an account' })).toBeVisible()
    // By its role, so this is what VoiceOver finds too.
    await expect(page.getByRole('status')).toContainText('The label “Database” is off again.')
    await button(page, 'Undo that').click()
    await expect(page.getByRole('status')).toHaveText('It is back.')
    await expect(page.getByRole('dialog', { name: 'Add an account' })).toBeVisible()
  })
})

test('a link in a text never takes the window anywhere', async ({ page, context }) => {
  await openGallery(page)
  const start = page.url()
  const opened: string[] = []
  context.on('page', (other) => opened.push(other.url()))
  const text = page.getByRole('region', { name: 'Text' })
  const link = text.getByRole('link', { name: 'guide (example.com)' })
  await link.focus()
  await keys(page, 'Enter')
  await expect(page.getByRole('status')).toHaveText('This would open https://example.com/guide')
  await link.click({ modifiers: ['Meta'] })
  await link.click({ modifiers: ['Shift'] })
  await link.click({ button: 'middle' })
  await text.getByRole('link', { name: 'Picture: The board (example.com)' }).click()
  await expect(page.getByRole('status')).toContainText('https://example.com/board.png')
  expect(page.url()).toBe(start)
  expect(opened).toEqual([])
  // What isn't an address of the web is no link at all.
  await expect(text.getByRole('link', { name: /Accept|plan/ })).toHaveCount(0)
})
