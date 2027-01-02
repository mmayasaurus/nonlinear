import { expect, type Locator, type Page } from '@playwright/test'
import { button, called, enter, expectGood, looks, open, others, shown, take, test } from './planning.ts'
import { inLooks, pointAt, press } from './gallery.ts'

// The overview of a project: its milestones, its graph, its latest update and what is set.

for (const look of looks) {
  test(`${look.theme}, ${look.mode}, ${String(look.size.width)} wide: every state can be read, and fits`, async ({ page }) => {
    test.slow()
    await expectGood(page, look, ['ProjectPlan', 'ProjectPlanPartly', 'ProjectPlanNew', 'ProjectPlanComes', 'ProjectBare', 'ProjectStepAdd'])
  })
}

const graph = (page: Page) => page.getByRole('slider', { name: 'Issues, week by week' })
const says = (page: Page) => page.locator('.graph-says')
const steps = (page: Page) => page.getByRole('region', { name: 'Milestones' })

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
  await expect(page.locator('.graph-dates span')).toHaveText(['Oct 19', 'Today', 'Jan 29'])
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
    const [plot, name, day] = [box('.graph-line[data-line=all]'), box('.graph-name'), box('.graph-dates span:nth-child(2)')]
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

test('a press without a pointer, as VoiceOver sends it, opens the day that was just said', async ({ page }) => {
  await open(page, 'ProjectPlan')
  await graph(page).focus()
  await page.keyboard.press('ArrowLeft')
  await expect(graph(page)).toHaveAttribute('aria-valuetext', /^Sunday, December 13:/)
  await graph(page).evaluate((plot) => { (plot as HTMLElement).click() })
  // WebKit says the middle of the thing as the place of such a press.
  await graph(page).evaluate((plot) => {
    const { left, top, width, height } = plot.getBoundingClientRect()
    plot.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: left + width / 2, clientY: top + height / 2 }))
  })
  expect(await called(page)).toEqual(['onShow project 1 all 2026-12-13', 'onShow project 1 all 2026-12-13'])
})

test('a pointer that only passes by leaves the keys at their day', async ({ page }) => {
  await open(page, 'ProjectPlan')
  await graph(page).focus()
  const box = await graph(page).boundingBox()
  if (!box) throw new Error('There is no graph.')
  // The plot runs from October 19 to the January 29 deadline.
  const x = box.x + (box.width * 6) / 102
  await page.mouse.move(x, box.y - 30)
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('ArrowLeft')
  await expect(says(page)).toContainText('Sunday, December 6')
  await page.mouse.move(x, box.y + 40)
  await expect(says(page)).toContainText('Sunday, October 25')
  await page.mouse.move(x, box.y - 30)
  await expect(says(page)).toContainText('Sunday, December 6')
  // And from where the pointer is, the arrows go on.
  await page.mouse.move(x, box.y + 40)
  await page.keyboard.press('ArrowRight')
  await expect(says(page)).toContainText('Sunday, November 1')
  // A pointer that is canceled lets go of its day too.
  await page.mouse.move(x, box.y + 45)
  await expect(says(page)).toContainText('Sunday, October 25')
  await page.locator('.graph-plot').dispatchEvent('pointercancel')
  await expect(says(page)).toContainText('Sunday, November 1')
})

test('a key that is held down, and a double press, open the issues once', async ({ page }) => {
  await open(page, 'ProjectPlan')
  await graph(page).focus()
  await page.keyboard.down('Enter')
  await page.keyboard.down('Enter')
  await page.keyboard.down('Enter')
  await page.keyboard.up('Enter')
  expect(await called(page)).toEqual(['onShow project 1 all 2026-12-16'])
  await pointAt(page, graph(page))
  await page.mouse.click(...await middle(graph(page)), { clickCount: 2 })
  expect(await called(page)).toHaveLength(2)
  const number = button(page, '9 of 16 done in Everything out of the other tracker: show the issues')
  await pointAt(page, number)
  await page.mouse.click(...await middle(number), { clickCount: 2 })
  expect((await called(page)).slice(2)).toEqual(['onShow milestone 2 all now'])
})

test('quick presses on two different numbers open both, even when counted as a double press', async ({ page }) => {
  await open(page, 'ProjectPlan')
  const all = button(page, '9 of 16 done in Everything out of the other tracker: show the issues')
  const begun = button(page, '6 begun in Everything out of the other tracker: show the issues')
  await pointAt(page, all)
  await press(page)
  await pointAt(page, begun)
  await press(page, 2)
  expect(await called(page)).toEqual(['onShow milestone 2 all now', 'onShow milestone 2 begun now'])

  await press(page)
  // Far up on the left: a note lies over its middle by now.
  const plot = await graph(page).boundingBox()
  if (!plot) throw new Error('There is no graph.')
  await page.mouse.move(plot.x + plot.width / 4, plot.y + plot.height / 4)
  await press(page, 2)
  expect((await called(page)).at(-1)).toMatch(/^onShow project 1 /)
})

