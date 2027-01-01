import { expect, test } from './nonlinear.ts'

// A vote on an estimate: the page that ships, on a real server.

test('an agent’s number stays hidden until the vote is over, and only the owner’s press makes it the estimate', async ({ nonlinear, openWindow }) => {
  const id = await nonlinear.call({ create: { issue: {
    team: 'TST', title: 'How big is this?', description: '', kind: 'feature', area: null, priority: 0, project: null, parent: null, labels: [],
    done_means: [], touches: [], outside: false, status: null, owners: [], due_on: null, files: [],
  }, anyway: true } })
  await nonlinear.call({ edit: [{ what: { team: 'TST' }, changes: [{ field: 'estimates', from: { scale: 'off' }, to: { scale: 'fibonacci' } }] }] })
  const agent = await nonlinear.asAgent('agent-a')
  const page = await openWindow({ path: `/issue/${id}`, size: 'least', colorScheme: 'dark' })
  const estimate = page.locator('[data-fact=estimate]')
  await expect(estimate).toContainText('None')
  await page.keyboard.press('Shift+E')
  await page.getByRole('button', { name: 'Ask agents to vote…' }).press('Enter')
  const ask = page.getByRole('dialog', { name: 'Ask agents to vote' })
  await expect(ask).toBeVisible()
  // Whoever is on shift is ticked already.
  const tick = ask.getByRole('checkbox', { name: 'Ask agent-a to vote' })
  if (!await tick.isVisible()) {
    await ask.getByRole('button', { name: 'Add agent…' }).press('Enter')
    await page.getByRole('menuitem', { name: /^agent-a/ }).press('Enter')
  }
  await expect(tick).toBeChecked()
  const other = ask.getByRole('checkbox', { name: 'Ask agent-b to vote' })
  if (await other.isVisible() && await other.isChecked()) await other.press('Space')
  await ask.getByRole('radio', { name: 'None' }).press('Space')
  await ask.getByRole('button', { name: 'Start vote' }).press('Enter')
  const vote = page.getByRole('region', { name: 'Vote on the estimate' })
  await expect(vote).toContainText('0 of 1 agent has responded.')

  await agent.call({ vote: { id, size: 5, why: 'Two screens and a table.' } })
  await expect(vote).toContainText('1 of 1 agent has responded.')
  await expect(page.locator('main')).not.toContainText('Two screens and a table.')
  // The keys rest for a moment after the question has closed.
  const five = vote.getByRole('radio', { name: '5', exact: true })
  await expect(async () => {
    await five.press('Space')
    await expect(five).toBeChecked({ timeout: 200 })
  }).toPass({ intervals: [450] })
  await vote.getByRole('button', { name: 'Vote 5' }).press('Enter')

  // Both have voted, so it is over. Nothing is set by that.
  const over = page.getByRole('region', { name: 'Voting ended in agreement' })
  await expect(over).toContainText('Two screens and a table.')
  await expect(estimate).toContainText('None')
  await over.getByRole('button', { name: 'Set estimate to 5' }).press('Enter')
  await expect(over).toHaveCount(0)
  await expect(estimate).toContainText('5')
  // The result can still be read.
  const earlier = page.getByRole('button', { name: 'Earlier rounds' })
  await earlier.press('Enter')
  await expect(page.getByRole('region', { name: 'Earlier round', exact: true })).toContainText('Two screens and a table.')
  await page.keyboard.press('Meta+z')
  await expect(estimate).toContainText('None')
  await expect(over).toBeVisible()
})
