import { expect, test, type Page } from '@playwright/test'
import { expectNoBarriers, inLooks } from './gallery.ts'
import { expectFocusKept, expectKeysInIt, expectSent, openYours, others, server, serverIsAway, ZONE } from './yours.ts'

test.use({ timezoneId: ZONE })

const at = (day: string, hour = 8) => Date.parse(`2026-12-${day}T${String(hour).padStart(2, '0')}:00:00+01:00`)
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const line = (page: Page, name: RegExp) => page.getByRole('menuitem', { name })
const dots = (page: Page, id = 'TST-17') => button(page, `More about ${id}`)
const bar = (page: Page) => page.locator('.snooze-bar')

test('H asks until when, and one line puts it away', async ({ page }) => {
  await openYours(page, 'issue', { of: 'free' })
  await page.keyboard.press('h')
  const menu = page.getByRole('menu', { name: 'Snooze TST-17 until' })
  await expect(menu.getByRole('menuitem')).toHaveText(['Later today5:00 PM', 'TomorrowThu, 8:00 AM', 'MondayDec 21, 8:00 AM', 'Pick a day…', 'No dateUntil the next update'])
  await line(page, /^Monday/).click()
  await expectSent(page, ['snooze', { until: at('21'), end_claim: null }])
  await expect(bar(page)).toContainText('Snoozed until Monday, December 21The issue returns at 8:00 AM or sooner if there’s new activity.')
  await expect(page.locator('[data-fact=snooze]')).toContainText('Until December 21')
  await expect(page.getByText('An agent can claim it')).toBeVisible()
  await expect(page.getByText('Snoozed for you until Monday. Agents can still work on it.')).toBeVisible()
  // Its status is what it was.
  await expect(page.locator('[data-fact=status]')).toContainText('To do')
  await expectFocusKept(page)
})

test('the menu of the issue leads there too, and all of it goes by keyboard', async ({ page }) => {
  await openYours(page, 'issue', { of: 'free' })
  await dots(page).focus()
  await page.keyboard.press('Enter')
  await expect(line(page, /^Snooze/)).toBeVisible()
  await expectKeysInIt(page)
  await page.keyboard.type('sn')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('menu', { name: 'Snooze TST-17 until' })).toBeVisible()
  await expectKeysInIt(page)
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expectSent(page, ['snooze', { until: at('17'), end_claim: null }])
  await expect(dots(page)).toBeFocused()
})

test('any day, and no date', async ({ page }) => {
  await openYours(page, 'issue', { of: 'free' })
  await page.keyboard.press('h')
  await line(page, /^Pick a day/).click()
  const day = page.getByRole('combobox', { name: 'Enter a date' }).or(page.getByRole('textbox', { name: 'Enter a date' })).or(page.getByRole('searchbox', { name: 'Enter a date' }))
  await expect(day).toBeFocused()
  await page.keyboard.type('Dec 28')
  await page.keyboard.press('Enter')
  await expect(bar(page)).toContainText('Snoozed until Monday, December 28')
  await button(page, 'Change…').click()
  await line(page, /^No date/).click()
  await expect(bar(page)).toContainText('Snoozed until the next updateThe issue returns with the next update.')
  await expectSent(page, ['snooze', { until: at('28'), end_claim: null }], ['snooze', { until: null, end_claim: null }])
})

test('a day that is over isn’t taken, and that is said', async ({ page }) => {
  await openYours(page, 'issue', { of: 'free' })
  await page.keyboard.press('h')
  await line(page, /^Pick a day/).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await expectKeysInIt(page)
  await page.keyboard.type('Dec 14, 2026')
  await page.keyboard.press('Enter')
  await expect(page.getByText('That time has passed')).toBeVisible()
  await expect(bar(page)).toHaveCount(0)
  await expectSent(page)
})

test('before the claim of an agent ends, it is asked', async ({ page }) => {
  await openYours(page, 'issue')
  await page.keyboard.press('h')
  await line(page, /^Monday/).click()
  const ask = page.getByRole('dialog', { name: 'Snooze TST-14 until Monday?' })
  await expect(ask).toContainText('agent-a claimed this issue. The claim ends. The agent’s findings stay with the issue. agent-a is told at its next step.')
  await expectNoBarriers(page, '.pop')
  await ask.getByRole('button', { name: 'Cancel' }).click()
  await expect(ask).toHaveCount(0)
  await expectSent(page)
  await expect(dots(page, 'TST-14')).toBeFocused()

  await page.keyboard.press('h')
  await line(page, /^Monday/).click()
  await ask.getByRole('button', { name: 'End claim and snooze' }).click()
  await expectSent(page, ['snooze', { until: at('21'), end_claim: { crew: 'agent-a', since: expect.any(Number) } }])
  await expect(page.getByRole('heading', { name: 'Unclaimed', exact: true })).toBeVisible()
})

