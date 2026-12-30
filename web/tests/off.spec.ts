import { expect, test, type Locator, type Page } from '@playwright/test'
import { openGallery, openStill } from './gallery.ts'

// What can't be used now, and says why.

const words = 'Not while Nonlinear doesn’t answer'
const keys = async (page: Page, ...pressed: string[]) => {
  for (const key of pressed) await page.keyboard.press(key)
}
const part = (page: Page) => page.getByRole('region', { name: 'Off, and why' })
const tip = (page: Page) => page.getByRole('tooltip')
/** Everything that is off, in the order in which Tab goes through it. */
const all = (page: Page): Record<string, Locator> => ({
  'a primary button': part(page).getByRole('button', { name: 'Create issue' }),
  'a button': part(page).getByRole('button', { name: 'End claim' }),
  'a quiet button': part(page).getByRole('button', { name: 'Attach' }),
  'a dangerous button': part(page).getByRole('button', { name: 'Remove it' }),
  'a button of words': part(page).getByRole('button', { name: 'Ask again' }),
  'an icon': part(page).getByRole('button', { name: 'Throw it away' }),
  'what opens a menu': part(page).getByRole('button', { name: 'Give it to…' }),
  'what opens a popup': part(page).getByRole('button', { name: 'Put a flag on it' }),
  'what opens a note': part(page).getByRole('button', { name: 'Give a reason' }),
  'what opens a day': part(page).getByRole('button', { name: 'No day yet' }),
  'a picker': part(page).getByRole('button', { name: 'High Priority', exact: true }),
  'a picker in a row': part(page).getByRole('button', { name: 'High Priority in a row' }),
  'a tick': part(page).getByRole('checkbox', { name: 'Shown to work' }),
  'a switch': part(page).getByRole('switch', { name: 'Pause the work' }),
  'segments': part(page).getByRole('radiogroup', { name: 'Height of a row' }).getByRole('radio', { name: 'Roomy' }),
  'a slider': part(page).getByRole('slider', { name: 'How much' }),
  'a field': part(page).getByRole('textbox', { name: 'Title' }),
  'an empty field': part(page).getByRole('textbox', { name: 'Say it your way' }),
  'a long field': part(page).getByRole('textbox', { name: 'What it is about' }),
  'choices': part(page).getByRole('radiogroup', { name: 'How tall?' }).getByRole('radio', { name: 'Roomy' }),
  'an answer': part(page).getByRole('button', { name: /^Keep them for a day/ }),
})

test('Tab reaches everything that is off, and each says why', async ({ page }) => {
  await openGallery(page)
  await part(page).getByRole('button', { name: 'Create issue' }).focus()
  for (const [what, one] of Object.entries(all(page))) {
    // Between them is one that isn't off.
    if (what === 'a tick') {
      await expect(part(page).getByRole('button', { name: 'What is behind it' })).toBeFocused()
      await expect(tip(page)).toHaveCount(0)
      await keys(page, 'Tab')
    }
    await expect(one, what).toBeFocused()
    await expect(tip(page), what).toHaveText(words)
    // VoiceOver says of each that it can't be used, or that it can only be read.
    expect(
      await one.evaluate((it) =>
        ['aria-disabled', 'aria-readonly', 'readonly'].some((said) =>
          [it, it.closest('[role=radiogroup]')].some((at) => at?.hasAttribute(said) && at.getAttribute(said) !== 'false'),
        ),
      ),
      what,
    ).toBe(true)
    await keys(page, 'Escape')
    await expect(tip(page), what).toHaveCount(0)
    // VoiceOver hears it too, whether that shows or not.
    await expect(one, what).toHaveAccessibleDescription(
      what === 'an empty field' ? /It is kept in this window.*Not while|Not while.*It is kept in this window/ : words,
    )
    await keys(page, 'Tab')
  }
})

/** One control from each widget family that shares `useOff()`. */
const families = (page: Page) =>
  Object.entries(all(page)).filter(([what]) =>
    ['a button', 'what opens a menu', 'a picker', 'a tick', 'segments', 'a slider', 'a field'].includes(what),
  )

test('the pointer shows why, and takes it away again', async ({ page }) => {
  await openGallery(page)
  for (const [what, one] of families(page)) {
    const around = what === 'a slider' ? 'div[@data-off]' : 'label'
    const shown = ['a tick', 'a switch', 'choices', 'a slider'].includes(what) ? one.locator(`xpath=ancestor::${around}`) : one
    await shown.scrollIntoViewIfNeeded()
    await shown.hover()
    await expect(tip(page), what).toHaveText(words)
    // A press gives it the focus. That is no reason to stay, unless one can write there.
    if (!what.includes('field')) {
      await page.mouse.down()
      await page.mouse.up()
      await expect(tip(page), what).toHaveText(words)
    }
    await page.mouse.move(2, 2)
    await expect(tip(page), what).toHaveCount(0)
  }
})