const middle = async (one: Locator): Promise<[number, number]> => {
  const box = await one.boundingBox()
  if (!box) throw new Error('It is not on the page.')
  return [box.x + box.width / 2, box.y + box.height / 2]
}

test('the line of what has begun can be told from the page', async ({ page }) => {
  for (const mode of inLooks(['light', 'dark'])) {
    await open(page, 'ProjectPlan', { mode })
    const [line, rev] = await page.locator('.graph-line[data-line=begun]').evaluate((one) => {
      const probe = document.createElement('i')
      probe.style.color = 'var(--rev)'
      one.closest('.graph')?.append(probe)
      const all = [getComputedStyle(one).stroke, getComputedStyle(probe).color]
      probe.remove()
      return all
    })
    // A rule in theme/rules.ts holds that color on the page, in every theme.
    expect(line).toBe(rev)
  }
})

test('somebody who is at a day stays at it when another day comes', async ({ page }) => {
  await open(page, 'ProjectPlan')
  await graph(page).focus()
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('ArrowLeft')
  await expect(says(page)).toContainText('Sunday, December 6')
  const sum = (issues: number) => ({ issues, points: issues, without: 0 })
  const point = (day: string, all: number, begun: number, done: number) => ({ day, all: sum(all), begun: sum(begun), done: sum(done) })
  await others(page, { course: { needs: 3, pace: { too_short: { weeks: 2 } }, flow: { begun_known_from: null, emptied: 0, points: [
    point('2026-11-26', 40, 2, 19), point('2026-12-06', 40, 2, 20), point('2026-12-13', 40, 2, 22), point('2026-12-15', 40, 2, 23), point('2026-12-16', 41, 2, 24),
  ] } } })
  await expect(page.locator('.graph-name')).toHaveText(['41 in all', '2 begun', '24 done'])
  await expect(says(page)).toContainText('Sunday, December 6')
  await expect(graph(page)).toBeFocused()
  await expect(page.locator('.course-says')).toHaveText('It’s too early to estimate a finish date. Estimates need 3 full weeks of data. So far, 2 of 3. Check again on Monday.')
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
  await expect(button(page, 'Show as a chart')).toBeFocused()
  const table = page.getByRole('table', { name: 'Issues, week by week' })
  await expect(table.getByRole('columnheader')).toHaveText(['Day', 'in all', 'begun', 'done', 'not begun'])
  const rows = await table.locator('tbody tr').evaluateAll((all) => all.map((row) => [...row.querySelectorAll('td')].map((cell) => cell.textContent)))
  expect(rows.reverse().map(([all, begun, done, rest]) => `${all ?? ''} in all, ${begun ?? ''} begun, ${done ?? ''} done, ${rest ?? ''} not begun`)).toEqual(spoken)
  await enter(page, '20 done, Sunday, November 29: show the issues')
  expect(await called(page)).toEqual(['onShow project 1 done 2026-11-29'])
})

test('what isn’t known is marked, and never 0', async ({ page }) => {
  await open(page, 'ProjectPlanPartly')
  await expect(page.locator('.graph-key')).toHaveText('Unknown before November 8: how many had begun.')
  await expect(page.locator('.graph-from')).toHaveCount(1)
  await expect(page.getByText('2 issues were permanently removed from Trash and aren’t counted here.')).toBeVisible()
  await expect(page.locator('.course-says')).toHaveText('Work is added faster than it’s completed. In the last 8 weeks, 24 issues were added and 12 were finished. At this rate, the work won’t finish.')
  await graph(page).focus()
  await page.keyboard.press('Home')
  await expect(graph(page)).toHaveAttribute('aria-valuetext', 'Monday, October 19: 28 in all, unknown: begun, 0 done, unknown: not begun')
  await enter(page, 'Show as a table')
  await expect(page.getByRole('row', { name: /Oct 19/ })).toHaveText('Oct 1928Unknown0Unknown')
  await expect(page.locator('.graph-key')).toHaveText('Unknown before November 8: how many had begun.')
})

/** Goes to a button in the list of milestones as the keys do: into the list, down to its line, and along it. The list is
    one stop for Tab. A focus that comes from anywhere else goes to the line where it was last. */
async function walkToRow(page: Page, name: string) {
  const rows = steps(page).getByRole('row')
  const at = await rows.evaluateAll((all, name) => all.findIndex((row) => [...row.querySelectorAll('button')].some((one) => one.getAttribute('aria-label') === name)), name)
  await rows.first().focus()
  for (let i = 0; i < at; i += 1) await page.keyboard.press('ArrowDown')
  await expect(rows.nth(at)).toBeFocused()
}

