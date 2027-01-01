import { expect, test, type Page } from '@playwright/test'
import { expectNoBarriers, pointAt, press as pressHere } from './gallery.ts'
import { AWAY, button, called, goOn, openScreen, pressAll, said } from './usage-and-files.ts'

// "Usage and stats", with the made-up numbers of the gallery. It is always 2:46 PM on
// December 26 here, or the words for times would be others each day.

/** Opens one screen as big as the window, and gives back what the page complains about. */
async function open(page: Page, show: string, look: Record<string, string> = {}) {
  await page.clock.setFixedTime(new Date(2026, 11, 26, 14, 46))
  const complaints = await openScreen(page, show, look)
  await expect(page.getByRole('heading', { name: 'Usage and stats' })).toBeVisible()
  return complaints
}
const plans = (page: Page) => page.getByRole('region', { name: 'AI plan usage' })
const tokens = (page: Page) => page.getByRole('region', { name: 'Tokens' })

const large = { width: 1440, height: 900 }
const small = { width: 960, height: 640 }

for (const [theme, mode, size] of [['fleece', 'light', large], ['black-sheep', 'dark', small]] as const) {
  test(`${theme}, ${mode}, ${String(size.width)} wide: every state can be read, and fits`, async ({ page }) => {
    test.slow() // axe looks at nine pages
    await page.setViewportSize(size)
    for (const show of ['Usage', 'UsageTrouble', 'UsageMixed', 'UsageEmpty', 'UsageOdd', 'UsageAtPrices', 'UsageAtPricesMonth', 'UsageLong', 'UsageNobody', 'UsageWork', 'UsageWorkNothing']) {
      const complaints = await open(page, show, { theme, mode })
      await expectNoBarriers(page)
      const wide = await page.locator('.usage-body').evaluate((box) => box.scrollWidth - box.clientWidth)
      expect(wide, `${show} is wider than its place`).toBe(0)
      expect(complaints, show).toEqual([])
      if (show === 'UsageAtPrices') await expect(page.locator('.usage-amounts')).toBeInViewport()
    }
  })
}

test('what is left stands at the top, and every bar has its number in words', async ({ page }) => {
  await open(page, 'Usage')
  await expect(page.locator('.usage-now')).toContainText('Codex runs out today around 5 PM. The others have room.')
  const bars = page.locator('.limit')
  await expect(bars).toHaveCount(9)
  for (const bar of await bars.all()) await expect(bar.locator('.limit-used')).toHaveText(/^\d+% used$/)
  // The bar is as long as the number says.
  const share = await bars.first().locator('rect').evaluate((bar) => bar.getBoundingClientRect().width / (bar.closest('svg')?.getBoundingClientRect().width ?? 1))
  expect(share).toBeCloseTo(0.62, 2)
  const above = async (one: string, other: string) => ((await page.getByText(one).first().boundingBox())?.y ?? 0) < ((await page.getByText(other).first().boundingBox())?.y ?? 0)
  expect(await above('Codex runs out', 'Claude, account 1')).toBe(true)
  await expect(plans(page)).toContainText('agent-e and agent-f have 2 issues on it. No credits left.')
  await button(page, 'Show the issues').click()
  await expect(said(page)).toContainText('Being worked on with Codex: TST-21, TST-28')
})

test('an account without an answer says what to do, and never shows a number as if it were from now', async ({ page }) => {
  await open(page, 'UsageTrouble')
  await expect(page.locator('.usage-now')).toContainText('Claude, account 2 didn’t answer. Codex costs money right now.')
  const second = page.locator('.plan').nth(1)
  await expect(second).toContainText('Didn’t answer at 2:44 PM')
  await expect(second).toContainText('At 1:50 PM it was: This week 33% used, 5 hours 18% used')
  await expect(second.locator('.limit')).toHaveCount(0)
  await expect(second.getByRole('link', { name: 'View AI accounts' })).toBeVisible()
  // One "Refresh" button at the top asks all eligible accounts; lines have none.
  await expect(second.getByRole('button', { name: /Refresh/ })).toHaveCount(0)
  await button(page, 'Refresh').focus()
  await page.keyboard.press('Enter')
  await expect(second.locator('.limit')).toHaveCount(1)
  expect(await called(page)).toEqual(['onAsk'])
  await expect(tokens(page)).toContainText('Codex used a paid API key during this period. Your plans covered the remaining usage.')

  await open(page, 'UsageOdd')
  const first = page.locator('.plan').first()
  await expect(first).toContainText('Claude returned a response Nonlinear doesn’t recognize')
  await expect(first).toContainText('Nonlinear can’t reliably show your remaining usage. In Claude itself, /usage shows it.')
  await expect(first.locator('.limit')).toHaveCount(0)

  // Another window removes the last account while the top button has focus.
  await open(page, 'UsageEmpty')
  await button(page, 'Refresh').focus()
  await goOn(page)
  await expect(plans(page)).toBeFocused()
})

