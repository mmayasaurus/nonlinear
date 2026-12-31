import { expect, type Page } from '@playwright/test'
import { repeats } from '../src/gallery/planning-samples.ts'
import { button, called, enter, expectGood, expectGoodInside, looks, open, others, smallLooks, take, test } from './planning.ts'

// The issues of a team that come back by themselves.

for (const look of looks) {
  test(`${look.theme}, ${look.mode}, ${String(look.size.width)} wide: every state can be read, and fits`, async ({ page }) => {
    test.slow()
    await expectGood(page, look, ['Recurring', 'RecurringNone', 'RecurringNew'])
  })
}

const list = (page: Page) => page.getByRole('list', { name: 'Recurring issues' })
const line = (page: Page, name: string) => list(page).getByRole('listitem').filter({ hasText: name })
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Set up recurring issue' })
const next = (page: Page) => dialog(page).getByRole('status').filter({ hasText: /./ }).first()
const part = (page: Page, name: string) => dialog(page).getByRole('group', { name, exact: true })
const saved = async (page: Page) => {
  const all = (await called(page)).filter((one) => one.startsWith('onSave'))
  expect(all).toHaveLength(1)
  return JSON.parse(/\{.*\}/.exec(all[0] ?? '')?.[0] ?? '{}') as Record<string, unknown>
}
const press = async (page: Page, name: string, key = 'Enter') => {
  await dialog(page).getByRole('button', { name, exact: true }).focus()
  await page.keyboard.press(key)
}

for (const { size: window, ...look } of smallLooks) {
  test(`${look.theme}, ${look.mode}: all that can be chosen can be read, and fits`, async ({ page }) => {
    await page.setViewportSize(window)
    await open(page, 'Recurring', look)
    await enter(page, 'More about Bring the libraries up to date')
    await take(page, 'Edit schedule…', 'menuitem')
    await expectGoodInside(page)
    await part(page, 'Every').getByRole('button', { name: /Every$/ }).focus()
    await page.keyboard.press('Enter')
    await take(page, 'month')
    await expectGoodInside(page)
    await part(page, 'Every').getByRole('button', { name: /Every$/ }).focus()
    await page.keyboard.press('Enter')
    await take(page, 'Other…')
    await page.getByRole('textbox', { name: 'How many' }).fill('300')
    await dialog(page).getByRole('radio', { name: 'Same assignee' }).focus()
    await page.keyboard.press('Space')
    await expectGoodInside(page)
  })
}

test('a press beside the dialog leaves it open, with all that was chosen', async ({ page }) => {
  await open(page, 'Recurring')
  await enter(page, 'Add recurring issue')
  await expect(dialog(page)).toBeVisible()
  await page.mouse.click(5, 5)
  // Long enough for it to fade away.
  await page.waitForTimeout(500)
  await expect(dialog(page)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog(page)).toHaveCount(0)
})

test('each line says when it comes next, or why it doesn’t', async ({ page }) => {
  await open(page, 'Recurring')
  await expect(line(page, 'Look through the open questions')).toContainText('Every weekday at 9:00 AM')
  await expect(line(page, 'Look through the open questions')).toContainText('Next issue: Tomorrow')
  await expect(line(page, 'Look through the open questions')).toContainText('Assigned in rotation to agent-a, agent-b and agent-d')
  await expect(line(page, 'Try a backup out')).toContainText('The first Monday of each month')
  await expect(line(page, 'Try a backup out')).toContainText('TST-38 has been open since December 7. The schedule resumes when it closes.')
  await expect(line(page, 'Try a backup out').locator('.repeat-day')).toHaveText('Waiting')
  await expect(line(page, 'Tidy up old worktrees').locator('.repeat-day')).toHaveText('Stopped')
  await expect(line(page, 'Tidy up old worktrees')).toContainText('The template is in Trash. Restore it or choose another.')
  await expect(line(page, 'Bring the libraries up to date')).toContainText('Every second Monday at 8:00 AM')
  await expect(line(page, 'Bring the libraries up to date').locator('.repeat-day')).toHaveText('Next issue: December 28')
})

