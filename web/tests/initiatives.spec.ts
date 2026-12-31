import { expect, type Page } from '@playwright/test'
import type { Initiative, PlannedProject } from '../src/screens/planning/made-of.ts'
import { button, called, enter, expectGood, looks, open, others, test } from './planning.ts'

// The big goals, and the projects that lead there.

for (const look of looks) {
  test(`${look.theme}, ${look.mode}, ${String(look.size.width)} wide: every state can be read, and fits`, async ({ page }) => {
    test.slow()
    await expectGood(page, look, ['Roadmap', 'RoadmapRests', 'RoadmapNone', 'RoadmapDeep'])
  })
}

const lines = (page: Page) => page.getByRole('list', { name: 'Roadmap' }).getByRole('listitem')
const line = (page: Page, name: string) => lines(page).filter({ has: page.locator('.road-name').getByText(name, { exact: true }) })
const names = (page: Page) => lines(page).locator('.road-name')

test('each goal is followed by its projects and by the smaller goals below it', async ({ page }) => {
  await open(page, 'Roadmap')
  await expect(page.locator('.page-head')).toContainText('5 initiatives, 5 projects')
  await expect(names(page)).toHaveText([
    'The other tracker isn’t needed any more', 'Nothing is left behind', 'Claims and status', 'Pull requests', 'It works on the go', 'Phone app',
    'Pleasant to look at all day', 'Look and feel', 'More than one of us',
  ])
  expect(await lines(page).evaluateAll((all) => all.map((one) => one.getAttribute('aria-level')))).toEqual(['1', '2', '3', '3', '2', '3', '1', '2', '1'])
  await enter(page, 'New initiative')
  await page.getByRole('radio', { name: 'Timeline' }).click()
  expect(await called(page)).toEqual(['onNew', 'onWay timeline'])
})

test('what somebody said about a goal stands beside what was said about its projects', async ({ page }) => {
  await open(page, 'Roadmap')
  const top = line(page, 'The other tracker isn’t needed any more')
  await expect(top).toContainText('At risk')
  await expect(top).toContainText('You, on Monday')
  await expect(top).toContainText('1 at risk, 1 finished, 1 with no update shown')
  await expect(top).toContainText('First quarter of 2027')
  await expect(line(page, 'It works on the go')).not.toContainText('No update shown')
  await expect(line(page, 'It works on the go')).toContainText('In March')
  await expect(line(page, 'Pull requests')).toContainText('Completed')
  await expect(line(page, 'Pull requests')).toContainText('3 milestones complete')
  await expect(line(page, 'Claims and status')).toContainText('Milestone 2 of 4: Everything out of the other tracker')
  await expect(line(page, 'Phone app')).toContainText('Depends on Claims and status')
})

test('the numbers of a goal are those of all its projects, and open their issues', async ({ page }) => {
  await open(page, 'Roadmap')
  await enter(page, 'The other tracker isn’t needed any more, 50 of 81 issues done. Show issues')
  await enter(page, 'Nothing is left behind, 48 of 65 issues done. Show issues')
  await enter(page, 'Claims and status, 27 of 44 issues done. Show issues')
  expect(await called(page)).toEqual(['onShow initiative 1 all now', 'onShow initiative 2 all now', 'onShow project 1 all now'])
  await expect(page.getByRole('link', { name: 'Look and feel' })).toHaveAttribute('href', '#project-3')
})

test('a goal folds and opens, and its button keeps the focus', async ({ page }) => {
  await open(page, 'Roadmap')
  const fold = button(page, 'Projects and goals in Nothing is left behind')
  await expect(fold).toHaveAttribute('aria-expanded', 'true')
  await fold.focus()
  await page.keyboard.press('Enter')
  await expect(lines(page)).toHaveCount(7)
  await expect(fold).toHaveAttribute('aria-expanded', 'false')
  await expect(fold).toBeFocused()
  await expect(line(page, 'Nothing is left behind')).toContainText('Every issue and every pull request has come along · 2 projects')
  await page.keyboard.press('Enter')
  await expect(lines(page)).toHaveCount(9)
  await expect(line(page, 'More than one of us')).toContainText('· 1 project')
  await enter(page, 'Projects and goals in More than one of us')
  await expect(names(page).last()).toHaveText('Two of us')
})

const goals = (page: Page, change: (all: Initiative[]) => Initiative[]) => async () => {
  const now = await page.evaluate(() => (window as unknown as { roadmap: Initiative[] }).roadmap)
  await others(page, { initiatives: change(now) })
}

test('a goal that somebody else moves keeps the focus, and one that goes gives it to the next line', async ({ page }) => {
  await open(page, 'Roadmap')
  const fold = button(page, 'Projects and goals in It works on the go')
  await fold.focus()
  await goals(page, (all) => all.map((one) => (one.id === 3 ? { ...one, parent: null, position: 0 } : one)))()
  await expect(names(page).first()).toHaveText('It works on the go')
  await expect(fold).toBeFocused()
  // Its project goes with it, so the next line is that of the first goal.
  await goals(page, (all) => all.filter(({ id }) => id !== 3))()
  await expect(lines(page)).toHaveCount(7)
  await expect(line(page, 'The other tracker isn’t needed any more')).toBeFocused()
})

test('a goal that has nothing below it any more keeps the focus on its line', async ({ page }) => {
  await open(page, 'Roadmap')
  await button(page, 'Projects and goals in It works on the go').focus()
  await goals(page, (all) => all.map((one) => (one.id === 3 ? { ...one, projects: [] } : one)))()
  await expect(button(page, 'Projects and goals in It works on the go')).toHaveCount(0)
  await expect(line(page, 'It works on the go')).toBeFocused()
  await expect(line(page, 'It works on the go')).toContainText('No issues')
})

