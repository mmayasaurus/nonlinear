import { expect, test, type Page } from '@playwright/test'
import { button, called, enter, expectGood, looks, open, others, shown } from './planning.ts'
import { pointAt } from './gallery.ts'

// The overview of a project: its steps, its graph, its latest update and what is set.

for (const look of looks) {
  test(`${look.theme}, ${look.mode}, ${String(look.size.width)} wide: every state can be read, and fits`, async ({ page }) => {
    test.slow()
    await expectGood(page, look, ['ProjectPlan', 'ProjectPlanPartly', 'ProjectPlanNew', 'ProjectPlanComes'])
  })
}

const graph = (page: Page) => page.getByRole('slider', { name: 'Issues, week by week' })
const says = (page: Page) => page.locator('.graph-says')
const steps = (page: Page) => page.getByRole('region', { name: 'Steps' })

test('the plan is a tab of the project, and its views show only if there is more than one', async ({ page }) => {
  await open(page, 'ProjectPlan')
  await expect(page.getByRole('navigation', { name: 'Pages of this project' }).getByRole('link', { name: 'Plan' })).toHaveAttribute('aria-current', 'page')
  const ways = page.getByRole('radiogroup', { name: 'Ways to look at the plan' })
  await expect(ways.getByRole('radio')).toHaveCount(3)
  await expect(ways.getByRole('radio', { name: 'Overview' })).toBeChecked()
  await ways.getByRole('radio', { name: 'Updates' }).click()
  expect(await called(page)).toEqual(['onWay updates'])
  await open(page, 'ProjectPlanPartly')
  await expect(steps(page)).toBeVisible()
  await expect(ways).toHaveCount(0)
})

test('each line says at its end in words what it is, and stands as high as its number', async ({ page }) => {
  await open(page, 'ProjectPlan')
  await expect(page.locator('.graph-name')).toHaveText(['44 in all', '6 begun', '27 done'])
  await expect(page.locator('.graph-dates span')).toHaveText(['Oct 19', 'Nov 2', 'Nov 16', 'Nov 30', 'Today'])
  await expect(page.locator('.graph-behind text')).toHaveText(['0', '20', '40'])
  const at = await page.locator('.graph-area').evaluate((area) => {
    const heights = (selector: string) => [...area.querySelectorAll(selector)].map((one) => one.getBoundingClientRect())
    const [zero, , forty] = heights('.graph-behind line').map(({ top }) => top)
    const line = (id: string) => heights(`.graph-line[data-line=${id}]`)[0]?.top ?? 0
    const one = ((zero ?? 0) - (forty ?? 0)) / 40
    return ['all', 'begun', 'done'].map((id) => ((zero ?? 0) - line(id)) / one)
  })
  // The names begin right behind the end of the lines, and "Today" stands under it.
  const beside = await page.locator('.graph').evaluate((graph) => {
    const box = (selector: string) => [...graph.querySelectorAll(selector)].at(-1)?.getBoundingClientRect()
    const [plot, name, day] = [box('.graph-plot'), box('.graph-name'), box('.graph-dates span')]
    return [(name?.left ?? 0) - (plot?.right ?? 0), ((day?.left ?? 0) + (day?.right ?? 0)) / 2 - (plot?.right ?? 0)]
  })
  expect(beside[0]).toBeCloseTo(5, 0)
  expect(beside[1]).toBeCloseTo(0, 0)
  // What has begun stands on what is done. A line is up to 2.5 pixels thick.
  for (const [i, n] of [44, 33, 27].entries()) expect(Math.abs((at[i] ?? 0) - n)).toBeLessThan(0.5)
})

test('every day says its four numbers, with the pointer and with the keys, and Enter opens its issues', async ({ page }) => {
  await open(page, 'ProjectPlan')
  await button(page, 'Show as a table').focus()
  await page.keyboard.press('Tab')
  await expect(graph(page)).toBeFocused()
  await expect(graph(page)).toHaveAttribute('aria-valuetext', 'Wednesday, December 16, today: 44 in all, 6 begun, 27 done, 11 not begun')
  await page.keyboard.press('ArrowLeft')
  await expect(says(page)).toHaveText('44 in all6 begun26 done12 not begunSunday, December 13')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Home')
  await expect(graph(page)).toHaveAttribute('aria-valuetext', /^Monday, October 19: 28 in all, 0 begun, 0 done, 28 not begun$/)
  // Past the first one there is nothing.
  await page.keyboard.press('ArrowLeft')
  await expect(graph(page)).toHaveAttribute('aria-valuenow', '1')
  await page.keyboard.press('Escape')
  await expect(says(page)).toHaveCount(0)
  expect(await called(page)).toEqual(['onShow project 1 all 2026-12-13'])

  // With the pointer a press opens what it is on.
  const box = await page.locator('.graph-plot').boundingBox()
  if (!box) throw new Error('There is no graph.')
  await page.mouse.move(box.x + box.width - 3, box.y + box.height - 20)
  await expect(says(page)).toContainText('27 done')
  await page.mouse.down()
  await page.mouse.up()
  expect((await called(page)).at(-1)).toBe('onShow project 1 done 2026-12-16')
  const words = await says(page).boundingBox()
  expect((words?.x ?? 0) + (words?.width ?? 0)).toBeLessThan(box.x + box.width + 1)
  await page.mouse.move(box.x + 2, box.y + 20)
  await expect(says(page)).toContainText('Monday, October 19')
})

