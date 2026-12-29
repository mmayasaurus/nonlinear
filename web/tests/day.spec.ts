import { expect, test, type Locator, type Page } from '@playwright/test'
import { enter, expectNoBarriers, openGallery } from './gallery.ts'

// A day to pick. In the gallery it is Saturday, December 26, 2026, whatever the clock says.

const part = (page: Page) => page.getByRole('region', { name: 'A day to pick' })
const open = async (page: Page, name: string) => {
  await enter(page, name)
  await expect(page.getByRole('dialog')).toBeVisible()
}
const line = (page: Page) => page.getByRole('textbox', { name: 'Type a day' })
const choices = (page: Page) => page.getByRole('menuitemradio')
const month = (page: Page) => page.locator('.month-name')
const day = (page: Page, name: string) => page.getByRole('dialog').getByRole('button', { name, exact: true })
/** The day with a ring, and what is said about it below. */
const looked = (page: Page) => page.locator('.month-day[data-looked]')
const foot = (page: Page) => page.locator('.day-foot')
const keys = async (page: Page, ...pressed: string[]) => {
  for (const key of pressed) await page.keyboard.press(key)
}

test('it opens with the writing in the line, and nothing is looked at yet', async ({ page }) => {
  const said = await openGallery(page)
  await open(page, 'No date')
  await expect(line(page)).toBeFocused()
  await expect(choices(page)).toHaveText([
    'TodaySat, December 26',
    'TomorrowSun, December 27',
    'End of the weekFri, January 1',
    'In a weekSat, January 2',
    'No date',
  ])
  await expect(page.getByRole('menuitemradio', { checked: true })).toHaveText('No date')
  await expect(month(page)).toHaveText('December 2026')
  await expect(looked(page)).toHaveCount(0)
  await expect(foot(page)).toHaveCount(0)
  await keys(page, 'Enter')
  await expect(page.getByRole('dialog')).toBeVisible()
  // Esc takes nothing, and the choice that is ticked keeps its tick.
  await keys(page, 'Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(part(page).getByRole('button', { name: 'No date' })).toBeFocused()
  expect(said).toEqual([])
})

test('a quick choice is picked with a press or with the arrow keys', async ({ page }) => {
  await openGallery(page)
  await open(page, 'No date')
  await page.getByRole('menuitemradio', { name: 'End of the week' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(part(page).getByRole('button', { name: '2027-01-01' })).toBeFocused()
  await open(page, '2027-01-01')
  await expect(page.getByRole('menuitemradio', { checked: true })).toContainText('End of the week')
  await expect(month(page)).toHaveText('January 2027')
  await keys(page, 'ArrowDown', 'ArrowDown', 'Enter')
  await expect(part(page).getByRole('button', { name: '2026-12-27' })).toBeFocused()
  await open(page, '2026-12-27')
  await keys(page, 'n', 'Enter')
  await expect(part(page).getByRole('button', { name: 'No date' })).toBeFocused()
})

test('what is typed is understood at once, and the month goes there', async ({ page }) => {
  await openGallery(page)
  await open(page, '2026-12-28')
  await page.keyboard.type('in 2 weeks')
  await expect(choices(page)).toHaveText(['In 2 weeksSat, January 9'])
  await expect(month(page)).toHaveText('January 2027')
  await expect(looked(page)).toHaveText('9')
  await expect(foot(page)).toHaveText('Saturday, January 9, in 14 daysEnter')
  // The one that is chosen can still be seen, among the days of the other month.
  await expect(day(page, 'Monday, December 28, 2026, chosen')).toHaveAttribute('data-far')
  await keys(page, 'Enter')
  await expect(part(page).getByRole('button', { name: '2027-01-09' })).toBeFocused()
})

test('the beginning of a quick choice finds it', async ({ page }) => {
  await openGallery(page)
  await open(page, '2026-12-28')
  await page.keyboard.type('to')
  await expect(choices(page)).toHaveText(['TodaySat, December 26', 'TomorrowSun, December 27'])
  await expect(looked(page)).toHaveCount(0)
  await page.keyboard.type('m')
  await expect(choices(page)).toHaveText(['TomorrowSun, December 27'])
  await expect(looked(page)).toHaveText('27')
  await expect(foot(page)).toHaveText('Sunday, December 27, tomorrowEnter')
  // Without a text all of them are back, and Backspace stays in the line.
  await keys(page, 'Backspace', 'Backspace', 'Backspace', 'Backspace')
  await expect(choices(page)).toHaveCount(5)
  await expect(looked(page)).toHaveCount(0)
  await expect(month(page)).toHaveText('December 2026')
})

test('what is no day says so, and Enter takes nothing', async ({ page }) => {
  await openGallery(page)
  await open(page, '2026-12-28')
  await page.keyboard.type('fri')
  await expect(looked(page)).toHaveText('1')
  // On the way to "Friday". Below still stands "Fri".
  await page.keyboard.type('d')
  await keys(page, 'Enter')
  const odd = page.getByRole('status').filter({ hasText: 'That isn’t a day.' })
  await expect(odd).toHaveText('That isn’t a day.Try “Friday”, “Jan 3” or “in 2 weeks”.')
  await expect(choices(page)).toHaveCount(0)
  await expect(looked(page)).toHaveCount(0)
  await expect(foot(page)).toHaveCount(0)
  await expect(month(page)).toHaveText('December 2026')
  await keys(page, 'Enter')
  await expect(line(page)).toBeFocused()
  await page.keyboard.type('ay')
  await expect(odd).toHaveCount(0)
  await keys(page, 'Enter')
  await expect(part(page).getByRole('button', { name: '2027-01-01' })).toBeFocused()
})

test('Enter takes what the foot says, also after the arrow keys went through the text', async ({ page }) => {
  await openGallery(page)
  await open(page, 'No date')
  await page.keyboard.type('jan 3')
  await expect(foot(page)).toHaveText('Sunday, January 3, in 8 daysEnter')
  await keys(page, 'ArrowLeft', 'ArrowRight', 'ArrowLeft')
  await page.keyboard.type('1')
  await expect(line(page)).toHaveValue('jan 13')
  await keys(page, 'ArrowLeft', 'Enter')
  await expect(part(page).getByRole('button', { name: '2027-01-13' })).toBeFocused()
})

test('what is typed stays as it is when the line gets the keys back', async ({ page }) => {
  await openGallery(page)
  await open(page, 'No date')
  await page.keyboard.type('jan 3')
  await line(page).evaluate((one: HTMLInputElement) => {
    one.blur()
    one.focus()
  })
  await page.keyboard.type('0')
  await expect(line(page)).toHaveValue('jan 30')
  // A press puts the caret where it is, and selects nothing.
  const { x = 0, y = 0, height = 0 } = (await line(page).boundingBox()) ?? {}
  await page.mouse.click(x + 1, y + height / 2)
  await page.keyboard.type('sat ')
  await expect(line(page)).toHaveValue('sat jan 30')
})

test('what is wrong with a text is said at its line, and again with each Enter', async ({ page }) => {
  await openGallery(page)
  await open(page, 'No date')
  await expect(line(page)).not.toHaveAttribute('aria-invalid')
  await page.keyboard.type('soonish')
  await keys(page, 'Enter')
  await expect(line(page)).toHaveAttribute('aria-invalid', 'true')
  await expect(line(page)).toHaveAccessibleDescription('That isn’t a day. Try “Friday”, “Jan 3” or “in 2 weeks”.')
  // VoiceOver only reads out what is new in the page.
  const words = await page.locator('.day-odd').elementHandle()
  await keys(page, 'Enter')
  await expect.poll(() => words.evaluate((one) => one.isConnected)).toBe(false)
  await expect(page.locator('.day-odd')).toBeVisible()
  await line(page).fill('jan 3')
  await expect(line(page)).not.toHaveAttribute('aria-invalid')
  await expect(line(page)).toHaveAccessibleDescription('')
})

test('a value that is no day is none', async ({ page }) => {
  const said = await openGallery(page)
  await open(page, '2026-02-30')
  await expect(month(page)).toHaveText('December 2026')
  await expect(page.locator('.month-day[data-chosen]')).toHaveCount(0)
  await expect(page.getByRole('menuitemradio', { checked: true })).toHaveText('No date')
  expect(said).toEqual([])
})

test('for something that comes back, only a day after today can be picked, typed or pressed', async ({ page }) => {
  await openGallery(page)
  await open(page, 'It comes back')
  await expect(choices(page)).toHaveText(['TomorrowSun, December 27', 'End of the weekFri, January 1', 'In a weekSat, January 2', 'Until somebody writes'])
  await expect(day(page, 'Saturday, December 26, 2026, today')).toBeDisabled()
  for (const words of ['today', 'Dec 26', 'yesterday']) {
    await line(page).fill(words)
    await keys(page, 'Enter')
    await expect(page.locator('.day-odd')).toContainText('That isn’t after today.')
    await expect(page.getByRole('dialog')).toBeVisible()
  }
  await line(page).fill('tuesday')
  await keys(page, 'Enter')
  await expect(part(page).getByRole('button', { name: '2026-12-29' })).toBeFocused()
  await open(page, '2026-12-29')
  await keys(page, 'u', 'Enter')
  await expect(part(page).getByRole('button', { name: 'It comes back' })).toBeFocused()
})

test('nobody is told that it is no day while they are still writing', async ({ page }) => {
  await page.clock.install()
  await openGallery(page)
  await open(page, '2026-12-28')
  await page.clock.pauseAt(Date.now() + 60_000)
  const odd = page.getByText('That isn’t a day.')
  await page.keyboard.type('j')
  for (const letter of 'an ') {
    await page.clock.runFor(600)
    await expect(odd).toHaveCount(0)
    await page.keyboard.type(letter)
  }
  await page.clock.runFor(600)
  await expect(odd).toHaveCount(0)
  await page.clock.runFor(200)
  await expect(odd).toBeVisible()
})

test('the arrow keys go from the choices into the month, and from month to month', async ({ page }) => {
  await openGallery(page)
  await open(page, '2026-12-28')
  await keys(page, 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown')
  await expect(choices(page).last()).toHaveAttribute('data-focused')
  await keys(page, 'ArrowDown')
  await expect(day(page, 'Monday, December 28, 2026, chosen')).toBeFocused()
  await expect(foot(page)).toHaveText('Monday, December 28, in 2 daysEnter')
  await keys(page, 'ArrowRight', 'ArrowRight', 'ArrowRight')
  await expect(day(page, 'Thursday, December 31, 2026')).toBeFocused()
  await expect(looked(page)).toHaveText('31')
  await expect(foot(page)).toHaveText('Thursday, December 31, in 5 daysEnter')
  await keys(page, 'ArrowRight')
  await expect(month(page)).toHaveText('January 2027')
  await expect(day(page, 'Friday, January 1, 2027')).toBeFocused()
  await keys(page, 'ArrowDown', 'End')
  await expect(looked(page)).toHaveText('31')
  await keys(page, 'PageDown')
  await expect(day(page, 'Sunday, February 28, 2027')).toBeFocused()
  await keys(page, 'Home', 'Shift+PageDown')
  await expect(day(page, 'Tuesday, February 1, 2028')).toBeFocused()
  await keys(page, 'Shift+PageUp', 'PageUp', 'ArrowLeft', 'Space')
  await expect(part(page).getByRole('button', { name: '2026-12-31' })).toBeFocused()
})

test('from a day that is typed the arrow keys go on', async ({ page }) => {
  await openGallery(page)
  await open(page, 'No date')
  await page.keyboard.type('in 2 weeks')
  await keys(page, 'ArrowDown')
  await expect(day(page, 'Saturday, January 9, 2027')).toBeFocused()
  await keys(page, 'ArrowRight')
  await expect(looked(page)).toHaveText('10')
  await expect(foot(page)).toHaveText('Sunday, January 10, in 15 daysEnter')
  await keys(page, 'Enter')
  await expect(part(page).getByRole('button', { name: '2027-01-10' })).toBeFocused()
})

test('Tab goes from the line to the months and the days, and round', async ({ page }) => {
  await openGallery(page)
  await open(page, 'No date')
  await keys(page, 'Tab')
  await expect(page.getByRole('button', { name: 'The month before' })).toBeFocused()
  await keys(page, 'Tab', 'Enter')
  await expect(page.getByRole('button', { name: 'The month after' })).toBeFocused()
  await expect(month(page)).toHaveText('January 2027')
  await expect(looked(page)).toHaveCount(0)
  await keys(page, 'Tab')
  await expect(day(page, 'Tuesday, January 26, 2027')).toBeFocused()
  await keys(page, 'Tab')
  await expect(line(page)).toBeFocused()
})

test('a day can be pressed, also one of another month', async ({ page }) => {
  await openGallery(page)
  await open(page, 'No date')
  await day(page, 'Tuesday, December 29, 2026').click()
  await expect(part(page).getByRole('button', { name: '2026-12-29' })).toBeFocused()
  await open(page, '2026-12-29')
  await day(page, 'Wednesday, January 6, 2027').click()
  await expect(part(page).getByRole('button', { name: '2027-01-06' })).toBeFocused()
  // The one that is chosen already is as good as any.
  await open(page, '2027-01-06')
  await day(page, 'Wednesday, January 6, 2027, chosen').click()
  await expect(part(page).getByRole('button', { name: '2027-01-06' })).toBeFocused()
})

test('there are always six weeks, and nothing jumps', async ({ page }) => {
  await openGallery(page)
  await open(page, 'No date')
  const box = () => page.locator('.pop').boundingBox()
  const before = await box()
  const after = page.getByRole('button', { name: 'The month after' })
  // A February of four weeks is among them: that of 2026.
  await page.getByRole('button', { name: 'The month before' }).click({ clickCount: 11 })
  await expect(month(page)).toHaveText('January 2026')
  for (let i = 0; i < 12; i++) {
    await after.click()
    await expect(page.locator('.month-days tbody tr')).toHaveCount(6)
    await expect(page.locator('.month-day')).toHaveCount(42)
    expect(await box()).toEqual(before)
  }
  await expect(month(page)).toHaveText('January 2027')
})

test('everything in it can be hit with 24 by 24 pixels', async ({ page }) => {
  await openGallery(page)
  for (const [name, many] of [['2026-12-28', 5 + 2 + 42], ['2026-12-01 to 2027-01-08', 3 + 2 + 42 + 2]] as const) {
    await open(page, name)
    const sizes = await page.getByRole('dialog').locator('.month-turn, .month-day, .day-choice, .day-field input').evaluateAll((all) =>
      all.map((one) => one.getBoundingClientRect()).map(({ width, height }) => Math.min(width, height)),
    )
    expect(sizes, name).toHaveLength(many)
    expect(Math.min(...sizes), name).toBeGreaterThanOrEqual(24)
    await keys(page, 'Escape')
  }
})

test('days that are over are paler than those to come', async ({ page }) => {
  await openGallery(page)
  await open(page, 'No date')
  const color = (name: string) => day(page, name).evaluate((one) => getComputedStyle(one).color)
  const [over, last] = [await color('Tuesday, December 1, 2026'), await color('Friday, December 25, 2026')]
  const [now, next] = [await color('Saturday, December 26, 2026, today'), await color('Sunday, December 27, 2026')]
  expect(last).toBe(over)
  expect(next).toBe(now)
  expect(over).not.toBe(now)
})

test('today has its dot and its word, and nothing else has', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-15T12:00:00'))
  await openGallery(page)
  await open(page, 'No date')
  const today = page.locator('.month-day[data-now]')
  await expect(today).toHaveCount(1)
  await expect(today).toHaveAccessibleName('Saturday, December 26, 2026, today')
  await expect(page.locator('.month-days').getByRole('button', { name: /today/i })).toHaveCount(1)
  await expect(page.locator('.month-days [aria-current=date]')).toHaveCount(1)
})

test('at midnight today goes on by itself', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-31T23:59:30') })
  await openGallery(page)
  await open(page, 'By the clock')
  const today = page.locator('.month-day[data-now]')
  await expect(today).toHaveText('31')
  await expect(choices(page).first()).toHaveText('TodayThu, December 31')
  await page.clock.runFor(45_000)
  await expect(choices(page).first()).toHaveText('TodayFri, January 1')
  await expect(today).toHaveAccessibleName('Friday, January 1, 2027, today')
  await page.keyboard.type('tomorrow')
  await expect(foot(page)).toHaveText('Saturday, January 2, tomorrowEnter')
})

test('VoiceOver hears each day in words', async ({ page }) => {
  await openGallery(page)
  await open(page, '2026-12-28')
  await expect(page.getByRole('dialog', { name: 'Due' })).toBeVisible()
  await expect(page.getByRole('grid')).toHaveAccessibleName('Due, December 2026')
  const chosen = page.getByRole('gridcell', { selected: true })
  await expect(chosen).toHaveCount(1)
  await expect(chosen).toHaveText('28')
  await expect(day(page, 'Monday, December 28, 2026, chosen')).toBeVisible()
  await expect(day(page, 'Friday, January 1, 2027')).toBeEnabled()
  await expect(page.getByRole('menu', { name: 'Quick choices' })).toBeVisible()
})

for (const zone of ['Pacific/Kiritimati', 'Pacific/Pago_Pago', 'America/Sao_Paulo']) {
  test.describe(`in ${zone}`, () => {
    test.use({ timezoneId: zone })
    test('what goes out is the day that was pressed or typed', async ({ page }) => {
      await openGallery(page)
      await open(page, 'No date')
      await day(page, 'Thursday, December 31, 2026').click()
      await open(page, '2026-12-31')
      await expect(page.locator('.month-day[data-chosen]')).toHaveText('31')
      await keys(page, 'Tab', 'Tab', 'Tab', 'ArrowRight', 'Enter')
      await open(page, '2027-01-01')
      await page.keyboard.type('mar 14')
      await keys(page, 'Enter')
      await expect(part(page).getByRole('button', { name: '2027-03-14' })).toBeFocused()
    })
  })
}

for (const [locale, region, first, read, dotted] of [
  ['en-US', undefined, 'Su', 'March 4'],
  ['en-GB', undefined, 'Mo', 'April 3'],
  // The words stay English, and the year stays 2026, whatever language the Mac has.
  ['de-DE', undefined, 'Mo', 'April 3'],
  ['th-TH', undefined, 'Su', 'April 3'],
  // The app says which region it is.
  ['en-US', 'en-AT', 'Mo', 'April 3', 'December 24, 2027'],
  // The system has no English for these two, and would take the American order.
  ['en-US', 'en-TR', 'Mo', 'April 3'],
  ['en-US', 'en-VN', 'Mo', 'April 3'],
  ['en-US', 'en-PR', 'Su', 'March 4'],
] as const) {
  test.describe(`${locale}, ${region ?? 'and no more is known'}`, () => {
    test.use({ locale })
    test('the week and the days in numbers go by the region', async ({ page }) => {
      await openGallery(page, region && { region })
      await open(page, 'No date')
      await expect(page.locator('.month-days th').first()).toHaveText(first)
      await expect(month(page)).toHaveText('December 2026')
      await expect(page.locator('.month-days td').first()).toHaveText(first === 'Su' ? '29' : '30')
      await page.keyboard.type('3/4')
      await expect(foot(page)).toContainText(`, ${read}, in`)
      if (dotted === undefined) return
      await line(page).fill('24.12.')
      await expect(foot(page)).toContainText(`, ${dotted}, in`)
    })
  })
}

test('in the smallest window it moves up as far as it has to', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 640 })
  await openGallery(page)
  await part(page).getByRole('button', { name: 'No date' }).evaluate((one) => {
    one.scrollIntoView({ block: 'end' })
  })
  await open(page, 'No date')
  const { y = 0, height = 0 } = (await page.locator('.pop').boundingBox()) ?? {}
  expect(y).toBeGreaterThanOrEqual(0)
  expect(y + height).toBeLessThanOrEqual(640)
  // All of it is there: nothing has to be scrolled.
  expect(await page.locator('.popup').evaluate((one) => one.scrollHeight - one.clientHeight)).toBe(0)
  await expectNoBarriers(page, '.pop')
})

