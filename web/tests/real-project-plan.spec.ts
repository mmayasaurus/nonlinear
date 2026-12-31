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

  await page.getByRole('button', { name: 'Describe what this project is for' }).click()
  const goal = page.getByRole('textbox', { name: 'What this project is for' })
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
  await milestones.getByRole('button', { name: '0 of 1 done in First pair: show the issues' }).click()
  await expect(page).toHaveURL(new RegExp(`/project/${String(project)}/issues`))
  await expect(page.getByText('Dye the wool')).toBeVisible()
  await expect(page.getByText('Knit the socks')).toHaveCount(0)

  // An agent’s draft comes up by itself, and is published where it stands.
  await page.getByRole('link', { name: 'Plan' }).click()
  const agent = await nonlinear.asAgent('agent-a')
  await agent.call({ draft_update: { project: 'Wool', over: null, health: 'at_risk', text: 'The dye is late.' } })
  const draft = page.getByRole('region', { name: 'An update that waits to be published' })
  await expect(draft).toContainText('The dye is late.')
  await draft.getByRole('button', { name: 'Publish' }).click()
  await expect(page.getByRole('region', { name: 'Latest update', exact: true })).toContainText('At risk')

  // Read again, a number of it opens its issues above it. Esc closes only those, and the number has the focus again.
  await page.getByRole('radio', { name: 'Updates' }).click()
  await page.getByRole('button', { name: /^Read the update of / }).click()
  const read = page.getByRole('dialog', { name: /^Update of / })
  const added = read.getByRole('button', { name: /^2 added, / })
  await added.click()
  const issues = page.getByRole('dialog', { name: /^Added, / })
  await expect(issues.getByText('Knit the socks')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(issues).toHaveCount(0)
  await expect(read).toBeVisible()
  await expect(added).toBeFocused()
})