async function walkTo(page: Page, name: string) {
  await walkToRow(page, name)
  for (let i = 0; i < 6 && !(await button(page, name).evaluate((it) => it === document.activeElement)); i += 1) await page.keyboard.press('Tab')
  await expect(button(page, name)).toBeFocused()
}

test('a milestone says until when it is and how far it has come, and the present one is named', async ({ page }) => {
  await open(page, 'ProjectPlan')
  await expect(steps(page).getByRole('row')).toHaveText([
    'One agent for each issueFinished on December 414 of 14 done',
    'Everything out of the other trackerNowDue Friday, December 189 of 16 done, 6 begun',
    'Undo and checks that holdDue January 83 of 9 done',
    'The board without a mouseIn January1 of 5 done',
  ])
  await expect(steps(page)).toContainText('1 of 4 finished')
  await expect(steps(page).getByRole('img', { name: 'Current milestone' })).toHaveCount(1)
  for (const number of ['9 of 16 done', '6 begun']) {
    await walkTo(page, `${number} in Everything out of the other tracker: show the issues`)
    await page.keyboard.press('Enter')
  }
  expect(await called(page)).toEqual(['onShow milestone 2 all now', 'onShow milestone 2 begun now'])
})

test('a milestone is added, changed and moved right there, and a month means its last day', async ({ page }) => {
  await open(page, 'ProjectPlan')
  await enter(page, 'Add a milestone')
  const name = page.getByRole('textbox', { name: 'Name' })
  await expect(name).toBeFocused()
  // What was emptied again leaves nothing to go on with.
  await name.fill('Bring')
  await name.fill('')
  await enter(page, 'Cancel')
  await enter(page, 'Add a milestone')
  await name.fill('Bring old comments across')
  await enter(page, 'Set a due date')
  await page.getByRole('combobox', { name: 'Enter a date' }).or(page.getByRole('textbox', { name: 'Enter a date' })).fill('Feb 3')
  await page.keyboard.press('Enter')
  await page.getByRole('radio', { name: 'Month' }).click()
  // Esc and Cancel leave it, and what was written is still there.
  for (const leave of [() => name.press('Escape'), () => enter(page, 'Cancel')]) {
    await leave()
    await enter(page, 'Resume milestone draft')
    await expect(name).toHaveValue('Bring old comments across')
  }
  // The name, day and precision go together and come back as one draft.
  await enter(page, 'Cancel')
  await enter(page, 'Discard')
  await expect(button(page, 'Add a milestone')).toBeVisible()
  await expect(page.locator('.toasts')).toContainText('Draft discarded')
  await enter(page, 'Undo')
  await enter(page, 'Resume milestone draft')
  await name.press('Enter')
  await expect(steps(page).getByRole('row')).toHaveCount(5)
  await expect(steps(page).getByRole('row').last()).toContainText('In February')

  await walkToRow(page, 'More about Undo and checks that hold')
  await page.keyboard.press('Shift+F10')
  await page.getByRole('menuitem', { name: 'Edit' }).click()
  await page.getByRole('textbox', { name: 'Name' }).fill('Undo that holds')
  await enter(page, 'Save')
  await expect(steps(page).getByRole('row').nth(2)).toContainText('Undo that holds')
  await expect(steps(page).getByRole('row').nth(2)).toBeFocused()

  // The grip takes it, the arrows lead to the place, and Enter puts it there.
  await button(page, 'Move One agent for each issue').focus()
  const place = page.locator(':focus')
  await page.keyboard.press('Enter')
  await expect(place).toHaveAttribute('aria-label', /^Insert /)
  const began = await place.getAttribute('aria-label')
  await page.keyboard.press('ArrowDown')
  await expect(place).not.toHaveAttribute('aria-label', began ?? '')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  expect((await called(page)).slice(0, 2)).toEqual(['onSaveMilestone new Bring old comments across  2027-02-28 month', 'onSaveMilestone 3 Undo that holds  2027-01-08 day'])
  expect((await called(page)).at(-1)).toMatch(/^onMoveMilestone 1 /)
})