test('the pointer can go onto the words that say why, and they stay as long as it is there', async ({ page }) => {
  await page.clock.install()
  await openGallery(page)
  for (const [what, one] of families(page)) {
    // A tick's own box is hidden: what is seen of it is what is off.
    const seen = one.locator('xpath=ancestor-or-self::*[@data-off][1]')
    await seen.scrollIntoViewIfNeeded()
    const from = await seen.boundingBox()
    if (!from) throw new Error(`${what} isn’t there`)
    await page.mouse.move(from.x + Math.min(from.width / 2, 30), from.y + from.height / 2)
    await expect(tip(page), what).toHaveText(words)
    const { x = 0, y = 0, width = 0, height = 0 } = (await tip(page).boundingBox()) ?? {}
    // Slowly and straight, as a hand does it: there is a gap on the way.
    await page.mouse.move(Math.min(Math.max(from.x + 10, x + 5), x + width - 5), y + height / 2, { steps: 25 })
    await page.clock.runFor(300)
    await expect(tip(page), what).toBeVisible()
    await page.mouse.move(2, 2)
    await expect(tip(page), what).toHaveCount(0)
  }
})

test('words that the keyboard shows stay until the focus goes, also after the pointer was on them', async ({ page }) => {
  await page.clock.install()
  await openGallery(page)
  const icon = all(page)['an icon']
  if (!icon) throw new Error('No icon')
  await all(page)['a button of words']?.focus()
  await keys(page, 'Tab')
  await expect(icon).toBeFocused()
  await expect(tip(page)).toHaveText(words)
  await tip(page).hover()
  await page.mouse.move(2, 2)
  await page.clock.runFor(300)
  await expect(tip(page)).toHaveText(words)
  await expect(icon).toBeFocused()
  await keys(page, 'Shift+Tab')
  await expect(icon).not.toBeFocused()
  await keys(page, 'Escape')
  await expect(tip(page)).toHaveCount(0)
})

test('nothing that is off does anything', async ({ page }) => {
  await openGallery(page)
  /** All that a press could change. */
  const state = () =>
    part(page).evaluate((box) => ({
      open: document.querySelectorAll('.pop').length,
      said: document.querySelector('[role=status]')?.textContent,
      picked: [...box.querySelectorAll('.picker-words')].map((one) => one.textContent),
      ticked: [...box.querySelectorAll('input')].map((one) => (['text', 'range'].includes(one.type) ? one.value : one.checked)),
      written: box.querySelector('textarea')?.value,
      chosen: [...box.querySelectorAll('.segment')].map((one) => one.getAttribute('aria-checked')),
    }))
  const before = await state()
  expect(before).toMatchObject({ open: 0, said: '', picked: ['High', 'High'], chosen: ['true', 'false'] })
  expect(before.ticked).toHaveLength(7)
  for (const [what, one] of families(page)) {
    await one.click({ force: true })
    expect(await state(), `${what}, a press`).toEqual(before)
    await one.focus()
    // After each key, because the next one may undo it.
    for (const key of ['Enter', 'Space', 'ArrowDown', 'Enter', 'ArrowRight', 'Space', 'ArrowUp', 'ArrowLeft', 'u']) {
      await keys(page, key)
      expect(await state(), `${what}, ${key}`).toEqual(before)
    }
  }
})

test('no key in a field that is off leaves the screen or sends what is in it', async ({ page }) => {
  // So that there is a page to go back to.
  await page.goto('about:blank')
  await openGallery(page)
  const fields = Object.entries(all(page)).filter(([what]) => what.includes('field'))
  expect(fields).toHaveLength(3)
  for (const [what, field] of fields) {
    await field.focus()
    await keys(page, 'Backspace', 'Shift+Backspace', 'Enter', 'Backspace')
    // It answers, so the page is still there.
    await expect(field, what).toBeFocused()
    await expect(field, what).toHaveAttribute('readonly')
  }
  expect(await page.evaluate(() => document.querySelector('[role=status]')?.textContent)).toBe('')
  // Nothing is held back that isn't off.
  await page.evaluate(() => window.dispatchEvent(new Event('gallery-answers')))
  const way = all(page)['an empty field'] ?? page.locator('nothing')
  await way.focus()
  await page.keyboard.type('abc')
  await keys(page, 'Backspace')
  await expect(way).toHaveValue('ab')
  await keys(page, 'Enter')
  await expect(page.getByRole('status')).toHaveText('It was sent')
  await all(page)['a long field']?.fill('one')
  await keys(page, 'Enter')
  await expect(all(page)['a long field'] ?? way).toHaveValue('one\n')
})

