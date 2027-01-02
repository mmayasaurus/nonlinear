import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Nonlinear } from './nonlinear.ts'

const key = 'chat-context.work.permission.'

async function trial(nonlinear: Nonlinear, several = false) {
  await nonlinear.stop()
  mkdirSync(join(nonlinear.home, 'permission-trial'), { recursive: true })
  nonlinear.program('claude', readFileSync(new URL('../../crates/server/tests/stand-ins/claude', import.meta.url), 'utf8'))
  if (several) nonlinear.program('codex', readFileSync(new URL('../../crates/server/tests/stand-ins/codex', import.meta.url), 'utf8'))
  await nonlinear.startAgain()
  return addProject(nonlinear, 'One')
}

function addProject(nonlinear: Nonlinear, name: string) {
  return nonlinear.call({ owner: { add_project: { team: 'TST', name, goal: '', color: null, state: null, priority: 0, lead: null, starts_on: null, due_on: null } } })
}

test('one_ai_only_shows_no_group and Apply to all has one Undo', async ({ nonlinear, openWindow }) => {
  const project = await trial(nonlinear)
  const page = await openWindow({ path: '/preferences/permissions' })
  await expect(page.getByRole('radio', { name: /^Ask me before anything/ })).toBeChecked()
  const picker = page.getByRole('button', { name: / One$/ })
  await expect(picker).toBeEnabled()
  await expect(page.getByRole('heading', { name: 'By AI' })).toHaveCount(0)
  await picker.click()
  await page.getByRole('option', { name: 'Ask me for the risky things' }).click()
  await expect(picker).toContainText('Ask me for the risky things')
  await page.getByRole('button', { name: 'Apply to all…' }).click()
  await expect(picker).toContainText('default')
  await expect(page.getByRole('region', { name: 'Messages' })).toContainText('Permissions applied to all chats.')
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(async () => (await nonlinear.call({ window: 'basics' })).prefs[key + 'project.' + String(project)]).toBe('risky')

  // The exception sorts after eleven ordinary projects.
  for (let i = 1; i <= 11; i++) await addProject(nonlinear, 'Item ' + String(i))
  const projects = page.locator('.permission-group').filter({ has: page.getByRole('heading', { name: 'Projects', exact: true }) })
  const more = projects.getByRole('button', { name: 'Show 1 more' })
  await expect(more).toBeVisible()
  await expect(projects.locator('.permission-line').first()).toContainText('One')
  await more.click()
  await expect(projects.locator('.permission-line')).toHaveCount(12)
  // It comes up where "Show 1 more" was pressed, and takes no press before the pointer has moved.
  await page.mouse.move(3, 3)
  await projects.getByRole('button', { name: 'Show fewer' }).click()
  await expect(projects.locator('.permission-line')).toHaveCount(11)
})

test('go_ahead_shows_at_every_width_and_ends_when_it_said, go_ahead_shows_where_permissions_are_hidden', { tag: '@clock' }, async ({ nonlinear, openWindow }) => {
  const project = await trial(nonlinear)
  const models = await nonlinear.call({ window: { chats: 'models' } })
  const model = models.find((one) => one.can_work)
  if (!model) throw new Error('No trial model')
  const chat = await nonlinear.call({ window: { chats: { new: { model: model.id, for_work: true } } } })
  await nonlinear.call({ window: { chats: { work_pane: { chat, project } } } })
  const page = await openWindow({ path: '/chat/' + String(chat) })
  const foot = page.locator('.work-foot')
  await foot.getByRole('button', { name: /Ask me before anything/ }).click()
  const dialog = page.getByRole('dialog', { name: 'What your agent can do' })
  const setting = key + 'chat.' + String(chat)
  await dialog.getByRole('button', { name: 'Done' }).click()
  await expect(dialog).toHaveCount(0)
  expect((await nonlinear.call({ window: 'basics' })).prefs[setting]).toBeUndefined()

  // Picking the current default explicitly keeps this chat strict when the default changes.
  await foot.getByRole('button', { name: /Ask me before anything/ }).click()
  await dialog.getByRole('radio', { name: /^Ask me before anything/ }).click({ force: true })
  await dialog.getByRole('button', { name: 'Done' }).click()
  await expect(foot).toContainText('Ask me before anything · This chat')
  await nonlinear.call({ window: { set_chat_context: { key: key + 'all', from: null, to: 'go' } } })
  await expect(foot).toContainText('Go ahead is off for this chat but on by default')
  await nonlinear.call({ window: { set_chat_context: { key: key + 'all', from: 'go', to: 'ask' } } })
  await foot.getByRole('button', { name: /Ask me before anything/ }).click()
  await dialog.getByRole('radio', { name: /^Go ahead/ }).click({ force: true })
  await dialog.getByRole('radio', { name: 'Custom…' }).press('Space')
  await dialog.getByRole('textbox', { name: 'Amount' }).fill('20')
  await dialog.getByRole('button', { name: 'Turn on' }).click()
  await expect(foot).toContainText(/Go ahead · 20 min left · This chat/)
  const before = (await nonlinear.call({ window: 'basics' })).prefs[setting]
  await nonlinear.call({ window: { set_pref: { key: 'chats.show-permissions', value: false } } })
  for (const width of [1200, 640, 320]) {
    await page.setViewportSize({ width, height: 768 })
    await expect(foot.getByText(/Go ahead · 20 min left/)).toBeInViewport()
  }
  await nonlinear.call({ window: { set_chat_context: { key: setting, from: before ?? null, to: Date.now() + 8_000 } } })
  await expect(foot).toContainText(/sec left/)
  await expect(page.getByText('Go ahead ended', { exact: true })).toBeVisible({ timeout: 15_000 })
  await expect(foot).not.toContainText('Go ahead')
  await page.getByRole('button', { name: 'Use default' }).click()
  await expect(page.getByText('Go ahead ended', { exact: true })).toHaveCount(0)
})

