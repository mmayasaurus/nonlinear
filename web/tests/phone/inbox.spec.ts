import { expect, test, type Page } from '@playwright/test'
import { asked, expectMadeForAPhone, expectOnPage, looks, meanwhile, open, press, tap } from './phone.ts'

// The Inbox on the phone, with "While you were away" at its top.

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name })
const away = (page: Page) => page.getByRole('region', { name: 'While you were away' })

for (const { name, ...look } of looks) {
  test(`${name}: it can be read, pressed and reached`, async ({ page }) => {
    const said = await open(page, 'PhoneInbox', look)
    await tap(page, button(page, /went well/))
    await expectMadeForAPhone(page, look)
    said.push(...(await open(page, 'PhoneInboxNothing', look)))
    await expectMadeForAPhone(page, look)
    expect(said).toEqual([])
  })
}

test('while you were away: what may need a look first, and what went well in one line', async ({ page }) => {
  await open(page, 'PhoneInbox')
  await expect(away(page)).toMatchAriaSnapshot(`
    - region "While you were away":
      - heading /While you were away since/ [level=2]
      - heading "3 may need a look" [level=3]
      - list:
        - listitem:
          - link /agent-b got stuck .* TST-21, Bring issues over from another tracker New/
        - listitem:
          - link /agent-c sent work back .* TST-28, .* New/
        - listitem:
          - link /An issue was left unclaimed .* TST-9, Draw the pencil icon set New/
      - button "4 went well 3 finished, 1 pull request merged"
  `)
  await expect(button(page, /went well/)).toHaveAttribute('aria-expanded', 'false')
  await tap(page, button(page, /went well/))
  await expect(away(page).getByRole('link')).toHaveCount(7)
})

test('without anything that happened there is no such part', async ({ page }) => {
  await open(page, 'PhoneInboxNothing')
  await expect(away(page)).toHaveCount(0)
  await expect(page.getByText('Nothing new that matters to you')).toBeVisible()
})

test('what matters and the rest are two parts', async ({ page }) => {
  await open(page, 'PhoneInbox')
  await expect(page.getByRole('tab', { name: 'What matters 2' })).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByRole('tabpanel')).toContainText('agent-c answered you')
  await expect(page.getByRole('tabpanel').getByRole('heading', { name: 'Before that' })).toBeVisible()
  await tap(page, page.getByRole('tab', { name: 'The rest 2' }))
  await expect(page.getByRole('tabpanel')).toContainText('agent-b finished an issue')
})

test('a line leads to its issue, and has been read then', async ({ page }) => {
  await open(page, 'PhoneInbox')
  await tap(page, page.getByRole('link', { name: /agent-b got stuck/ }))
  await expect(page.getByRole('heading', { level: 1, name: 'Bring issues over from the old tracker' })).toBeVisible()
  await expect.poll(() => asked(page)).toEqual(['read 31'])
  await page.goBack()
  await expect(page.getByRole('link', { name: /agent-b got stuck/ }).getByRole('img', { name: 'New' })).toHaveCount(0)
})

test('one press marks all of it as read, and then there is nothing to press', async ({ page }) => {
  await open(page, 'PhoneInbox')
  await press(page, button(page, 'Mark all as read'))
  await expectOnPage(page)
  await expect.poll(() => asked(page)).toEqual(['read 31,30,29,28,27,26,25,20,18'])
  await expect(page.getByRole('img', { name: 'New', exact: true })).toHaveCount(0)
  await expect(button(page, 'Mark all as read')).toBeDisabled()
})

test('the focus goes to the page when nothing of what went well is left', async ({ page }) => {
  await open(page, 'PhoneInbox')
  await button(page, /went well/).focus()
  await meanwhile(page, 'nothing went well')
  await expect(button(page, /went well/)).toHaveCount(0)
  await expectOnPage(page)
})