test('somebody who is at a day stays at it when another day comes', async ({ page }) => {
  await open(page, 'ProjectPlan')
  await graph(page).focus()
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('ArrowLeft')
  await expect(says(page)).toContainText('Sunday, December 6')
  const sum = (issues: number) => ({ issues, points: issues, without: 0 })
  const point = (day: string, all: number, begun: number, done: number) => ({ day, all: sum(all), begun: sum(begun), done: sum(done) })
  await others(page, { course: { pace: { too_short: { weeks: 2 } }, flow: { begun_known_from: null, emptied: 0, points: [
    point('2026-12-06', 40, 2, 20), point('2026-12-13', 40, 2, 22), point('2026-12-15', 40, 2, 23), point('2026-12-16', 41, 2, 24),
  ] } } })
  await expect(page.locator('.graph-name')).toHaveText(['41 in all', '2 begun', '24 done'])
  await expect(says(page)).toContainText('Sunday, December 6')
  await expect(graph(page)).toBeFocused()
  await expect(page.locator('.course-says')).toHaveText('It is too early to say when it is finished: only 2 whole weeks have gone by.')
})

test('the table has the same numbers as the graph, and each of them opens its issues', async ({ page }) => {
  await open(page, 'ProjectPlan')
  await graph(page).focus()
  await page.keyboard.press('Home')
  const spoken: string[] = []
  for (let i = 0; i < 10; i++) {
    spoken.push((await graph(page).getAttribute('aria-valuetext') ?? '').replace(/^.*?: /, ''))
    await page.keyboard.press('ArrowRight')
  }
  await enter(page, 'Show as a table')
  await expect(button(page, 'Show as a graph')).toBeFocused()
  const table = page.getByRole('table', { name: 'Issues, week by week' })
  await expect(table.getByRole('columnheader')).toHaveText(['Day', 'In all', 'Begun', 'Done', 'Not begun'])
  const rows = await table.locator('tbody tr').evaluateAll((all) => all.map((row) => [...row.querySelectorAll('td')].map((cell) => cell.textContent)))
  expect(rows.reverse().map(([all, begun, done, rest]) => `${all ?? ''} in all, ${begun ?? ''} begun, ${done ?? ''} done, ${rest ?? ''} not begun`)).toEqual(spoken)
  await enter(page, '20 done, Sunday, November 29: show the issues')
  expect(await called(page)).toEqual(['onShow project 1 done 2026-11-29'])
})

test('what isn’t known is marked, and never 0', async ({ page }) => {
  await open(page, 'ProjectPlanPartly')
  await expect(page.locator('.graph-key')).toHaveText('Not known before November 8: how many had begun.')
  await expect(page.locator('.graph-from')).toHaveCount(1)
  await expect(page.getByText('2 issues were emptied from the trash and aren’t counted here.')).toBeVisible()
  await expect(page.locator('.course-says')).toHaveText('More is added than gets done: 5.2 issues a week come in, and 3 are finished. So nobody can say when it ends.')
  await graph(page).focus()
  await page.keyboard.press('Home')
  await expect(graph(page)).toHaveAttribute('aria-valuetext', 'Monday, October 19: 28 in all, not known: begun, 0 done, not known: not begun')
  await enter(page, 'Show as a table')
  await expect(page.getByRole('row', { name: /October 19/ })).toHaveText('October 1928Not known0Not known')
  await expect(page.locator('.graph-key')).toHaveText('Not known before November 8: how many had begun.')
})

