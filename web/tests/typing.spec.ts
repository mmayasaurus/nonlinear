import { expect, test, type Locator, type Page } from '@playwright/test'
import { openGallery } from './gallery.ts'

// Agents work while somebody types. So what is typed into can close by itself, in the middle
// of a word. The rest of the word may not do anything somewhere else.
// The clock of the page only goes on here when a test says so.

const words = 'Unavailable while Nonlinear isn’t responding'
const keys = async (page: Page, ...pressed: string[]) => {
  for (const key of pressed) await page.keyboard.press(key)
}
const tell = (page: Page, event: string) => page.evaluate((name) => window.dispatchEvent(new Event(name)), event)
const off = (page: Page) => page.getByRole('region', { name: 'Off, and why' })
const card = (page: Page, name: string) => page.getByRole('group', { name, exact: true })
const pop = (page: Page) => page.locator('.pop')
const tip = (page: Page) => page.getByRole('tooltip')

async function start(page: Page) {
  await page.clock.install()
  await openGallery(page)
  await page.clock.pauseAt(Date.now() + 60_000)
}

/** Focus moves on an animation frame. Waiting between checks leaves the page's clock
    stopped. Even 24 frames must fit inside the 400 ms that the keys rest. */
async function until(page: Page, one: Locator) {
  const focused = one.and(page.locator(':focus'))
  for (let frame = 0; frame < 24; frame++) {
    await page.clock.runFor(16)
    if (await focused.count()) break
  }
  await expect(one).toBeFocused()
}

/** For whatever would open. */
const soon = async (page: Page) => {
  for (let i = 0; i < 3; i++) await page.clock.runFor(40)
}

test('the rest of a word does nothing on the next card', async ({ page }) => {
  await start(page)
  await card(page, 'TST-1').focus()
  await keys(page, 'f')
  const search = page.getByRole('searchbox', { name: 'Find a label' })
  await until(page, search)
  await keys(page, 'a')
  await expect(search).toHaveValue('a')
  await tell(page, 'gallery-first-goes')
  await until(page, card(page, 'TST-2'))
  await expect(pop(page)).toHaveCount(0)
  // Each of these opens something on a card.
  for (const key of ['s', 'd', 'q', 'a', 'f', 'Enter', 'ArrowDown']) {
    await keys(page, key)
    await page.clock.runFor(300)
    await expect(pop(page), key).toHaveCount(0)
    await expect(page.getByRole('dialog'), key).toHaveCount(0)
  }
  // After a pause it is meant for the card.
  await page.clock.runFor(200)
  await keys(page, 's')
  await until(page, page.getByRole('menuitemradio', { name: 'To do' }))
  await expect(page.getByRole('menu', { name: 'TST-2' })).toBeVisible()
})

test('after an answer of one\'s own that takes the card away, the next key is for the next card', async ({ page }) => {
  await start(page)
  for (const answer of ['keys', 'pointer']) {
    await card(page, 'TST-1').focus()
    // This question belongs to its card, and goes with it.
    await keys(page, 'q')
    await soon(page)
    const trash = page.getByRole('dialog', { name: 'agent-a has this' }).getByRole('button', { name: 'Move to Trash' })
    if (answer === 'keys') {
      await trash.focus()
      await keys(page, 'Enter')
    } else {
      await trash.click()
    }
    await until(page, card(page, 'TST-2'))
    await expect(card(page, 'TST-1'), answer).toHaveCount(0)
    // Nobody else closed it, so nothing is kept back.
    await keys(page, 's')
    await soon(page)
    await expect(page.getByRole('menu', { name: 'TST-2' }), answer).toBeVisible()
    await keys(page, 'Escape')
    await soon(page)
    await tell(page, 'gallery-all-back')
    await page.clock.runFor(500)
  }
})

