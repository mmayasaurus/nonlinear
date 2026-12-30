import { expect, test, type Page } from '@playwright/test'
import { asked, expectAboveKeyboard, expectInSight, expectMadeForAPhone, expectUncovered, keyboards, looks, open, press, tap } from './phone.ts'

// The settings of this phone.

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name })
const flip = (page: Page, name: string | RegExp) => page.getByRole('switch', { name })
const last = async (page: Page) => JSON.parse((await asked(page)).at(-1)?.replace(/^prefs /, '') ?? 'null') as unknown

for (const { name, ...look } of looks) {
  test(`${name}: it can be read, pressed and reached`, async ({ page }) => {
    test.slow() // axe looks at six pages
    const said = await open(page, 'PhoneSettingsUnasked', look)
    await expectMadeForAPhone(page, look)
    said.push(...(await open(page, 'PhoneSettings', look)))
    for (const [line, close] of [
      [/^Everything else/, 'Done'],
      [/^Looks/, 'Done'],
      [/^What stays on this phone/, 'Close'],
      [/^Disconnect this phone/, 'Close'],
    ] as const) {
      await test.step(String(line), async () => {
        await tap(page, button(page, line))
        if (String(line).includes('stays')) await tap(page, button(page, 'More options'))
        await expectMadeForAPhone(page, look, '.sheet-frame')
        await tap(page, page.locator('.sheet').getByRole('button', { name: close, exact: true }))
        await expect(page.locator('.sheet')).toHaveCount(0)
      })
    }
    expect(said).toEqual([])
  })
}

test('what it tells: four that are on at first, and the others behind one line', async ({ page }) => {
  await open(page, 'PhoneSettings')
  for (const name of ['An agent asks me something', 'An agent is stuck', 'Something needs my check', 'Nonlinear itself has trouble']) {
    await expect(flip(page, name)).toBeChecked()
  }
  await page.getByText('An agent is stuck').click()
  await expect(flip(page, 'An agent is stuck')).not.toBeChecked()
  await expect.poll(() => last(page)).toMatchObject({ tell: { stuck: false, asked: true } })
  await expect(button(page, /^Everything else/)).toContainText('5, all off')
  await tap(page, button(page, /^Everything else/))
  await page.getByText('A pull request is merged').click()
  await tap(page, button(page, 'Done'))
  await expect(button(page, /^Everything else/)).toContainText('5, 1 on')
})

test('“Notices at night” is quiet, or never quiet', async ({ page }) => {
  await open(page, 'PhoneSettings')
  await expect(page.getByRole('heading', { name: 'Notices at night' })).toBeVisible()
  await expect(page.getByText('Quiet hours')).toHaveCount(0)
  await expect(flip(page, /^Quiet from 10:00 PM to 7:00 AM/)).toBeChecked()
  await page.getByText('Quiet from 10:00 PM to 7:00 AM').click()
  await expect(page.getByText('Never quiet.')).toBeVisible()
  await expect.poll(() => last(page)).toEqual({ isQuiet: false })
})

test('the iPhone is asked by a press, and nowhere else', async ({ page }) => {
  await open(page, 'PhoneSettingsUnasked')
  expect(await asked(page)).toEqual([])
  await tap(page, button(page, 'Yes, let my iPhone ask'))
  await expect.poll(() => asked(page)).toEqual(['askIPhone'])
})

test('it looks like the Mac, or has looks of its own', async ({ page }) => {
  await open(page, 'PhoneSettings')
  await tap(page, button(page, /^Looks/))
  await expect(page.getByRole('option', { name: 'Like on my Mac' })).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByRole('option', { name: 'Dark' })).toHaveCount(0)
  await tap(page, page.getByRole('option', { name: 'Its own' }))
  await tap(page, page.getByRole('option', { name: 'Dark' }))
  await expect.poll(() => last(page)).toMatchObject({ look: { mode: 'dark' } })
  await tap(page, page.getByRole('option', { name: 'Like on my Mac' }))
  await expect.poll(() => last(page)).toEqual({ look: null })
})

test('each length of time takes any number, and “Never” says what can go wrong', async ({ page }) => {
  await open(page, 'PhoneSettings')
  await tap(page, button(page, /^What stays on this phone/))
  await expect(page.getByText('If the app’s data on the phone is cleared, what wasn’t sent yet is gone.')).toBeVisible()
  await tap(page, button(page, 'More options'))
  const days = page.getByRole('listbox', { name: 'When this phone hears nothing from your Mac' })
  await expect(days.getByRole('option', { name: '30 days' })).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByText('A lost phone keeps your texts for ever.')).toHaveCount(0)
  await tap(page, days.getByRole('option', { name: 'Never' }))
  await expect(page.getByText('A lost phone keeps your texts for ever.')).toBeVisible()
  await expect.poll(() => last(page)).toEqual({ clearsAfter: null })
  await page.getByRole('textbox', { name: 'Another number of days' }).fill('45')
  await tap(page, button(page, 'Take 45 days'))
  await expect(days.getByRole('option', { name: '45 days' })).toHaveAttribute('aria-selected', 'true')
  await page.getByRole('textbox', { name: 'Another number of days' }).fill('46')
  await press(page, button(page, 'Take 46 days'))
  await expect(page.getByRole('textbox', { name: 'Another number of days' })).toBeFocused()
  const seconds = page.getByRole('listbox', { name: 'How long an answer waits' })
  await tap(page, seconds.getByRole('option', { name: 'Not at all' }))
  await expect(page.getByText('Then it can’t be taken back.')).toBeVisible()
  await expect.poll(() => last(page)).toEqual({ answerWaits: null })
})

test('taking it off is done on the Mac, and it says what a lost phone keeps', async ({ page }) => {
  await open(page, 'PhoneSettings')
  await tap(page, button(page, 'Disconnect this phone'))
  const sheet = page.getByRole('dialog', { name: 'Disconnect this phone' })
  await expect(sheet).toContainText('To take Nonlinear off this phone, cancel it on your Mac: Preferences, Phones.')
  await expect(sheet).toContainText('So erase it with Apple’s Find My.')
  await tap(page, button(page, 'Close'))
  await expect(sheet).toHaveCount(0)
})

test('the keyboard covers neither a number of one’s own nor its button', async ({ page }) => {
  for (const size of ['usual', 'least'] as const) {
    await open(page, 'PhoneSettings', { size }, { keyboard: '1' })
    await tap(page, button(page, /^What stays on this phone/))
    await tap(page, button(page, 'More options'))
    for (const [unit, number] of [['days', '45'], ['seconds', '20']] as const) {
      const field = page.getByRole('textbox', { name: `Another number of ${unit}` })
      await expectAboveKeyboard(page, field, size)
      await field.fill(number)
      await expectUncovered(button(page, `Take ${number} ${unit}`), size)
    }
    await expectInSight(page, { size }, keyboards[size])
  }
})