test('one model that is used up, an answer that used a model, and a press that comes too early', async ({ page }) => {
  await open(page, 'UsageMixed')
  await expect(page.locator('.usage-now')).toContainText('Claude, account 1: “This week, Opus” is used up. Gemini, in Antigravity didn’t answer. Nonlinear has stopped asking Claude, account 2.')
  const [first, second] = [page.locator('.plan').first(), page.locator('.plan').nth(1)]
  await expect(first).toContainText('“This week, Opus” is used up')
  await expect(first).toContainText('At this speed “5 hours” runs out today around 4 PM')
  await expect(first).toContainText('agent-b has 1 issue on it. Continuing would use paid credits.')
  await expect(first).not.toContainText('nobody can go on')
  // Top shows when they were asked last; an older line still shows its own time.
  await expect(page.locator('.usage-asked')).toContainText('Last checked 2 minutes ago')
  await expect(first.locator('.plan-who')).not.toContainText('Last checked')
  await expect(second).toContainText('Claude used a model for this check, so Nonlinear stopped checking')
  await expect(second.locator('.plan-who')).toContainText('Refreshing…')
  await expect(second.getByRole('button', { name: /Refresh/ })).toHaveCount(0)
  // Asked a moment ago: the single button at the top says from when, and a press asks nothing.
  await button(page, 'Refresh').focus()
  await expect(page.getByRole('tooltip')).toHaveText('You can refresh the first available account at 2:54 PM.')
  await page.keyboard.press('Enter')
  expect(await called(page)).toEqual([])

  // While Nonlinear doesn't answer, nothing is asked.
  await open(page, 'UsageTrouble', { off: '1' })
  await button(page, 'Refresh').focus()
  await expect(page.getByRole('tooltip')).toHaveText(AWAY)
  expect(await pressAll(page, ['Refresh'])).toEqual([])
})

test('what isn’t known says so: a limit over 100, one that began again, a price', async ({ page }) => {
  await open(page, 'UsageLong')
  const [over, again] = [page.locator('.plan').nth(1).locator('.limit').first(), page.locator('.plan').nth(1).locator('.limit').nth(1)]
  await expect(over).toContainText('A limit that nobody knew before')
  await expect(over).toContainText('Exhausted')
  await expect(over).toContainText('Reset time unknown')
  await expect(again).toContainText('Unknown')
  await expect(again.locator('rect')).toHaveCount(0)
  // Only the account that used nothing has an amount.
  await expect(tokens(page)).not.toContainText(/\$(?!0\.00)/)
  // Three years, with days on which nothing was counted. The sum says how many days it is of.
  await expect(tokens(page).locator('.usage-sub')).toContainText('on the 914 days that were counted, of 1,096')
  // A bar for each week. A week that wasn't counted has a mark, which a week with nothing hasn't.
  await expect(page.locator('.day-chart-up .day-chart-unknown')).toHaveCount(16)
  await expect(page.locator('.day-chart-key')).toHaveText('A dotted line: not counted in this week.')
  const chart = page.getByRole('slider', { name: 'Tokens read and written per week' })
  await chart.focus()
  await page.keyboard.press('Home')
  await expect(chart).toHaveAttribute('aria-valuetext', /: Not counted in this week$/)
  await button(page, 'Show as a table').click()
  const table = page.getByRole('table', { name: 'Tokens read and written per week' })
  await expect(table.getByRole('row')).toHaveCount(158)
  await expect(table.getByRole('columnheader').first()).toHaveText('Week')
  await expect(table.getByRole('row', { name: /Not counted/ })).toHaveCount(16)
  // A week of which only some days were counted says that too.
  await expect(table.getByRole('row', { name: /, on \d of 7 days/ }).first()).toBeAttached()
})