test('the question goes if somebody else has the issue by now', async ({ page }) => {
  await openYours(page, 'issue')
  await page.keyboard.press('h')
  await line(page, /^Monday/).click()
  await expect(page.getByRole('dialog', { name: /^Snooze TST-14/ })).toBeVisible()
  await page.evaluate(() => {
    const { madeUp } = window as unknown as { madeUp: { change: (by: (now: { claim: object }) => object) => void } }
    madeUp.change((now) => ({ claim: { ...now.claim, crew: 'agent-b' } }))
  })
  await expect(page.getByRole('dialog', { name: /^Snooze TST-14/ })).toHaveCount(0)
  await expectSent(page)
  await expectFocusKept(page)
})

test('waking it leaves the focus at the menu, and VoiceOver hears it', async ({ page }) => {
  await openYours(page, 'issue', { of: 'free', snoozed: '1' })
  await button(page, 'Unsnooze').focus()
  await page.keyboard.press('Enter')
  await expectSent(page, ['wake'])
  await expect(bar(page)).toHaveCount(0)
  await expect(dots(page)).toBeFocused()
  await expect(page.locator('.snooze-place [role=status]').filter({ hasText: 'Issue unsnoozed' })).toHaveCount(1)
})

test('it wakes by itself while somebody is at the bar: the focus isn’t lost', async ({ page }) => {
  await openYours(page, 'issue', { of: 'free', snoozed: '1' })
  await button(page, 'Change…').focus()
  await others(page, 'snooze', null)
  await expect(bar(page)).toHaveCount(0)
  await expect(dots(page)).toBeFocused()
})

test('until the server has it, a second press sends nothing, and a no is said', async ({ page }) => {
  await openYours(page, 'issue', { of: 'free', snoozed: '1', save: 'saving' })
  await button(page, 'Unsnooze').focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await page.keyboard.press('h')
  await expect(page.getByText('Saving…')).toBeVisible()
  await expectSent(page, ['wake'])
  await server(page, 'refuse')
  await expect(page.locator('.snooze-place')).toContainText('Not saved.')
  await expect(bar(page)).toBeVisible()
})

test('H does nothing while somebody writes, and while the server is away', async ({ page }) => {
  await openYours(page, 'issue', { of: 'free' })
  await page.getByRole('textbox', { name: 'Comment' }).focus()
  await page.keyboard.type('hh')
  await expect(page.getByRole('textbox', { name: 'Comment' })).toHaveValue('hh')
  await expect(page.getByRole('menu')).toHaveCount(0)

  await openYours(page, 'issue', { of: 'free', off: '1' })
  await page.keyboard.press('h')
  await expect(page.getByRole('menu')).toHaveCount(0)
  await dots(page).click()
  await expect(line(page, /^Snooze/)).toHaveAttribute('aria-disabled', 'true')
})

test('the list shows all that is snoozed, and wakes one after the other', async ({ page }) => {
  await openYours(page, 'snoozed')
  await expect(page.getByText('5 of 25 issues')).toBeVisible()
  const rows = page.locator('[data-issue]')
  await expect(rows).toHaveCount(5)
  await expect(rows.filter({ hasText: 'TST-17' })).toContainText('Until Monday, December 21')
  await expect(rows.filter({ hasText: 'TST-13' })).toContainText('Until the next update')
  await expectNoBarriers(page)

  await button(page, 'Unsnooze TST-13').focus()
  await page.keyboard.press('Enter')
  await expectSent(page, ['wake', 'TST-13'])
  await expect(rows).toHaveCount(4)
  await expect(page.getByText('4 of 25 issues')).toBeVisible()
  // The next line has the focus, and no button in it.
  await expect(page.locator('[data-issue=TST-16]')).toBeFocused()
})

test('one that wakes by itself leaves the focus on the next line', async ({ page }) => {
  await openYours(page, 'snoozed')
  await page.locator('[data-issue=TST-16]').focus()
  await others(page, 'wake', 'TST-16')
  await expect(page.locator('[data-issue=TST-17]')).toBeFocused()
})