test('the_example_says_what_really_happens and the_chat_says_whose_choice_it_is', async ({ nonlinear, openWindow }) => {
  const project = await trial(nonlinear, true)
  const models = await nonlinear.call({ window: { chats: 'models' } })
  const model = models.find((one) => 'account' in one.place && one.place.account.program === 'claude' && one.can_work)
  if (!model) throw new Error('No trial model')
  const chat = await nonlinear.call({ window: { chats: { new: { model: model.id, for_work: true } } } })
  await nonlinear.call({ window: { chats: { work_pane: { chat, project } } } })
  const set = (where: string, to: string) => nonlinear.call({ window: { set_chat_context: { key: key + where, from: null, to } } })
  await set('project.' + String(project), 'ask')
  await set('ai.Claude', 'go')
  const page = await openWindow({ path: '/preferences/permissions' })
  await page.getByRole('link', { name: 'By AI', exact: true }).click()
  const group = page.locator('[data-setting="by-ai"]')
  const example = group.locator('.permission-example')
  await expect(example).toContainText('In this project, Claude will ask first.')
  const choose = group.getByRole('button', { name: /When a project and an AI/ })
  await choose.click()
  await page.getByRole('option', { name: 'Use the AI’s setting' }).click()
  await expect(example).toContainText('In this project, Claude will go ahead.')
  const view = await openWindow({ path: '/chat/' + String(chat) })
  await expect(view.locator('.work-foot')).toContainText('Go ahead · Always · set for Claude')
  await page.getByRole('button', { name: / One$/ }).click()
  await page.getByRole('option', { name: 'Set permissions by AI…' }).click()
  const projectChoices = page.getByRole('dialog', { name: 'One' })
  await projectChoices.getByRole('button', { name: / Claude$/ }).click()
  await page.getByRole('option', { name: 'Ask me for the risky things' }).click()
  await projectChoices.getByRole('button', { name: 'Close' }).click()
  await expect(example).toContainText('In this project, Claude will ask about risky things.')
  await expect(view.locator('.work-foot')).toContainText('Claude in this project')
  await set('chat.' + String(chat), 'ask')
  await expect(view.locator('.work-foot')).toContainText('This chat')

  // A retired agent blocks even the chat’s own grant. Both windows must show it.
  await nonlinear.call({ window: { set_chat_context: { key: key + 'chat.' + String(chat), from: 'ask', to: 'go' } } })
  await expect(view.locator('.work-foot')).toContainText('Go ahead · Always · This chat')
  const agent = (await nonlinear.call({ window: 'basics' })).crew.find(({ name }) => name === 'agent-a')
  if (!agent) throw new Error('Missing test agent')
  await nonlinear.call({ window: { set_chat_context: { key: 'chat-context.agent.' + String(chat), from: null, to: agent.id } } })
  await nonlinear.call({ owner: { trash: [{ kind: 'crew', id: String(agent.id) }] } })
  await expect(view.locator('.work-foot')).toContainText('Ask me before anything · Retired agent')
  await expect(page.locator('[data-setting="' + key + 'chat.' + String(chat) + '"]')).toContainText('Ask me before anything (retired agent)')
})