test('the comparison is separate from the plan and the explanation says what it means', async ({ page }) => {
  await open(page, 'Usage')
  const foot = tokens(page).locator('> .usage-foot')
  await expect(page.locator('.usage-amounts')).toContainText('Estimated API cost: $198')
  await button(page, 'Estimated API cost').click()
  await expect(page.getByRole('dialog', { name: 'Estimated API cost' })).toContainText('This estimate shows what your usage would have cost at API rates.')
  await page.keyboard.press('Escape')
  await expect(foot).toHaveCSS('font-size', '13px')
})

test('the chart says each day, with the pointer and with the keys', async ({ page }) => {
  await open(page, 'Usage')
  const chart = page.getByRole('slider', { name: 'Tokens read and written per day' })
  // Account rows can put the chart below the visible part of the page.
  await chart.scrollIntoViewIfNeeded()
  await expect(chart).toBeInViewport({ ratio: 0.99 })
  const box = await chart.boundingBox()
  if (!box) throw new Error('There is no chart.')
  const x = box.x + (box.width * 13.5) / 30
  const y = box.y + 20
  expect(await chart.evaluate((plot, point) => plot.contains(document.elementFromPoint(point.x, point.y)), { x, y })).toBe(true)
  await page.mouse.move(x, y)
  const says = page.locator('.day-chart-says')
  await expect(says).toContainText('781K tokens')
  await expect(says).toContainText('Thursday, December 10')
  await chart.dispatchEvent('pointercancel')
  await expect(says).toHaveCount(0)
  // At both ends it stays on the page.
  for (const at of [0.2, 29.8]) {
    await page.mouse.move(box.x + (box.width * at) / 30, box.y + 20)
    const words = await says.boundingBox()
    expect(words?.x).toBeGreaterThan(box.x - 60)
    expect((words?.x ?? 0) + (words?.width ?? 0)).toBeLessThan(box.x + box.width + 1)
  }
  await page.mouse.move(0, 0)
  await expect(says).toHaveCount(0)

  await button(page, 'Show as a table').focus()
  await page.keyboard.press('Tab')
  await expect(chart).toBeFocused()
  await expect(chart).toHaveAttribute('aria-valuetext', 'Saturday, December 26, today: 662K tokens')
  await page.keyboard.press('ArrowLeft')
  await expect(says).toContainText('594K tokens')
  await page.keyboard.press('Home')
  await expect(chart).toHaveAttribute('aria-valuetext', /^Friday, November 27: /)
  await page.keyboard.press('Escape')
  await expect(says).toHaveCount(0)
})

test('the bars are as high as the numbers', async ({ page }) => {
  await open(page, 'Usage')
  const heights = await page.locator('.day-chart-plot').evaluate((plot) => {
    const { bottom } = plot.getBoundingClientRect()
    return [...plot.querySelectorAll('.day-chart-up rect')].map((bar) => bottom - bar.getBoundingClientRect().top)
  })
  expect(heights).toHaveLength(30)
  const [first = 0, , third = 0] = heights
  // 62 and 9 parts, in the numbers that the gallery makes them from.
  expect(first / third).toBeCloseTo(62 / 9, 1)
})

test('the table has the same numbers as the chart', async ({ page }) => {
  await open(page, 'Usage')
  const chart = page.getByRole('slider')
  await chart.focus()
  const spoken: string[] = []
  await page.keyboard.press('End')
  for (let i = 0; i < 30; i++) {
    spoken.push((await chart.getAttribute('aria-valuetext')) ?? '')
    await page.keyboard.press('ArrowLeft')
  }
  await button(page, 'Show as a table').click()
  const rows = page.getByRole('table', { name: 'Tokens read and written per day' }).locator('tbody tr')
  await expect(rows).toHaveCount(30)
  const written = await rows.evaluateAll((all) => all.map((row) => `${row.children[0]?.textContent ?? ''}: ${row.children[1]?.textContent ?? ''} tokens`))
  expect(written).toEqual(spoken)
  await expect(button(page, 'Show as a chart')).toBeFocused()
})