test('it stops and goes on again with its switch', async ({ page }) => {
  await open(page, 'Recurring')
  const turn = page.getByRole('switch', { name: 'Repeat “Bring the libraries up to date”' })
  await expect(turn).toBeChecked()
  await turn.focus()
  await page.keyboard.press('Space')
  await expect(turn).not.toBeChecked()
  await expect(line(page, 'Bring the libraries up to date').locator('.repeat-day')).toHaveText('Stopped')
  await page.keyboard.press('Space')
  await expect(turn).toBeChecked()
  await expect(turn).toBeFocused()
  expect(await called(page)).toEqual(['onTurn 4 false', 'onTurn 4 true'])
})

test('without its template it can’t be turned on, and says why', async ({ page }) => {
  await open(page, 'Recurring')
  const turn = page.getByRole('switch', { name: 'Repeat “Tidy up old worktrees”' })
  await turn.focus()
  await expect(turn).toHaveAccessibleDescription('Template in Trash')
  await page.keyboard.press('Space')
  await expect(turn).not.toBeChecked()
  expect(await called(page)).toEqual([])
})

test('a no of the server stands in the line, and the switch goes back', async ({ page }) => {
  await open(page, 'Recurring', { answers: 'no' })
  const turn = page.getByRole('switch', { name: 'Repeat “Bring the libraries up to date”' })
  await turn.focus()
  await page.keyboard.press('Space')
  await expect(line(page, 'Bring the libraries up to date')).toContainText('Not changed. The server said no.')
  await expect(turn).toBeChecked()
})

test('one is made now, and one goes to the trash: the next line has the focus', async ({ page }) => {
  await open(page, 'Recurring')
  await enter(page, 'More about Look through the open questions')
  await take(page, 'Create issue now', 'menuitem')
  await expect(line(page, 'Look through the open questions')).toContainText('TST-90 has been open since December 16.')
  await enter(page, 'More about Try a backup out')
  await take(page, 'Move to Trash', 'menuitem')
  await expect(list(page).getByRole('listitem')).toHaveCount(3)
  await expect(line(page, 'Tidy up old worktrees')).toBeFocused()
  expect(await called(page)).toEqual(['onMakeNow 1', 'onTrash 2'])
})

/** A recurring line goes away, and in the very moment in which it goes a key comes. Whether the page hears it. */
const hearsAKeyAfterRepeatGoes = (page: Page, key: string, trigger: 'others' | 'next') => page.evaluate(async ([id, how]) => {
  let hears = false
  const listen = () => { hears = true }
  document.addEventListener('keydown', listen)
  window.dispatchEvent(how === 'next' ? new CustomEvent('gallery-next') : new CustomEvent('gallery-others', { detail: { repeats: [] } }))
  while (document.querySelector(`.repeat[data-key="${id}"]`)) await new Promise((go) => { setTimeout(go) })
  await Promise.resolve()
  document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', bubbles: true, cancelable: true }))
  document.removeEventListener('keydown', listen)
  return hears
}, [key, trigger] as const)

test('only the owner’s own trash lets keys go on at once; a switch press or refused trash rests them when it goes elsewhere', async ({ page }) => {
  await open(page, 'Recurring')
  const turn = page.getByRole('switch', { name: 'Repeat “Bring the libraries up to date”' })
  await turn.focus()
  await page.keyboard.press('Space')
  await expect(turn).not.toBeChecked()
  expect(await hearsAKeyAfterRepeatGoes(page, '4', 'others')).toBe(false)

  await open(page, 'Recurring', { answers: 'wait' })
  await enter(page, 'More about Try a backup out')
  await take(page, 'Move to Trash', 'menuitem')
  await expect.poll(() => called(page)).toEqual(['onTrash 2'])
  await page.evaluate(() => { window.dispatchEvent(new CustomEvent('gallery-next', { detail: 'no' })) })
  await expect(line(page, 'Try a backup out')).toContainText('Schedule not moved to Trash. The server said no.')
  await expect(button(page, 'More about Try a backup out')).toBeFocused()
  expect(await hearsAKeyAfterRepeatGoes(page, '2', 'others')).toBe(false)

  await open(page, 'Recurring', { answers: 'wait' })
  await enter(page, 'More about Try a backup out')
  await take(page, 'Move to Trash', 'menuitem')
  await expect.poll(() => called(page)).toEqual(['onTrash 2'])
  await expect(button(page, 'More about Try a backup out')).toBeFocused()
  expect(await hearsAKeyAfterRepeatGoes(page, '2', 'next')).toBe(true)
  await expect(line(page, 'Tidy up old worktrees')).toBeFocused()
})

