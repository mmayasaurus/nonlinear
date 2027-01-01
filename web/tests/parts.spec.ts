import { expect, test, type Page } from '@playwright/test'
import { enter, openGallery, undoToast } from './gallery.ts'

// Everything here is done with the keys alone, unless a test is about the pointer.

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const keys = async (page: Page, ...pressed: string[]) => {
  for (const key of pressed) await page.keyboard.press(key)
}

test('a guide link opens another article and its word can be explained with the keyboard', async ({ page }) => {
  const said = await openGallery(page, { only: 'guide', show: 'bring-back' })
  const article = page.getByRole('article')
  await article.getByRole('link', { name: 'claim' }).press('Enter')
  const word = article.getByRole('button', { name: 'Definition of “claim”' })
  await word.press('Enter')
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(word).toBeFocused()
  expect(said).toEqual([])
})

test('a menu: arrows, a menu beside it, Esc, and back to its button', async ({ page }) => {
  await openGallery(page)
  const more = page.getByRole('region', { name: 'Menus' }).getByRole('button', { name: 'More' })
  await more.focus()
  await keys(page, 'Enter')
  await expect(page.getByRole('menuitem', { name: 'Rename' })).toBeFocused()
  await keys(page, 'ArrowDown', 'ArrowDown', 'ArrowRight')
  await expect(page.getByRole('menuitem', { name: 'Area' })).toBeFocused()
  await keys(page, 'ArrowLeft')
  await expect(page.getByRole('menuitem', { name: 'Move to group' })).toBeFocused()
  // What can't be used is passed by, and says why.
  await keys(page, 'ArrowDown', 'ArrowDown')
  await expect(page.getByRole('menuitem', { name: 'Move to Trash' })).toBeFocused()
  await expect(page.getByRole('menuitem', { name: 'Give it to a team' })).toContainText('It has only one place already')
  // Letters lead to a line.
  await page.keyboard.type('merge')
  await expect(page.getByRole('menuitem', { name: 'Merge labels…' })).toBeFocused()
  await keys(page, 'Escape')
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect(more).toBeFocused()
})

test('what is chosen shows it by a mark, not by color alone', async ({ page }) => {
  await openGallery(page)
  const pop = page.locator('.pop').last()
  const marked = pop.locator('.pop-line', { has: page.locator('.tick-box[data-on] svg') })
  // Several, in a menu.
  await enter(page, 'Filter')
  await keys(page, 'ArrowRight')
  await expect(pop.locator('.tick-box')).toHaveCount(9)
  await expect(marked).toHaveText([/^Stuck/, /^Waiting on you/])
  await keys(page, 'Escape')
  await expect(page.getByRole('searchbox', { name: 'Filter by' })).toBeFocused()
  await keys(page, 'Escape')
  // One, in a menu.
  await enter(page, 'One of them')
  await expect(pop.locator('.pop-line', { has: page.locator('.pop-chosen svg') })).toHaveText(['Status'])
  await expect(pop.locator('.tick-box')).toHaveCount(0)
  await keys(page, 'Escape')
  // One, in a picker.
  const part = page.getByRole('region', { name: 'Pickers' })
  await part.getByRole('button', { name: 'In progress Status' }).first().click()
  await expect(pop.locator('.pop-line', { has: page.locator('.pop-chosen svg') })).toHaveText(['In progress'])
  await keys(page, 'Escape')
  // Several, in a picker.
  await part.getByRole('button', { name: 'Label Labels' }).click()
  await expect(pop.locator('.tick-box')).toHaveCount(5)
  await pop.getByRole('option', { name: 'Small' }).click()
  await expect(marked).toHaveText([/^Small/])
  await keys(page, 'Escape')
  // Big answers.
  await expect(page.locator('.choice', { has: page.locator('.choice-chosen svg') })).toHaveCount(
    await page.locator('.choices-cards').count(),
  )
})

test('the buttons that close, and the third way, do what they say', async ({ page }) => {
  await openGallery(page)
  await enter(page, 'A dialog')
  const dialog = page.getByRole('dialog', { name: 'Shortcuts' })
  await dialog.getByRole('button', { name: 'Close' }).focus()
  await keys(page, 'Enter')
  await expect(dialog).toHaveCount(0)
  await expect(button(page, 'A dialog')).toBeFocused()

  await enter(page, 'Both values, long')
  await button(page, 'Keep both and let me edit').focus()
  await keys(page, 'Enter')
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await expect(page.getByRole('status')).toHaveText('Both are in')
})

