import { expect, test, type Locator } from '@playwright/test'
import { asked, expectAboveKeyboard, expectInSight, expectMadeForAPhone, expectOnPage, inGroup, keyboards, looks, meanwhile, open, tap, wereWriting } from './phone.ts'

// The crew on the phone, and one of them.

for (const { name, ...look } of looks) {
  test(`${name}: it can be read, pressed and reached`, async ({ page }) => {
    const said: string[] = []
    for (const show of ['PhoneCrew', 'PhoneCrewOne', 'PhoneCrewFree']) {
      await test.step(show, async () => {
        said.push(...(await open(page, show, look)))
        await expectMadeForAPhone(page, look)
      })
    }
    expect(said).toEqual([])
  })
}

test('whoever needs you stands first, with what they have and when they were last heard', async ({ page }) => {
  await open(page, 'PhoneCrew')
  await expect(page.getByRole('main').getByRole('heading', { level: 2 })).toHaveText(['Needs you 2', 'At work 5', 'Not on shift 1'])
  const row = (name: string) => page.getByRole('link', { name: new RegExp(`^${name}`) })
  await expect(row('agent-b')).toHaveAccessibleName(/agent-b Stuck 2 min TST-21, Bring issues over from another tracker/)
  await expect(row('agent-d')).toContainText('Has a question for you')
  await expect(row('agent-a')).toContainText('Pull request 33, 5 of 6 checks passed')
  await expect(row('agent-c')).toContainText('1 of 6 checks failed')
  // It has no issue of its own, and gives out the work of a project.
  await expect(row('agent-g')).toContainText('Leading Claims and status')
  await expect(row('agent-h')).toContainText('Since ')
})

test('nobody is there yet', async ({ page }) => {
  await open(page, 'PhoneCrew', {}, { nobody: '1' })
  await expect(page.getByRole('heading', { name: 'No agents in Crew yet' })).toBeVisible()
})

test('one of the crew: what it has now, how much of it is shown, and what it did', async ({ page }) => {
  await open(page, 'PhoneCrew')
  await tap(page, page.getByRole('link', { name: /^agent-a/ }))
  await expect(page.getByRole('heading', { level: 1, name: 'agent-a' })).toBeVisible()
  await expect(page.getByRole('main').getByRole('heading', { level: 2 })).toHaveText(['Claimed', 'Also owns', 'In the last day'])
  await expect(page.locator('.has-now')).toContainText('2 of 3 demonstrated')
  await expect(page.locator('.has-now')).toContainText('5 of 6 checks passed, 1 is running')
  await expect(page.locator('.has-now')).toContainText('1 comment to answer')
  await expect(page.locator('.brief').first()).toContainText('TST-35, blocked by 3 issues')
  await expect(page.locator('.brief').last()).toContainText('TST-6, needs your review')
  await tap(page, page.getByRole('link', { name: /^Pull request 33/ }))
  await expect.poll(() => asked(page)).toEqual(['open https://example.com/pull/33'])
})

test('what one writes goes to the issue that the agent has now', async ({ page }) => {
  await open(page, 'PhoneCrewOne', {}, { mac: 'asleep' })
  await page.getByRole('textbox', { name: 'Write to agent-a' }).fill('Show me first.')
  await tap(page, page.getByRole('button', { name: 'Send' }))
  await expect.poll(() => asked(page)).toEqual(['comment TST-14 Show me first.'])
  await expect(page.getByRole('textbox')).toHaveValue('')
  await expect(page.getByText('Your comment waits for your Mac')).toBeVisible()
})

test('to somebody without an issue nobody can write yet', async ({ page }) => {
  await open(page, 'PhoneCrewFree')
  await expect(page.getByText('No claims. This agent can claim an issue automatically.')).toBeVisible()
  await expect(page.getByRole('textbox')).toHaveCount(0)
})

test('the keyboard covers nothing that is written to an agent', async ({ page }) => {
  for (const size of ['usual', 'least'] as const) {
    await open(page, 'PhoneCrewOne', { size }, { keyboard: '1' })
    await expectAboveKeyboard(page, page.getByRole('textbox', { name: 'Write to agent-a' }), size)
    await expectInSight(page, { size }, keyboards[size])
  }
})

test('words go to the issue at which they were begun, whatever the agent takes meanwhile', async ({ page }) => {
  await open(page, 'PhoneCrewOne')
  const field = page.getByRole('textbox', { name: 'Write to agent-a' })
  await expect(field).toHaveAccessibleDescription(/^Goes to TST-14/)
  await field.fill('Stop, take the other way')
  await meanwhile(page, 'moves')
  await expect(page.locator('.has-now')).toContainText('TST-99')
  await expect(field).toHaveValue('Stop, take the other way')
  await expect(field).toBeFocused()
  await expect(field).toHaveAccessibleDescription('Goes to TST-14. agent-a no longer holds that claim.')
  await tap(page, page.getByRole('button', { name: 'Send' }))
  await expect.poll(() => asked(page)).toEqual(['comment TST-14 Stop, take the other way'])
  await expect(field).toHaveAccessibleDescription('Goes to TST-99')
})