test('what goes off while it is open closes, and says why', async ({ page }) => {
  await page.clock.install()
  await openGallery(page)
  // After it has closed by itself, the keys rest for a moment.
  const pause = () => page.clock.fastForward(500)
  const change = () => page.evaluate(() => window.dispatchEvent(new Event('gallery-answers')))
  for (const what of ['what opens a menu', 'what opens a popup', 'what opens a day', 'a picker', 'a picker in a row']) {
    const one = all(page)[what] ?? page.locator('nothing')
    await change()
    await one.focus()
    await keys(page, 'Enter')
    await expect(page.locator('.pop'), what).toBeVisible()
    await change()
    await expect(page.locator('.pop'), what).toHaveCount(0)
    await expect(one, what).toBeFocused()
    await expect(tip(page), what).toHaveText(words)
    // It doesn't open by itself when it is on again.
    await change()
    await expect(tip(page), what).toHaveCount(0)
    await expect(page.locator('.pop'), what).toHaveCount(0)
    await change()
    await pause()
  }
  // The line of a menu that opens another one. The menu itself stays, and so does the focus.
  await change()
  await part(page).getByRole('button', { name: 'What is behind it' }).focus()
  await keys(page, 'Enter', 'ArrowDown', 'ArrowDown', 'ArrowRight')
  await expect(page.getByRole('menuitem', { name: 'agent-a' })).toBeFocused()
  await change()
  await expect(page.getByRole('menuitem', { name: 'agent-a' })).toHaveCount(0)
  await expect(page.getByRole('menuitem', { name: 'Give it to' })).toContainText(words)
  await pause()
  await keys(page, 'ArrowDown')
  await expect(page.locator('.pop').getByRole('menuitem').and(page.locator(':focus'))).toHaveCount(1)
  await keys(page, 'Escape')
  await expect(page.locator('.pop')).toHaveCount(0)
  await expect(part(page).getByRole('button', { name: 'What is behind it' })).toBeFocused()
})

test('if the line of a menu goes off right after the menu beside it was closed, the keys go on in the first one', async ({ page }) => {
  await openStill(page)
  const change = () => page.evaluate(() => window.dispatchEvent(new Event('gallery-answers')))
  await change()
  await part(page).getByRole('button', { name: 'What is behind it' }).focus()
  await keys(page, 'Enter', 'ArrowDown', 'ArrowDown', 'ArrowRight')
  await page.clock.runFor(100)
  await expect(page.getByRole('menuitem', { name: 'agent-a' })).toBeFocused()
  // Closed by a key, the line has the focus at once. VoiceOver closes it with a button that nobody
  // sees. Then it only comes back with the next picture, and none comes while the clock stands still.
  await page.locator('.pop').last().getByRole('button', { name: 'Dismiss' }).last().dispatchEvent('click')
  await expect(page.locator('.pop')).toHaveCount(1)
  expect(await page.evaluate(() => document.activeElement?.tagName)).toBe('BODY')
  await change()
  await expect(page.getByRole('menuitem', { name: 'Give it to' })).toContainText(words)
  await page.clock.runFor(100)
  await expect.poll(() => page.evaluate(() => document.activeElement?.closest('[role=menu]')?.getAttribute('aria-label'))).toBe('More')
})