test('what is snoozed is out of sight until the filter asks for it', async ({ page }) => {
  await openYours(page, 'snoozed')
  await button(page, 'Remove snooze filter').click()
  await expect(page.locator('[data-issue=TST-14]')).toBeVisible()
  await expect(page.locator('[data-issue=TST-17]')).toHaveCount(0)
  await button(page, 'Filter').click()
  await page.getByRole('menuitem', { name: 'Snoozed' }).click()
  await page.getByRole('menuitemradio', { name: 'Include snoozed issues' }).click()
  await expect(page.locator('.pop')).toHaveCount(0)
  await expect(page.locator('[data-issue=TST-17]')).toHaveCount(1)
  await expect(page.locator('.issue-condition')).toContainText('Show all issues, including snoozed')
})

test('H on a line of the list puts that one away', async ({ page }) => {
  await openYours(page, 'snoozed')
  await button(page, 'Show all').click()
  await page.locator('[data-issue=TST-23]').focus()
  await page.keyboard.press('h')
  await line(page, /^Tomorrow/).click()
  await expectSent(page, ['snooze', 'TST-23', { until: at('17'), end_claim: null }])
  await expect(page.locator('[data-issue=TST-23]')).toHaveCount(0)
  await expectFocusKept(page)
})

for (const look of inLooks([{ mode: 'light' }, { mode: 'dark' }, { theme: 'marigold', mode: 'dark' }, { theme: 'sea-glass', mode: 'light', icons: 'stamp' }] as Record<string, string>[])) {
  test(`all of it can be read: ${Object.values(look).join(', ')}`, async ({ page }) => {
    await openYours(page, 'issue', { of: 'free', snoozed: '1', ...look, theme: look['theme'] ?? 'fleece' })
    await expectNoBarriers(page)
    await page.keyboard.press('h')
    await expect(page.getByRole('menu')).toBeVisible()
    await expectNoBarriers(page, '.pop')
  })
}

const LATE = new Date('2026-12-16T16:59:00+01:00')
const over = (page: Page) => page.getByRole('status').filter({ hasText: 'That time has passed' })

test('"Later today" isn’t sent when five o’clock is over by then', async ({ page }) => {
  await openYours(page, 'issue', { of: 'free' }, LATE)
  await page.keyboard.press('h')
  await expect(line(page, /^Later today/)).toBeVisible()
  await page.clock.fastForward('03:00')
  await line(page, /^Later today/).click()
  await expect(over(page)).toContainText('Pick a later time for TST-17.')
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect(bar(page)).toHaveCount(0)
  await expectSent(page)
  await expectFocusKept(page)
})

test('nor after the question about a claim stood open for so long, and the claim stays', async ({ page }) => {
  await openYours(page, 'issue', {}, LATE)
  await page.keyboard.press('h')
  await line(page, /^Later today/).click()
  await expect(button(page, 'End claim and snooze')).toBeVisible()
  await page.clock.fastForward('03:00')
  await button(page, 'End claim and snooze').press('Enter')
  await expect(over(page)).toBeVisible()
  await expect(page.getByRole('region', { name: 'Claimed by agent-a', exact: true })).toBeVisible()
  await expectSent(page)
})

test('nor from a line of the list', async ({ page }) => {
  await openYours(page, 'snoozed', {}, LATE)
  await button(page, 'Show all').click()
  await page.locator('[data-issue=TST-23]').focus()
  await page.keyboard.press('h')
  await expect(line(page, /^Later today/)).toBeVisible()
  await page.clock.fastForward('03:00')
  await line(page, /^Later today/).click()
  await expect(over(page)).toBeVisible()
  await expectSent(page)
  await expect(page.locator('[data-issue=TST-23]')).toBeFocused()
})

test('what somebody finishes meanwhile can’t be put away any more', async ({ page }) => {
  await openYours(page, 'issue', { of: 'free' })
  await page.keyboard.press('h')
  await expect(page.getByRole('menu')).toBeVisible()
  await page.evaluate(() => { (window as unknown as { madeUp: { change: (by: () => object) => void } }).madeUp.change(() => ({ status: 'Done', status_kind: 'done', finished_at: Date.now() })) })
  await expect(page.getByRole('menu')).toHaveCount(0)
  await page.keyboard.press('Enter')
  await expectSent(page)
  await expectFocusKept(page)
})

test('the same in the list', async ({ page }) => {
  await openYours(page, 'snoozed')
  await button(page, 'Show all').click()
  await page.locator('[data-issue=TST-23]').focus()
  await page.keyboard.press('h')
  await expect(page.getByRole('menu')).toBeVisible()
  await others(page, 'finish', 'TST-23')
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expectSent(page)
  await expectFocusKept(page)
})

