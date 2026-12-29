import { expect, test, type Page } from '@playwright/test'
import { button, called, enter, expectGood, expectGoodInside, looks, open, others, smallLooks, take } from './planning.ts'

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
    await page.getByRole('radio', { name: 'One agent, too…' }).focus()
    await page.keyboard.press('Space')
    await enter(page, /^More options/)
    await expect(page.locator('.team-more-line')).toHaveCount(5)
    await expectGoodInside(page, 'main')
    await enter(page, 'What an estimate is')
    await expectGoodInside(page)
    await page.keyboard.press('Escape')
    await page.getByRole('radio', { name: 'Any number' }).focus()
    await page.keyboard.press('Space')
    await enter(page, 'Split it above: 8')
    await expectGoodInside(page)
  })
}

test('all that planning brings stands there, and what hardly anybody needs is folded', async ({ page }) => {
  await open(page, 'TeamPlanning')
  await expect(part(page, 'Triage').getByRole('switch', { name: 'On' })).toBeChecked()
  await expect(page.getByRole('radio', { name: '1 2 3 5 8' })).toBeChecked()
  await expect(part(page, 'Cycles')).toContainText('Each one takes')
  await expect(page.getByRole('link', { name: /Templates/ })).toHaveCount(0)
  await enter(page, /^More options/)
  await expect(page.locator('.team-more-line')).toHaveText([
    'Templates6, one of them for your agents', 'Triage rules4 · 1 is turned off', 'Recurring issues4', 'A claim ends after30 quiet minutes', 'TrashPut this team in the trash…',
  ])
  await expect(page.getByRole('link', { name: /Recurring issues/ })).toHaveAttribute('href', '#recurring')
  await enter(page, 'What an estimate is')
  await expect(page.getByRole('dialog', { name: 'What an estimate is' })).toContainText('It says nothing about hours.')
})

test('what is off takes no room, and comes with one press', async ({ page }) => {
  await open(page, 'TeamPlanningOff')
  await expect(page.getByRole('switch')).toHaveCount(2)
  await expect(page.locator('main')).not.toContainText('Split an issue')
  await part(page, 'Cycles').getByRole('switch', { name: 'On' }).focus()
  await page.keyboard.press('Space')
  await expect(part(page, 'Cycles')).toContainText('and begins on a')
  await expect(part(page, 'Cycles').getByRole('switch', { name: 'On' })).toBeFocused()
  expect(await saved(page)).toMatchObject([['cycles', { on: true, weeks: 2, weekday: 1 }]])
})

test('two choices right after each other are both kept', async ({ page }) => {
  await open(page, 'TeamPlanning', { answers: 'never' })
  await pick(page, /How long each one takes$/, '3 weeks')
  await pick(page, /The day on which it begins$/, 'Wednesday')
  await expect(part(page, 'Cycles')).toContainText('3 weeks')
  expect(await saved(page)).toMatchObject([['cycles', { weeks: 3, weekday: 1 }], ['cycles', { weeks: 3, weekday: 3 }]])
})

test('an agent may sort only after it was chosen, and then it says what that means', async ({ page }) => {
  await open(page, 'TeamPlanning')
  await page.getByRole('radio', { name: 'One agent, too…' }).focus()
  await page.keyboard.press('Space')
  await expect(part(page, 'Triage')).toContainText('It can take something in that you would have declined.')
  expect(await called(page)).toEqual([])
  await pick(page, /Which agent$/, 'agent-b')
  await expect(button(page, /Which agent$/)).toContainText('agent-b')
  await page.getByRole('radio', { name: 'Only me' }).focus()
  await page.keyboard.press('Space')
  await expect(button(page, /Which agent$/)).toHaveCount(0)
  expect(await saved(page)).toMatchObject([['triage', { sorted_by: 'agent-b' }], ['triage', { sorted_by: null }]])
})

test('an issue is too big above a step of the scale, above any number, or never', async ({ page }) => {
  await open(page, 'TeamPlanning')
  await pick(page, /Split it above$/, '13')
  await page.getByRole('radio', { name: 'XS to XL' }).focus()
  await page.keyboard.press('Space')
  await expect(button(page, /Split it above$/)).toContainText('XXL')
  await page.getByRole('radio', { name: 'Any number' }).focus()
  await page.keyboard.press('Space')
  await enter(page, 'Split it above: 13')
  await page.getByRole('textbox', { name: 'Split it above' }).fill('20')
  await page.keyboard.press('Enter')
  await enter(page, 'Split it above: 20')
  await enter(page, 'Never')
  await expect(button(page, 'Split it above: Never')).toBeFocused()
  await page.getByRole('radio', { name: 'Off' }).focus()
  await page.keyboard.press('Space')
  await expect(page.locator('main')).not.toContainText('Split an issue')
  expect((await saved(page)).map(([, { scale, split_above }]) => [scale, split_above])).toEqual([
    ['fibonacci', 13], ['shirts', 13], ['any', 13], ['any', 20], ['any', null], ['off', null],
  ])
})

test('a no of the server stands below the line, and what was there comes back', async ({ page }) => {
  await open(page, 'TeamPlanning', { answers: 'no' })
  await part(page, 'Triage').getByRole('switch', { name: 'On' }).focus()
  await page.keyboard.press('Space')
  await expect(part(page, 'Triage')).toContainText('Not changed. The server said no.')
  await expect(part(page, 'Triage').getByRole('switch', { name: 'On' })).toBeChecked()
})

test('nothing can be changed while Nonlinear doesn’t answer', async ({ page }) => {
  await open(page, 'TeamPlanning', { off: '1' })
  await part(page, 'Cycles').getByRole('switch', { name: 'On' }).focus()
  await page.keyboard.press('Space')
  await page.getByRole('radio', { name: 'Off' }).focus()
  await page.keyboard.press('Space')
  await expect(page.getByRole('radio', { name: '1 2 3 5 8' })).toBeChecked()
  expect(await called(page)).toEqual([])
})

test('when Nonlinear stops answering while "Split it above" is open, Enter does not submit it', async ({ page }) => {
  await open(page, 'TeamPlanning')
  await page.getByRole('radio', { name: 'Any number' }).focus()
  await page.keyboard.press('Space')
  await enter(page, 'Split it above: 8')
  const dialog = page.getByRole('dialog', { name: 'Split it above' })
  const field = dialog.getByRole('textbox', { name: 'Split it above' })
  await field.fill('20')

  await others(page, { off: 'Not while Nonlinear doesn’t answer' })
  await expect(dialog).toBeVisible()
  await expect(field).toHaveAttribute('readonly')
  await field.focus()
  await page.keyboard.press('Enter')
  await expect(dialog).toBeVisible()
  expect(await saved(page)).toMatchObject([['estimates', { scale: 'any', split_above: 8 }]])

  await others(page, { off: null })
  await expect(field).not.toHaveAttribute('readonly')
  await field.focus()
  await page.keyboard.press('Enter')
  await expect(dialog).toHaveCount(0)
  expect(await saved(page)).toMatchObject([
    ['estimates', { scale: 'any', split_above: 8 }],
    ['estimates', { scale: 'any', split_above: 20 }],
  ])
})