test('a milestone that changes in another window while it is written here says so, and keeps both words', async ({ page }) => {
  await open(page, 'ProjectPlan')
  const edit = async () => {
    // The page draws what somebody else changed a moment later.
    await expect(button(page, /^More about/)).toHaveCount(1)
    await button(page, /^More about/).click()
    await page.getByRole('menuitem', { name: /edit/i }).click()
  }
  const name = page.getByRole('textbox', { name: 'Name' })
  const planned = await shown(page)
  const they = (words: string) => others(page, { planned: { ...planned, steps: planned.steps.slice(0, 1).map((one) => ({ ...one, name: words })) } })
  await they('One agent')
  await edit()
  await name.fill('Mine')
  await they('Theirs')
  await expect(steps(page).getByRole('alert')).toHaveText('This milestone changed in another window. Saved changes: the name “Theirs”')
  // Enter is for the words as they stood. Only the button replaces what is there now.
  await name.press('Enter')
  expect(await called(page)).toEqual([])
  // The keys rest for 0.4 seconds after a line came by itself.
  await page.waitForTimeout(500)
  await enter(page, 'Keep current')
  await expect(name).toHaveValue('Theirs')
  await expect(name).toBeFocused()
  // They rest once more, because the line went.
  await page.waitForTimeout(500)
  await enter(page, 'Undo')
  await expect(name).toHaveValue('Mine')
  await expect(steps(page).getByRole('alert')).toContainText('the name “Theirs”')
  await they('Theirs again')
  await expect(steps(page).getByRole('alert')).toBeVisible()
  await page.waitForTimeout(500)
  await enter(page, 'Use mine')
  await expect.poll(() => called(page)).toEqual(['onSaveMilestone 1 Mine  2026-12-06 day'])

  // Its form goes with it. The words stay, to be read and copied.
  await edit()
  await name.fill('Written in vain')
  await others(page, { planned: { ...planned, steps: [] } })
  await expect(page.getByRole('region', { name: 'Unsent draft' })).toContainText('Written in vain')
})

test('what the project is for is written where it stands, and saved when its field is left', async ({ page }) => {
  await open(page, 'ProjectBare')
  await enter(page, 'Add project goal')
  const field = page.getByRole('textbox', { name: 'Project goal' })
  await expect(field).toBeFocused()
  await field.fill('Everybody finds what they look for.')
  await field.press('Escape')
  expect(await called(page)).toEqual(['onGoal Everybody finds what they look for.'])
  await expect(page.locator('.overview-goal')).toContainText('Everybody finds what they look for.')
  // Nobody counts from day to day yet, so it says how it stands now.
  await enter(page, '3 of 11 done in Claims and status: show the issues')
  expect((await called(page)).at(-1)).toBe('onShow project 1 all now')
})

test('a draft stands where the latest update does, and is published there', async ({ page }) => {
  await open(page, 'ProjectStepAdd')
  const draft = page.getByRole('region', { name: 'Unpublished update' })
  await expect(draft).toContainText('Drafted by agent-e · 2 more issues completed since then')
  await expect(page.getByRole('region', { name: 'Latest update', exact: true })).toHaveCount(0)
  await enter(page, 'Publish')
  await expect(page.getByRole('region', { name: 'Latest update', exact: true })).toBeVisible()
  expect((await called(page))[0]).toMatch(/^onPublish 2 on_track: /)
})

test('a milestone that goes away gives the focus to the next one, and one that moves keeps it', async ({ page }) => {
  await open(page, 'ProjectPlan')
  const number = '3 of 9 done in Undo and checks that hold: show the issues'
  await walkTo(page, number)
  const planned = await shown(page)
  await others(page, { planned: { ...planned, steps: [...planned.steps].reverse() } })
  await expect(steps(page).getByRole('row').first()).toContainText('The board without a mouse')
  await expect(button(page, number)).toBeFocused()
  await others(page, { planned: { ...planned, steps: [...planned.steps].reverse().filter(({ id }) => id !== 3) } })
  await expect(steps(page).getByRole('row')).toHaveCount(3)
  await expect(steps(page).getByRole('row').filter({ hasText: 'Everything out of the other tracker' })).toBeFocused()
})

test('a number that somebody else brings to nothing leaves the focus where it stood', async ({ page }) => {
  await open(page, 'ProjectPlan')
  await walkTo(page, '6 begun in Everything out of the other tracker: show the issues')
  const planned = await shown(page)
  const none = planned.steps.map((step) => (step.id === 2 ? { ...step, begun: 0 } : step))
  await others(page, { planned: { ...planned, steps: none } })
  await expect(steps(page).getByRole('row').nth(1)).toBeFocused()

  // In the table too: there a 0 is only a 0. The keys rest for a moment, and a press doesn't.
  await button(page, 'Show as a table').click()
  await button(page, '6 begun, Wednesday, December 16, today: show the issues').focus()
  const sum = (issues: number) => ({ issues, points: issues, without: 0 })
  await others(page, { course: { needs: 3, pace: 'nothing_left', flow: { begun_known_from: null, emptied: 0, points: [{ day: '2026-12-16', all: sum(44), begun: sum(0), done: sum(44) }] } } })
  await expect(page.locator('.course-says')).toHaveText('All issues are done.')
  await expect(page.getByRole('row', { name: /^Today/ })).toBeFocused()
})

