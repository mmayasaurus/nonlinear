import type { Page } from '@playwright/test'
import { expect, expectRefusalIsSaid, expectWellMade, looks, picture, test, type Nonlinear } from './nonlinear.ts'
import { button, file, heading, pathOf, statusNamed } from './real-parts.ts'

// The Inbox with what agents really did, and what the app tells a window that is in front.

/** Three things happened: one issue is stuck, one is done after a check, and nobody has the third any more. */
async function happened(nonlinear: Nonlinear) {
  const status = await statusNamed(nonlinear, 'To do')
  const agent = await nonlinear.asAgent('agent-a')
  await agent.call({ sign_on: { hooked: false, wrapped: false, take_over: false } })
  const ids: string[] = []
  for (const title of ['Dye the wool', 'Card the fleece', 'Spin the yarn']) {
    const id = await file(nonlinear.call, title, { status })
    await agent.call({ claim: { id, anyway: false, with: [] } })
    ids.push(id)
  }
  const [stuck = '', done = '', left = ''] = ids
  await agent.call({ stuck: { id: stuck, why: 'There is no indigo left.' } })
  await agent.call({ done: { id: done, text: 'It is all carded.' } })
  const checker = await nonlinear.asAgent('agent-b')
  await checker.call({ sign_on: { hooked: false, wrapped: false, take_over: false } })
  await checker.call({ claim: { id: done, anyway: false, with: [] } })
  await checker.call({ check: { id: done, pass: true, text: 'Not a lump in it.' } })
  await agent.call({ unclaim: { id: left, reason: 'Somebody with a wheel is needed.' } })
  return { agent, stuck, done, left }
}
const entry = (page: Page) => page.getByRole('navigation').getByRole('link', { name: /^Inbox/ })
const list = (page: Page) => page.getByRole('listbox', { name: 'What happened' })
const line = (page: Page, words: string) => list(page).getByRole('option', { name: words })
const news = (page: Page) => list(page).getByRole('img', { name: 'New' })
const opened = (page: Page) => page.getByRole('region', { name: 'Selected item' }).first()

test('what agents did stands there, is read by looking at it, and an issue leads back to the same line', async ({ nonlinear, openWindow }, testInfo) => {
  const { agent, stuck } = await happened(nonlinear)
  const page = await openWindow({ path: '/waiting' })
  await expect(entry(page)).toHaveAccessibleName('Inbox 3')
  await entry(page).click()
  await expect(heading(page, 'Inbox')).toBeVisible()
  await expect(news(page)).toHaveCount(3)
  await expect(list(page)).toContainText('Worth a look')
  await expect(line(page, 'Card the fleece')).toContainText('agent-b checked it, and it passed')
  await expect(list(page)).toContainText('Went well')
  await picture(page, testInfo.outputPath('inbox.png'))

  await line(page, 'agent-a got stuck').click()
  await expect(opened(page)).toContainText('There is no indigo left.')
  const work = { name: 'What agent-a is working on' }
  await expect(opened(page).getByRole('link', work)).toHaveAttribute('href', /^\/crew\?agent=\d+$/)
  // Whoever goes on has read the one that opened by itself, too.
  await expect(entry(page)).toHaveAccessibleName('Inbox 1')
  await opened(page).getByRole('link', { name: `Open ${stuck}` }).click()
  await expect.poll(() => pathOf(page)).toBe(`/issue/${stuck}`)
  await page.locator('main').getByRole('link', work).first().click()
  await expect(page.getByRole('complementary', work)).toContainText(stuck)
  await page.goBack()
  await expect.poll(() => pathOf(page)).toBe(`/issue/${stuck}`)
  await page.goBack()
  await expect(opened(page)).toContainText('There is no indigo left.')
  await expect(line(page, 'agent-a got stuck')).toHaveAttribute('aria-selected', 'true')

  // Something new comes in by itself, and stays new until somebody looks at it.
  await agent.call({ stuck: { id: stuck, why: null } })
  await agent.call({ stuck: { id: stuck, why: 'The vat leaks.' } })
  await expect(entry(page)).toHaveAccessibleName('Inbox 2')
  await button(page, 'Mark all as read').click()
  await expect(entry(page)).toHaveAccessibleName('Inbox')
  await expect(news(page)).toHaveCount(0)
})