test('a letter is no answer, also if its card goes while the key is still being handled', async ({ page }) => {
  await start(page)
  // The owner of the first card, in a list to search in. It belongs to the card and goes with it.
  await card(page, 'TST-1').focus()
  await keys(page, 'Tab', 'Tab', 'Tab', 'Enter')
  await soon(page)
  await expect(page.getByRole('searchbox', { name: 'Find somebody' })).toBeFocused()
  await tell(page, 'gallery-first-goes-with-the-next-key')
  await keys(page, 'a')
  await until(page, card(page, 'TST-2'))
  await expect(card(page, 'TST-1')).toHaveCount(0)
  await expect(pop(page)).toHaveCount(0)
  for (const key of ['s', 'q', 'Enter']) {
    await keys(page, key)
    await page.clock.runFor(300)
    await expect(pop(page), key).toHaveCount(0)
    await expect(page.getByRole('dialog'), key).toHaveCount(0)
  }
})

test('a press into a field is no answer, also if its card goes while the press is still being handled', async ({ page }) => {
  await start(page)
  // The owner of the first card, in a list to search in. It belongs to the card and goes with it.
  await card(page, 'TST-1').focus()
  await keys(page, 'Tab', 'Tab', 'Tab', 'Enter')
  await soon(page)
  const search = page.getByRole('searchbox', { name: 'Find somebody' })
  await expect(search).toBeFocused()
  await tell(page, 'gallery-first-goes-with-the-next-press')
  // Somebody presses into the line to search with, to write there. The line is gone before the
  // pointer goes up again, so that happens beside everything.
  const line = await search.boundingBox()
  if (!line) throw new Error('The line to search with has no place.')
  await page.mouse.move(line.x + line.width / 2, line.y + line.height / 2)
  await page.mouse.down()
  await page.mouse.move(1, 1)
  await page.mouse.up()
  await until(page, card(page, 'TST-2'))
  await expect(card(page, 'TST-1')).toHaveCount(0)
  await expect(pop(page)).toHaveCount(0)
  for (const key of ['s', 'q', 'Enter']) {
    await keys(page, key)
    await page.clock.runFor(300)
    await expect(pop(page), key).toHaveCount(0)
    await expect(page.getByRole('dialog'), key).toHaveCount(0)
  }
})

test('a press of a moment ago is no answer to what closes now', async ({ page }) => {
  await start(page)
  await card(page, 'TST-1').focus()
  await keys(page, 'f')
  await soon(page)
  // Somebody presses into the line to search with, and is about to write.
  await page.getByRole('searchbox', { name: 'Find a label' }).click()
  await tell(page, 'gallery-first-goes')
  await until(page, card(page, 'TST-2'))
  await expect(pop(page)).toHaveCount(0)
  await keys(page, 's')
  await page.clock.runFor(300)
  await expect(pop(page)).toHaveCount(0)
})

test('Tab and Esc work all the time', async ({ page }) => {
  await start(page)
  await card(page, 'TST-1').focus()
  await keys(page, 'f')
  await soon(page)
  await tell(page, 'gallery-first-goes')
  await until(page, card(page, 'TST-2'))
  await keys(page, 'x', 'Tab')
  await expect(page.getByRole('button', { name: 'Flags of TST-2' })).toBeFocused()
})

test('the rest of a name picks nobody else', async ({ page }) => {
  await start(page)
  await tell(page, 'gallery-answers')
  const picker = off(page).getByRole('button', { name: 'High Priority', exact: true })
  await picker.focus()
  await keys(page, 'Enter')
  await soon(page)
  await keys(page, 'm')
  // The server is away for a moment.
  await tell(page, 'gallery-answers')
  await until(page, picker)
  await expect(pop(page)).toHaveCount(0)
  await tell(page, 'gallery-answers')
  await keys(page, 'u', 'r', 'Enter')
  await soon(page)
  await expect(pop(page)).toHaveCount(0)
  await expect(picker).toBeVisible()
  // After a pause the keys are heard again.
  await page.clock.runFor(500)
  await keys(page, 'u')
  await until(page, page.getByRole('option', { name: 'Urgent' }))
  await keys(page, 'Enter')
  await until(page, off(page).getByRole('button', { name: 'Urgent Priority', exact: true }))
})