test('the graph, a day of its table and a number of the update leave the focus in their place', async ({ page }) => {
  const course = page.getByRole('region', { name: 'Issues, week by week' })
  await open(page, 'ProjectPlan')
  await graph(page).focus()
  await others(page, { course: null })
  await expect(course).toBeFocused()

  await open(page, 'ProjectPlan')
  await enter(page, 'Show as a table')
  await button(page, '20 done, Sunday, November 29: show the issues').focus()
  const sum = (issues: number) => ({ issues, points: issues, without: 0 })
  await others(page, { course: { needs: 3, pace: 'nothing_left', flow: { begun_known_from: null, emptied: 0, points: [{ day: '2026-12-16', all: sum(44), begun: sum(0), done: sum(44) }] } } })
  await expect(page.getByRole('table')).toBeFocused()

  await button(page, '44 done, Wednesday, December 16, today: show the issues').focus()
  await others(page, { course: null })
  await expect(course).toBeFocused()

  await button(page, '1 stuck, December 7 to 13: show the issues').focus()
  await others(page, { update: { id: 2, health: 'on_track', text: 'It goes on.', drafted_by: 'owner', published_by: 'owner', at: Date.UTC(2026, 11, 16, 12), facts: { from: Date.UTC(2026, 11, 7, 12), to: Date.UTC(2026, 11, 13, 12), done: ['TST-1'], added: [], canceled: [], sent_back: [], stuck: [], waits_for_owner: [], worked: 0 } } })
  await expect(page.getByRole('region', { name: 'Latest update', exact: true }).getByRole('list')).toBeFocused()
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
  await button(page, 'Write update…').focus()
  await others(page, { update: { id: 1, health: 'off_track', text: 'It waits.', drafted_by: 'owner', published_by: 'owner', at: Date.UTC(2026, 11, 16, 12), facts: { from: 0, to: 0, done: [], added: [], canceled: [], sent_back: [], stuck: [], waits_for_owner: ['TST-1'], worked: 0 } } })
  const update = page.getByRole('region', { name: 'Latest update', exact: true })
  await expect(update).toContainText('Off track')
  await expect(update).toContainText('Written by you')
  await expect(update.getByRole('listitem')).toHaveText(['0 done', '0 added', '1 waiting on you'])
  await expect(button(page, 'Write update…')).toBeFocused()
})

test('an update keeps apart what somebody said, the words, and what was counted', async ({ page }) => {
  await open(page, 'ProjectPlan')
  const update = page.getByRole('region', { name: 'Latest update', exact: true })
  await expect(update).toContainText('Monday')
  await expect(update.locator('.health')).toHaveText('At risk')
  await expect(update).toContainText('Written by agent-e, published by you')
  await expect(update.getByRole('heading', { name: 'Counted by Nonlinear, December 7 to 13' })).toBeVisible()
  await expect(update.getByRole('listitem')).toHaveText(['3 done', '2 added', '1 sent back', '1 stuck'])
  await enter(page, '2 added, December 7 to 13: show the issues')
  await enter(page, 'Write update…')
  expect(await called(page)).toEqual(['onShowIssues Added, December 7 to 13: TST-41, TST-42', 'onWriteUpdate'])
  await open(page, 'ProjectPlanNew')
  await expect(update).toContainText('No updates yet.')
  await expect(steps(page).getByRole('heading', { name: 'No milestones yet' })).toBeVisible()
  await expect(button(page, 'Add a milestone')).toBeVisible()
})

test('a published "On track" update keeps the late milestone that stood beside it', async ({ page }) => {
  await open(page, 'ProjectPlan')
  const facts = { from: Date.UTC(2026, 11, 7, 12), to: Date.UTC(2026, 11, 13, 12), done: ['TST-1'], added: [], canceled: [], sent_back: [], stuck: [], waits_for_owner: [], worked: 0 }
  const late = [{ id: 2, name: 'Everything out of the other tracker', due_on: '2026-12-13', due_by: 'day', all: 16, done: 12 }]
  await others(page, { update: { id: 2, health: 'on_track', text: 'It goes on.', drafted_by: 'agent-e', published_by: 'owner', at: Date.UTC(2026, 11, 16, 12), late_steps: late, facts } })
  const update = page.getByRole('region', { name: 'Latest update', exact: true })
  await expect(update.locator('.update-late')).toHaveText('The milestone Everything out of the other tracker was due on December 13. 4 of 16 issues still open.')
  await others(page, { update: { id: 2, health: 'at_risk', text: 'It goes on.', drafted_by: 'agent-e', published_by: 'owner', at: Date.UTC(2026, 11, 16, 12), late_steps: late, facts } })
  await expect(update.locator('.update-late')).toHaveCount(0)
})

