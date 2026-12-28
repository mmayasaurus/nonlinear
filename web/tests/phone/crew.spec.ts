import { expect, test } from '@playwright/test'
import { asked, expectAboveKeyboard, expectInSight, expectMadeForAPhone, keyboards, looks, open, tap } from './phone.ts'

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
  await expect(row('agent-d')).toContainText('Asks you something')
  await expect(row('agent-a')).toContainText('Pull request 33, 5 of 6 checks passed')
  await expect(row('agent-c')).toContainText('1 of 6 checks failed')
  await expect(row('agent-g')).toContainText('Has nothing now')
  await expect(row('agent-h')).toContainText('Since ')
})

test('nobody is there yet', async ({ page }) => {
  await open(page, 'PhoneCrew', {}, { nobody: '1' })
  await expect(page.getByRole('heading', { name: 'Nobody is in the crew yet' })).toBeVisible()
})

test('one of the crew: what it has now, how much of it is shown, and what it did', async ({ page }) => {
  await open(page, 'PhoneCrew')
  await tap(page, page.getByRole('link', { name: /^agent-a/ }))
  await expect(page.getByRole('heading', { level: 1, name: 'agent-a' })).toBeVisible()
  await expect(page.getByRole('main').getByRole('heading', { level: 2 })).toHaveText(['Has now', 'Also owns', 'In the last day'])
  await expect(page.locator('.has-now')).toContainText('2 of 3 shown to work')
  await expect(page.locator('.has-now')).toContainText('5 of 6 checks passed, 1 is running')
  await expect(page.locator('.has-now')).toContainText('1 comment to answer')
  await expect(page.locator('.brief').first()).toContainText('TST-35, blocked by 3 issues')
  await expect(page.locator('.brief').last()).toContainText('TST-6, waits for your check')
  await tap(page, page.getByRole('link', { name: /^Pull request 33/ }))
  expect(await asked(page)).toEqual(['open https://example.com/pull/33'])
})

test('what one writes goes to the issue that the agent has now', async ({ page }) => {
  await open(page, 'PhoneCrewOne', {}, { mac: 'asleep' })
  await page.getByRole('textbox', { name: 'Write to agent-a' }).fill('Show me first.')
  await tap(page, page.getByRole('button', { name: 'Send' }))
  expect(await asked(page)).toEqual(['comment TST-14 Show me first.'])
  await expect(page.getByRole('textbox')).toHaveValue('')
  await expect(page.getByText('Your comment waits for your Mac')).toBeVisible()
})

test('to somebody without an issue nobody can write yet', async ({ page }) => {
  await open(page, 'PhoneCrewFree')
  await expect(page.getByText('Nothing. It can take an issue by itself.')).toBeVisible()
  await expect(page.getByRole('textbox')).toHaveCount(0)
})

test('the keyboard covers nothing that is written to an agent', async ({ page }) => {
  for (const size of ['usual', 'least'] as const) {
    await open(page, 'PhoneCrewOne', { size }, { keyboard: '1' })
    await expectAboveKeyboard(page, page.getByRole('textbox', { name: 'Write to agent-a' }), size)
    await expectInSight(page, { size }, keyboards[size])
  }
})