test('one day opens on the left of its button, and a beginning and an end on the right', async ({ page }) => {
  await openGallery(page)
  const box = async (one: Locator) => (await one.boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 }
  const at = async (button: string) => {
    await open(page, button)
    const [here, there] = [await box(page.locator('.pop')), await box(part(page).getByRole('button', { name: button }))]
    await keys(page, 'Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    return here.x + here.width <= there.x ? 'left' : there.x + there.width <= here.x ? 'right' : 'over it'
  }
  expect(await at('By the clock')).toBe('left')
  expect(await at('From, to')).toBe('right')
  // There is no room on the left.
  expect(await at('2026-12-28')).toBe('right')
})

test('near the edge it moves up when it grows, and the page has nothing to complain about', async ({ page }) => {
  const said = await openGallery(page)
  const button = part(page).getByRole('button', { name: '2026-12-28' })
  // There is room for it as it opens, but not for the line that comes at its foot.
  await button.evaluate((one) => {
    window.scrollBy(0, one.getBoundingClientRect().top - (window.innerHeight - 470))
  })
  await open(page, '2026-12-28')
  await keys(page, 'Tab', 'Tab', 'Tab')
  await expect(foot(page)).toBeVisible()
  const { y = 0, height = 0 } = (await page.locator('.pop').boundingBox()) ?? {}
  expect(y + height).toBeLessThanOrEqual(page.viewportSize()?.height ?? 0)
  expect(await page.locator('.popup').evaluate((one) => one.scrollHeight - one.clientHeight)).toBe(0)
  await page.getByRole('textbox', { name: 'Type a day' }).fill('soonish')
  await expect(page.locator('.day-odd')).toBeVisible()
  expect(said).toEqual([])
})

/** Presses as a hand does: the button stays down for a while. */
async function press(page: Page, on: Locator) {
  const { x = 0, y = 0, width = 0, height = 0 } = (await on.boundingBox()) ?? {}
  await page.mouse.move(x + width / 2, y + height / 2)
  await page.mouse.down()
  // Long enough for everything that a press may set off, such as a window that moves.
  await page.evaluate(async () => {
    for (let i = 0; i < 5; i++) await new Promise(requestAnimationFrame)
  })
  await page.mouse.up()
}

/** Brings the button so far down that the window just has room for what is in it as it opens,
    or for a few pixels less. */
async function openNearTheEdge(page: Page, name: string, less = 0) {
  await open(page, name)
  const { height = 0 } = (await page.locator('.pop').boundingBox()) ?? {}
  await keys(page, 'Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await part(page)
    .getByRole('button', { name, exact: true })
    .evaluate((one, room) => {
      document.body.style.paddingBottom = '100vh'
      window.scrollBy(0, one.getBoundingClientRect().top - (window.innerHeight - room))
    }, height + 14 - less)
  await open(page, name)
}

// The window says at its foot which day the arrow keys are at. These presses take the keys
// out of the month, so that line goes, and near the edge the window would move under them. A
// press on a day leaves the keys in the month.
const pressed: Record<string, (page: Page) => Promise<void>> = {
  'an arrow': async (page) => {
    await press(page, page.getByRole('button', { name: 'The month after' }))
    await expect(month(page)).toHaveText('January 2027')
  },
  'a choice': async (page) => {
    await press(page, choices(page).nth(1))
    await expect(part(page).getByRole('button', { name: '2026-12-27' })).toBeFocused()
  },
}
for (const [what, takes] of Object.entries(pressed)) {
  test(`near the edge a press takes what it began on: ${what}`, async ({ page }) => {
    await openGallery(page)
    await openNearTheEdge(page, 'No date')
    await day(page, 'Tuesday, December 29, 2026').focus()
    await expect(foot(page)).toBeVisible()
    await takes(page)
  })
}

/** Presses that never say that they are over, or that say it in another way. */
const cutOff: Record<string, (page: Page) => Promise<void>> = {
  'what is typed was dragged': async (page) => {
    const { x = 0, y = 0, height = 0 } = (await line(page).boundingBox()) ?? {}
    await page.evaluate(() => {
      window.addEventListener('dragend', () => {
        document.body.setAttribute('data-dragged', '')
      })
    })
    await line(page).selectText()
    await page.mouse.move(x + 15, y + height / 2)
    await page.mouse.down()
    // A text is only dragged after a moment. Before that the pointer selects.
    await page.waitForTimeout(300)
    await page.mouse.move(x + 60, y + 90, { steps: 8 })
    await page.mouse.up()
    await expect(page.locator('body')).toHaveAttribute('data-dragged')
  },
  'the press was taken away from the page': async (page) => {
    await month(page).hover()
    await page.mouse.down()
    await page.evaluate(() => {
      window.dispatchEvent(new PointerEvent('pointercancel'))
    })
  },
  'the menu of the browser was opened': async (page) => {
    await month(page).hover()
    await page.mouse.down({ button: 'right' })
  },
}
for (const [what, press] of Object.entries(cutOff)) {
  test(`the window has all the height that it needs after ${what}`, async ({ page }) => {
    await openGallery(page)
    await open(page, 'No date')
    await page.keyboard.type('in 2 weeks')
    await expect(choices(page)).toHaveCount(1)
    await press(page)
    await line(page).fill('')
    await expect(choices(page)).toHaveCount(5)
    expect(await page.locator('.popup').evaluate((one) => one.scrollHeight - one.clientHeight)).toBe(0)
  })
}

// From, to.

const from = (page: Page) => page.getByRole('dialog').getByRole('textbox', { name: 'From' })
const to = (page: Page) => page.getByRole('dialog').getByRole('textbox', { name: 'To' })
const band = (page: Page) => page.locator('.month-day[data-band]')
const picked = (page: Page, name: string) => part(page).getByRole('button', { name, exact: true })

test('without an end the end is being chosen, and the band follows the arrow keys', async ({ page }) => {
  const said = await openGallery(page)
  await open(page, 'From 2026-12-01')
  await expect(page.getByRole('dialog', { name: 'From, to' })).toBeVisible()
  await expect(from(page)).toHaveValue('December 1')
  await expect(to(page)).toHaveValue('')
  await expect(to(page)).toHaveAttribute('placeholder', 'Type a day')
  await expect(to(page)).toBeFocused()
  await expect(choices(page)).toHaveText(['End of the monthThu, December 31', 'In 3 monthsFri, March 26', 'No end yet'])
  await expect(page.getByRole('menuitemradio', { checked: true })).toHaveText('No end yet')
  await expect(day(page, 'Tuesday, December 1, 2026, the beginning')).toHaveAttribute('data-chosen')
  await expect(band(page)).toHaveCount(0)
  await keys(page, 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown')
  await expect(day(page, 'Saturday, December 26, 2026, today')).toBeFocused()
  await keys(page, 'ArrowDown', 'ArrowLeft', 'ArrowLeft')
  await expect(looked(page)).toHaveText('31')
  await expect(band(page)).toHaveCount(31)
  await expect(foot(page)).toHaveText('December 1 to December 31, 31 daysEnter')
  await keys(page, 'Enter')
  await expect(picked(page, '2026-12-01 to 2026-12-31')).toBeFocused()
  expect(said).toEqual([])
})

test('days before the beginning can’t be pressed, typed or picked', async ({ page }) => {
  await openGallery(page)
  await open(page, 'From 2026-12-01')
  const before = day(page, 'Monday, November 30, 2026')
  await expect(before).toBeDisabled()
  await before.click({ force: true })
  await expect(page.getByRole('dialog')).toBeVisible()
  // The month before is all before it.
  await expect(page.getByRole('button', { name: 'The month before' })).toBeDisabled()
  await day(page, 'Wednesday, December 2, 2026').focus()
  await keys(page, 'ArrowLeft', 'ArrowLeft', 'ArrowUp')
  await expect(day(page, 'Tuesday, December 1, 2026, the beginning')).toBeFocused()
  await expect(foot(page)).toHaveText('December 1 to December 1, 1 dayEnter')
  await to(page).fill('nov 30 2026')
  await keys(page, 'Enter')
  await expect(page.getByRole('status').filter({ hasText: 'before' })).toHaveText(
    'That’s before it begins.It begins on December 1.',
  )
  await expect(page.getByRole('dialog')).toBeVisible()
  // Without its year it is the first one after that.
  await to(page).fill('nov 30')
  await expect(foot(page)).toHaveText('December 1 to November 30, 2027, 365 daysEnter')
})

test('with its end it shows both, and nothing is typed yet', async ({ page }) => {
  await openGallery(page)
  await open(page, '2026-12-01 to 2027-01-08')
  await expect(to(page)).toBeFocused()
  await expect(to(page)).toHaveValue('January 8')
  await expect(choices(page)).toHaveCount(3)
  await expect(page.getByRole('menuitemradio', { checked: true })).toHaveCount(0)
  // Both can be seen in the month of the beginning.
  await expect(month(page)).toHaveText('December 2026')
  await expect(page.locator('.month-day[data-chosen]')).toHaveText(['1', '8'])
  await expect(page.getByRole('gridcell', { selected: true })).toHaveText(['1', '8'])
  await expect(day(page, 'Friday, January 8, 2027, the end')).toBeEnabled()
  await expect(band(page)).toHaveCount(39)
  await expect(foot(page)).toHaveText('December 1 to January 8, 39 days')
  // What is written takes the place of what stood there.
  await page.keyboard.type('jan 20')
  await expect(to(page)).toHaveValue('jan 20')
  await expect(choices(page)).toHaveText(['Jan 20Wed, January 20'])
  await expect(month(page)).toHaveText('January 2027')
  await expect(foot(page)).toHaveText('December 1 to January 20, 51 daysEnter')
  await keys(page, 'Enter')
  await expect(picked(page, '2026-12-01 to 2027-01-20')).toBeFocused()
  // Now they can't both be seen, so it is the month of the end.
  await open(page, '2026-12-01 to 2027-01-20')
  await expect(month(page)).toHaveText('January 2027')
  await expect(page.locator('.month-day[data-chosen]')).toHaveText('20')
})

test('after the beginning comes the end', async ({ page }) => {
  await openGallery(page)
  await open(page, 'From, to')
  await expect(from(page)).toBeFocused()
  await expect(choices(page)).toHaveText(['TodaySat, December 26', 'In a weekSat, January 2', 'No start yet'])
  // It may have begun already.
  await page.keyboard.type('dec 14')
  await expect(foot(page)).toHaveText('From: Monday, December 14, 12 days agoEnter')
  await keys(page, 'Enter')
  await expect(to(page)).toBeFocused()
  await expect(from(page)).toHaveValue('December 14')
  await expect(page.getByRole('dialog')).toBeVisible()
  await day(page, 'Wednesday, December 30, 2026').click()
  await expect(picked(page, '2026-12-14 to 2026-12-30')).toBeFocused()
})

test('a beginning after the end takes the end away, and asks for a new one', async ({ page }) => {
  await openGallery(page)
  await open(page, '2026-12-01 to 2027-01-08')
  await from(page).click()
  await expect(choices(page).last()).toHaveText('No start yet')
  // The band goes from the day that is looked at to the end.
  await page.keyboard.type('dec 30')
  await expect(foot(page)).toHaveText('December 30 to January 8, 10 daysEnter')
  await from(page).fill('feb 1')
  await expect(foot(page)).toHaveText('From: Monday, February 1, in 37 daysThe end on January 8 goes away.Enter')
  await day(page, 'Tuesday, February 2, 2027').click()
  await expect(to(page)).toBeFocused()
  await expect(to(page)).toHaveValue('')
  await expect(from(page)).toHaveValue('February 2')
  // What would be before the beginning isn't offered.
  await expect(choices(page)).toHaveText(['In 3 monthsFri, March 26', 'No end yet'])
  await page.keyboard.type('feb 1')
  await expect(foot(page)).toHaveText('February 2 to February 1, 2028, 365 daysEnter')
  await keys(page, 'Escape')
  await expect(picked(page, 'From 2027-02-02')).toBeFocused()
})

test('near the edge a press on “From” is no press on what is below it', async ({ page }) => {
  await openGallery(page)
  // One line is there while something is typed, and three come back with the press.
  await openNearTheEdge(page, '2026-12-01 to 2027-01-08', 60)
  await page.keyboard.type('jan 20')
  await expect(choices(page)).toHaveCount(1)
  await press(page, from(page))
  await expect(from(page)).toBeFocused()
  await expect(choices(page).last()).toHaveText('No start yet')
  await expect(from(page)).toHaveValue('December 1')
  // Then it has its height again, and nothing has to be scrolled.
  await expect
    .poll(() => page.locator('.popup').evaluate((one) => one.scrollHeight - one.clientHeight))
    .toBe(0)
})

test('from one end to the other the month stays where it is', async ({ page }) => {
  await openGallery(page)
  await open(page, '2026-12-01 to 2027-01-08')
  const top = async () => (await page.locator('.month-days').boundingBox())?.y
  const before = await top()
  await from(page).dblclick()
  await expect(choices(page)).toHaveText(['TodaySat, December 26', 'In a weekSat, January 2', 'No start yet'])
  expect(await top()).toBe(before)
  await expect(from(page)).toHaveValue('December 1')
})

test('what was typed for one end is taken on the way to the other', async ({ page }) => {
  await openGallery(page)
  await open(page, 'From, to')
  await page.keyboard.type('jan 5')
  await keys(page, 'Tab')
  await expect(to(page)).toBeFocused()
  await expect(from(page)).toHaveValue('January 5')
  await page.keyboard.type('jan 20')
  await expect(foot(page)).toHaveText('January 5 to January 20, 16 daysEnter')
  await keys(page, 'Enter')
  await expect(picked(page, '2027-01-05 to 2027-01-20')).toBeFocused()

  // Where there is a day already, the new one counts. A press is a way to go there too, and
  // it goes both ways.
  await open(page, '2026-12-01 to 2027-01-08')
  await from(page).click()
  await page.keyboard.type('dec 14')
  await to(page).click()
  await expect(from(page)).toHaveValue('December 14')
  await page.keyboard.type('dec 30')
  await keys(page, 'Shift+Tab')
  await expect(from(page)).toBeFocused()
  await expect(to(page)).toHaveValue('December 30')
  // The whole name of a choice is taken too.
  await page.keyboard.type('no start yet')
  await keys(page, 'Tab', 'Escape')
  await expect(picked(page, 'Until 2026-12-30')).toBeFocused()
})

// "Next Friday" begins like "No start yet", and "Nov 3" like "No end yet".
for (const [which, typed, taken] of [
  ['From', 'n', undefined],
  ['From', 'no', undefined],
  ['From', 'i', undefined],
  ['From', 'in', undefined],
  ['From', 't', undefined],
  ['To', 'n', undefined],
  ['To', 'e', undefined],
  ['To', 'i', undefined],
  ['To', 'in', undefined],
  ['To', 'in 3', undefined],
  // These begin like a choice too, but they are days.
  ['To', 'in 3 d', '2026-12-01 to 2026-12-29'],
  ['To', 'in 3 mo', '2026-12-01 to 2027-03-26'],
  ['From', 'IN A WEEK ', '2027-01-02 to 2027-01-08'],
  // And this one is the whole name.
  ['From', 'NO start yet ', 'Until 2027-01-08'],
] as const) {
  test(`“${typed}” in “${which}” and then the other field: ${taken ?? 'nothing is taken'}`, async ({ page }) => {
    await openGallery(page)
    await open(page, '2026-12-01 to 2027-01-08')
    const [field, other] = which === 'From' ? [from(page), to(page)] : [to(page), from(page)]
    await field.click()
    await page.keyboard.type(typed)
    await other.click()
    await expect(other).toBeFocused()
    if (!taken) await expect(field).toHaveValue(which === 'From' ? 'December 1' : 'January 8')
    await keys(page, 'Escape')
    await expect(picked(page, taken ?? '2026-12-01 to 2027-01-08')).toBeFocused()
  })
}

test('a beginning that is typed after the end takes the end away, and the foot says so before', async ({ page }) => {
  await openGallery(page)
  await open(page, '2026-12-01 to 2027-01-08')
  await from(page).click()
  await page.keyboard.type('feb 1')
  await expect(foot(page)).toHaveText('From: Monday, February 1, in 37 daysThe end on January 8 goes away.Enter')
  await keys(page, 'Tab')
  await expect(to(page)).toBeFocused()
  await expect(to(page)).toHaveValue('')
  await expect(foot(page)).toHaveCount(0)
  await keys(page, 'Escape')
  await expect(picked(page, 'From 2027-02-01')).toBeFocused()
})

test('what is no day stays in its field, and is never dropped without a word', async ({ page }) => {
  await openGallery(page)
  await open(page, '2026-12-01 to 2027-01-08')
  await from(page).click()
  await page.keyboard.type('soonish')
  await keys(page, 'Tab')
  await expect(to(page)).toBeFocused()
  await expect(from(page)).toHaveValue('soonish')
  await expect(from(page)).toHaveAttribute('aria-invalid', 'true')
  await expect(from(page)).toHaveAccessibleDescription('That isn’t a day.')
  await expect(to(page)).not.toHaveAttribute('aria-invalid')
  await expectNoBarriers(page, '.pop')
  // The end is taken, but the window doesn't close over the other one.
  await page.keyboard.type('jan 20')
  await keys(page, 'Enter')
  await expect(from(page)).toBeFocused()
  await expect(to(page)).toHaveValue('January 20')
  await expect(from(page)).toHaveValue('soonish')
  await expect(page.locator('.day-odd')).toHaveText('That isn’t a day.Try “Friday”, “Jan 3” or “in 2 weeks”.')
  // It can be put right where it stands.
  await from(page).fill('dec 14')
  await keys(page, 'Enter')
  await expect(from(page)).toHaveValue('December 14')
  await keys(page, 'Escape')
  await expect(picked(page, '2026-12-14 to 2027-01-20')).toBeFocused()
})

test('a field that is only emptied shows its day again', async ({ page }) => {
  await openGallery(page)
  await open(page, '2026-12-01 to 2027-01-08')
  await from(page).fill('')
  await keys(page, 'Tab')
  await expect(to(page)).toBeFocused()
  await expect(from(page)).toHaveValue('December 1')
  await expect(foot(page)).toHaveText('December 1 to January 8, 39 days')
})

test('an end that comes before the beginning stays in its field too', async ({ page }) => {
  await openGallery(page)
  await open(page, 'From 2026-12-01')
  await page.keyboard.type('nov 30 2026')
  await keys(page, 'Shift+Tab')
  await expect(to(page)).toHaveValue('nov 30 2026')
  await expect(to(page)).toHaveAccessibleDescription('That’s before it begins.')
  // An earlier beginning makes a day of it.
  await page.keyboard.type('nov 20 2026')
  await keys(page, 'Tab')
  await expect(foot(page)).toHaveText('November 20 to November 30, 11 daysEnter')
  await keys(page, 'Enter')
  await expect(picked(page, '2026-11-20 to 2026-11-30')).toBeFocused()
})

/** Presses twice as somebody does out of habit, and says in milliseconds how fast. */
async function pressTwice(page: Page, on: Locator): Promise<number> {
  const { x = 0, y = 0, width = 0, height = 0 } = (await on.boundingBox()) ?? {}
  await page.evaluate(() => {
    const began: number[] = []
    Object.assign(window, { began })
    window.addEventListener('pointerdown', () => began.push(performance.now()), true)
    // A press that is held back never gets as far as the line above.
    window.addEventListener('nonlinear-press-held', () => began.push(performance.now()))
  })
  for (let i = 0; i < 2; i++) await page.mouse.click(x + width / 2, y + height / 2)
  const [first = 0, second = Infinity] = await page.evaluate(() => (window as unknown as { began: number[] }).began)
  return second - first
}

for (const [what, open_, press, then] of [
  ['a choice', 'From, to', (page: Page) => choices(page).first(), 'From 2026-12-26'],
  ['no beginning', '2026-12-01 to 2027-01-08', (page: Page) => choices(page).last(), 'Until 2027-01-08'],
  ['a day', 'From, to', (page: Page) => day(page, 'Wednesday, December 30, 2026'), 'From 2026-12-30'],
  // The button stays as wide as it is, so the second press is on the same day.
  ['a day, with an end', '2026-12-01 to 2027-01-08', (page: Page) => day(page, 'Monday, December 14, 2026'), '2026-12-14 to 2027-01-08'],
  ['a day of the next month', 'From, to', (page: Page) => day(page, 'Tuesday, January 5, 2027'), 'From 2027-01-05'],
] as const) {
  test(`a double press takes a beginning, and no end that nobody chose: ${what}`, async ({ page }) => {
    // On a busy computer two presses can be too far apart to be a double one.
    await expect(async () => {
      await openGallery(page)
      await open(page, open_)
      await from(page).focus()
      await expect(choices(page).last()).toHaveText('No start yet')
      expect(await pressTwice(page, press(page))).toBeLessThan(300)
    }).toPass()
    await expect(page.getByRole('dialog')).toBeVisible()
    await expect(to(page)).toBeFocused()
    await keys(page, 'Escape')
    await expect(picked(page, then).last()).toBeFocused()
  })
}

test('the second press of a double one can begin before the page is done with the first', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-26T12:00:00') })
  await openGallery(page)
  await open(page, 'From, to')
  await choices(page).first().hover()
  // From here on no timer of the page ends by itself.
  await page.clock.pauseAt(new Date('2026-12-26T13:00:00'))
  await page.mouse.down()
  await page.mouse.up()
  await page.mouse.down()
  await page.clock.runFor(50)
  await page.mouse.up()
  await page.clock.runFor(1000)
  await expect(to(page)).toBeFocused()
  await expect(from(page)).toHaveValue('December 26')
  await expect(to(page)).toHaveValue('')
})

/** Keeps the page really busy for so many milliseconds as soon as the button says another day. */
async function busyWithTheNext(page: Page, range: string, howLong: number) {
  await page.getByRole('button', { name: range }).evaluate((button, howLong) => {
    const seen = new MutationObserver(() => {
      seen.disconnect()
      const until = performance.now() + howLong
      while (performance.now() < until);
    })
    seen.observe(button, { childList: true, characterData: true, subtree: true })
  }, howLong)
}

for (const [what, press, then] of [
  ['no beginning', (page: Page) => choices(page).last(), 'Until 2027-01-08'],
  ['a day', (page: Page) => day(page, 'Tuesday, December 15, 2026'), '2026-12-15 to 2027-01-08'],
] as const) {
  test(`a double press takes no end either if the page is busy for long: ${what}`, async ({ page }) => {
    await openGallery(page)
    await busyWithTheNext(page, '2026-12-01 to 2027-01-08', 800)
    await open(page, '2026-12-01 to 2027-01-08')
    await from(page).focus()
    await expect(choices(page).last()).toHaveText('No start yet')
    await press(page).click({ clickCount: 2 })
    await expect(page.getByRole('dialog')).toBeVisible()
    await expect(to(page)).toBeFocused()
    await keys(page, 'Escape')
    await expect(picked(page, then)).toBeFocused()
  })
}

test('one press after another takes the end, also on the same day', async ({ page }) => {
  await openGallery(page)
  // Longer than a second press counts as part of the first.
  await busyWithTheNext(page, '2026-12-01 to 2027-01-08', 800)
  await open(page, '2026-12-01 to 2027-01-08')
  await from(page).focus()
  const { x = 0, y = 0 } = (await day(page, 'Tuesday, December 15, 2026').boundingBox()) ?? {}
  await page.mouse.click(x + 5, y + 5)
  await expect(from(page)).toHaveValue('December 15')
  await page.mouse.click(x + 5, y + 5)
  await expect(picked(page, '2026-12-15 to 2026-12-15')).toBeFocused()
})

test('a double press in what is typed takes a word, also after a beginning was pressed', async ({ page }) => {
  await openGallery(page)
  await busyWithTheNext(page, '2026-12-01 to 2027-01-08', 800)
  await open(page, '2026-12-01 to 2027-01-08')
  await from(page).focus()
  await day(page, 'Tuesday, December 15, 2026').click()
  await expect(to(page)).toBeFocused()
  await page.keyboard.type('december 20')
  await to(page).click({ clickCount: 2, position: { x: 20, y: 10 } })
  await page.keyboard.type('dec')
  await expect(to(page)).toHaveValue('dec 20')
})

test('a press without a pointer, as VoiceOver makes it, is never the second one of a mouse', async ({ page }) => {
  await openGallery(page)
  await open(page, 'From, to')
  await day(page, 'Wednesday, December 30, 2026').click()
  await expect(to(page)).toBeFocused()
  await page.getByRole('menuitemradio', { name: 'In 3 months' }).evaluate((one: HTMLElement) => {
    one.click()
  })
  await expect(picked(page, '2026-12-30 to 2027-03-26')).toBeFocused()
})

test('the keys go on after a press that was let go outside of the window', async ({ page }) => {
  await openGallery(page)
  await open(page, 'From, to')
  await page.keyboard.type('jan 5')
  await to(page).hover()
  await page.mouse.down()
  await expect(from(page)).toHaveValue('January 5')
  await page.mouse.move(5, 5)
  await page.mouse.up()
  await page.keyboard.type('jan 20')
  await keys(page, 'Enter')
  await expect(picked(page, '2027-01-05 to 2027-01-20')).toBeFocused()
})

test('after a press somebody can go on at once with the keys, and soon with the next press', async ({ page }) => {
  await openGallery(page)
  await open(page, 'From, to')
  await day(page, 'Wednesday, December 30, 2026').click()
  await page.keyboard.type('jan 5')
  await keys(page, 'Enter')
  await expect(picked(page, '2026-12-30 to 2027-01-05')).toBeFocused()
  await open(page, '2026-12-30 to 2027-01-05')
  await from(page).click()
  await day(page, 'Tuesday, December 29, 2026').click()
  await expect(from(page)).toHaveValue('December 29')
  // The first tries can still count as the second half of a double press.
  await expect(async () => {
    await day(page, 'Thursday, December 31, 2026').click()
    await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 200 })
  }).toPass()
  await expect(picked(page, '2026-12-29 to 2026-12-31')).toBeFocused()
})