test('a small window that hangs in another one is off for the reason of that one too', async ({ page }) => {
  await openGallery(page)
  const change = () => page.evaluate(() => window.dispatchEvent(new Event('gallery-answers')))
  await change()
  await part(page).getByRole('button', { name: 'Give a reason' }).focus()
  await keys(page, 'Enter')
  // While the second one is open, only that one is there for VoiceOver.
  const popup = (label: string) => page.locator(`.popup[aria-label="${label}"]`)
  await popup('A reason').getByRole('textbox', { name: 'Why' }).fill('It was lost')
  await popup('A reason').getByRole('button', { name: 'Say more' }).focus()
  await keys(page, 'Enter')
  const more = popup('More of it').getByRole('textbox', { name: 'What else' })
  await more.focus()
  await page.keyboard.type('Nobody said w')
  await change()
  await expect(more).toHaveAttribute('readonly')
  await expect(more).toBeFocused()
  await expect(tip(page)).toHaveText(words)
  await page.keyboard.type('hy')
  await expect(more).toHaveValue('Nobody said w')
  await keys(page, 'Tab')
  const add = popup('More of it').getByRole('button', { name: 'Add it' })
  await expect(add).toBeFocused()
  await expect(add).toHaveAccessibleDescription(words)
  await expect(tip(page)).toHaveText(words)
  await keys(page, 'Enter')
  await expect(page.getByRole('status').filter({ hasText: 'It was pressed' })).toHaveCount(0)
  // The first one is still there, with what was written.
  await expect(popup('A reason').locator('input')).toHaveValue('It was lost')
  await change()
  await expect(more).not.toHaveAttribute('readonly')
  await more.focus()
  await keys(page, 'End')
  await page.keyboard.type('hy')
  await expect(more).toHaveValue('Nobody said why')
  // A reason of its own is nearer.
  await more.fill('Nothing')
  await expect(add).toHaveAccessibleDescription('There is nothing more to say')
  await change()
  await expect(popup('A reason').locator('input')).toHaveAttribute('readonly')
  await expect(add).toHaveAccessibleDescription('There is nothing more to say')
})

test('it keeps the focus while it is off, and works again afterwards', async ({ page }) => {
  await openGallery(page)
  const change = () => page.evaluate(() => window.dispatchEvent(new Event('gallery-answers')))
  for (const [what, one] of families(page)) {
    await one.focus()
    await change()
    await expect(one, what).toBeFocused()
    await expect(one, what).not.toHaveAccessibleDescription(/Not while/)
    await expect(tip(page), what).toHaveCount(0)
    await change()
    await expect(one, what).toBeFocused()
    await expect(one, what).toHaveAccessibleDescription(/Not while/)
    // Whoever is just using it is told at once.
    await expect(tip(page), what).toHaveText(words)
  }
  await change()
  await part(page).getByRole('button', { name: 'Give it to…' }).focus()
  await keys(page, 'Enter')
  await expect(page.getByRole('menuitem', { name: 'agent-a' })).toBeFocused()
  await keys(page, 'Enter')
  await expect(page.getByRole('status')).toHaveText('It was pressed')
})

test('a line of a menu that is off says why, and doesn\'t open anything', async ({ page }) => {
  await openGallery(page)
  await part(page).getByRole('button', { name: 'What is behind it' }).focus()
  await keys(page, 'Enter')
  const give = page.getByRole('menuitem', { name: 'Give it to' })
  await expect(give).toContainText(words)
  await expect(give).toHaveAttribute('aria-disabled', 'true')
  await expect(page.getByRole('menuitem', { name: 'Put it in the trash' })).toContainText(words)
  await give.hover()
  // What isn't off opens as usual. If the other one were slower, it would be here by then.
  await page.getByRole('menuitem', { name: 'Move it to' }).hover()
  await expect(page.getByRole('menuitem', { name: 'Move it to' })).toContainText('Its project stays behind')
  await expect(page.getByRole('menuitem', { name: 'Website' })).toBeVisible()
  await expect(page.getByRole('menuitem', { name: 'agent-a' })).toHaveCount(0)
})

test('words that have to be read stay in ink, and a button fades', async ({ page }) => {
  await openGallery(page)
  const faded = (one: Locator) =>
    one.evaluate((element) => {
      let all = 1
      for (let box: Element | null = element; box; box = box.parentElement) all *= Number(getComputedStyle(box).opacity)
      return all
    })
  for (const [what, one] of Object.entries(all(page))) {
    if (/button|icon|opens|answer/.test(what)) expect(await faded(one), what).toBeCloseTo(0.42)
    else expect(await faded(one), what).toBe(1)
  }
  // Paler, but the same look: not the gray of one that only waits for a field.
  const ground = (one: Locator) => one.evaluate((element) => getComputedStyle(element).backgroundColor)
  expect(await ground(part(page).getByRole('button', { name: 'Create issue' }))).toBe(
    await ground(page.getByRole('region', { name: 'Buttons' }).getByRole('button', { name: 'Create issue' }).first()),
  )
  await expect(part(page).locator('.picker-words').first()).toHaveCSS('color', await part(page).evaluate((one) => getComputedStyle(one).color))
  // Without a reason it is only a button that waits for a field, and looks as before.
  const waits = page.getByRole('button', { name: 'Can’t now' }).first()
  expect(await faded(waits)).toBe(1)
  await expect(waits).toBeDisabled()
})