test('the sentence below the choices says the next three days, and who gets them', async ({ page }) => {
  await open(page, 'RecurringNew')
  await expect(next(page)).toHaveText('The next three dates are December 28, January 11 and January 25. agent-c gets the first issue, agent-a the second.')
  await part(page, 'Every').getByRole('button', { name: /Every$/ }).focus()
  await page.keyboard.press('Enter')
  await take(page, 'week')
  await expect(next(page)).toHaveText('The next three dates are December 28, January 4 and January 11. agent-c gets the first issue, agent-a the second.')
  await press(page, 'agent-c, first of 2')
  await take(page, 'Move later', 'menuitem')
  await expect(next(page)).toContainText('agent-a gets the first issue, agent-c the second.')
  await dialog(page).getByRole('radio', { name: 'Any available agent' }).focus()
  await page.keyboard.press('Space')
  await expect(next(page)).toContainText('Any available agent can claim it.')
  await press(page, 'Schedule issue')
  await expect(dialog(page)).toHaveCount(0)
  expect(await saved(page)).toEqual({ template: null, repeat: { every: { week: [1] }, each: 1, at: '08:00' }, first_on: '2026-12-28', due_after_days: 5, turns: [] })
})

test('a new one is made out of a template, by keyboard alone', async ({ page }) => {
  await open(page, 'Recurring')
  await enter(page, 'Add recurring issue')
  const save = dialog(page).getByRole('button', { name: 'Schedule issue' })
  await expect(next(page)).toHaveText('Choose an issue template.')
  await expect(save).toBeDisabled()
  await part(page, 'Template').getByRole('button').focus()
  await page.keyboard.press('Enter')
  await take(page, 'Read the notes of last month')
  // From tomorrow on, once a week on that day.
  await expect(part(page, 'Every').getByRole('button', { name: 'Thursday' })).toHaveAttribute('aria-pressed', 'true')
  await part(page, 'Every').getByRole('button', { name: 'Thursday' }).focus()
  await page.keyboard.press('Space')
  await expect(next(page)).toHaveText('Choose at least one day of the week.')
  await expect(save).toBeDisabled()
  await part(page, 'Every').getByRole('button', { name: 'Friday' }).focus()
  await page.keyboard.press('Space')
  await part(page, 'At').getByRole('button').focus()
  await page.keyboard.press('Enter')
  await page.keyboard.type('8:10 pm')
  await page.keyboard.press('Enter')
  await expect(part(page, 'At')).toContainText('8:10 PM')
  await dialog(page).getByRole('radio', { name: 'Same assignee' }).focus()
  await page.keyboard.press('Space')
  await expect(next(page)).toHaveText('Choose an assignee.')
  await part(page, 'Assignment').getByRole('button', { name: /Same assignee/ }).focus()
  await page.keyboard.press('Enter')
  await take(page, 'You')
  await expect(next(page)).toContainText('You get every issue.')
  await save.focus()
  await page.keyboard.press('Enter')
  await expect(dialog(page)).toHaveCount(0)
  await expect(list(page).getByRole('listitem')).toHaveCount(5)
  await expect(button(page, 'Add recurring issue')).toBeFocused()
  expect(await saved(page)).toEqual({ template: 4, repeat: { every: { week: [5] }, each: 1, at: '20:10' }, first_on: '2026-12-17', due_after_days: null, turns: ['owner'] })
})

test('once a month it comes on a date, or on a weekday, or on the last day', async ({ page }) => {
  await open(page, 'RecurringNew')
  await part(page, 'Every').getByRole('button', { name: /Every$/ }).focus()
  await page.keyboard.press('Enter')
  await take(page, 'month')
  await expect(part(page, 'Every').getByRole('button', { name: /Date$/ })).toContainText('28th')
  await part(page, 'Every').getByRole('button', { name: /Day or week of month$/ }).focus()
  await page.keyboard.press('Enter')
  await take(page, 'on the first')
  await expect(part(page, 'Every').getByRole('button', { name: /Weekday$/ })).toContainText('Monday')
  await press(page, 'Schedule issue')
  await expect(dialog(page)).toHaveCount(0)
  expect(await saved(page)).toMatchObject({ repeat: { every: { month_weekday: { nth: 1, weekday: 1 } }, each: 1 } })
})