test('the forecast gives the focus to Milestones when the project goes back to planned, and the keys rest', async ({ page }) => {
  await open(page, 'ProjectPlan')
  const planned = await shown(page)
  await enter(page, /^More options/)
  await page.getByRole('radio', { name: '3 weeks' }).focus()
  // Try the key in the page itself, before the pause can end on a busy Mac.
  const next: object = { ...planned, project: { ...planned.project, state: 'planned' } }
  const heard = await page.evaluate(async (planned) => {
    window.dispatchEvent(new CustomEvent('gallery-others', { detail: { planned } }))
    while (document.querySelector('.course-more')) await new Promise((go) => { setTimeout(go) })
    return document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', bubbles: true, cancelable: true }))
  }, next)
  await expect(steps(page)).toBeFocused()
  expect(heard).toBe(false)
})

test('when the numbers go, the forecast and its open question give the focus to the week by week section', async ({ page }) => {
  for (const ask of [false, true]) {
    await open(page, 'ProjectPlan')
    await button(page, /^More options/).focus()
    if (ask) {
      await page.keyboard.press('Enter')
      await page.getByRole('radio', { name: 'Other…' }).click()
      await expect(page.getByRole('textbox', { name: 'Full weeks' })).toBeFocused()
    }
    await others(page, { course: null })
    await expect(page.getByRole('region', { name: 'Issues, week by week' })).toBeFocused()
  }
})

test('the added issues leave the focus in their section, and a planned project still takes an update', async ({ page }) => {
  await open(page, 'ProjectGrows')
  await button(page, 'Show 24 added issues').focus()
  await others(page, { sayAfter: null })
  await expect(page.getByRole('region', { name: 'Issues, week by week' })).toBeFocused()
  const planned = await shown(page)
  await button(page, 'Write update…').focus()
  await others(page, { planned: { ...planned, project: { ...planned.project, state: 'planned' } } })
  await expect(page.getByText('Planned', { exact: true }).first()).toBeVisible()
  await expect(button(page, 'Write update…')).toBeFocused()
})

test('Add a milestone leaves the focus at Milestones when the last one goes or the first arrives', async ({ page }) => {
  await open(page, 'ProjectPlan')
  const planned = await shown(page)
  for (const next of [[], planned.steps]) {
    await button(page, 'Add a milestone').focus()
    await others(page, { planned: { ...planned, steps: next } })
    await expect(steps(page)).toBeFocused()
  }
})