test('the parts have the sizes that are drawn', async ({ page }) => {
  await openGallery(page)
  const height = async (one: ReturnType<Page['locator']>) => (await one.first().boundingBox())?.height ?? 0
  const answers = page.getByRole('region', { name: 'Answers' })
  expect(await height(answers.getByRole('button', { name: /^Keep them/ }))).toBeCloseTo(74, -0.5)
  expect(await height(page.locator('.field-box-end:has(input)'))).toBe(50)
  expect(await height(page.getByRole('button', { name: 'agent-a Font' }))).toBe(34)
  expect(await height(page.locator('.button-tall'))).toBe(34)
  expect(await height(button(page, '2 more, show all'))).toBe(20)
  expect(await height(button(page, 'Number'))).toBe(28)
  // The words below the advice are read like the answer, and the others are quiet.
  const color = (name: RegExp) =>
    answers.getByRole('button', { name }).locator('.choice-note').first().evaluate((one) => getComputedStyle(one).color)
  expect(await color(/^Keep them/)).toBe(await page.locator('body').evaluate((one) => getComputedStyle(one).color))
  expect(await color(/^Remove them/)).not.toBe(await color(/^Keep them/))
  // In a box as wide as its words, a picker still shows all of them.
  const narrow = page.getByRole('button', { name: 'In a narrow box' }).locator('.picker-words')
  expect(await narrow.evaluate((one) => one.scrollWidth - one.clientWidth)).toBe(0)
})

test('a small word is on or off', async ({ page }) => {
  await openGallery(page)
  const comments = button(page, 'Comments')
  await expect(comments).toHaveAttribute('aria-pressed', 'false')
  await expect(comments.locator('svg')).toHaveCount(0)
  await comments.focus()
  await keys(page, 'Space')
  await expect(comments).toHaveAttribute('aria-pressed', 'true')
  // By more than color.
  await expect(comments.locator('svg')).toHaveCount(1)
  // One that is off stays as it is.
  const due = page.getByRole('button', { name: 'Due', exact: true, pressed: true })
  await due.focus()
  await keys(page, 'Space')
  await expect(due).toBeFocused()
  await expect(page.getByRole('tooltip')).toBeVisible()
})

test('a button that can\'t be pressed yet looks like it', async ({ page }) => {
  await openGallery(page)
  const look = (name: string) =>
    page.getByRole('button', { name }).first().evaluate((one) => {
      const { color, backgroundColor } = getComputedStyle(one)
      return { color, backgroundColor }
    })
  const [waits, primary] = [await look('Can’t now'), await look('Create issue')]
  expect(waits.color).not.toBe(primary.color)
  expect(waits.backgroundColor).not.toBe(primary.backgroundColor)
})

test('a menu with a line to search with, and one beside it with several to tick', async ({ page }) => {
  await openGallery(page)
  await enter(page, 'Filter')
  const search = page.getByRole('searchbox', { name: 'Filter by' })
  await expect(search).toBeFocused()
  await page.keyboard.type('prio')
  await expect(page.getByRole('menuitem')).toHaveText(['Priority'])
  await page.keyboard.type('zzz')
  await expect(page.getByRole('menu', { name: 'Filter' })).toHaveText('No matches.')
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
  // It glides, and a key that comes meanwhile counts for less. So no fixed number of them.
  await expect(async () => {
    await keys(page, 'PageDown')
    await expect(page.getByText('Line 40 of')).toBeInViewport({ timeout: 100 })
  }).toPass()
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
  await expect(page.getByRole('switch', { name: 'Only I can edit' })).toBeChecked()

  await page.getByRole('radio', { name: 'Board' }).focus()
  await keys(page, 'ArrowRight', 'Space')
  await expect(page.getByRole('radio', { name: 'List' })).toBeChecked()

  await page.getByRole('radio', { name: 'iCloud Drive' }).focus()
  await keys(page, 'ArrowDown')
  await expect(page.getByRole('radio', { name: 'Another folder' })).toBeChecked()
})

