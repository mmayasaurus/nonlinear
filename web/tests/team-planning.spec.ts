import { expect, type Page } from '@playwright/test'
import { button, called, enter, expectGood, expectGoodInside, looks, open, others, smallLooks, take, test } from './planning.ts'

// What planning adds to the settings of a team.

for (const look of looks) {
  test(`${look.theme}, ${look.mode}, ${String(look.size.width)} wide: every state can be read, and fits`, async ({ page }) => {
    test.slow()
    await expectGood(page, look, ['TeamPlanning', 'TeamPlanningOff'])
  })
}

const part = (page: Page, name: string) => page.getByRole('group', { name, exact: true })
const pick = async (page: Page, what: RegExp, choice: string) => {
  await button(page, what).focus()
  await page.keyboard.press('Enter')
  await take(page, choice)
}
/** What was saved, without what stood there before. */
const saved = async (page: Page) =>
  (await called(page)).map((one) => {
    const [, what = '', to = '{}'] = /^(\w+) (\{.*?\}) from/.exec(one) ?? []
    return [what, JSON.parse(to) as Record<string, unknown>] as const
  })

for (const { size, ...look } of smallLooks) {
  test(`${look.theme}, ${look.mode}: what is folded, and what opens, can be read, and fits`, async ({ page }) => {
    await page.setViewportSize(size)
    await open(page, 'TeamPlanning', look)
    await page.getByRole('radio', { name: 'Me and agents…' }).focus()
    await page.keyboard.press('Space')
    await enter(page, /^More options/)
    await expect(page.locator('.team-more-line')).toHaveCount(5)
    await expectGoodInside(page, 'main')
    await enter(page, 'What an estimate is')
    await expectGoodInside(page)
    await page.keyboard.press('Escape')
    await page.getByRole('radio', { name: 'Any number' }).focus()
    await page.keyboard.press('Space')
    await enter(page, 'Suggest splitting above: 8')
    await expectGoodInside(page)
  })
}

test('all that planning brings stands there, and what hardly anybody needs is folded', async ({ page }) => {
  await open(page, 'TeamPlanning')
  await expect(part(page, 'Triage').getByRole('switch', { name: 'Triage' })).toBeChecked()
  await expect(page.getByRole('radio', { name: '1 2 3 5 8' })).toBeChecked()
  await expect(part(page, 'Cycles')).toContainText('Cycle length')
  await expect(page.getByRole('link', { name: /Templates/ })).toHaveCount(0)
  await enter(page, /^More options/)
  await expect(page.locator('.team-more-line')).toHaveText([
    'Templates6, one of them for your agents', 'Triage rules4 · 1 is turned off', 'Recurring issues4', 'Claim timeout with activity updates30 quiet minutes', 'TrashMove team to Trash…',
  ])
  await expect(page.getByRole('link', { name: /Recurring issues/ })).toHaveAttribute('href', '#recurring')
  await enter(page, 'What an estimate is')
  await expect(page.getByRole('dialog', { name: 'What an estimate is' })).toContainText('They don’t measure hours.')
})

test('what is off takes no room, and comes with one press', async ({ page }) => {
  await open(page, 'TeamPlanningOff')
  await expect(part(page, 'Triage').locator('.switch').first()).toHaveText('Off')
  await expect(part(page, 'Cycles').locator('.switch').first()).toHaveText('Off')
  await expect(page.locator('main')).not.toContainText('Suggest splitting issues above')
  await part(page, 'Cycles').getByRole('switch', { name: 'Cycles' }).focus()
  await page.keyboard.press('Space')
  await expect(part(page, 'Cycles')).toContainText('Starts on')
  await expect(part(page, 'Cycles').locator('.switch').first()).toHaveText('On')
  await expect(part(page, 'Cycles').getByRole('switch', { name: 'Cycles' })).toBeFocused()
  expect(await saved(page)).toMatchObject([['cycles', { on: true, weeks: 2, weekday: 1 }]])
})

