import { expect, test } from './nonlinear.ts'
import { file } from './real-parts.ts'

// A project as the window has it: with a real server, from the plan to its issues and back.

test('a project opens on its plan, where a milestone is added, filled and followed to its issues', async ({ nonlinear, openWindow }) => {
  const project = await nonlinear.call({ owner: { add_project: { team: 'TST', name: 'Wool', goal: '', color: null, state: 'started', priority: 0, lead: null, starts_on: null, due_on: null } } })
  const dye = await file(nonlinear.call, 'Dye the wool', { project })
  const wool = async () => (await nonlinear.call({ window: 'basics' })).projects.find(({ id }) => id === project)
  await file(nonlinear.call, 'Knit the socks', { project })
  const page = await openWindow({ path: `/project/${String(project)}` })
  const milestones = page.getByRole('region', { name: 'Milestones' })

  await page.getByRole('button', { name: 'Add project goal' }).click()
  const goal = page.getByRole('textbox', { name: 'Project goal' })
  await goal.fill('Warm feet.')
  await goal.press('Escape')
  await expect.poll(async () => (await wool())?.goal).toBe('Warm feet.')

  await milestones.getByRole('button', { name: 'Add a milestone' }).click()
  await milestones.getByRole('textbox', { name: 'Name' }).fill('First pair')
  await milestones.getByRole('textbox', { name: 'Name' }).press('Enter')
  await expect(milestones.getByRole('row')).toContainText('First pair')
  const [one] = (await wool())?.milestones ?? []
  await nonlinear.call({ edit: [{ what: { issue: dye }, changes: [{ field: 'milestone', from: null, to: one?.id ?? null }] }] })

  // The count follows, and leads to the one issue of the two that is in it.
  const issuesTab = page.getByRole('link', { name: 'Issues', exact: true })
  await issuesTab.press('Enter')
  await page.getByRole('button', { name: 'Fold To do' }).press('Enter')
  await page.getByRole('link', { name: 'Plan' }).press('Enter')
  await milestones.getByRole('button', { name: '0 of 1 done in First pair: show the issues' }).click()
  await expect(page).toHaveURL(new RegExp(`/project/${String(project)}/issues`))
  await expect(page.getByText('Dye the wool')).toBeVisible()
  await expect(page.getByText('Knit the socks')).toHaveCount(0)
  await page.getByRole('link', { name: 'Plan' }).press('Enter')
  await issuesTab.press('Enter')
  await expect(page.getByRole('button', { name: 'Open To do' })).toBeVisible()

  // An agent’s draft comes up by itself, and is published where it stands.
  await page.getByRole('link', { name: 'Plan' }).click()
  const agent = await nonlinear.asAgent('agent-a')
  await agent.call({ draft_update: { project: 'Wool', over: null, health: 'at_risk', text: 'The dye is late.' } })
  const draft = page.getByRole('region', { name: 'Unpublished update' })
  await expect(draft).toContainText('The dye is late.')
  await draft.getByRole('button', { name: 'Publish' }).click()
  await expect(page.getByRole('region', { name: 'Latest update', exact: true })).toContainText('At risk')

  // Read again, a number of it opens its issues above it. Esc closes only those, and the number has the focus again.
  await page.getByRole('radio', { name: 'Updates' }).click()
  await page.getByRole('button', { name: /^Read the update from / }).click()
  const read = page.getByRole('dialog', { name: /^Update for / })
  const added = read.getByRole('button', { name: /^2 added, / })
  await added.click()
  const issues = page.getByRole('dialog', { name: /^Added, / })
  await expect(issues.getByText('Knit the socks')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(issues).toHaveCount(0)
  await expect(read).toBeVisible()
  await expect(added).toBeFocused()
  await read.getByRole('button', { name: 'Edit update…' }).click()
  await expect(read.getByRole('textbox', { name: 'Update text' })).toBeFocused()
  await read.getByRole('button', { name: 'Cancel' }).click()
  await expect(read.getByRole('button', { name: 'Edit update…' })).toBeFocused()
  await read.getByRole('button', { name: 'Edit update…' }).click()
  await read.getByRole('textbox', { name: 'Update text' }).fill('The dye arrives tomorrow.')
  await read.getByRole('button', { name: 'Save changes' }).click()
  await expect(read).toContainText('Edited')
  await expect(read).toContainText('The dye arrives tomorrow.')
  await read.getByText('Earlier versions').click()
  await expect(read.getByText('The dye is late.', { exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(read).toHaveCount(0)

  // Words that were never saved go with the draft, and one Undo brings back both.
  await agent.call({ draft_update: { project: 'Wool', over: null, health: 'on_track', text: 'The dye is here.' } })
  const words = page.getByRole('textbox', { name: 'Update text' })
  await expect(words).toHaveValue('The dye is here.')
  await words.fill('The dye is here, and it is blue.')
  // Right after an agent's change the page takes no press.
  await page.waitForTimeout(500)
  await page.getByRole('button', { name: 'Discard draft' }).press('Enter')
  await expect(words).toHaveValue('')
  await page.locator('.toast').filter({ hasText: 'Discarded the project update draft.' }).getByRole('button', { name: 'Undo' }).click()
  await expect(words).toHaveValue('The dye is here, and it is blue.')
  await page.getByRole('button', { name: 'agent-a Draft' }).click()
  await page.getByRole('option', { name: 'My draft' }).click()
  await expect(words).toHaveValue('')
  // Looking at another draft is no change that somebody made.
  await expect(page.locator('.update-anew')).toHaveText('')
  await words.fill('My own notes.')
  await page.getByRole('radio', { name: 'On track' }).click()
  await page.getByRole('button', { name: 'Save draft' }).click()
  await expect(page.locator('.toast').filter({ hasText: 'Saved the draft.' })).toBeVisible()
  const plan = await nonlinear.call({ project_plan: { project: 'Wool' } })
  expect(plan.draft?.text).toBe('My own notes.')
  expect(plan.other_drafts.map((one) => one.text)).toEqual(['The dye is here, and it is blue.'])
})

test('a project can wait for a project on another team', async ({ nonlinear, openWindow }) => {
  await nonlinear.call({ owner: { add_team: { prefix: 'TST2', name: 'Second' } } })
  const add = (team: string, name: string, starts_on: string, due_on: string) => nonlinear.call({ owner: { add_project: {
    team, name, goal: '', color: null, state: 'planned', priority: 0, lead: null, starts_on, due_on,
  } } })
  const here = await add('TST', 'First project', '2027-01-10', '2027-01-20')
  const there = await add('TST2', 'Second project', '2027-01-01', '2027-01-12')
  const after = await add('TST', 'Third project', '2027-01-21', '2027-01-28')
  await nonlinear.call({ edit: [{ what: { project: after }, changes: [{ field: 'waits_for', from: { add: [], remove: [] }, to: { add: [here], remove: [] } }] }] })
  const page = await openWindow({ path: `/project/${String(here)}` })
  await page.getByRole('button', { name: /Depends on$/ }).press('Enter')
  const choice = page.getByRole('option', { name: /Second project/ })
  await expect(choice).toContainText('TST2')
  await choice.click()
  await expect.poll(async () => (await nonlinear.call({ project_plan: { project: String(here) } })).planned.waits_for).toEqual([there])
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Delay together by 2 days' }).press('Enter')
  await expect.poll(async () => {
    const { projects } = await nonlinear.call({ window: 'basics' })
    return [here, there, after].map((id) => projects.find((one) => one.id === id)?.starts_on)
  }).toEqual(['2027-01-12', '2027-01-01', '2027-01-23'])
})