test('what was read stands below at the next visit, and what is new stays above', async ({ nonlinear, openWindow }) => {
  const { agent, stuck } = await happened(nonlinear)
  // The reload cuts what the page has open.
  const page = await openWindow({ path: '/inbox', mayComplain: true })
  await expect(list(page)).toContainText('While you were away')
  // Nobody has read them yet, so they stay up there, also in a page that is loaded anew.
  await page.reload()
  await expect(list(page)).toContainText(/While you were away.*Worth a look 2.*Went well 1/s)
  await expect(list(page)).not.toContainText('Before that')
  await page.getByRole('checkbox', { name: 'Unread only' }).press('Space')
  const items = list(page).locator('.pane-item')
  await items.first().press('ArrowDown')
  await expect(items).toHaveCount(2)
  await expect(items.first()).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(items).toHaveCount(1)
  await expect(items.first()).toHaveAttribute('aria-selected', 'true')
  await button(page, 'Mark all as read').click()
  await expect(news(page)).toHaveCount(0)
  await page.close()
  await agent.call({ stuck: { id: stuck, why: null } })
  await agent.call({ stuck: { id: stuck, why: 'The vat leaks.' } })
  const later = await openWindow({ path: '/inbox' })
  await expect(list(later)).toContainText(/While you were away.*Worth a look 1.*Before that/s)
  const unread = later.getByRole('checkbox', { name: 'Unread only' })
  await unread.press('Space')
  await expect(list(later).locator('.pane-item')).toHaveCount(1)
  await list(later).locator('.pane-item').click()
  await expect(later.getByText('No unread activity.', { exact: true })).toBeVisible()
  await expect(later.getByRole('main')).toBeFocused()
  await expect(opened(later)).toContainText('The vat leaks.')
  await unread.press('Space')
  await expect(list(later)).toContainText('Before that')
})

test('a no is said, and the lines stay new', async ({ nonlinear, openWindow }) => {
  await happened(nonlinear)
  const page = await openWindow({ path: '/inbox', mayComplain: true })
  await expect(news(page)).toHaveCount(3)
  await expectRefusalIsSaid(page, () => button(page, 'Mark all as read').click())
  await expect(entry(page)).toHaveAccessibleName('Inbox 3')
})

for (const { name, ...look } of looks) {
  test(`the Inbox with real lines: ${name}`, async ({ nonlinear, openWindow }) => {
    await happened(nonlinear)
    const page = await openWindow({ path: '/inbox', ...look })
    await expect(line(page, 'agent-a got stuck')).toBeVisible()
    await expectWellMade(page)
  })
}

/** What the app does. Says whether the page took it: else the Mac shows a notice as well. */
const appTells = (page: Page, event: string, detail: object) =>
  page.evaluate(([name, said]) => !window.dispatchEvent(new CustomEvent(name, { detail: said, cancelable: true })), [event, detail] as const)

test('a window in front says itself what the Mac would show, and offers to let the Mac ask', async ({ nonlinear, openWindow }) => {
  const { stuck } = await happened(nonlinear)
  const page = await openWindow({ path: '/waiting' })
  await expect(heading(page, 'Waiting on you')).toBeVisible()
  expect(await appTells(page, 'nonlinear:told', { title: 'agent-a is stuck', text: `${stuck}, Dye the wool`, address: `/issue/${stuck}` })).toBe(true)
  await expect(page.getByText(`${stuck}, Dye the wool`)).toBeVisible()
  await button(page, 'Open it').click()
  await expect.poll(() => pathOf(page)).toBe(`/issue/${stuck}`)
  expect(await appTells(page, 'nonlinear:offer-notices', { what: 'stuck', by: 'agent-a', at: Date.now() })).toBe(true)
  const asks = page.getByRole('dialog', { name: 'Get a notification on this Mac when an agent needs you?' })
  await expect(asks).toContainText('agent-a got stuck')
  await asks.getByRole('button', { name: 'Not now' }).click()
  await expect(asks).toHaveCount(0)
})