test('Enter pressed again and again takes a beginning, and nothing more', async ({ page }) => {
  await openGallery(page)
  await open(page, 'From, to')
  await page.keyboard.type('jan 5')
  await keys(page, 'Enter', 'Enter', 'Enter')
  await page.keyboard.down('Enter')
  await page.keyboard.down('Enter')
  await page.keyboard.up('Enter')
  await expect(to(page)).toBeFocused()
  await expect(to(page)).toHaveValue('')
  await expect(from(page)).toHaveValue('January 5')
  await keys(page, 'Escape')
  await expect(picked(page, 'From 2027-01-05')).toBeFocused()
})

test('the month and its foot say which end they are for', async ({ page }) => {
  await openGallery(page)
  await open(page, 'From, to')
  await expect(page.getByRole('grid')).toHaveAccessibleName('From, December 2026')
  await day(page, 'Saturday, December 26, 2026, today').focus()
  await keys(page, 'ArrowRight')
  await expect(foot(page)).toHaveText('From: Sunday, December 27, tomorrowEnter')
  // The Tab key comes by the other field on its way to the month.
  await from(page).focus()
  await keys(page, 'Tab', 'Tab', 'Tab', 'Tab')
  await expect(page.getByRole('grid')).toHaveAccessibleName('To, December 2026')
  await keys(page, 'ArrowRight')
  await expect(foot(page)).toHaveText('To: Sunday, December 27, tomorrowEnter')
  // It is read out, but for the key.
  await expect(page.getByRole('status').filter({ hasText: 'To:' })).toMatchAriaSnapshot(`
    - status:
      - paragraph: "To: Sunday, December 27, tomorrow"
  `)
})

