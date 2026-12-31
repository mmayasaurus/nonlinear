import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expectNoBarriers, openGallery } from './gallery.ts'
import { expect, expectBigEnough, expectNothingCutOff, looks, test } from './nonlinear.ts'
import { file, statusNamed } from './real-parts.ts'

test('agent talk sidebar follows live changes, opens a file tab, quotes two lines, and restores tabs after reload', async ({ nonlinear, openWindow }) => {
  const id = await file(nonlinear.call, 'Follow changes beside talk', { status: await statusNamed(nonlinear, 'To do') })
  const agent = await nonlinear.asAgent('agent-a')
  await agent.call({ claim: { id, anyway: false, with: [] } })

  const basics = await nonlinear.call({ window: 'basics' })
  const agentId = basics.crew.find((member) => member.name === 'agent-a')?.id
  if (agentId === undefined) throw new Error('Expected agent-a in crew')

  const [place] = await nonlinear.call({ window: { code_folders: { id } } })
  if (!place?.path.startsWith(join(nonlinear.folder, 'crew-'))) throw new Error('Expected the test work folder')
  const cwd = place.path
  const main = join(nonlinear.folder, 'repository')
  mkdirSync(main)
  const git = (at: string, ...args: string[]) => execFileSync(
    'git',
    ['-c', 'user.name=agent-a', '-c', 'user.email=agent-a@example.com', ...args],
    { cwd: at, env: { PATH: process.env['PATH'], GIT_CONFIG_SYSTEM: '/dev/null', GIT_CONFIG_GLOBAL: '/dev/null' } },
  )
  const save = (name: string, text: string) => { writeFileSync(join(cwd, name), text) }
  git(main, 'init', '-q', '-b', 'main')
  git(main, 'commit', '--allow-empty', '-qm', 'Start')
  git(main, 'worktree', 'add', '-qb', 'work', cwd)
  save('claims.rs', 'fn one() {}\nfn two() {}\nfn three() {}\n')
  await agent.call({ comment: { id, body: 'What this does (claims.rs): Checks for overlapping claims.' } })

  // Its reload below cuts the connection for news.
  const page = await openWindow({ path: `/rooms?room=room-one-${String(agentId)}`, causes: [/^failed: \/v1\/changes$/] })
  await expect(page.getByRole('heading', { level: 1, name: 'agent-a' })).toBeVisible()

  // Make sure the sidebar is open, then add Changes from the "+" menu.
  const show = page.getByRole('button', { name: /^Show sidebar/, pressed: false })
  if (await show.isVisible()) await show.click()
  await page.getByRole('button', { name: 'Open a tab' }).click()
  await page.getByRole('menuitem', { name: /Changes/ }).click()

  // Live file change appears in the Changes tab without reload.
  const code = page.locator('.code-reading')
  await expect(code).toContainText('fn one() {}', { timeout: 3_000 })
  await expect(page.locator('.code-summary')).toContainText('Checks for overlapping claims.')
  save('claims.rs', 'fn one() {}\nfn updated_two() {}\nfn three() {}\n')
  await expect(code).toContainText('fn updated_two() {}', { timeout: 3_000 })

  // Open claims.rs in its own tab.
  await page.getByRole('button', { name: 'Open in its own tab' }).click()
  await expect(page.getByRole('tab', { name: 'claims.rs' })).toHaveAttribute('aria-selected', 'true')
  await expect(page.locator('.code-summary')).toContainText('Checks for overlapping claims.')

  // Mark two lines via gutter click + Shift+click, quote into chat, type words, and send.
  const gutters = page.locator('.code-reading .code-gutter')
  await gutters.nth(0).click()
  await gutters.nth(1).click({ modifiers: ['Shift'] })
  await expect(page.locator('.scode-mark-bar')).toContainText('Lines 1 to 2')
  await page.locator('.scode-mark-bar').getByRole('button', { name: 'Quote in chat' }).click()

  // Tag sits above the message box while typed text stays intact.
  await expect(page.locator('.squote-drafts')).toContainText('claims.rs, lines 1 to 2')
  const composer = page.locator('.room-write textarea')
  await composer.fill('Does this handle two calls at once?')
  await page.getByRole('button', { name: 'Send', exact: true }).click()

  // Sent owner message shows the clickable quote tag above the words.
  const sentTag = page.locator('.room-own .squote-sent').getByRole('button', { name: /claims\.rs, lines 1 to 2/ })
  await expect(sentTag).toBeVisible()
  await expect(page.locator('.room-own')).toContainText('Does this handle two calls at once?')

  // Reloading restores the sidebar tabs and active state.
  await page.reload()
  await expect(page.getByRole('tab', { name: 'claims.rs', selected: true })).toBeVisible()
  // At the default width one of the three tabs can be in the overflow menu.
  await page.getByRole('separator', { name: 'Chat sidebar width' }).press('End')
  await expect(page.getByRole('tab', { name: /Changes/ })).toBeVisible()

  // The server can hide a file by content alone. Revealing it here must not allow a quote
  // or reveal it in another tab, even when the path stays the same.
  await expect(code).toContainText('updated_two')
  save('claims.rs', '// PRIVATE KEY-----\nkeep this local\n')
  const reveal = page.getByRole('button', { name: 'Show file anyway', exact: true })
  const quote = page.getByRole('button', { name: 'Quote in chat' })
  await expect(reveal).toBeVisible()
  await expect(page.locator('.code-summary')).toHaveCount(0)
  await expect(code).toHaveCount(0)
  await reveal.click()
  await expect(code).toContainText('keep this local')
  await expect(quote).toHaveCount(0)
  await page.getByRole('tab', { name: /Changes/ }).click()
  await expect(reveal).toBeVisible()
  await expect(code).toHaveCount(0)
  await expect(quote).toHaveCount(0)
  await reveal.click()
  await expect(code).toContainText('keep this local')
  await expect(quote).toHaveCount(0)
  await page.getByRole('button', { name: 'Open in its own tab' }).click()
  await expect(reveal).toBeVisible()
  await expect(code).toHaveCount(0)
})

