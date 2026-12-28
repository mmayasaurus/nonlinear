import type { Page } from '@playwright/test'
import type { NewIssue } from '../src/wire/NewIssue.ts'
import { expect, expectRefusalIsSaid, expectWellMade, looks, test, type Asks, type Nonlinear } from './nonlinear.ts'

// Teams, projects, the shared brain, "Waiting on you" and "My issues": the page that ships, on a
// real server with a real database.

const asks = (title: string, more: Partial<NewIssue> = {}): NewIssue => ({
  team: 'TST', title, description: '', kind: 'feature', area: null, priority: 0, project: null, parent: null, labels: [],
  done_means: [], touches: [], outside: false, status: null, owners: [], due_on: null, files: [], ...more,
})
const file = (call: Asks['call'], title: string, more?: Partial<NewIssue>) => call({ create: { issue: asks(title, more), anyway: true } })
const heading = (page: Page, name: string | RegExp) => page.getByRole('heading', { name, level: 1 })
const basics = (nonlinear: Nonlinear) => nonlinear.call({ window: 'basics' })
/** The pointer goes somewhere else: what has just come up under one that rests takes no press. */
const away = (page: Page) => page.mouse.move(3, 3)
/** Keys of a line rest for a moment after somebody else changed the list: longer than that. */
const seen = (page: Page) => page.waitForTimeout(500)
const message = (page: Page, text: string | RegExp) => page.locator('.toast').filter({ hasText: text })

test.describe('My issues', () => {
  test('what the owner owns, flagged and filed, each once, and an agent’s work shows by itself', async ({ nonlinear, openWindow }) => {
    const agent = await nonlinear.asAgent('agent-a')
    const own = await file(agent.call, 'Dye the wool')
    await nonlinear.call({ edit: [{ what: { issue: own }, changes: [{ field: 'owners', from: null, to: { add: ['owner'], remove: [] } }] }] })
    const flagged = await file(agent.call, 'Card the fleece')
    await nonlinear.call({ edit: [{ what: { issue: flagged }, changes: [{ field: 'flagged', from: false, to: true }] }] })
    const filed = await file(nonlinear.call, 'Wind the skeins')
    const other = await file(agent.call, 'Sweep the floor')
    const page = await openWindow({ path: '/mine' })
    await expect(heading(page, 'My issues')).toBeVisible()
    const lines = page.getByRole('grid', { name: 'My issues' }).getByRole('row')
    await expect(lines).toHaveText([/You own 1/, /Dye the wool/, /Flagged by you 1/, /Card the fleece/, /Filed by you 1/, /Wind the skeins/])
    await expect(page.getByText('Sweep the floor')).toHaveCount(0)
    expect(other).not.toBe(filed)

    // An agent claims it, and it goes to "Done" under its own head.
    await agent.call({ claim: { id: filed, anyway: false, with: [] } })
    await expect(page.locator(`[data-issue="${filed}"]`)).toContainText('agent-a')
    await nonlinear.call({ owner: { mark_done: { id: filed, text: 'I saw it.', had: await hadOf(nonlinear, filed) } } })
    await expect(lines).toContainText(['You own', 'Dye the wool', 'Flagged by you', 'Card the fleece', 'Done in the last 2 weeks', 'Wind the skeins'])
  })

  test('the filter is kept, says how much it lets through, and one press shows all again', async ({ nonlinear, openWindow }) => {
    await file(nonlinear.call, 'Dye the wool', { priority: 1 })
    await file(nonlinear.call, 'Card the fleece')
    const page = await openWindow({ path: '/mine' })
    await page.getByRole('button', { name: 'Filter' }).click()
    await page.getByRole('menuitem', { name: 'Priority' }).click()
    await away(page)
    await page.getByRole('menuitemcheckbox', { name: /Urgent/ }).click()
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')
    await expect(page.getByText('1 of 2 issues')).toBeVisible()
    await expect(page.locator('[data-issue]')).toHaveCount(1)
    const another = await openWindow({ path: '/mine' })
    await expect(another.getByText('1 of 2 issues')).toBeVisible()
    await page.getByRole('button', { name: 'Show all' }).click()
    await expect(page.locator('[data-issue]')).toHaveCount(2)
  })
})

/** Who has an issue now, as a window would say it. */
async function hadOf(nonlinear: Nonlinear, id: string) {
  const { claim } = await nonlinear.call({ view: { id } })
  return claim && { crew: claim.crew, since: claim.since }
}

test.describe('how they look', () => {
  for (const { name, ...look } of looks) {
    test(`My issues: ${name}`, async ({ nonlinear, openWindow }) => {
      await file(nonlinear.call, 'Dye the wool')
      const page = await openWindow({ path: '/mine', ...look })
      await expect(page.locator('[data-issue]')).toHaveCount(1)
      await expectWellMade(page)
    })
  }
})
void [expectRefusalIsSaid, seen, message, basics]