test('a small window with a field in it stays, with what was written', async ({ page }) => {
  await start(page)
  await tell(page, 'gallery-answers')
  await off(page).getByRole('button', { name: 'Give a reason' }).focus()
  await keys(page, 'Enter')
  await soon(page)
  const why = page.getByRole('dialog', { name: 'A reason' }).getByRole('textbox', { name: 'Why' })
  await why.focus()
  await page.keyboard.type('It was lo')
  await tell(page, 'gallery-answers')
  await soon(page)
  await expect(why).toBeFocused()
  // What is written can still be written. Only saving waits.
  await expect(tip(page)).toHaveCount(0)
  await page.keyboard.type('sts')
  await keys(page, 'Backspace', 'Enter')
  await expect(why).toHaveValue('It was lost')
  // Everything else in it is off too, for the same reason.
  await keys(page, 'Tab')
  const keep = page.getByRole('dialog', { name: 'A reason' }).getByRole('button', { name: 'Keep it' })
  await expect(keep).toBeFocused()
  await expect(tip(page)).toHaveText(words)
  await keys(page, 'Enter')
  await keep.click({ force: true })
  await expect(page.getByRole('status').filter({ hasText: 'It was pressed' })).toHaveCount(0)
  await tell(page, 'gallery-answers')
  await expect(tip(page)).toHaveCount(0)
  await expect(why).toHaveValue('It was lost')
  // Off again, and closed by hand: it doesn't open. The first Esc takes the reason away. The pointer
  // rests elsewhere: the button that comes to lie under it would say its reason too.
  await page.mouse.move(5, 5)
  await tell(page, 'gallery-answers')
  await expect(tip(page)).toHaveText(words)
  await keys(page, 'Escape')
  await expect(tip(page)).toHaveCount(0)
  await keys(page, 'Escape')
  await until(page, off(page).getByRole('button', { name: 'Give a reason' }))
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await keys(page, 'Enter')
  await soon(page)
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('it only closes when its card goes, and then the rest of the word does nothing', async ({ page }) => {
  await start(page)
  await page.getByRole('button', { name: 'Note on TST-1' }).focus()
  await keys(page, 'Enter')
  await soon(page)
  await page.getByRole('textbox', { name: 'Note' }).focus()
  await page.keyboard.type('I a')
  await tell(page, 'gallery-first-goes')
  await until(page, card(page, 'TST-2'))
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.keyboard.type('sked')
  await soon(page)
  await expect(pop(page)).toHaveCount(0)
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('an Enter for a menu that has just closed does nothing in the one around it', async ({ page }) => {
  await start(page)
  await tell(page, 'gallery-answers')
  await off(page).getByRole('button', { name: 'What is behind it' }).focus()
  await keys(page, 'Enter')
  await soon(page)
  await keys(page, 'ArrowDown', 'ArrowDown', 'ArrowRight')
  await until(page, page.getByRole('menuitem', { name: 'agent-a' }))
  await tell(page, 'gallery-answers')
  const first = page.getByRole('menuitem', { name: 'Copy the link' })
  await until(page, page.getByRole('menu', { name: 'More' }).or(first).and(page.locator(':focus')))
  await expect(page.getByRole('menuitem', { name: 'agent-a' })).toHaveCount(0)
  await keys(page, 'Enter')
  await soon(page)
  await expect(first).toBeVisible()
  await page.clock.runFor(500)
  await first.focus()
  await keys(page, 'Enter')
  await soon(page)
  await expect(first).toHaveCount(0)
})

test('what closed by itself says why, also if a press opened it', async ({ page }) => {
  await openGallery(page)
  for (const [name, isPicker] of [['High Priority', true], ['Put a flag on it', false], ['Give it to…', false]] as const) {
    await tell(page, 'gallery-answers')
    const button = off(page).getByRole('button', { name, exact: isPicker })
    await button.click()
    await expect(pop(page), name).toBeVisible()
    await page.mouse.move(2, 2)
    await tell(page, 'gallery-answers')
    await expect(pop(page), name).toHaveCount(0)
    await expect(button, name).toBeFocused()
    await expect(tip(page), name).toHaveText(words)
    await keys(page, 'Escape')
    await expect(tip(page), name).toHaveCount(0)
  }
})