test('H does nothing to a finished issue of the list, and takes no other key with it', async ({ page }) => {
  await openYours(page, 'snoozed')
  await button(page, 'Show all').click()
  await page.locator('[data-issue=TST-40]').focus()
  await page.keyboard.press('h')
  await page.keyboard.press('s')
  await expect(page.getByRole('menu', { name: 'Status of TST-40' })).toBeVisible()
  await expectSent(page)
})

for (const where of ['the page of an issue', 'a line of the list']) {
  test(`H is the key that writes an H, wherever it is on the keyboard: ${where}`, async ({ page }) => {
    const inList = where !== 'the page of an issue'
    await openYours(page, inList ? 'snoozed' : 'issue', inList ? {} : { of: 'free' })
    if (inList) {
      await button(page, 'Show all').click()
      await page.locator('[data-issue=TST-23]').focus()
    }
    const press = (key: string, code: string) => page.evaluate(([key, code]) => {
      (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key, code, bubbles: true, cancelable: true }))
    }, [key, code] as const)
    // Another letter, in the place where an H is on an American keyboard.
    await press('d', 'KeyH')
    await page.keyboard.press('Shift')
    await expect(page.getByRole('menu')).toHaveCount(0)
    await press('h', 'KeyJ')
    await expect(page.getByRole('menu', { name: /^Snooze TST-\d+ until$/ })).toBeVisible()
  })
}

test('H on a keyboard without Latin letters goes by its place', async ({ page }) => {
  await openYours(page, 'issue', { of: 'free' })
  await page.evaluate(() => { document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'р', code: 'KeyH', bubbles: true, cancelable: true })) })
  await expect(page.getByRole('menu')).toBeVisible()
})

test('H on a card of the board', async ({ page }) => {
  await openYours(page, 'snoozed')
  await button(page, 'Show all').click()
  await page.getByRole('radio', { name: 'Board' }).click()
  await page.locator('[data-issue=TST-23]').focus()
  await page.keyboard.press('h')
  await line(page, /^Tomorrow/).click()
  await expectSent(page, ['snooze', 'TST-23', { until: at('17'), end_claim: null }])
  await expect(page.locator('[data-issue=TST-23]')).toHaveCount(0)
})

test('H does nothing in the list while the server is away, also not once it is back', async ({ page }) => {
  await openYours(page, 'snoozed')
  await button(page, 'Show all').click()
  await page.locator('[data-issue=TST-23]').focus()
  await others(page, 'away', true)
  await page.keyboard.press('h')
  await others(page, 'away', false)
  await expect(button(page, 'Filter')).toBeEnabled()
  await expect(page.getByRole('menu')).toHaveCount(0)
  // It is as if it wasn't pressed: the next key counts.
  await page.keyboard.press('s')
  await expect(page.getByRole('menu', { name: 'Status of TST-23' })).toBeVisible()
})

test('nor to one that is on its way, also not once that is over', async ({ page }) => {
  await openYours(page, 'snoozed')
  await page.locator('[data-issue=TST-17]').focus()
  await others(page, 'going', 'TST-17')
  await page.keyboard.press('h')
  await others(page, 'going')
  // It is as if it wasn't pressed: the next key counts.
  await page.keyboard.press('s')
  await expect(page.getByRole('menu', { name: 'Status of TST-17' })).toBeVisible()
  await expectKeysInIt(page)
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-issue=TST-17]')).toBeFocused()
  // And if it begins while the menu is open, that goes.
  await page.keyboard.press('h')
  await expect(page.getByRole('menu', { name: 'Snooze TST-17 until' })).toBeVisible()
  await others(page, 'going', 'TST-17')
  await expect(page.getByRole('menu')).toHaveCount(0)
})

for (const where of ['the page of an issue', 'a line of the list']) {
  test(`what hangs there goes when the server does, and doesn’t come back by itself: ${where}`, async ({ page }) => {
    const inList = where !== 'the page of an issue'
    await openYours(page, inList ? 'snoozed' : 'issue', inList ? {} : { of: 'free' })
    const away = (is: boolean) => (inList ? others(page, 'away', is) : serverIsAway(page, is))
    if (inList) {
      await button(page, 'Show all').click()
      await page.locator('[data-issue=TST-23]').focus()
    }
    await page.keyboard.press('h')
    await expect(page.getByRole('menu')).toBeVisible()
    await away(true)
    await expect(page.getByRole('menu')).toHaveCount(0)
    await expectFocusKept(page)
    await away(false)
    await page.evaluate(() => new Promise((then) => { requestAnimationFrame(() => { requestAnimationFrame(then) }) }))
    await expect(page.getByRole('menu')).toHaveCount(0)
    await expectSent(page)
  })
}