test('tokens by agent, program, model and issue; agents stand in the crew’s order', async ({ page }) => {
  await open(page, 'Usage')
  const table = tokens(page).locator('.by-what table')
  await expect(table.getByRole('rowheader')).toHaveText('abcdefghi'.split('').map((letter) => `agent-${letter}`))
  await expect(page.getByRole('row', { name: /agent-g/ })).toContainText('Not counted')
  await page.getByRole('radio', { name: 'By program' }).click()
  await expect(page.getByRole('row', { name: /Gemini/ })).toContainText('Not counted')
  await page.getByRole('radio', { name: 'By model' }).click()
  await expect(table.getByRole('rowheader')).toHaveText(['Opus', 'Sonnet', 'GPT'])
  await page.getByRole('radio', { name: 'By project' }).click()
  await expect(table.getByRole('rowheader')).toHaveText(['No project'])
  await page.getByRole('radio', { name: 'By issue' }).click()
  await expect(page.getByRole('link', { name: /TST-14/ })).toHaveAttribute('href', '#TST-14')
  await expect(page.getByRole('row', { name: /37 other issues/ })).toContainText('6.0M')
  // The bars are as long as the numbers: 2.1M, 1.5M and at the end 700K.
  const long = await page.locator('.token-much rect').evaluateAll((bars) => bars.map((bar) => bar.getBoundingClientRect().right - (bar.closest('svg')?.getBoundingClientRect().left ?? 0)))
  expect(long).toHaveLength(7)
  expect((long[1] ?? 0) / (long[0] ?? 1)).toBeCloseTo(1500 / 2100, 1)
  expect((long[6] ?? 0) / (long[0] ?? 1)).toBeCloseTo(700 / 2100, 1)
})

test('another span: how far back stays where it is, and so does how the numbers are shown', async ({ page }) => {
  await open(page, 'Usage', { hold: '1' })
  // What a word means is behind its "i", not in the open.
  await expect(tokens(page)).not.toContainText('parts of words')
  await button(page, 'How tokens are counted').click()
  await expect(page.getByRole('dialog', { name: 'How tokens are counted' })).toContainText('AI programs measure text in tokens, which can be parts of words.')
  await page.keyboard.press('Escape')
  await page.getByRole('radio', { name: 'By issue' }).click()
  await button(page, 'Show as a table').click()
  await page.getByRole('radio', { name: '90 days' }).focus()
  await page.keyboard.press('Space')
  // The numbers of 30 days are still all that there is. They don't stand under "90 days".
  await expect(tokens(page)).toContainText('Counting…')
  await expect(tokens(page)).not.toContainText('16.6 million')
  await expect(page.getByRole('radio', { name: '90 days' })).toBeFocused()
  await goOn(page)
  await expect(tokens(page).locator('.usage-sub')).toContainText('16.6 million in 90 days')
  await expect(page.getByRole('radio', { name: '90 days' })).toBeFocused()
  await expect(page.getByRole('radio', { name: 'By issue' })).toBeChecked()
  await expect(button(page, 'Show as a chart')).toBeVisible()
  // While counting is being turned off, the button says so and sends nothing twice.
  const off = button(page, 'Stop counting')
  await off.focus()
  await page.keyboard.press('Enter')
  await expect(off).toHaveAttribute('aria-disabled', 'true')
  await page.keyboard.press('Enter')
  expect(await called(page)).toEqual(['onStopCounting'])
  await goOn(page)
  await expect(tokens(page)).toContainText('Counting is off')
})

test('counting is off until the owner turns it on, and the page says what is read', async ({ page }) => {
  await open(page, 'UsageEmpty')
  await expect(tokens(page)).toContainText('Nothing is counted yet')
  await expect(tokens(page).getByRole('term')).toHaveText(['Claude', 'Codex'])
  await expect(tokens(page)).toContainText('~/.claude/projects')
  await expect(tokens(page).getByRole('table')).toHaveCount(0)
  // Its button goes when the numbers come. Then the part itself has the focus, not the page.
  await button(page, 'Turn on token counting').focus()
  await page.keyboard.press('Enter')
  await expect(tokens(page).getByRole('table', { name: 'Tokens, by agent' })).toBeVisible()
  await expect(tokens(page)).toBeFocused()
  // It can be turned off again, where it says what is read. What was counted stays.
  await expect(tokens(page).locator('.by-what .usage-foot')).toContainText('the files of Claude and Codex are read.')
  await button(page, 'Stop counting').focus()
  await page.keyboard.press('Enter')
  await expect(tokens(page)).toContainText('Counting is off')
  await expect(tokens(page)).toContainText('Previous counts will reappear when you turn counting back on.')
  await expect(tokens(page)).toBeFocused()
  expect(await called(page)).toEqual(['onCount 0', 'onStopCounting'])

  // Neither while Nonlinear doesn't answer.
  await open(page, 'UsageEmpty', { off: '1' })
  expect(await pressAll(page, ['Turn on token counting'])).toEqual([])
  await open(page, 'Usage', { off: '1' })
  await button(page, 'Stop counting').focus()
  await expect(page.getByRole('tooltip')).toHaveText(AWAY)
  await page.keyboard.press('Enter')
  expect(await called(page)).toEqual([])
})

