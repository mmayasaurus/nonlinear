import type { Page } from '@playwright/test'
import type { NewIssue } from '../src/wire/NewIssue.ts'
import { expect, test, type Nonlinear } from './nonlinear.ts'
import { button, fact, field, file, has, heading, hold, pathOf, statusNamed, there } from './real-parts.ts'

// What happens while somebody is in the middle of something, on the real screens: the issue goes
// to another team, a no comes late, the window closes, the data is another.

type Opens = (how?: { path?: string; mayComplain?: boolean }) => Promise<Page>

async function opened(nonlinear: Nonlinear, openWindow: Opens, more: Partial<NewIssue> = {}) {
  const status = await statusNamed(nonlinear, 'To do')
  const id = await file(nonlinear.call, 'Dye the wool', { status, description: 'With indigo.', done_means: ['It is blue', 'It is dry', 'It is packed'], ...more })
  const page = await openWindow({ path: `/issue/${id}`, mayComplain: true })
  await expect(heading(page, 'Dye the wool')).toBeVisible()
  return { id, page }
}
const drafts = async (nonlinear: Nonlinear) => (await nonlinear.call({ window: 'drafts' })).map(({ key }) => key)

test.describe('the issue goes to another team', () => {
  test.beforeEach(({ nonlinear }) => nonlinear.call({ owner: { add_team: { prefix: 'WEB', name: 'Website' } } }))
  const move = (nonlinear: Nonlinear, id: string, team = 'WEB') => nonlinear.call({ owner: { move_to_team: { ids: [id], team, had: {} } } })
  const words = ' the gate was open and the dog ran, so we gave up again'

  /** Types without a pause, and the issue moves in the middle of it. Every letter stands in the
      same field afterwards, which has the focus still. */
  async function movesWhileTyping(nonlinear: Nonlinear, { id, page }: { id: string; page: Page }, name: string, before: string) {
    const its = field(page, name)
    await expect(its).toBeFocused()
    await its.evaluate((one) => { (window as unknown as { its: Element }).its = one })
    await page.keyboard.press('End')
    const typing = page.keyboard.type(words, { delay: 30 })
    await expect(its).not.toHaveValue(before)
    await move(nonlinear, id)
    await expect.poll(() => pathOf(page)).toBe('/issue/WEB-1')
    await expect(its).not.toHaveValue(before + words)
    await typing
    await expect(its).toHaveValue(before + words)
    await expect(its).toBeFocused()
    expect(await its.evaluate((one) => (window as unknown as { its: Element }).its === one)).toBe(true)
    await expect(page.locator('.issue-id')).toHaveText('WEB-1')
  }
  /** What was typed is there once, under the ID of now. */
  const nothingIsLeft = (nonlinear: Nonlinear) => expect.poll(() => drafts(nonlinear)).toEqual([])

  test('while the title is typed', async ({ nonlinear, openWindow }) => {
    const its = await opened(nonlinear, openWindow)
    await button(its.page, 'Dye the wool').click()
    await movesWhileTyping(nonlinear, its, 'Title', 'Dye the wool')
    await its.page.keyboard.press('Enter')
    await has(nonlinear, 'WEB-1').toBe({ title: `Dye the wool${words}` })
    await nothingIsLeft(nonlinear)
  })

  test('while the description is typed', async ({ nonlinear, openWindow }) => {
    const its = await opened(nonlinear, openWindow)
    await its.page.locator('.issue-text').first().click()
    await movesWhileTyping(nonlinear, its, 'Description', 'With indigo.')
    await its.page.keyboard.press('Meta+Enter')
    await has(nonlinear, 'WEB-1').toBe({ description: `With indigo.${words}` })
    await nothingIsLeft(nonlinear)
  })

  test('while a comment is typed', async ({ nonlinear, openWindow }) => {
    const its = await opened(nonlinear, openWindow)
    await field(its.page, 'Comment').click()
    await movesWhileTyping(nonlinear, its, 'Comment', '')
    await its.page.keyboard.press('Meta+Enter')
    await expect.poll(async () => (await there(nonlinear, 'WEB-1')).comments.map(({ body }) => body)).toEqual([words.trim()])
    await nothingIsLeft(nonlinear)
  })

  test('while a question is answered', async ({ nonlinear, openWindow }) => {
    const its = await opened(nonlinear, openWindow)
    const agent = await nonlinear.asAgent('agent-a')
    await agent.call({ claim: { id: its.id, anyway: false, with: [] } })
    await agent.call({ ask: { issue: its.id, question: 'Which blue?', choices: ['Light', 'Dark'], pick: null, reason: null, meanwhile: null } })
    await field(its.page, 'Or say it your way').click()
    await movesWhileTyping(nonlinear, its, 'Or say it your way', '')
    await its.page.keyboard.press('Meta+Enter')
    await expect.poll(async () => (await there(nonlinear, 'WEB-1')).asks[0]?.answer).toBe(words.trim())
    await nothingIsLeft(nonlinear)
  })

  const lines = async (nonlinear: Nonlinear) => (await there(nonlinear, 'WEB-1')).done_means.map(({ text }) => text)
  test('while a line of “Done means” is changed', async ({ nonlinear, openWindow }) => {
    const its = await opened(nonlinear, openWindow)
    await button(its.page, 'It is dry').click()
    await movesWhileTyping(nonlinear, its, 'A line of Done means', 'It is dry')
    await its.page.keyboard.press('Enter')
    await expect.poll(() => lines(nonlinear)).toEqual(['It is blue', `It is dry${words}`, 'It is packed'])
    await nothingIsLeft(nonlinear)
  })

  test('while a new line of “Done means” is written', async ({ nonlinear, openWindow }) => {
    const its = await opened(nonlinear, openWindow)
    await button(its.page, 'Add a line').click()
    await movesWhileTyping(nonlinear, its, 'A new line of Done means', '')
    await its.page.keyboard.press('Enter')
    await expect.poll(() => lines(nonlinear)).toEqual(['It is blue', 'It is dry', 'It is packed', words.trim()])
    await nothingIsLeft(nonlinear)
  })

  test('while a menu is open: it stays, and what is chosen in it counts', async ({ nonlinear, openWindow }) => {
    const { id, page } = await opened(nonlinear, openWindow)
    await fact(page, 'priority').getByRole('button').click()
    const high = page.getByRole('option', { name: 'High' })
    await expect(high).toBeVisible()
    await move(nonlinear, id)
    await expect.poll(() => pathOf(page)).toBe('/issue/WEB-1')
    await expect(high).toBeVisible()
    await page.mouse.move(3, 3)
    await high.click()
    await has(nonlinear, 'WEB-1').toBe({ priority: 2 })
    await page.keyboard.press('Meta+z')
    await has(nonlinear, 'WEB-1').toBe({ priority: 0 })
  })

  test('while a title is on its way: it is no draft that somebody has to save', async ({ nonlinear, openWindow }) => {
    const { id, page } = await opened(nonlinear, openWindow)
    const title = await hold(page, '"field":"title"')
    await button(page, 'Dye the wool').click()
    await field(page, 'Title').fill('Dye it twice')
    await page.keyboard.press('Enter')
    await title.isHeld()
    await move(nonlinear, id)
    await expect.poll(() => pathOf(page)).toBe('/issue/WEB-1')
    await expect(page.locator('.issue-id')).toHaveText('WEB-1')
    await expect(heading(page, 'Dye it twice')).toBeVisible()
    await expect(page.getByText('Not saved yet')).toHaveCount(0)
    title.go('on')
    await has(nonlinear, 'WEB-1').toBe({ title: 'Dye it twice' })
    await nothingIsLeft(nonlinear)
  })

  test('while a title is on its way, and the server says no: that stands at the title', async ({ nonlinear, openWindow }) => {
    const { id, page } = await opened(nonlinear, openWindow)
    const title = await hold(page, '"field":"title"')
    await button(page, 'Dye the wool').click()
    await field(page, 'Title').fill('Dye it twice')
    await page.keyboard.press('Enter')
    await title.isHeld()
    await move(nonlinear, id)
    await expect.poll(() => pathOf(page)).toBe('/issue/WEB-1')
    title.go('no')
    await expect(page.locator('.issue-top')).toContainText('The test said no.')
    await page.locator('.issue-top').getByRole('button', { name: 'Try again' }).click()
    await has(nonlinear, 'WEB-1').toBe({ title: 'Dye it twice' })
  })

  test('nothing goes over to another issue: not a field, not a word', async ({ nonlinear, openWindow }) => {
    const other = await file(nonlinear.call, 'Card the fleece')
    const { id, page } = await opened(nonlinear, openWindow)
    await field(page, 'Comment').click()
    await page.keyboard.type('It smells')
    await move(nonlinear, id)
    await expect.poll(() => pathOf(page)).toBe('/issue/WEB-1')
    await page.evaluate((to) => {
      window.history.pushState(null, '', `/issue/${to}`)
      window.dispatchEvent(new PopStateEvent('popstate', { state: null }))
    }, other)
    await expect(heading(page, 'Card the fleece')).toBeVisible()
    await expect(field(page, 'Comment')).toHaveValue('')
    await expect(field(page, 'Comment')).not.toBeFocused()
    await page.goBack()
    await expect(heading(page, 'Dye the wool')).toBeVisible()
    await expect(field(page, 'Comment')).toHaveValue('It smells')
  })
})