test('a step says until when it is and how far it has come, and the present one is named', async ({ page }) => {
  await open(page, 'ProjectPlan')
  await expect(steps(page).getByRole('listitem')).toHaveText([
    'One agent for each issueFinished on December 414 of 14 done',
    'Everything out of the other trackerNowUntil Friday, December 189 of 16 done, 6 begun',
    'Undo and checks that holdUntil January 83 of 9 done',
    'The board without a mouseIn January1 of 5 done',
  ])
  await expect(steps(page)).toContainText('1 of 4 finished')
  await expect(steps(page).getByRole('img', { name: 'The present step' })).toHaveCount(1)
  await enter(page, '9 of 16 done in Everything out of the other tracker: show the issues')
  await enter(page, '6 begun in Everything out of the other tracker: show the issues')
  await enter(page, 'Add a step')
  expect(await called(page)).toEqual(['onShow milestone 2 all now', 'onShow milestone 2 begun now', 'onAddStep'])
})

test('a step that goes away gives the focus to the next one, and one that moves keeps it', async ({ page }) => {
  await open(page, 'ProjectPlan')
  const number = '3 of 9 done in Undo and checks that hold: show the issues'
  await button(page, number).focus()
  const planned = await shown(page)
  await others(page, { planned: { ...planned, steps: [...planned.steps].reverse() } })
  await expect(steps(page).getByRole('listitem').first()).toContainText('The board without a mouse')
  await expect(button(page, number)).toBeFocused()
  await others(page, { planned: { ...planned, steps: [...planned.steps].reverse().filter(({ id }) => id !== 3) } })
  await expect(steps(page).getByRole('listitem')).toHaveCount(3)
  await expect(steps(page).getByRole('listitem').filter({ hasText: 'Everything out of the other tracker' })).toBeFocused()
})

test('a number that somebody else brings to nothing leaves the focus where it stood', async ({ page }) => {
  await open(page, 'ProjectPlan')
  await button(page, '6 begun in Everything out of the other tracker: show the issues').focus()
  const planned = await shown(page)
  const none = planned.steps.map((step) => (step.id === 2 ? { ...step, begun: 0 } : step))
  await others(page, { planned: { ...planned, steps: none } })
  await expect(steps(page).getByRole('listitem').nth(1)).toBeFocused()

  // In the table too: there a 0 is only a 0. The keys rest for a moment, and a press doesn't.
  await button(page, 'Show as a table').click()
  await button(page, '6 begun, Wednesday, December 16, today: show the issues').focus()
  const sum = (issues: number) => ({ issues, points: issues, without: 0 })
  await others(page, { course: { pace: 'nothing_left', flow: { begun_known_from: null, emptied: 0, points: [{ day: '2026-12-16', all: sum(44), begun: sum(0), done: sum(44) }] } } })
  await expect(page.locator('.course-says')).toHaveText('Everything in it is done.')
  await expect(page.getByRole('row', { name: /^Today/ })).toBeFocused()
})

test('the table’s button and a project that no longer waits leave the focus near them', async ({ page }) => {
  await open(page, 'ProjectPlan')
  await button(page, 'Show as a table').focus()
  await others(page, { course: null })
  await expect(page.getByRole('region', { name: 'Issues, week by week' })).toBeFocused()

  const planned = await shown(page)
  const other = (id: number, name: string) => ({ ...planned, project: { ...planned.project, id, name }, waits_for: [1] })
  await others(page, { others: [other(2, 'Phone app'), other(3, 'Look and feel')] })
  await page.getByRole('link', { name: 'Phone app' }).focus()
  await others(page, { others: [other(3, 'Look and feel')] })
  await expect(page.locator('.project-facts li').filter({ hasText: 'Look and feel' })).toBeFocused()
})

test('the first update takes the place of none, and its button keeps the focus', async ({ page }) => {
  await open(page, 'ProjectPlanNew')
  await button(page, 'Write the first one…').focus()
  await others(page, { update: { id: 1, health: 'off_track', text: 'It waits.', drafted_by: 'owner', published_by: 'owner', at: Date.UTC(2026, 11, 16, 12), facts: { from: 0, to: 0, done: [], added: [], canceled: [], sent_back: [], stuck: [], waits_for_owner: ['TST-1'] } } })
  const update = page.getByRole('region', { name: 'Latest update' })
  await expect(update).toContainText('Off track')
  await expect(update).toContainText('Written by you')
  await expect(update.getByRole('listitem')).toHaveText(['0 done', '0 added', '1 waiting on you'])
  await expect(button(page, 'Write the next one…')).toBeFocused()
})

test('an update keeps apart what somebody said, the words, and what was counted', async ({ page }) => {
  await open(page, 'ProjectPlan')
  const update = page.getByRole('region', { name: 'Latest update' })
  await expect(update).toContainText('Monday')
  await expect(update.locator('.health')).toHaveText('At risk')
  await expect(update).toContainText('Written by agent-e, published by you')
  await expect(update.getByRole('heading', { name: 'Counted by Nonlinear, December 7 to 13' })).toBeVisible()
  await expect(update.getByRole('listitem')).toHaveText(['3 done', '2 added', '1 sent back', '1 stuck'])
  await enter(page, '2 added, December 7 to 13: show the issues')
  await enter(page, 'Write the next one…')
  expect(await called(page)).toEqual(['onShowIssues Added, December 7 to 13: TST-41, TST-42', 'onWriteUpdate'])
  await open(page, 'ProjectPlanNew')
  await expect(update).toContainText('No update yet.')
  await expect(steps(page)).toContainText('No steps yet.')
})