test('how far ahead it reckons stays reachable once the project is old enough', async ({ page }) => {
  await open(page, 'ProjectPlan')
  await expect(page.locator('.course-says')).toContainText('At the pace of the last 8 weeks')
  const more = button(page, /^More options/)
  await expect(more).toHaveAttribute('aria-expanded', 'false')
  await enter(page, /^More options/)
  const after = page.getByRole('radiogroup', { name: 'Estimate a finish date after' })
  await expect(after.getByRole('radio', { name: '3 weeks' })).toBeChecked()
  await after.getByRole('radio', { name: 'Never' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('.course-says')).toHaveCount(0)
  expect(await called(page)).toEqual(['onSayAfter never'])
})

const pick = async (page: Page, what: string, choice: string) => {
  await button(page, new RegExp(`${what}$`)).focus()
  await page.keyboard.press('Enter')
  await take(page, choice)
}

test('what is set is chosen here, and says what stood there', async ({ page }) => {
  await open(page, 'ProjectPlan')
  const facts = page.locator('.project-facts')
  await expect(facts.locator('dt')).toHaveText(['State', 'Lead', 'Start date', 'End date', 'Depends on', 'Blocks'])
  await expect(facts.getByRole('link', { name: 'Phone app' })).toHaveAttribute('href', '#project-2')
  await pick(page, 'State', 'Paused')
  await expect(facts.locator('dd').first()).toHaveText(/Paused/)
  await pick(page, 'Lead', 'No lead')
  await expect(facts.locator('dd').nth(1)).toHaveText(/No lead/)
  await enter(page, 'Start date: October 19')
  await page.keyboard.type('Oct 26 2026')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await expect(button(page, 'Start date: October 26')).toBeFocused()
  expect(await called(page)).toEqual(['onState paused from started', 'onLead nobody from agent-e', 'onDays 2026-10-26 to 2027-01-29 from 2026-10-19 to 2027-01-29'])
})

test('a beginning after the end takes the end away, and both go in one change', async ({ page }) => {
  await open(page, 'ProjectPlan')
  await enter(page, 'Start date: October 19')
  await page.keyboard.type('Feb 20 2027')
  await page.keyboard.press('Enter')
  expect(await called(page)).toEqual(['onDays 2027-02-20 to none from 2026-10-19 to 2027-01-29'])
  await page.keyboard.press('Escape')
  await expect(button(page, 'End date: No date')).toBeVisible()
  // And no end is taken that comes before the beginning.
  await enter(page, 'End date: No date')
  await page.keyboard.type('Jan 5 2027')
  await page.keyboard.press('Enter')
  await expect(page.getByText('That’s before the start date.')).toBeVisible()
  expect(await called(page)).toHaveLength(1)
})

test('a day that is only a month is one until another day is picked', async ({ page }) => {
  await open(page, 'ProjectPlan')
  const planned = await shown(page)
  await others(page, { planned: { ...planned, due_by: 'month', project: { ...planned.project, due_on: '2027-03-31' } } })
  await expect(button(page, 'End date: In March')).toBeVisible()
  await enter(page, 'Start date: October 19')
  await page.keyboard.type('Oct 26 2026')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await expect(button(page, 'Start date: October 26')).toBeVisible()
  await expect(button(page, 'End date: In March')).toBeVisible()
})

test('two choices right after each other: the second goes on from the first', async ({ page }) => {
  await open(page, 'ProjectPlan', { answers: 'never' })
  await pick(page, 'State', 'Paused')
  await expect(page.locator('.project-facts dd').first()).toHaveText(/Paused/)
  await pick(page, 'State', 'Completed')
  expect(await called(page)).toEqual(['onState paused from started', 'onState completed from paused'])
})

test('two days chosen in one small window: the second goes on from the first', async ({ page }) => {
  await open(page, 'ProjectPlan', { answers: 'never' })
  await enter(page, 'Start date: October 19')
  await page.keyboard.type('Oct 26 2026')
  await page.keyboard.press('Enter')
  const to = page.getByRole('dialog').getByRole('textbox', { name: 'To', exact: true })
  await expect(to).toBeFocused()
  await to.fill('Feb 15 2027')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(await called(page)).toEqual([
    'onDays 2026-10-26 to 2027-01-29 from 2026-10-19 to 2027-01-29',
    'onDays 2026-10-26 to 2027-02-15 from 2026-10-26 to 2027-01-29',
  ])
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
  await enter(page, /Depends on$/)
  await expect(page.getByRole('option', { name: /Phone app/ })).toHaveAttribute('aria-disabled', 'true')
  await expect(page.getByRole('option', { name: /Phone app/ })).toContainText('Blocks')
  await page.getByRole('option', { name: 'Look and feel' }).click()
  // One that is finished holds nobody back.
  await expect(page.getByRole('option', { name: 'Pull requests' })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(page.locator('.project-facts dd').nth(4)).toHaveText(/Look and feel$/)
  expect(await called(page)).toEqual(['onWaitsFor 3 on'])
})

test('while Nonlinear doesn’t answer nothing changes, and each thing says why', async ({ page }) => {
  await open(page, 'ProjectPlan', { off: '1' })
  await enter(page, '6 begun in Everything out of the other tracker: show the issues')
  await enter(page, 'Write update…')
  await expect(page.getByRole('tooltip')).toHaveText('Unavailable while Nonlinear isn’t responding')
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

test('in the smallest window the page is never drawn in its wide form first', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 640 })
  // Each frame until the page stands there: whether what only the narrow page has is missing in it.
  await page.addInitScript(() => {
    const seen: boolean[] = []
    Object.assign(window, { seen })
    const look = () => {
      if (document.querySelector('.overview')) seen.push(document.querySelector('.update-short') !== null)
      if (seen.length < 5) requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
  })
  await open(page, 'ProjectPlan')
  await expect.poll(() => page.evaluate(() => (window as unknown as { seen: boolean[] }).seen)).toEqual([true, true, true, true, true])
})

test('a window that gets wider keeps the focus at the latest update', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 640 })
  await open(page, 'ProjectPlan')
  await button(page, 'Read the update').focus()
  await page.setViewportSize({ width: 1440, height: 900 })
  await expect(button(page, 'Read the update')).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Latest update', exact: true })).toBeFocused()
})

test('without anything in the graph there is no button for its table', async ({ page }) => {
  await open(page, 'ProjectPlan')
  await expect(button(page, 'Show as a table')).toBeVisible()
  const sum = { issues: 0, points: 0, without: 0 }
  await others(page, { course: { needs: 3, pace: 'nothing_left', flow: { begun_known_from: null, emptied: 0, points: ['2026-12-15', '2026-12-16'].map((day) => ({ day, all: sum, begun: sum, done: sum })) } } })
  await expect(page.getByText('Add an issue to see weekly progress here.')).toBeVisible()
  await expect(button(page, /^Show as a/)).toHaveCount(0)
})

test('a milestone that was finished stays finished when all of its issues go', async ({ page }) => {
  await open(page, 'ProjectPlan')
  const planned = await shown(page)
  const [first] = planned.steps
  await expect(steps(page).getByRole('row').first()).toContainText('Finished on')
  await others(page, { planned: { ...planned, steps: planned.steps.map((step) => (step.id === first?.id ? { ...step, all: 0, begun: 0, done: 0 } : step)) } })
  const line = steps(page).getByRole('row').first()
  await expect(line).toContainText('No issues left')
  await expect(line).toContainText('Finished on')
  await expect(line).not.toContainText('Now')
  await expect(steps(page).getByRole('row').nth(1)).toContainText('Now')
  await expect(steps(page)).toContainText('1 of 4 finished')
})