test('each number of "Work" opens the issues behind it', async ({ page }) => {
  // All of it is in sight then, so nothing scrolls between the presses.
  await page.setViewportSize(large)
  await open(page, 'UsageWork', { hold: '1' })
  await expect(page.locator('.work-span .usage-sub')).toHaveText('The pile got bigger: 5 more issues are open')
  const press = async (name: string, says: RegExp) => {
    await button(page, name).click()
    await expect(said(page)).toContainText(says)
  }
  // Two presses at once open one list.
  await pointAt(page, button(page, '41 finished, show the issues'))
  await pressHere(page)
  await pressHere(page, 2)
  await expect(said(page)).toContainText(/Finished: TST-\d+/)
  expect(await called(page)).toHaveLength(1)
  await press('8 finished by agent-b, show the issues', /Finished by agent-b: TST-\d+/)
  await press('2 overdue in Project A, show the issues', /Overdue in Project A: TST-\d+/)
  await press('4 were sent back, show the issues', /Were sent back: TST-\d+/)
  // Three times, and all three on one issue: the number and the list that opens say both.
  await press('3 times stuck, on 1 issue: show it', /3 times stuck, on 1 issue: TST-32$/)
  // What is 0 opens nothing.
  await expect(page.getByRole('button', { name: /^0 / })).toHaveCount(0)
  // A bar, too: above the line what was finished, below it what is new.
  const box = await page.getByRole('slider').boundingBox()
  if (!box) throw new Error('There is no chart.')
  const before = (await called(page)).length
  await page.mouse.click(box.x + box.width - 5, box.y + 100)
  await pressHere(page, 2)
  await expect(said(page)).toContainText('Finished, Saturday, December 26, today: ')
  await page.mouse.click(box.x + box.width - 5, box.y + 175)
  await expect(said(page)).toContainText('New, Saturday, December 26, today: ')
  expect(await called(page)).toHaveLength(before + 2)
  // Up is what was finished, down what is new, and both by the same measure: 6 and 3 today.
  await expect(page.getByRole('slider')).toHaveAttribute('aria-valuetext', 'Saturday, December 26, today: 6 finished, 3 new')
  const [up, down] = await page.locator('.day-chart-plot').evaluate((plot): [number, number] => {
    const middle = plot.querySelector('.day-chart-middle')?.getBoundingClientRect().top ?? 0
    const last = (side: string) => [...plot.querySelectorAll(`.day-chart-${side} rect`)].at(-1)?.getBoundingClientRect()
    return [middle - (last('up')?.top ?? 0), (last('down')?.bottom ?? 0) - middle]
  })
  expect(up / down).toBeCloseTo(2, 1)
  // The table says the same, and stays while the numbers of another span come.
  await button(page, 'Show as a table').click()
  const today = page.getByRole('row', { name: /Saturday, December 26, today/ })
  await expect(page.getByRole('table', { name: 'Finished and new issues, each day' }).getByRole('columnheader')).toHaveText(['Day', 'Finished', 'New'])
  await expect(today.getByRole('cell')).toHaveText(['6', '3'])
  await page.getByRole('radio', { name: '7 days' }).focus()
  await page.keyboard.press('Space')
  await expect(page.locator('.work-span')).toContainText('Counting…')
  await expect(page.getByRole('heading', { name: 'The last 7 days' })).toBeVisible()
  await goOn(page)
  await expect(today).toBeVisible()
  await expect(page.getByRole('radio', { name: '7 days' })).toBeFocused()

  // Three years are weeks, and the table says so.
  await open(page, 'UsageWorkLong')
  await button(page, 'Show as a table').click()
  await expect(page.getByRole('table', { name: 'Finished and new issues, each week' }).getByRole('columnheader')).toHaveText(['Week', 'Finished', 'New'])
})

