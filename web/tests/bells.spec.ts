import { expect, test } from './nonlinear.ts'

test('a project, an issue and a saved view each keep their own bell', async ({ nonlinear, openWindow }) => {
  const project = await nonlinear.call({ owner: { add_project: {
    team: 'TST', name: 'Work', goal: '', color: null, state: null, priority: 0, lead: null, starts_on: null, due_on: null,
  } } })
  const id = await nonlinear.call({ create: { anyway: true, issue: {
    team: 'TST', title: 'Review this', project, description: '', kind: 'feature', area: null, priority: 0, parent: null,
    labels: [], done_means: [], touches: [], outside: false, status: null, owners: [], due_on: null, files: [],
  } } })
  const [view] = await nonlinear.call({ owner: { save_view: {
    id: 0, revision: 0, team: null, project: null, name: 'Review queue', icon: 'list', view: { v: 2, filter: [], layout: 'list' }, table: {},
  } } })
  const work = await openWindow({ path: `/project/${String(project)}/issues` })
  await work.getByRole('button', { name: /^Tell me about Work,/ }).click()
  await work.getByRole('menuitemradio', { name: /^Everything/ }).click()
  await expect(work.getByRole('button', { name: 'Tell me about Work, Everything' })).toBeVisible()
  const issue = await openWindow({ path: `/issue/${id}` })
  await issue.getByRole('button', { name: /^Tell me about TST-/ }).click()
  await issue.getByRole('menuitemradio', { name: /^Nothing/ }).click()
  await expect(issue.getByRole('button', { name: `Tell me about ${id}, Nothing` })).toBeVisible()
  await issue.keyboard.press('Shift+s')
  await expect(issue.getByRole('button', { name: `Tell me about ${id}, Everything` })).toBeVisible()
  await issue.keyboard.press('Shift+s')
  await expect(issue.getByRole('button', { name: `Tell me about ${id}, Use project settings` })).toBeVisible()
  const saved = await openWindow({ path: `/view/${String(view)}`, causes: [/^failed: \/v1\/(changes|call)$/] })
  await saved.getByRole('button', { name: /^Tell me about Review queue,/ }).click()
  const begins = saved.getByRole('switch', { name: 'Tell me when an issue begins to fit' })
  await begins.press('Space')
  await expect(begins).toBeChecked()
  await expect(saved.getByRole('switch', { name: 'Tell me when an issue is finished' })).not.toBeChecked()
  await saved.keyboard.press('Escape')
  await saved.reload()
  await expect(saved.getByRole('button', { name: 'Tell me about Review queue, New matches' })).toBeVisible()
})