test('a field says what is wrong with it', async ({ page }) => {
  await openGallery(page)
  const wrong = page.getByRole('textbox', { name: 'Agent name' })
  await expect(wrong).toHaveAttribute('aria-invalid', 'true')
  await expect(wrong).toHaveAccessibleDescription('Somebody has this name already. Take another one.')
  await expect(page.getByRole('textbox', { name: 'Issue ID prefix' })).toHaveAccessibleDescription(
    /^The first one will be called TST-1/,
  )
  // Several lines grow with what is written.
  const long = page.getByRole('textbox', { name: 'Description' })
  await long.fill('')
  const before = (await long.boundingBox())?.height ?? 0
  expect(before).toBeGreaterThanOrEqual(await long.evaluate((field) => parseFloat(getComputedStyle(field).lineHeight) * Number(field.getAttribute('rows'))))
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

  test('times are right again as soon as the page is seen again', async ({ page }) => {
    await openGallery(page)
    const ago = page.locator('time').first()
    await expect(ago).toHaveText('less than a minute ago')
    // The Mac slept for three hours, and so did every timer of the page.
    await page.clock.pauseAt(new Date('2026-12-26T12:01:00'))
    await page.clock.setSystemTime(new Date('2026-12-26T15:00:30'))
    await expect(ago).not.toHaveText('3 hours ago')
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    await expect(ago).toHaveText('3 hours ago')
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
    await undoToast(page).focus()
    await page.clock.runFor(60_000)
    await expect(undoToast(page)).toBeFocused()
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

  test('a toast has a quiet second line, and one about something refused is red', async ({ page }) => {
    await openGallery(page)
    const color = (name: string) => page.evaluate((one) => {
      const probe = document.createElement('i')
      probe.style.color = `var(--${one})`
      document.body.append(probe)
      const found = getComputedStyle(probe).color
      probe.remove()
      return found
    }, name)
    await enter(page, 'With a second line')
    await expect(page.locator('.toast-text')).toHaveText('TST-23 is WEB-31 now, in Website.')
    await expect(page.locator('.toast-text')).toHaveCSS('font-weight', '700')
    await expect(page.locator('.toast-note')).toHaveText('Its label “Screens” and its project stayed behind.')
    await expect(page.locator('.toast-note')).toHaveCSS('color', await color('mut'))
    await page.clock.runFor(13_000)
    await enter(page, 'Something was refused')
    const toasts = page.getByRole('status')
    await expect(toasts).toHaveText('TST-14 didn’t move.agent-a has this. Only it can hand it over.')
    await expect(page.locator('.toast-text')).toHaveCSS('color', await color('stuck'))
    // By more than color, and long enough to be read.
    await expect(page.locator('.toast .mark')).toHaveCSS('color', await color('stuck'))
    await page.clock.runFor(11_000)
    await expect(toasts).not.toHaveText('')
    await page.clock.runFor(2_000)
    await expect(toasts).toHaveText('')
  })

  test('three toasts stay at most, and the others wait for their turn', async ({ page }) => {
    await openGallery(page)
    await enter(page, 'Seven that stay')
    const shown = page.locator('.toast-words')
    const rest = page.getByRole('region', { name: 'Messages' }).getByText(/^and \d+ more$/)
    await expect(shown).toHaveText(['TST-1 couldn’t be saved.', 'TST-2 couldn’t be saved.', 'TST-3 couldn’t be saved.'])
    await expect(rest).toHaveText('and 4 more')
    for (const one of await page.locator('.toast').all()) await expect(one).toBeInViewport({ ratio: 1 })
    // What passes by still has its place beside them.
    await enter(page, 'Something happened')
    await expect(shown).toHaveCount(4)
    const close = page.getByRole('region', { name: 'Messages' }).getByRole('button', { name: 'Close' })
    await close.first().click()
    await expect(rest).toHaveText('and 3 more')
    await expect(shown.nth(2)).toHaveText('TST-4 couldn’t be saved.')
    for (let i = 0; i < 6; i++) {
      // The next one comes up where the last one was, and takes no press from a pointer that rests.
      await page.mouse.move(0, 0)
      await close.first().click()
    }
    await expect(rest).toHaveCount(0)
    await expect(close).toHaveCount(0)
  })

  test('a toast that somebody is at is never pushed out', async ({ page }) => {
    await openGallery(page)
    const more = () => page.evaluate(() => window.dispatchEvent(new Event('gallery-toasts')))
    await enter(page, 'With something to press')
    await undoToast(page).focus()
    await more()
    await more()
    await expect(undoToast(page)).toBeFocused()
    await expect(page.locator('.toast')).toHaveCount(3)
    await keys(page, 'Enter')
    await expect(button(page, 'With something to press')).toBeFocused()
    // The pointer holds one as well.
    await page.locator('.toast').first().hover()
    const held = await page.locator('.toast-words').first().textContent()
    await more()
    await expect(page.locator('.toast-words').first()).toHaveText(held ?? '?')
  })

  test('a toast is read out and can be used while a dialog is open', async ({ page }) => {
    await openGallery(page)
    await enter(page, 'With something to press')
    await enter(page, 'With buttons')
    await expect(page.getByRole('dialog', { name: 'Add an account' })).toBeVisible()
    // By its role, so this is what VoiceOver finds too.
    await expect(page.getByRole('status')).toContainText('The label “Database” is off again.')
    await undoToast(page).click()
    await expect(page.getByRole('status')).toHaveText('It is back.')
    await expect(page.getByRole('dialog', { name: 'Add an account' })).toBeVisible()
  })
})

test('if what had the focus is gone, a toast gives it to the page', async ({ page }) => {
  await openGallery(page)
  await page.getByRole('group', { name: 'TST-3', exact: true }).focus()
  await keys(page, 's', 'End', 'ArrowUp', 'Enter')
  await expect(page.getByRole('status')).toHaveText('Flagged TST-3')
  await page.locator('.toast').evaluate((one) => {
    one.tabIndex = -1
    one.focus()
  })
  for (let i = 0; i < 3; i++) await page.evaluate(() => window.dispatchEvent(new Event('gallery-first-goes')))
  await keys(page, 'Escape')
  await expect(page.getByRole('status')).toHaveText('')
  await expect(page.getByRole('main')).toBeFocused()
})

test('a toast is read out without being asked for', async ({ page }) => {
  await openGallery(page)
  await expect(page.getByRole('status')).toHaveAttribute('aria-live', 'polite')
  await expect(page.getByRole('status')).toHaveAttribute('aria-atomic', 'false')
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

test.describe('in New York', () => {
  test.use({ timezoneId: 'America/New_York' })
  test('after a flight each time says the new place, also in what stands behind it', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-12-26T15:00:00Z') })
    await openGallery(page)
    /** What stands behind each time, and what it should be in a zone. */
    const behind = async (timeZone: string) => {
      const says = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeStyle: 'short', timeZone })
      const times = await page.locator('time[title]').evaluateAll((all) =>
        all.map((one) => [one.getAttribute('title') ?? '', one.getAttribute('datetime') ?? '']),
      )
      // Between the time and AM or PM the space isn't the same everywhere.
      const plain = (text: string) => text.replace(/\s/g, ' ')
      return [times.map(([title = '']) => plain(title)), times.map(([, at = '']) => plain(says.format(new Date(at))))]
    }
    const [before = [], there] = await behind('America/New_York')
    expect(before.length).toBeGreaterThan(20)
    expect(before).toEqual(there)
    // `Date` goes along when the Mac changes its zone, and nothing else in the page does.
    await page.evaluate(() => {
      const wall = (at: Date) => new Date(at.getTime() + 14 * 3_600_000)
      Object.assign(Date.prototype, {
        getFullYear(this: Date) {
          return wall(this).getUTCFullYear()
        },
        getMonth(this: Date) {
          return wall(this).getUTCMonth()
        },
        getDate(this: Date) {
          return wall(this).getUTCDate()
        },
        getHours(this: Date) {
          return wall(this).getUTCHours()
        },
      })
    })
    await page.clock.runFor(10_000)
    await expect
      .poll(async () => {
        const [after = [], here = []] = await behind('Pacific/Kiritimati')
        return after.filter((title, i) => title !== here[i])
      })
      .toEqual([])
  })
})