test('a field with words stays when the agent has nothing any more, and goes once it is empty', async ({ page }) => {
  await open(page, 'PhoneCrewOne')
  const field = page.getByRole('textbox', { name: 'Write to agent-a' })
  await field.fill('One more thing')
  await meanwhile(page, 'rests')
  await expect(page.getByText('No claims. This agent can claim an issue automatically.')).toBeVisible()
  await expect(field).toHaveValue('One more thing')
  await field.fill('')
  await expect(field).toHaveCount(0)
  await expect(page.getByRole('main')).toBeFocused()
})

test('words stay with the agent that they are for, also from one page straight to another', async ({ page }) => {
  await open(page, 'PhoneCrewOne')
  const [toA, toB] = ['agent-a', 'agent-b'].map((name) => page.getByRole('textbox', { name: `Write to ${name}` })) as [Locator, Locator]
  await toA.fill('Stop, take the other way')
  await page.evaluate(() => { window.location.hash = 'crew/2' })
  await expect(toB).toHaveValue('')
  await expect(toB).toHaveAccessibleDescription('Goes to TST-21')
  await toB.fill('Go on')
  await meanwhile(page, 'moves')
  await page.evaluate(() => { window.location.hash = 'crew/1' })
  await expect(toA).toHaveValue('Stop, take the other way')
  await expect(toA).toHaveAccessibleDescription('Goes to TST-14. agent-a no longer holds that claim.')
  await tap(page, page.getByRole('button', { name: 'Send' }))
  await expect(toA).toHaveValue('')
  await page.evaluate(() => { window.location.hash = 'crew/2' })
  await expect(toB).toHaveValue('Go on')
  await expect.poll(() => asked(page)).toEqual(['comment TST-14 Stop, take the other way'])
})

test('words that are taken back stand on the page of their agent again', async ({ page }) => {
  await open(page, 'PhoneCrewOne', {}, { mac: 'offline' })
  const field = page.getByRole('textbox', { name: 'Write to agent-a' })
  await field.fill('Show me first.')
  await tap(page, page.getByRole('button', { name: 'Send' }))
  await expect(field).toHaveValue('')
  await page.evaluate(() => { window.location.hash = 'crew' })
  await tap(page, page.locator('.band'))
  await tap(page, page.getByRole('button', { name: 'Undo: Your comment' }))
  await page.evaluate(() => { window.location.hash = 'crew/1' })
  await expect(field).toHaveValue('Show me first.')
})

test('words for an agent that is retired since are on the page of the crew', async ({ page }) => {
  await open(page, 'PhoneCrewOne')
  await page.getByRole('textbox', { name: 'Write to agent-a' }).fill('Thank you')
  await meanwhile(page, 'retires')
  await expect(page.getByRole('heading', { level: 1, name: 'Crew' })).toBeVisible()
  await expect(wereWriting(page)).toContainText('Thank you')
  await expect(wereWriting(page)).toContainText('to an agent who’s no longer in Crew, about TST-14')
})

test('an agent that goes to another group keeps the focus', async ({ page }) => {
  await open(page, 'PhoneCrew')
  const link = page.getByRole('link', { name: /^agent-a/ })
  await link.focus()
  await meanwhile(page, 'goes on')
  await expect(inGroup(page, 'Needs you').filter({ hasText: 'agent-a' })).toHaveCount(1)
  await expect(page.locator('.rows h2')).toHaveText([/^Needs you \d$/, /^At work \d$/, /^Not on shift \d$/])
  await expect(link).toBeFocused()
})

test('the focus has a place when the agent has another issue, or none', async ({ page }) => {
  await open(page, 'PhoneCrewOne')
  const cards = page.locator('.agent-part').first().getByRole('list')
  await page.locator('.has-issue').focus()
  await meanwhile(page, 'moves')
  await expect(page.locator('.has-now')).toContainText('TST-99')
  await expect(page.locator('body')).not.toBeFocused()
  await expect(cards).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(page.locator('.has-issue')).toBeFocused()
  await meanwhile(page, 'rests')
  await expect(page.getByText('No claims. This agent can claim an issue automatically.')).toBeVisible()
  await expectOnPage(page)
})

test('when only the pull request goes, its issue has the focus', async ({ page }) => {
  await open(page, 'PhoneCrewOne')
  await page.getByRole('link', { name: /^Pull request 33/ }).focus()
  await meanwhile(page, 'loses the pull request')
  await expect(page.locator('.has-pull')).toHaveCount(0)
  await expect(page.locator('[data-key="TST-14"]')).toBeFocused()
})

test('when the issue goes with its pull request, the list has the focus', async ({ page }) => {
  await open(page, 'PhoneCrewOne')
  await page.getByRole('link', { name: /^Pull request 33/ }).focus()
  await meanwhile(page, 'moves')
  await expect(page.locator('.has-now')).toContainText('TST-99')
  await expect(page.locator('.agent-part').first().getByRole('list')).toBeFocused()
})

test('an issue keeps the focus when something else becomes of it', async ({ page }) => {
  await open(page, 'PhoneCrewOne')
  const link = page.getByRole('link', { name: /Undo anything an agent did/ })
  await expect(link).toContainText('needs your review')
  await link.focus()
  await meanwhile(page, 'sends back')
  await expect(link).toContainText('sent back')
  await expect(link).toBeFocused()
})