test('background tasks follow the agent, fetch only the open output and leave the stop request in the draft', { tag: '@clock' }, async ({ nonlinear, openWindow }) => {
  const [agent] = await nonlinear.call({ window: 'crew' })
  if (!agent) throw new Error('Expected an agent in the test crew.')
  await nonlinear.stop()
  const home = join(nonlinear.folder, '../home')
  mkdirSync(home, { recursive: true })
  writeFileSync(join(home, 'running'), '')
  await nonlinear.startAgain()

  const page = await openWindow({ path: `/rooms?room=room-one-${String(agent.crew.id)}` })
  const composer = page.locator('.room-write textarea')
  await composer.fill('Keep these words.')
  let reads = 0
  page.on('request', (request) => {
    const body = request.postData() ?? ''
    if (body.includes('"running_text"')) reads++
  })
  await expect(page.getByRole('button', { name: /Hide sidebar, [23] running/ })).toBeVisible()
  await page.getByRole('button', { name: 'Open a tab' }).click()
  await page.getByRole('menuitem', { name: /Background tasks/ }).click()
  const helper = page.getByRole('button', { name: /Check the build/ })
  await expect(helper).toBeVisible()
  await expect(page.getByRole('button', { name: /Review the changes/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /Run the tests/ })).toBeVisible()
  expect(reads).toBe(0)

  await helper.click()
  await expect.poll(() => reads).toBeGreaterThan(0)
  await expect(page.getByRole('region', { name: 'Task output' })).toHaveText('Checking the build')
  await page.getByRole('button', { name: 'Ask the agent to stop it' }).click()
  await expect(composer).toHaveValue('Keep these words.\nPlease stop “Check the build”.')
  await expect(page.locator('.room-own')).toHaveCount(0)
  await page.getByRole('button', { name: 'Back to tasks' }).click()
  await expect(helper).toBeVisible()

  // The command ends five seconds after startup, even if the window took longer to open.
  await expect(page.getByRole('button', { name: 'Hide sidebar, 2 running' })).toBeVisible({ timeout: 10_000 })
  await expect(page.getByRole('button', { name: /Run the tests/ })).toContainText('Done')
  const crew = await openWindow({ path: '/crew' })
  await crew.getByRole('button', { name: `View background tasks for ${agent.crew.name}` }).click()
  await crew.getByRole('button', { name: /Check the build/ }).click()
  await expect(crew.getByRole('region', { name: 'Task output' })).toHaveText('Checking the build')
})

const sidebarStates = ['overview', 'changes', 'file', 'tasks', 'many', 'empty'] as const

for (const { name, theme, colorScheme, size, ...look } of looks) {
  test(`sidebar gallery states for rooms and chats: ${name}`, async ({ page }) => {
    test.slow()
    await page.setViewportSize(size === 'least' ? { width: 960, height: 640 } : { width: 1440, height: 900 })
    for (const only of ['rooms', 'chats'] as const) {
      for (const show of sidebarStates) {
        const said = await openGallery(page, { only, show, theme, mode: colorScheme, ...look })
        await expect(page.getByRole('tabpanel')).toBeVisible()
        await expectNoBarriers(page)
        await expectNothingCutOff(page)
        await expectBigEnough(page)
        expect(said, `${only}:${show}`).toEqual([])
      }
    }
  })
}

test('small window (960x640) replaces the talk with the sidebar and preserves typed words on Back to chat', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 640 })
  await openGallery(page, { only: 'chats', show: 'overview' })
  await page.getByRole('button', { name: 'Back to chat' }).click()
  const field = page.locator('.chat-write textarea')
  await field.fill('Keep my draft safe')
  await page.getByRole('button', { name: /Show sidebar/ }).click()
  await expect(page.getByRole('button', { name: 'Back to chat' })).toBeVisible()
  await page.getByRole('button', { name: 'Back to chat' }).click()
  await expect(field).toHaveValue('Keep my draft safe')
})