for (const { what, is, on, then } of [
  { what: 'Triage', is: { triage: { on: false, agents_wait: true, sorters: [] } }, on: ['switch', 'What agents find waits there first'], then: ['switch', 'Triage'] },
  { what: 'Triage', is: { triage: { on: false, agents_wait: true, sorters: [] } }, on: ['radio', 'Only me'], then: ['switch', 'Triage'] },
  { what: 'Cycles', is: { cycles: { on: false, weeks: 2, weekday: 1, rest_weeks: 0, ahead: 2, adds_begun: false, adds_done: false } }, on: ['button', /Cycle length$/], then: ['switch', 'Cycles'] },
  { what: 'Estimates', is: { estimates: { scale: 'off', zero: false, longer: false, split_above: 5 } }, on: ['button', /Suggest splitting above$/], then: ['radio', 'Off'] },
  { what: 'Estimates', is: { estimates: { scale: 'any', zero: false, longer: false, split_above: 5 } }, on: ['button', /Suggest splitting above$/], then: ['radio', 'Any number'] },
] as const) {
  for (const isOpen of on[0] === 'button' ? [false, true] : [false]) {
    test(`${what}: what another window turns off gives the focus back from ${String(on[1])}${isOpen ? ' while its list is open' : ''} to ${then[1]}, and the keys rest`, async ({ page }) => {
      await open(page, 'TeamPlanning')
      const it = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: what }) })
      await it.getByRole(on[0], { name: on[1] }).focus()
      if (isOpen) {
        await page.keyboard.press('Enter')
        await expect(page.getByRole('listbox')).toBeVisible()
      }
      await others(page, is)
      const back = it.getByRole(then[0], { name: then[1], exact: true })
      await expect(back).toBeFocused()
      // What was meant for the control that went must not turn it on again.
      await page.keyboard.press('Space')
      expect(await saved(page)).toEqual([])
    })
  }
}

test('a longer cycle and a longer plan can be entered beside the presets', async ({ page }) => {
  await open(page, 'TeamPlanning')
  await pick(page, /Cycle length$/, 'Other…')
  await page.getByRole('textbox', { name: 'Weeks' }).fill('13')
  await page.getByRole('button', { name: 'Save', exact: true }).press('Enter')
  await pick(page, /Cycles to plan ahead$/, 'Other…')
  await page.getByRole('textbox', { name: 'Cycles ahead' }).fill('200')
  await page.keyboard.press('Enter')
  await expect(part(page, 'Cycles')).toContainText('13 weeks')
  await expect(part(page, 'Cycles')).toContainText('200 cycles')
})

test('two choices right after each other are both kept', async ({ page }) => {
  await open(page, 'TeamPlanning', { answers: 'never' })
  await pick(page, /Cycle length$/, '3 weeks')
  await pick(page, /Start day$/, 'Wednesday')
  await expect(part(page, 'Cycles')).toContainText('3 weeks')
  expect(await saved(page)).toMatchObject([['cycles', { weeks: 3, weekday: 1 }], ['cycles', { weeks: 3, weekday: 3 }]])
})

test('an agent may sort only after it was chosen, and then it says what that means', async ({ page }) => {
  await open(page, 'TeamPlanning')
  await page.getByRole('radio', { name: 'Me and agents…' }).focus()
  await page.keyboard.press('Space')
  await expect(part(page, 'Triage')).toContainText('The agent may accept an issue you would have declined.')
  expect(await called(page)).toEqual([])
  // There can be several, so the list stays open until Esc.
  await button(page, /Reviewers$/).focus()
  await page.keyboard.press('Enter')
  const list = page.getByRole('listbox')
  await list.getByRole('option', { name: 'agent-b', exact: true }).click()
  await expect(list).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(list).toHaveCount(0)
  await expect(button(page, /Reviewers$/)).toBeFocused()
  await expect(button(page, /Reviewers$/)).toContainText('agent-b')
  await page.getByRole('radio', { name: 'Only me' }).focus()
  await page.keyboard.press('Space')
  await expect(button(page, /Reviewers$/)).toHaveCount(0)
  expect(await saved(page)).toMatchObject([['triage', { sorters: ['agent-b'] }], ['triage', { sorters: [] }]])
})