test('a project that is over is neither waited for nor waits', async ({ page }) => {
  await open(page, 'ProjectPlan')
  const facts = page.locator('.project-facts dd')
  await expect(facts.nth(5)).toContainText('Phone app')
  const planned = await shown(page)
  const other = (id: number, name: string, state: string, waits_for: number[]) => ({ ...planned, steps: [], waits_for, project: { ...planned.project, id, name, state } })
  await others(page, { planned: { ...planned, waits_for: [3] }, others: [other(2, 'Phone app', 'canceled', [1]), other(3, 'Look and feel', 'canceled', []), other(4, 'Pull requests', 'started', [])] })
  await expect(facts.nth(5)).toHaveText('None')
  await expect(facts.nth(4)).toContainText('None')
  // Another choice there leaves the one that is over as it is.
  await enter(page, /Depends on$/)
  await expect(page.getByRole('option')).toHaveCount(1)
  await page.getByRole('option', { name: 'Pull requests' }).click()
  expect(await called(page)).toEqual(['onWaitsFor 4 on'])
  await page.keyboard.press('Escape')
  await expect(facts.nth(4)).toHaveText(/Pull requests$/)
  await page.getByRole('button', { name: /Depends on$/ }).focus()
  await page.keyboard.press('Enter')
  await page.getByRole('option', { name: 'Pull requests' }).press('Enter')
  await expect.poll(() => called(page)).toEqual(['onWaitsFor 4 on', 'onWaitsFor 4 off'])
})

test('in the smallest window the latest update is one line, and leads to all of it', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 640 })
  await open(page, 'ProjectPlan')
  const short = page.getByRole('region', { name: 'Latest update summary' })
  await expect(short).toHaveText('At riskYou, on MondayRead the update')
  expect((await short.boundingBox())?.y).toBeLessThan((await steps(page).boundingBox())?.y ?? 0)
  expect((await page.locator('.graph-area').boundingBox())?.height).toBe(104)
  await enter(page, 'Read the update')
  const whole = page.getByRole('region', { name: 'Latest update', exact: true })
  await expect(whole).toBeFocused()
  await expect(whole.getByText('Written by agent-e, published by you')).toBeInViewport()

  // While a draft waits, the line is about that one, and leads there.
  await open(page, 'ProjectStepAdd')
  await expect(short).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Draft update summary' })).toHaveText('DraftAwaiting publicationRead the draft')
  await enter(page, 'Read the draft')
  await expect(page.getByRole('region', { name: 'Unpublished update' })).toBeFocused()
})

test.describe('with a finger', () => {
  test.use({ hasTouch: true })

  test('two quick taps on the graph open its issues once, while VoiceOver, Enter and a later tap still open them', { tag: '@clock' }, async ({ page }) => {
    await open(page, 'ProjectPlan')
    const plot = graph(page)
    // In the page itself: from here two taps can come too far apart on a Mac that is busy.
    const taps = (gap: number, places: readonly number[] = [0.5, 0.5]) => plot.evaluate(async (it, { gap, places }) => {
      const { x, y, width, height } = it.getBoundingClientRect()
      for (const [i, share] of places.entries()) {
        const at = { bubbles: true, cancelable: true, pointerType: 'touch', pointerId: 1, isPrimary: true, button: 0, clientX: x + width * share, clientY: y + height / 2 }
        it.dispatchEvent(new PointerEvent('pointerdown', { ...at, buttons: 1 }))
        it.dispatchEvent(new PointerEvent('pointerup', at))
        it.dispatchEvent(new PointerEvent('click', { ...at, detail: 1 }))
        if (i < places.length - 1) await new Promise((go) => { setTimeout(go, gap) })
      }
    }, { gap, places })

    await taps(100)
    expect(await called(page)).toHaveLength(1)

    // Right after a double tap, VoiceOver (detail === 0) and Enter are never a second half.
    await plot.evaluate((it) => { (it as HTMLElement).click() })
    await plot.evaluate((it) => {
      const { left, top, width, height } = it.getBoundingClientRect()
      it.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: left + width / 2, clientY: top + height / 2 }))
    })
    await plot.focus()
    await page.keyboard.press('Enter')
    expect(await called(page)).toHaveLength(4)

    await page.waitForTimeout(700)
    await taps(700)
    expect(await called(page)).toHaveLength(6)
    await page.waitForTimeout(700)
    await taps(100, [0.1, 0.9])
    expect(await called(page)).toHaveLength(8)
  })
})