test('any other number can be typed, and what is no number keeps it from being saved', async ({ page }) => {
  await open(page, 'RecurringNew')
  await part(page, 'Every').getByRole('button', { name: /Every$/ }).focus()
  await page.keyboard.press('Enter')
  await take(page, 'Other…')
  const count = page.getByRole('textbox', { name: 'How many' })
  await expect(count).toBeFocused()
  await count.fill('0')
  await expect(next(page)).toHaveText('Enter whole numbers within the allowed range.')
  await expect(dialog(page).getByRole('button', { name: 'Schedule issue' })).toBeDisabled()
  await count.fill('6')
  await part(page, 'Due date').getByRole('button').focus()
  await page.keyboard.press('Enter')
  await take(page, 'Other…')
  await page.getByRole('textbox', { name: 'How many days later' }).fill('30')
  await press(page, 'Schedule issue')
  await expect(dialog(page)).toHaveCount(0)
  expect(await saved(page)).toMatchObject({ repeat: { every: { week: [1] }, each: 6 }, due_after_days: 30 })
})

test('a no leaves the dialog open, with all that was chosen, and an answer on its way is asked for once', async ({ page }) => {
  await open(page, 'Recurring', { answers: 'no' })
  await enter(page, 'More about Bring the libraries up to date')
  await take(page, 'Edit schedule…', 'menuitem')
  await expect(part(page, 'Template')).toContainText('Bring the libraries up to date')
  await part(page, 'Every').getByRole('button', { name: 'Wednesday' }).focus()
  await page.keyboard.press('Space')
  await press(page, 'Save')
  await page.keyboard.press('Enter')
  await expect(dialog(page)).toContainText('Not saved. The server said no.')
  await expect(part(page, 'Every').getByRole('button', { name: 'Wednesday' })).toHaveAttribute('aria-pressed', 'true')
  expect((await called(page)).filter((one) => one.startsWith('onSave'))).toHaveLength(1)
  await page.keyboard.press('Escape')
  await expect(dialog(page)).toHaveCount(0)
  await expect(button(page, 'More about Bring the libraries up to date')).toBeFocused()
})

test('when the days aren’t known, it says so, and can be saved all the same', async ({ page }) => {
  await open(page, 'Recurring', { blind: '1' })
  await enter(page, 'More about Bring the libraries up to date')
  await take(page, 'Edit schedule…', 'menuitem')
  await expect(next(page)).toHaveText('The next three dates aren’t available yet. agent-c gets the first issue, agent-a the second.')
  await expect(dialog(page).getByRole('button', { name: 'Save' })).toBeEnabled()
})

test('nothing can be changed while Nonlinear doesn’t answer, and everything says why', async ({ page }) => {
  await open(page, 'Recurring', { off: '1' })
  const turn = page.getByRole('switch', { name: 'Repeat “Bring the libraries up to date”' })
  await turn.focus()
  await page.keyboard.press('Space')
  await expect(turn).toBeChecked()
  await enter(page, 'Add recurring issue')
  await expect(dialog(page)).toHaveCount(0)
  expect(await called(page)).toEqual([])
})

test('when nobody else can be added, Add gives the focus to the list of turns', async ({ page }) => {
  await open(page, 'Recurring')
  await enter(page, 'Add recurring issue')
  await dialog(page).getByRole('radio', { name: 'In rotation' }).click()
  await press(page, 'Add')
  await take(page, 'You', 'menuitem')
  await dialog(page).getByRole('button', { name: 'Add', exact: true }).focus()
  await others(page, { crew: [] })
  await expect(dialog(page).getByRole('list', { name: 'In rotation' })).toBeFocused()
})

test('Add one leaves the focus on the page when the list empties or fills', async ({ page }) => {
  await open(page, 'Recurring')
  for (const next of [[], repeats]) {
    await button(page, 'Add recurring issue').focus()
    await others(page, { repeats: next })
    await expect(page.locator('main')).toBeFocused()
  }
})

test('a list that is empty says what it is for', async ({ page }) => {
  await open(page, 'RecurringNone')
  await expect(page.getByRole('heading', { name: 'No recurring issues yet' })).toBeVisible()
  await enter(page, 'Add recurring issue')
  await expect(dialog(page)).toBeVisible()
  await others(page, { templates: [] })
  await expect(next(page)).toHaveText('Choose an issue template.')
})