test('an issue is too big above a step of the scale, above any number, or never', async ({ page }) => {
  await open(page, 'TeamPlanning')
  await pick(page, /Suggest splitting above$/, '13')
  await page.getByRole('radio', { name: 'XS to XL' }).focus()
  await page.keyboard.press('Space')
  await expect(button(page, /Suggest splitting above$/)).toContainText('XXL')
  await page.getByRole('radio', { name: 'Any number' }).focus()
  await page.keyboard.press('Space')
  await enter(page, 'Suggest splitting above: 13')
  await page.getByRole('textbox', { name: 'Suggest splitting above' }).fill('20')
  await page.keyboard.press('Enter')
  await enter(page, 'Suggest splitting above: 20')
  await enter(page, 'Never')
  await expect(button(page, 'Suggest splitting above: Never')).toBeFocused()
  await page.getByRole('radio', { name: 'Off' }).focus()
  await page.keyboard.press('Space')
  await expect(page.locator('main')).not.toContainText('Suggest splitting issues above')
  expect((await saved(page)).map(([, { scale, split_above }]) => [scale, split_above])).toEqual([
    ['fibonacci', 13], ['shirts', 13], ['any', 13], ['any', 20], ['any', null], ['off', null],
  ])
})

test('a no of the server stands below the line, and what was there comes back', async ({ page }) => {
  await open(page, 'TeamPlanning', { answers: 'no' })
  await part(page, 'Triage').getByRole('switch', { name: 'Triage' }).focus()
  await page.keyboard.press('Space')
  await expect(part(page, 'Triage')).toContainText('Couldn’t confirm this change. The server said no.')
  await expect(part(page, 'Triage').getByRole('switch', { name: 'Triage' })).toBeChecked()
})

test('nothing can be changed while Nonlinear doesn’t answer', async ({ page }) => {
  await open(page, 'TeamPlanning', { off: '1' })
  await part(page, 'Cycles').getByRole('switch', { name: 'Cycles' }).focus()
  await page.keyboard.press('Space')
  await page.getByRole('radio', { name: 'Off' }).focus()
  await page.keyboard.press('Space')
  await expect(page.getByRole('radio', { name: '1 2 3 5 8' })).toBeChecked()
  expect(await called(page)).toEqual([])
})

test('when Nonlinear stops answering while "Suggest splitting above" is open, Enter does not submit it', async ({ page }) => {
  await open(page, 'TeamPlanning')
  await page.getByRole('radio', { name: 'Any number' }).focus()
  await page.keyboard.press('Space')
  await enter(page, 'Suggest splitting above: 8')
  const dialog = page.getByRole('dialog', { name: 'Suggest splitting above' })
  const field = dialog.getByRole('textbox', { name: 'Suggest splitting above' })
  await field.fill('20')

  await others(page, { off: 'Unavailable while Nonlinear isn’t responding' })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Set limit' })).toHaveAccessibleDescription('Unavailable while Nonlinear isn’t responding')
  // It goes on taking letters, and only sending waits.
  await field.press('End')
  await page.keyboard.type('0')
  await expect(field).toHaveValue('200')
  await page.keyboard.press('Enter')
  await expect(dialog).toBeVisible()
  expect(await saved(page)).toMatchObject([['estimates', { scale: 'any', split_above: 8 }]])

  await others(page, { off: null })
  await expect(dialog.getByRole('button', { name: 'Set limit' })).toHaveAccessibleDescription('')
  await field.focus()
  await page.keyboard.press('Enter')
  await expect(dialog).toHaveCount(0)
  expect(await saved(page)).toMatchObject([
    ['estimates', { scale: 'any', split_above: 8 }],
    ['estimates', { scale: 'any', split_above: 200 }],
  ])
})