const pick = async (page: Page, what: string, choice: string) => {
  await button(page, new RegExp(`${what}$`)).focus()
  await page.keyboard.press('Enter')
  await page.getByRole('option', { name: choice }).click()
}

test('what is set is chosen here, and says what stood there', async ({ page }) => {
  await open(page, 'ProjectPlan')
  const facts = page.locator('.project-facts')
  await expect(facts.locator('dt')).toHaveText(['State', 'Lead', 'From', 'To', 'Waits for', 'Waits for this'])
  await expect(facts.getByRole('link', { name: 'Phone app' })).toHaveAttribute('href', '#project-2')
  await pick(page, 'State', 'Paused')
  await expect(facts.locator('dd').first()).toHaveText(/Paused/)
  await pick(page, 'Lead', 'Nobody')
  await expect(facts.locator('dd').nth(1)).toHaveText(/Nobody/)
  await enter(page, 'From: October 19')
  await page.keyboard.type('Oct 26 2026')
  await page.keyboard.press('Enter')
  await expect(button(page, 'From: October 26')).toBeFocused()
  expect(await called(page)).toEqual(['onState paused from started', 'onLead nobody from agent-e', 'onDay starts_on 2026-10-26 from 2026-10-19'])
})

test('two choices right after each other: the second goes on from the first', async ({ page }) => {
  await open(page, 'ProjectPlan', { answers: 'never' })
  await pick(page, 'State', 'Paused')
  await expect(page.locator('.project-facts dd').first()).toHaveText(/Paused/)
  await pick(page, 'State', 'Completed')
  expect(await called(page)).toEqual(['onState paused from started', 'onState completed from paused'])
})

test('if somebody else changes it while the choices are open, the change says what was seen', async ({ page }) => {
  await open(page, 'ProjectPlan')
  await enter(page, /State$/)
  const planned = await shown(page)
  await others(page, { planned: { ...planned, project: { ...planned.project, state: 'completed' } } })
  await page.getByRole('option', { name: 'Paused' }).click()
  expect(await called(page)).toEqual(['onState paused from started'])
})

test('after a no the page shows what is there', async ({ page }) => {
  await open(page, 'ProjectPlan', { answers: 'no' })
  await pick(page, 'State', 'Paused')
  await expect(page.locator('.project-facts dd').first()).toHaveText(/Started/)
  expect(await called(page)).toEqual(['onState paused from started'])
})

test('a project can’t wait for one that waits for it', async ({ page }) => {
  await open(page, 'ProjectPlan')
  await enter(page, /Waits for$/)
  await expect(page.getByRole('option', { name: /Phone app/ })).toHaveAttribute('aria-disabled', 'true')
  await expect(page.getByRole('option', { name: /Phone app/ })).toContainText('It waits for this one')
  await page.getByRole('option', { name: 'Look and feel' }).click()
  await page.getByRole('option', { name: 'Pull requests' }).click()
  await page.keyboard.press('Escape')
  await expect(page.locator('.project-facts dd').nth(4)).toHaveText(/Look and feel and 1 more/)
  expect(await called(page)).toEqual(['onWaitsFor 3 on', 'onWaitsFor 4 on'])
})

test('while Nonlinear doesn’t answer nothing changes, and each thing says why', async ({ page }) => {
  await open(page, 'ProjectPlan', { off: '1' })
  await enter(page, 'Add a step')
  await expect(page.getByRole('tooltip')).toHaveText('Not while Nonlinear doesn’t answer')
  await enter(page, 'Write the next one…')
  await enter(page, /State$/)
  await expect(page.getByRole('listbox')).toHaveCount(0)
  await graph(page).focus()
  await page.keyboard.press('Enter')
  await pointAt(page, graph(page))
  await expect(says(page)).toBeVisible()
  await page.mouse.down()
  await page.mouse.up()
  expect(await called(page)).toEqual([])
  // Looking at it still works, and so does what is here already.
  await enter(page, '1 stuck, December 7 to 13: show the issues')
  expect(await called(page)).toEqual(['onShowIssues Stuck, December 7 to 13: TST-21'])
  await enter(page, 'Show as a table')
  await expect(page.getByRole('table')).toBeVisible()
})