test('every number can be pressed easily, and reached with Tab', async ({ page }) => {
  await open(page, 'UsageWork')
  for (const number of await page.locator('.count').all()) {
    const box = await number.boundingBox()
    expect(Math.round(box?.width ?? 0), await number.innerText()).toBeGreaterThanOrEqual(23)
    expect(Math.round(box?.height ?? 0)).toBeGreaterThanOrEqual(24)
  }
  await button(page, '3 finished by agent-a, show the issues').focus()
  await page.keyboard.press('Tab')
  await expect(button(page, '4 checked by agent-a, show the issues')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(said(page)).toContainText('Checked by agent-a')
})

test('names as long as the core allows stay inside the smallest window', async ({ page }) => {
  await page.setViewportSize(small)
  /** How far anything stands out at the right of the page, in pixels. */
  const out = () => page.locator('.usage-body').evaluate((box) => {
    const edge = box.getBoundingClientRect().right
    const inScroller = (one: Element) => one.closest('.by-day-table') !== null
    return Math.round(Math.max(box.scrollWidth - box.clientWidth, ...[...box.querySelectorAll('*')].filter((one) => !inScroller(one)).map((one) => one.getBoundingClientRect().right - edge)))
  })
  await open(page, 'UsageNames')
  expect(await out()).toBeLessThanOrEqual(0)
  // The name of a limit ends before its bar begins.
  const limit = page.locator('.limit').first()
  const [name, bar] = [await limit.locator('.limit-name').boundingBox(), await limit.locator('.limit-bar').boundingBox()]
  expect((name?.x ?? 0) + (name?.width ?? 0)).toBeLessThanOrEqual(bar?.x ?? 0)
  for (const way of ['By program', 'By model', 'By agent']) {
    await page.getByRole('radio', { name: way }).click()
    expect(await out(), way).toBeLessThanOrEqual(0)
  }
  await open(page, 'UsageWorkNames')
  expect(await out()).toBeLessThanOrEqual(0)
  await expect(page.getByRole('link', { name: 'Answer them' })).toBeInViewport({ ratio: 1 })
})

test('nothing done yet says so in words, not with empty charts', async ({ page }) => {
  await open(page, 'UsageWorkNothing')
  await expect(page.locator('.usage-now')).toContainText('Nothing waits for you.')
  await expect(page.locator('.work')).toContainText('No issues created or finished in this period')
  await expect(page.getByRole('slider')).toHaveCount(0)
  await expect(page.getByRole('row', { name: /agent-a/ })).toContainText('Unknown')
})


test('plan prices, key charges and unknown models stay separate in both units', async ({ page }) => {
  await open(page, 'UsageAtPrices')
  const amounts = page.locator('.usage-amounts')
  await expect(amounts).toContainText('Estimated API cost: $1,200. This is a comparison, not a bill. API key spending: $118.40 (includes $2.80 in estimated charges).')
  await expect(page.locator('.usage-summary')).toContainText('20% higher than the previous 30 days’ estimated API cost of $1,000')
  await button(page, 'Add plan price… for Claude, account 2').click()
  const dialog = page.getByRole('dialog', { name: 'How much do you pay per month?' })
  await dialog.getByRole('textbox', { name: 'Monthly price' }).fill('100')
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(button(page, 'Edit monthly plan price for Claude, account 2, currently $100 a month')).toContainText('$100 a month')
  await page.getByRole('radio', { name: 'By issue' }).click()
  await button(page, 'Show as a table').click()
  await expect(page.getByRole('table', { name: 'Estimated API cost per day' }).locator('tbody tr').first()).toContainText('$60')
  await page.getByRole('radio', { name: 'Tokens', exact: true }).click()
  await expect(page.locator('.usage-summary')).toContainText('120M tokens')
  await expect(page.getByRole('table', { name: 'Tokens, by issue' })).toContainText('$200')
  await page.getByRole('radio', { name: 'Last month' }).click()
  await page.getByRole('radio', { name: 'By model' }).click()
  await expect(amounts).toContainText('$900 (some prices unavailable). This is a comparison, not a bill. API key spending: $60.00')
  await expect(page.locator('.usage-summary')).toContainText('Haiku is excluded from the estimate because its price is unavailable.')
  await expect(page.getByRole('row', { name: /^Haiku/ })).toContainText('Price unavailable')
  await expect(tokens(page)).toContainText('GPT pricing from OpenRouter')
})
