import { expect, test } from './nonlinear.ts'

test('an automation draft survives closing and its run can be undone without removing the filing', async ({ nonlinear, openWindow }) => {
  await nonlinear.call({ owner: { save_field: {
    id: 0, revision: 0, team: 'TST', name: 'Size', kind: 'number', choices: [], position: 1, agents_may_set: false,
  } } })
  const page = await openWindow({ path: '/team/TST/settings/automations' })
  await page.setViewportSize({ width: 960, height: 640 })
  await page.getByRole('button', { name: 'New automation' }).click()
  await page.getByLabel('Automation name').fill('Welcome')
  await page.getByRole('button', { name: 'Issue created' }).click()
  await page.getByRole('group', { name: 'Then' }).getByRole('button', { name: 'Add', exact: true }).click()
  await page.getByText('Add a comment', { exact: true }).click()
  await page.getByLabel('Comment text').fill('Check the details.')
  await page.getByRole('group', { name: 'Then' }).getByRole('button', { name: 'Add', exact: true }).click()
  await page.getByText('Set Size…', { exact: true }).click()
  await page.getByLabel('Size', { exact: true }).fill('3')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: /Resume editing/ }).click()
  await expect(page.getByLabel('Comment text')).toHaveValue('Check the details.')
  await expect(page.getByLabel('Size', { exact: true })).toHaveValue('3')
  // While a run limit is off, nobody can fold it away.
  const more = page.getByRole('button', { name: /^More options/ })
  await more.press('Enter')
  await page.getByRole('button', { name: 'No limit', exact: true }).first().press('Enter')
  await more.press('Enter')
  await expect(page.getByLabel('Runs per minute')).toBeVisible()
  await page.getByRole('button', { name: 'Use default limit' }).press('Enter')
  await expect(more).not.toHaveAttribute('aria-disabled', 'true')
  await more.press('Enter')
  await expect(page.getByLabel('Runs per minute')).toHaveCount(0)
  await page.getByRole('button', { name: 'Save and switch on' }).click()
  await expect(page.getByRole('switch', { name: 'Welcome' })).toBeChecked()
  await nonlinear.call({ create: { issue: { team: 'TST', title: 'A finding', description: '', kind: null, area: null, priority: 0, project: null, parent: null, labels: [], done_means: [], touches: [], outside: false, status: null, owners: [], due_on: null, files: [] }, anyway: true } })
  await page.getByRole('button', { name: /View runs/ }).click()
  await expect(page.getByText('Added a comment')).toBeVisible()
  await expect(page.getByText('Size: 3')).toBeVisible()
  await page.getByRole('main').getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(page.getByRole('main')).toContainText('Undone')
  await expect(page.getByText('A finding')).toBeVisible()
  await page.getByRole('button', { name: 'Back to automations' }).click()
  await expect(page.getByRole('button', { name: /View runs/ })).toBeFocused()
  await page.getByRole('button', { name: /View runs/ }).click()
  await page.getByRole('button', { name: 'Edit automation…' }).click()
  await page.getByLabel('Comment text').fill('Keep this draft.')
  const [from] = await nonlinear.call({ automations: { team: 'TST' } })
  if (!from) throw new Error('The saved automation is missing.')
  await nonlinear.call({ owner: { save_automation: { from, to: { ...from, name: 'Changed elsewhere' }, before: null } } })
  await expect(page.getByRole('button', { name: 'Replace saved automation' })).toBeVisible()
  await expect(page.getByLabel('Comment text')).toHaveValue('Keep this draft.')
  await page.getByRole('button', { name: 'Replace saved automation' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect((await nonlinear.call({ automations: { team: 'TST' } }))[0]?.then).toContainEqual({ comment: 'Keep this draft.' })
})

test('the form of a schedule shows what is saved, and its words stay in sight after it goes to Trash', async ({ nonlinear, openWindow }) => {
  const template = await nonlinear.call({ owner: { save_template: { from: null, to: { id: 0, team: 'TST', name: 'Weekly check', shape: {
    title: 'Check the backups', description: '', kind: null, priority: 0, labels: [], project: null, done_means: [], owner: null, default_for: 'nobody',
  } } } } })
  const clock = { template: template.id, every: 'day' as const, at: '08:00', first_on: '2030-01-07', due_after_days: 3, turns: [], wait: true }
  await nonlinear.call({ owner: { save_automation: { from: null, before: null, to: {
    id: 0, team: 'TST', name: 'Weekly check', when: { clock }, only_if: [], then: [], on: true, minute: null, hour: null, next_at: null, why: null, stopped_at: null,
  } } } })
  const saved = async () => {
    const [one] = await nonlinear.call({ automations: { team: 'TST' } })
    if (!one) throw new Error('The saved schedule is missing.')
    return one
  }
  const page = await openWindow({ path: '/team/TST/settings/automations' })
  await page.getByRole('button', { name: /^Edit automation Weekly check/ }).click()
  await expect(page.getByRole('button', { name: /^At: 8:00/ })).toBeVisible()
  const first = (await saved()).next_at
  await page.getByRole('button', { name: 'Skip next issue' }).click()
  await expect.poll(async () => (await saved()).next_at).not.toBe(first)
  await page.locator('main').focus()
  await page.keyboard.press('Meta+z')
  await expect.poll(async () => (await saved()).next_at).toBe(first)
  // Nothing was changed here, so another window's change is no clash.
  const from = await saved()
  await nonlinear.call({ owner: { save_automation: { from, to: { ...from, when: { clock: { ...clock, at: '09:30' } } }, before: null } } })
  await expect(page.getByRole('button', { name: /^At: 9:30/ })).toBeVisible()
  await page.getByRole('radio', { name: '5 days later' }).click()
  await expect(page.getByRole('radio', { name: '5 days later' })).toBeChecked()
  await expect(page.getByRole('alert')).toHaveCount(0)

  await nonlinear.call({ owner: { trash: [{ kind: 'automation', id: String(from.id) }] } })
  await expect(page.getByRole('alert')).toContainText('This schedule is in Trash or was removed.')
  await page.getByRole('button', { name: 'Back to automations' }).click()
  const unsent = page.getByRole('region', { name: 'Unsent schedule draft' })
  await expect(unsent).toContainText('Schedule “Weekly check” is in Trash or was removed.')
  await expect(unsent).toContainText(/Every day at 9:30.AM · Starts January 7, 2030 · Due 5 days later/)
  await unsent.getByRole('button', { name: 'Discard my draft' }).click()
  await expect(unsent).toHaveCount(0)
  await page.locator('.toast').getByRole('button', { name: 'Undo' }).click()
  await expect(unsent).toContainText('Due 5 days later')

  const drafts = await openWindow({ path: '/drafts' })
  const line = drafts.getByRole('listitem', { name: 'Changes to schedule “Weekly check”' })
  await expect(line).toContainText('Due 5 days later')
  await expect(line).toContainText('Your draft is still here. Restore the automation from Trash to keep editing.')
})