test('if all of them are snoozed, the page doesn’t say that they are finished', async ({ page }) => {
  await openYours(page, 'snoozed')
  await button(page, 'Show all').click()
  await others(page, 'sleep', 'all')
  await expect(page.getByText('Everything here is snoozed')).toBeVisible()
  await expect(page.getByText('Everything here is finished')).toHaveCount(0)
  await expectNoBarriers(page)
  await button(page, 'Show snoozed issues').click()
  await expect(page.locator('[data-issue=TST-14]')).toBeVisible()
})

test('nor if some are finished and the others are snoozed', async ({ page }) => {
  await openYours(page, 'snoozed')
  await button(page, 'Show all').click()
  await button(page, 'Display').click()
  await button(page, 'Time in status').click()
  await page.getByRole('button', { name: /Finished issues/ }).click()
  await page.getByRole('option', { name: 'None' }).click()
  // The list is closed, and then the window around it.
  await expectKeysInIt(page)
  await page.keyboard.press('Escape')
  await expect(page.locator('.pop')).toHaveCount(0)
  await others(page, 'sleep', 'open')
  await expect(page.getByText('Everything here is finished or snoozed')).toBeVisible()
  await button(page, 'Show snoozed issues').click()
  await expect(page.locator('[data-issue=TST-14]')).toBeVisible()
  await expect(page.locator('[data-issue] .issue-waited')).toHaveCount(0)
})

test('with a filter, what is snoozed and out of sight isn’t counted', async ({ page }) => {
  await openYours(page, 'snoozed')
  await button(page, 'Show all').click()
  await button(page, 'Filter').click()
  await page.getByRole('menuitem', { name: 'Priority' }).click()
  await page.getByRole('menuitemcheckbox').first().click()
  await expectKeysInIt(page, 2)
  await page.keyboard.press('Escape')
  await expectKeysInIt(page)
  await page.keyboard.press('Escape')
  const bar = page.locator('.issue-filters')
  await expect(bar).toContainText(/of \d+/)
  const words = async () => Number(/of (\d+)/.exec(await bar.innerText())?.[1])
  const before = await words()
  await others(page, 'snooze', 'TST-23', null)
  await expect.poll(words).toBe(before - 1)
})

test('VoiceOver hears of a line that it is snoozed, and until when', async ({ page }) => {
  await openYours(page, 'snoozed')
  await expect(page.locator('[data-issue=TST-17]')).toHaveAccessibleName(/snoozed until Monday, December 21/i)
  await expect(page.locator('[data-issue=TST-13]')).toHaveAccessibleName(/snoozed until the next update/i)
})

test('the question goes too if the same agent has the issue anew: that is another claim', async ({ page }) => {
  await openYours(page, 'issue')
  await page.keyboard.press('h')
  await line(page, /^Monday/).click()
  await expect(page.getByRole('dialog', { name: /^Snooze TST-14/ })).toBeVisible()
  await page.evaluate(() => {
    const { madeUp } = window as unknown as { madeUp: { change: (by: (now: { claim: { since: number } }) => object) => void } }
    madeUp.change((now) => ({ claim: { ...now.claim, since: now.claim.since + 60_000 } }))
  })
  await expect(page.getByRole('dialog', { name: /^Snooze TST-14/ })).toHaveCount(0)
  await expectSent(page)
  await expectFocusKept(page)
})

test('and from a line of the list, where the claim that was asked about goes along', async ({ page }) => {
  await openYours(page, 'snoozed')
  await button(page, 'Show all').click()
  await others(page, 'claim', 'TST-14', 'agent-a', 1_000)
  const row = page.locator('[data-issue=TST-14]')
  const ask = page.getByRole('dialog', { name: 'Snooze TST-14 until Monday?' })
  const begin = async () => {
    await row.focus()
    await page.keyboard.press('h')
    await line(page, /^Monday/).click()
    await expect(ask).toBeVisible()
  }
  await begin()
  await others(page, 'claim', 'TST-14', 'agent-a', 2_000)
  await expect(ask).toHaveCount(0)
  await expectSent(page)
  // Keys rest for a moment after something closed by itself.
  await page.clock.runFor(1_000)
  await page.mouse.move(5, 5)
  await begin()
  await ask.getByRole('button', { name: 'End claim and snooze' }).click()
  await expectSent(page, ['snooze', 'TST-14', { until: at('21'), end_claim: { crew: 'agent-a', since: 2_000 } }])
})