test('one day can be the beginning and the end', async ({ page }) => {
  await openGallery(page)
  await open(page, 'From 2026-12-01')
  await day(page, 'Tuesday, December 1, 2026, the beginning').click()
  await expect(picked(page, '2026-12-01 to 2026-12-01')).toBeFocused()
  await open(page, '2026-12-01 to 2026-12-01')
  await expect(page.locator('.month-day[data-chosen]')).toHaveText('1')
  await expect(foot(page)).toHaveText('December 1 to December 1, 1 day')
  await day(page, 'Tuesday, December 1, 2026, the beginning and the end').click()
  await expect(picked(page, '2026-12-01 to 2026-12-01')).toBeFocused()
})

test('the fields stand at the edges, whichever is chosen', async ({ page }) => {
  await openGallery(page)
  await open(page, '2026-12-01 to 2027-01-08')
  const edges = async () => {
    const [pop, one, other] = [
      await page.locator('.pop').boundingBox(), await from(page).boundingBox(), await to(page).boundingBox(),
    ]
    if (!pop || !one || !other) return []
    return [one.x - pop.x, pop.x + pop.width - (other.x + other.width), one.width - other.width]
  }
  expect(await edges()).toEqual([11, 11, 0])
  await from(page).focus()
  await expect(choices(page).last()).toHaveText('No start yet')
  expect(await edges()).toEqual([11, 11, 0])
})

test('the month that was turned to is that of one end only', async ({ page }) => {
  await openGallery(page)
  await open(page, '2026-12-01 to 2027-01-08')
  await from(page).focus()
  await page.getByRole('button', { name: 'The month after' }).click()
  await page.getByRole('button', { name: 'The month after' }).click()
  await expect(month(page)).toHaveText('February 2027')
  await to(page).focus()
  await expect(month(page)).toHaveText('December 2026')
})