test('while Nonlinear doesn’t answer a goal still folds, and nothing else happens', async ({ page }) => {
  await open(page, 'Roadmap', { off: '1' })
  await enter(page, 'New initiative')
  await expect(page.getByRole('tooltip')).toHaveText('Unavailable while Nonlinear isn’t responding')
  await enter(page, 'Projects and goals in Pleasant to look at all day')
  await expect(lines(page)).toHaveCount(8)
  expect(await called(page)).toEqual(['onFold 4 folded'])
})

test('the roadmap keeps the focus on the page when the last initiative goes or the first arrives', async ({ page }) => {
  for (const name of ['New initiative', 'About initiatives', 'Timeline']) {
    await open(page, 'Roadmap')
    const all = await page.evaluate(() => (window as unknown as { roadmap: Initiative[] }).roadmap)
    await page.getByRole(name === 'Timeline' ? 'radio' : 'button', { name, exact: true }).focus()
    await others(page, { initiatives: [] })
    await expect(page.locator('main')).toBeFocused()
    await button(page, 'New initiative').focus()
    await others(page, { initiatives: all })
    await expect(page.locator('main')).toBeFocused()
  }
})

test('without an initiative it says what one is, and the way to look at it has no choice', async ({ page }) => {
  await open(page, 'RoadmapNone')
  await expect(page.getByRole('heading', { name: 'No initiatives yet' })).toBeVisible()
  await enter(page, 'New initiative')
  expect(await called(page)).toEqual(['onNew'])
  await expect(page.getByRole('radio')).toHaveCount(0)
  await open(page, 'RoadmapDeep')
  await expect(page.getByRole('radio')).toHaveCount(0)
  await enter(page, 'About initiatives')
  await expect(page.getByRole('dialog', { name: 'About initiatives' })).toContainText('A project can belong to several initiatives.')
})

test('a project that is finished holds nobody back any more', async ({ page }) => {
  await open(page, 'Roadmap')
  await expect(line(page, 'Phone app')).toContainText('Depends on Claims and status')
  const projects = await page.evaluate(() => (window as unknown as { roadProjects: PlannedProject[] }).roadProjects)
  await others(page, { projects: projects.map((one) => (one.project.id === 1 ? { ...one, project: { ...one.project, state: 'completed' } } : one)) })
  await expect(line(page, 'Claims and status')).toContainText('Completed')
  await expect(line(page, 'Phone app')).not.toContainText('Depends on')
})

/** The same projects, one of them in another state. */
const turn = async (page: Page, id: number, state: string) => {
  const projects = await page.evaluate(() => (window as unknown as { roadProjects: PlannedProject[] }).roadProjects)
  await others(page, { projects: projects.map((one) => (one.project.id === id ? { ...one, project: { ...one.project, state } } : one)) })
}

test('a canceled project holds nobody back, is counted nowhere, and says that it is canceled', async ({ page }) => {
  await open(page, 'Roadmap')
  await turn(page, 1, 'canceled')
  await expect(line(page, 'Claims and status').locator('.road-over')).toHaveText('Canceled')
  await expect(line(page, 'Claims and status')).not.toContainText('At risk')
  await expect(line(page, 'Phone app')).not.toContainText('Depends on')
  const top = line(page, 'The other tracker isn’t needed any more')
  await expect(top.locator('.road-counted')).toHaveText('1 finished, 1 with no update shown')
  // Neither are its issues: 27 of 44 less than before.
  await expect(top).toContainText('23 of 37')
  await expect(page.locator('.page-head')).toContainText('5 initiatives, 4 projects')
})

test('a paused project says so instead of its last health, and is still waited for', async ({ page }) => {
  await open(page, 'Roadmap')
  await turn(page, 1, 'paused')
  await expect(line(page, 'Claims and status').locator('.road-over')).toHaveText('Paused')
  await expect(line(page, 'Claims and status')).not.toContainText('At risk')
  await expect(line(page, 'Phone app')).toContainText('Depends on Claims and status')
  await expect(line(page, 'The other tracker isn’t needed any more').locator('.road-counted')).toHaveText('1 paused, 1 finished, 1 with no update shown')
  // One that is over waits for nobody itself.
  await turn(page, 2, 'canceled')
  await expect(line(page, 'Phone app').locator('.road-over')).toHaveText('Canceled')
  await expect(line(page, 'Phone app')).not.toContainText('Depends on')
})

test('who said it stands on the same line as what was said', async ({ page }) => {
  await open(page, 'Roadmap')
  const said = line(page, 'Look and feel').locator('.road-said')
  const base = await said.evaluate((one) => [one.querySelector('.health')?.lastChild, one.querySelector('.plan-quiet')?.firstChild].map((words) => {
    const range = document.createRange()
    if (words) range.selectNodeContents(words)
    const { bottom, height } = range.getBoundingClientRect()
    return { bottom, height }
  }))
  // Both are of the same font, so a letter of 14 pixels ends less than a pixel lower than one of 13.
  expect(Math.abs((base[0]?.bottom ?? 0) - (base[1]?.bottom ?? 0))).toBeLessThan(1)
})

test('in the smallest window the bars stay, and only what is most important stands beside them', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 640 })
  await open(page, 'Roadmap')
  const top = line(page, 'The other tracker isn’t needed any more')
  await expect(top.locator('.plan-bar')).toBeVisible()
  await expect(top).toContainText('At risk')
  await expect(top).not.toContainText('You, on Monday')
  await expect(top).not.toContainText('1 finished')
  await expect(line(page, 'Claims and status')).toContainText('Milestone 2 of 4')
  await expect(line(page, 'Claims and status')).not.toContainText('Everything out of')
})
