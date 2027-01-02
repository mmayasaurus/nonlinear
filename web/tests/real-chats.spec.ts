import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import type { ModelView } from '../src/wire/ModelView.ts'
import { expect, test, type Nonlinear } from './nonlinear.ts'
import { file, noPlan } from './real-parts.ts'

// Chats on a real server with a real database. No real AI program is started: a small stand-in
// speaks the local Splash protocol over a Unix socket inside the test's own home folder.

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
// Where the model runs arrives separately. A press during that change is held back.
const standInOffer = (page: Page) => button(page, 'picked Stays on this Mac. Costs nothing.')
const field = (page: Page) => page.getByRole('textbox', { name: /^Write to/ })

// Its name, its tab and what VoiceOver hears say the same words.
const said = (page: Page) => page.getByRole('group', { name: 'What was said' })

const shellQuote = (text: string) => `'${text.replace(/'/g, "'\\''")}'`

const standInSplashScript = (replies: readonly string[]) => `
import { existsSync, unlinkSync } from 'node:fs'
import { createServer } from 'node:http'

const args = process.argv.slice(2)
const hostIndex = args.indexOf('--host')
const host = hostIndex >= 0 ? (args[hostIndex + 1] ?? '') : ''
const socket = host.startsWith('unix:') ? host.slice(5) : ''
const key = process.env.SPLASH_API_KEY ?? ''
const holdFile = process.env.HOME ? process.env.HOME + '/hold' : ''
const replies = ${JSON.stringify(replies)}

if (!socket) process.exit(2)
if (existsSync(socket)) unlinkSync(socket)

const send = (res, data) => {
  if (!res.destroyed) res.write('data: ' + (typeof data === 'string' ? data : JSON.stringify(data)) + '\\n\\n')
}

const server = createServer((req, res) => {
  if (req.url === '/ready') {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end('{}')
    return
  }
  if (key && req.headers.authorization !== 'Bearer ' + key) {
    res.writeHead(401, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ error: { message: 'no key' } }))
    return
  }
  if (req.url === '/status') {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ weights: { released: false }, memory_actual: { current_bytes: 1234 } }))
    return
  }
  if (req.url === '/v1/chat/completions' && req.method === 'POST') {
    req.resume()
    req.on('end', () => {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' })
      send(res, { model: 'local/picked', choices: [{ delta: { role: 'assistant', content: '' } }] })
      send(res, { choices: [{ delta: { content: 'First piece ' } }] })

      const finish = () => {
        if (res.destroyed) return
        if (holdFile && existsSync(holdFile)) {
          setTimeout(finish, 25)
          return
        }
        send(res, { choices: [{ delta: { content: replies.length > 1 ? replies.shift() : replies[0] } }] })
        send(res, { choices: [{ delta: {}, finish_reason: 'stop' }] })
        send(res, { choices: [], usage: { prompt_tokens: 7, completion_tokens: 4 } })
        send(res, '[DONE]')
        res.end()
      }
      setTimeout(finish, 15)
    })
    return
  }
  res.writeHead(404, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify({ error: { message: 'no such page' } }))
})

const end = () => {
  server.close(() => { process.exit(0) })
  setTimeout(() => { process.exit(0) }, 500).unref()
}
process.on('SIGTERM', end)
process.on('SIGINT', end)
setTimeout(end, 180_000).unref()
server.listen(socket)
`

/** Installs a stand-in local Splash model ("picked"), restarts the test server so it can pick
    the folder, adds the model, and starts it so chats stream immediately on any Mac. */
async function installStandInModel(nonlinear: Nonlinear, replies: readonly string[] = ['second piece.']) {
  const pickedDir = join(nonlinear.folder, '../picked')
  mkdirSync(pickedDir, { recursive: true })
  writeFileSync(join(pickedDir, 'weights.bin'), 'x')
  await nonlinear.stop()
  await nonlinear.startAgain()

  mkdirSync(nonlinear.home, { recursive: true })
  const scriptPath = join(nonlinear.home, 'stand-in-splash.mjs')
  writeFileSync(scriptPath, standInSplashScript(replies))
  nonlinear.program(
    'splash',
    `[ "$1" = "--version" ] && { echo "Splash 1.9.1"; exit 0; }\nexec ${shellQuote(process.execPath)} ${shellQuote(scriptPath)} "$@"`,
  )

  const engines = await nonlinear.call({ window: { chats: 'mac_engines' } })
  const splash = engines.find((one) => one.kind === 'splash')
  if (!splash) throw new Error('Expected the Splash engine to be registered.')
  const picked = await nonlinear.call({ window: { chats: { mac_pick: { engine: splash.id, what: 'folder' } } } })
  if (!picked) throw new Error('Expected test_copy to pick the stand-in model folder.')
  const modelId = await nonlinear.call({ window: { chats: { mac_add: { picked: picked.picked } } } })
  if (modelId === null) throw new Error('Expected mac_add to return a model id.')
  await nonlinear.call({ window: { chats: { mac_start: { model: modelId } } } })
  await expect.poll(async () => {
    const models = await nonlinear.call({ window: { chats: 'mac_models' } })
    const one = models.models.find(({ id }) => id === modelId)
    return one !== undefined && typeof one.state === 'object' && 'running' in one.state
  }).toBe(true)

  const holdFile = join(nonlinear.home, 'hold')
  return {
    modelId,
    hold: () => { writeFileSync(holdFile, '1') },
    release: () => { if (existsSync(holdFile)) rmSync(holdFile) },
  }
}

// A reload breaks off whatever the window is still asking.
const BROKEN_OFF = [/^failed: \/v1\/(changes|call|words)$/]

test('a chat streams an answer in pieces from a stand-in, stops mid-answer, and stays after reloading', async ({ nonlinear, openWindow }) => {
  const standIn = await installStandInModel(nonlinear)
  const page = await openWindow({ path: '/chats', mayComplain: true })

  await expect(page.getByRole('link', { name: 'Chats', exact: true })).toHaveAttribute('aria-current', 'page')
  await expect(page.getByRole('heading', { name: 'Start a chat' })).toBeVisible()

  await page.evaluate(() => {
    window.history.pushState(null, '', '/chats?chat=new')
    window.dispatchEvent(new PopStateEvent('popstate', { state: null }))
  })
  await expect(page.getByRole('dialog', { name: 'New chat' })).toBeVisible()
  await expect(page).not.toHaveURL(/chat=new/)
  await page.keyboard.press('Escape')
  await standInOffer(page).click()
  await expect(field(page)).toBeVisible()

  const chat = page.locator('.chat[data-chat]')
  await expect(chat.getByRole('button', { name: /^(Show|Hide) sidebar/ })).toBeVisible()
  const id = await chat.getAttribute('data-chat')
  if (!id) throw new Error('The chat number is missing.')
  const text = JSON.stringify([{ key: '1', path: 'src/example.rs', from: 1, to: 2, code: 'let x = 0;' }])
  await nonlinear.call({ window: { set_draft: { key: `draft.chat-${id}.code quotes`, there: null, value: { from: '', text } } } })
  await expect(chat.locator('.squote-drafts')).toContainText('example.rs, lines 1 to 2')

  // Hold after the first chunk so the test sees live streaming before pressing Stop.
  standIn.hold()
  await field(page).fill('Tell me a short story')
  await button(page, 'Send').click()

  await expect(chat.locator('.squote-drafts')).toHaveCount(0)
  await expect(chat.locator('.squote-sent')).toContainText('example.rs, lines 1 to 2')
  await expect(said(page).getByText('Tell me a short story')).toBeVisible()
  await expect(said(page).getByText('First piece')).toBeVisible()
  await expect(button(page, 'Stop')).toBeVisible()
  await expect(said(page).getByText('second piece.')).toHaveCount(0)

  // It came up under the pointer that pressed "Send", so a press counts only from a hand that moves.
  await page.mouse.move(3, 3)
  await button(page, 'Stop').click()
  await expect(page.getByText('Stopped here')).toBeVisible()
  await expect(button(page, 'Continue')).toBeVisible()
  await expect(button(page, 'Ask again')).toBeVisible()

  // Reloading keeps the open chat, its messages, and its stopped state.
  standIn.release()
  await page.reload()
  await expect(chat.locator('.squote-drafts')).toHaveCount(0)
  await expect(chat.locator('.squote-sent')).toContainText('example.rs, lines 1 to 2')
  await expect(said(page).getByText('Tell me a short story')).toBeVisible()
  await expect(said(page).getByText('First piece')).toBeVisible()
  await expect(page.getByText('Stopped here')).toBeVisible()
  await expect(said(page).getByText(/^Took /)).toHaveCount(0)

  // Continuing finishes the answer cleanly.
  await button(page, 'Continue').click()
  await expect(said(page).getByText('second piece.')).toBeVisible()
  await expect(button(page, 'Continue')).toHaveCount(0)

  // Search opens this reply and leaves its words in the chat’s own search.
  const reply = await said(page).locator('[data-said]').filter({ hasText: 'second piece.' }).last().getAttribute('data-said')
  await page.goto(nonlinear.withKey('/search?words=second%20piece'))
  const result = page.getByRole('listbox', { name: 'Search results' }).getByRole('option').filter({ hasText: 'second piece' }).last()
  await result.click()
  await expect(page.getByRole('searchbox', { name: 'Find in this chat' })).toHaveValue('second piece')
  await expect(chat.locator('[data-match]')).toHaveAttribute('data-said', reply ?? '')
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await result.click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Open beside' }).click()
  await expect(result).toBeVisible()
  await expect(page.locator('#content [data-match]')).toHaveAttribute('data-said', reply ?? '')
})

test('an empty Chats page with no signed-in AI account explains what is missing and links to AI accounts', async ({ nonlinear, openWindow }) => {
  nonlinear.program('claude', noPlan)
  const page = await openWindow({ path: '/chats' })

  await expect(page.getByRole('heading', { name: 'Start a chat' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Open AI accounts' })).toBeVisible()
  await page.getByRole('link', { name: 'Open AI accounts' }).click()
  await expect(page.getByRole('heading', { name: 'AI accounts' })).toBeVisible()
})

test('renaming, moving to trash with undo, and reopening after reload work end to end', async ({ nonlinear, openWindow }) => {
  await installStandInModel(nonlinear)
  const page = await openWindow({ path: '/chats', mayComplain: true })

  await standInOffer(page).click()
  await field(page).fill('First question')
  await button(page, 'Send').click()
  await expect(said(page).getByText('First piece second piece.')).toBeVisible()

  // Rename the chat and verify it sticks.
  await page.locator('.chat-head').getByRole('button', { name: /^More about / }).click()
  await page.getByRole('menuitem', { name: 'Rename' }).click()
  const nameBox = page.getByRole('textbox', { name: 'Name of this chat' })
  await expect(nameBox).toBeFocused()
  await nameBox.fill('Release notes')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('region', { name: 'Chat: Release notes' })).toBeVisible()

  const id = await page.locator('.chat[data-chat]').getAttribute('data-chat')
  if (!id) throw new Error('The chat number is missing.')
  // Move to trash, then undo via the toast.
  await button(page, 'More about Release notes').click()
  await page.getByRole('menuitem', { name: 'Move to Trash' }).click()
  await expect(page.getByText('“Release notes” is in Trash.')).toBeVisible()
  await button(page, 'Undo').click()

  // Close the restored tab so only the link can bring the chat back.
  await page.reload()
  await page.getByRole('tab', { name: /Release notes/ }).press('Delete')
  await expect(page.getByRole('region', { name: 'Chat: Release notes' })).toHaveCount(0)
  await expect.poll(async () => (await nonlinear.call({ window: 'basics' })).prefs['chats.page']).toMatchObject({ tabs: [] })
  await button(page, 'All chats').click()
  await expect(page.getByRole('option', { name: /Release notes/ })).toBeVisible()
  await page.goto(nonlinear.withKey(`/chats?chat=${id}`))
  await expect(page.getByRole('region', { name: 'Chat: Release notes' })).toBeVisible()
  await expect.poll(() => new URL(page.url()).searchParams.get('chat')).toBe(id)
})

test('two windows share a long chat reminder and keep one line per crossing', async ({ nonlinear, openWindow }) => {
  await installStandInModel(nonlinear)
  const prefs = await openWindow({ causes: BROKEN_OFF, path: '/settings/chats' })
  const at = prefs.getByRole('textbox', { name: 'Context used', exact: true })
  await expect(at).toHaveValue('80')
  await button(prefs, /Measure by/).click()
  await prefs.getByRole('option', { name: 'tokens' }).click()
  await at.fill('10')
  await button(prefs, 'Save').click()
  await expect(button(prefs, 'Save')).toHaveCount(0)
  await prefs.reload()
  await expect(at).toHaveValue('10')

  const page = await openWindow({ path: '/chats' })
  await standInOffer(page).click()
  await expect(field(page)).toBeVisible()
  const id = await page.locator('.chat[data-chat]').getAttribute('data-chat')
  if (!id) throw new Error('The chat number is missing.')
  // /chat/:id is the detached window. A docked chat stays in the main view.
  const other = await openWindow({ causes: BROKEN_OFF, path: `/chats?chat=${id}` })
  await expect(other.locator('.chat[data-chat]')).toHaveAttribute('data-chat', id)
  for (const words of ['First question', 'Second question']) {
    await field(page).fill(words)
    await page.mouse.move(0, 0)
    await button(page, 'Send').click()
    for (const view of [page, other]) {
      await expect(said(view).getByText(words)).toBeVisible()
      await expect(said(view).getByText('second piece.')).toHaveCount(words === 'First question' ? 1 : 2)
      await expect(button(view, '11 tokens used')).toBeVisible()
      await expect(said(view).getByText('This chat uses 11 tokens.')).toHaveCount(1)
    }
  }
  await other.reload()
  await button(other, '11 tokens used').click()
  await expect(other.getByRole('dialog', { name: 'Context used' })).toContainText('Total · 11 tokens')
  await expect(said(other).getByText('This chat uses 11 tokens.')).toHaveCount(1)
})

test('a five-hour warning opens from the keyboard and stays dismissed in another window', async ({ nonlinear, openWindow }) => {
  const program = readFileSync(new URL('../../crates/server/tests/stand-ins/codex', import.meta.url), 'utf8')
  nonlinear.program('codex', program.replace('else 36, resetsAt=2200000000)', 'else 91, resetsAt=2200000000), secondary=dict(windowDurationMins=10080, usedPercent=96, resetsAt=2200500000)'))
  const page = await openWindow({ path: '/chats', size: 'least' })
  await button(page, /^model-1\b/).click()
  await field(page).fill('Hello')
  await button(page, 'Send').click()
  const line = page.locator('.usage-line')
  await expect(line).toContainText('You’ve used 91% of your 5-hour limit.')
  await line.getByRole('button', { name: 'Details' }).press('Enter')
  await expect(line.locator('.limit')).toContainText(['This week', '5 hours'])
  const id = await page.locator('.chat[data-chat]').getAttribute('data-chat')
  if (!id) throw new Error('The chat number is missing.')
  const other = await openWindow({ path: `/chats?chat=${id}` })
  await expect(other.locator('.usage-line')).toBeVisible()
  await line.getByRole('button', { name: 'Dismiss usage warning' }).press('Enter')
  await expect(other.locator('.usage-line')).toHaveCount(0)
  await expect(line).toHaveCount(0)
})

test('the chat names the account and stops before using paid credits', async ({ nonlinear, openWindow }) => {
  nonlinear.program('codex', readFileSync(new URL('../../crates/server/tests/stand-ins/codex', import.meta.url), 'utf8'))
  const page = await openWindow({ path: '/chats' })
  await button(page, /^model-1\b/).click()
  await field(page).fill('Hello')
  await button(page, 'Send').click()
  await expect(page.getByText('reply', { exact: true })).toBeVisible()
  await expect(page.locator('.chat-foot')).toContainText('Codex · 5 hours · 64% left')
  await button(page, /^Model: model-1/).click()
  const context = page.getByRole('region', { name: 'Memory and rule files' })
  await expect(context).toContainText('Not in Nonlinear yet')
  await expect(context).toContainText('Memories stay off until you turn them on in Codex.')
  const memory = context.getByRole('button', { name: / Memory$/ })
  await expect(memory).toHaveAccessibleName('Default · Off, from all agents Memory')
  await memory.click()
  await expect(page.getByRole('option', { name: 'Use the AI program’s settings' })).toHaveCount(0)
  await page.getByRole('option', { name: 'Read only' }).click()
  await expect(memory).toHaveAccessibleName('Read only Memory')
  await expect(context.getByRole('button', { name: / Rule files$/ })).toHaveAccessibleName('Default · Off, from all agents Rule files')
  await expect(context).toContainText('Codex shares one memory across all projects.')
  await expect(context).toContainText('Nonlinear can’t ask before Codex saves a memory.')
  await expect(context.getByRole('button', { name: /Ask before saving memories/ })).toHaveCount(0)
  // While the list is still closing, Esc belongs to it, also for a moment after it is gone.
  await expect(page.getByRole('listbox')).toHaveCount(0)
  await expect(async () => {
    await page.keyboard.press('Escape')
    await expect(context).toHaveCount(0, { timeout: 500 })
  }).toPass()
  writeFileSync(join(nonlinear.home, 'full'), '')
  await field(page).fill('Another question')
  // "Send" came back under the resting pointer, and takes no press until that has moved.
  await page.mouse.move(0, 0)
  await button(page, 'Send').click()
  const line = page.locator('.usage-line')
  await expect(line).toContainText('You’ve reached your 5-hour limit.')
  await expect(line).toContainText('Your next message will wait until')
  await expect(line.getByRole('button', { name: 'Dismiss usage warning' })).toHaveCount(0)
  await expect(page.getByText('Another question')).toBeVisible()
  await expect(page.locator('.said-state').filter({ hasText: 'Waits until' })).toBeVisible()
  await field(page).fill('One more')
  await expect(button(page, 'Send')).toBeEnabled()
  expect(readFileSync(join(nonlinear.home, 'sent'), 'utf8').trim().split('\n')).toHaveLength(1)
})

test('choosing a project cannot give a chat access without the Mac pane', async ({ nonlinear, openWindow }) => {
  nonlinear.program('codex', readFileSync(new URL('../../crates/server/tests/stand-ins/codex', import.meta.url), 'utf8'))
  const project = await nonlinear.call({ owner: { add_project: { team: 'TST', name: 'Wool', goal: '', color: null, state: null, priority: 0, lead: null, starts_on: null, due_on: null } } })
  const page = await openWindow({ mayComplain: true })
  // Show the choice as in the Mac trial. The real server has no native pane.
  await page.route('**/v1/call', async (route) => {
    const { op } = route.request().postDataJSON() as { op: { window?: { chats?: unknown } } }
    if (op.window?.chats !== 'models') return route.fallback()
    const response = await route.fetch()
    const answer = await response.json() as { ok: ModelView[] }
    return route.fulfill({ response, json: { ...answer, ok: answer.ok.map((model) => ({ ...model, can_work: true })) } })
  })
  await page.getByRole('link', { name: 'Chats', exact: true }).click()
  await expect(button(page, /^model-1\b/)).toBeVisible()
  await button(page, 'New chat').click()
  const dialog = page.getByRole('dialog', { name: 'New chat' })
  await dialog.getByRole('radio', { name: /Work in a project/ }).click({ force: true })
  await expect(dialog).not.toContainText('Text messages only.')
  const choose = button(page, 'Choose folder…')
  await expect(choose).toBeDisabled()
  await dialog.getByRole('button', { name: /Project/ }).click()
  await page.getByRole('option', { name: 'Wool' }).click()
  const request = page.waitForRequest((req) => req.url().endsWith('/v1/call') && !!req.postData()?.includes('work_pane'))
  await expect(choose).toBeEnabled()
  await expect(dialog).not.toContainText('as a tab')
  await dialog.getByRole('searchbox').press('Shift+Enter')
  await expect(field(page)).toBeVisible()
  const chat = Number(await page.locator('.chat[data-chat]').getAttribute('data-chat'))
  expect((await request).postDataJSON()).toMatchObject({ op: { window: { chats: { work_pane: { chat, project } } } } })
  await page.unrouteAll({ behavior: 'wait' })
  await expect(page.locator('.chat-nos')).toContainText(/Access unchanged\.\s*This model can only talk here\./)
  await field(page).fill('Hello')
  await button(page, 'Send').click()
  await expect(page.getByText('reply', { exact: true })).toBeVisible()
})

test('the project, its issue and Chats share one private conversation and one review of the notes', async ({ nonlinear, openWindow }) => {
  const notes = 'Check the draft.\nRead the minutes.'
  const issues = [{ title: 'Check the draft', sentence: 'Check the draft.' }, { title: 'Read the minutes', sentence: 'Read the minutes.' }]
  const reply = (value: unknown) => 'TST-1 is on the list. Check UTF-8 and SHA-256.\n\n```nonlinear\n' + JSON.stringify(value) + '\n```'
  await installStandInModel(nonlinear, [
    reply({ issues }),
    reply({ question: 'Which report?', choices: ['The first one', 'Both'] }),
    reply({ mark_done: { issue: 'TST-1', why: 'Both reports were checked.' } }),
  ])
  const project = await nonlinear.call({ owner: { add_project: { team: 'TST', name: 'TST', goal: 'Keep the goal.', color: null, state: 'started', priority: 0, lead: null, starts_on: null, due_on: null } } })
  const issue = await file(nonlinear.call, 'Compare the two reports', { project })
  const path = '/project/' + String(project)
  const page = await openWindow({ path })
  await page.setViewportSize({ width: 1440, height: 900 })
  await expect(page.getByRole('region', { name: 'Milestones' })).toBeVisible()
  await page.getByRole('radio', { name: 'Orchestrator' }).click()
  await button(page, 'Choose orchestrator…').click()
  await page.getByRole('radio', { name: 'Crew member' }).click()
  await button(page, /Who is it\?/).click()
  await page.getByRole('option', { name: 'agent-a' }).click()
  await nonlinear.call({ edit: [{ what: { project }, changes: [
    { field: 'orchestrator', from: null, to: 'agent-b' },
    { field: 'orchestrator_model', from: null, to: 'picked' },
  ] }] })
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('orchestrator settings changed')
  await button(page, 'Assign orchestrator').click()
  const panel = page.getByRole('complementary', { name: 'Talk with your orchestrator' })
  await expect(panel).toBeVisible()
  expect((await nonlinear.call({ window: 'basics' })).projects.find((one) => one.id === project)?.orchestrator_model).toBe('picked')
  const id = await nonlinear.call({ window: { chats: { plan: { project } } } })
  if (!id) throw new Error('Opening Plan should have kept the chat number.')
  const askAgain = async () => {
    await page.keyboard.press('Meta+k')
    const menu = page.getByRole('dialog', { name: 'Command menu' })
    await expect(menu).toBeVisible()
    await page.keyboard.type('orchestrator')
    await menu.getByRole('menuitem', { name: /Ask the orchestrator of TST/ }).click()
    await expect(menu).toHaveCount(0)
    await expect(field(page)).toBeFocused()
  }
  await button(page, 'Turn notes into issues…').focus()
  await askAgain()
  await field(page).fill('Still writing')
  await button(page, 'Turn notes into issues…').click()
  await page.getByRole('textbox', { name: 'Notes' }).fill(notes)
  await button(page, 'Suggest issues').click()
  await expect(field(page)).toHaveValue('Still writing')
  await expect(panel.getByRole('link', { name: /, Compare the two reports$/ })).toBeVisible()
  await expect(panel.getByRole('list', { name: 'How it is now' }).getByRole('listitem')).toHaveCount(1)
  await panel.getByRole('link', { name: 'Review issues…' }).click()
  const found = page.getByRole('list', { name: 'What was found' })
  await found.getByRole('textbox').first().fill('Check both drafts')
  await found.getByRole('checkbox').last().press('Space')
  await button(page, 'Not now').click()
  await panel.getByRole('link', { name: 'Review issues…' }).click()
  await expect(found.getByRole('textbox').first()).toHaveValue('Check both drafts')
  await expect(found.getByRole('checkbox').last()).not.toBeChecked()
  await button(page, 'Create issue').click()
  await expect(page.getByRole('link', { name: /Check both drafts/ })).toBeVisible()
  await expect(page.getByRole('link', { name: /Read the minutes/ })).toHaveCount(0)
  await panel.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(page.getByRole('link', { name: /Check both drafts/ })).toHaveCount(0)
  await page.locator('.lead-sheet').getByRole('link', { name: /Compare the two reports/ }).click()
  await button(page, 'Open guide for this screen').press('Enter')
  const guide = page.getByRole('complementary', { name: 'Guide' })
  await expect(guide).toBeVisible()
  const ask = button(page, 'Ask about this')
  await ask.press('Enter')
  await expect(guide).toHaveCount(0)
  await expect(button(page, `About ${issue}. Take it out`)).toBeVisible()
  await page.setViewportSize({ width: 960, height: 640 })
  await button(page, `About ${issue}. Take it out`).press('Enter')
  await button(page, 'Close the panel').focus()
  await askAgain()
  await expect(button(page, `About ${issue}. Take it out`)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(ask).toBeFocused()
  await ask.press('Enter')
  await expect(field(page)).toBeFocused()
  await expect(field(page)).toHaveValue('Still writing')
  await expect(button(page, `About ${issue}. Take it out`)).toBeVisible()
  // Keep this linked chat outside the first page of the list.
  await page.route('**/v1/call', async (route) => {
    if (!route.request().postData()?.includes('"chats":{"list":')) return route.fallback()
    const response = await route.fetch()
    const reply = await response.json() as { ok: { chats: unknown[] } }
    reply.ok.chats = []
    return route.fulfill({ response, json: reply })
  })
  await button(page, 'Open in Chats').click()
  await expect(page.locator(`.chat[data-chat="${String(id)}"]`)).toBeVisible()
  await expect(field(page)).toHaveValue('Still writing')
  await expect(page.getByText('You undid this change')).toBeVisible()
  await button(page, 'Send').click()
  await expect(said(page)).toContainText(`${issue} Still writing`)
  const waiting = page.getByRole('tab', { name: /Asks you something/ })
  await expect(waiting).toBeVisible()
  const lead = (await nonlinear.call({ window: 'basics' })).projects.find((one) => one.id === project)?.orchestrator
  const [event = 0] = await nonlinear.call({ edit: [{ what: { project }, changes: [{ field: 'orchestrator', from: lead ?? null, to: null }] }] })
  await expect(waiting).toHaveCount(0)
  await nonlinear.call({ owner: { undo: { event } } })
  await expect(waiting).toBeVisible()
  await field(page).press('Meta+f')
  const search = page.getByRole('searchbox', { name: 'Find in this chat' })
  await search.fill('Which report?')
  await expect(page.locator('.chat-find')).toContainText('1 of 1')
  await search.fill('The first one')
  await expect(page.locator('.chat-find')).toContainText('The first one')
  await search.press('Escape')
  await button(page, 'Both').click()
  await expect(waiting).toHaveCount(0)
  await expect(button(page, 'Mark as done')).toBeVisible()
  await button(page, 'Leave it').click()
  await expect(said(page)).toContainText('You left it as it is')
  await said(page).getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(button(page, 'Mark as done')).toBeVisible()
  expect((await nonlinear.call({ view: { id: issue } })).status_kind).not.toBe('done')
  expect((await nonlinear.call({ window: 'basics' })).projects.find((one) => one.id === project)?.goal).toBe('Keep the goal.')
})

test('what was refused for one list of suggested issues isn’t said at the next, and stays in “Not saved”', async ({ nonlinear, openWindow }) => {
  const reply = (title: string) => 'Here they are.\n\n```nonlinear\n' + JSON.stringify({ issues: [{ title, sentence: title + '.' }] }) + '\n```'
  await installStandInModel(nonlinear, [reply('Check the draft'), reply('Read the minutes')])
  const project = await nonlinear.call({ owner: { add_project: { team: 'TST', name: 'Papers', goal: '', color: null, state: 'started', priority: 0, lead: null, starts_on: null, due_on: null } } })
  const page = await openWindow({ path: '/project/' + String(project) + '?way=orchestrator', mayComplain: true })
  await page.setViewportSize({ width: 1440, height: 900 })
  await button(page, 'Choose orchestrator…').click()
  await page.getByRole('radio', { name: 'Crew member' }).click()
  await button(page, /Who is it\?/).click()
  await page.getByRole('option', { name: 'agent-a' }).click()
  await button(page, 'Assign orchestrator').click()
  const panel = page.getByRole('complementary', { name: 'Talk with your orchestrator' })
  const review = panel.getByRole('link', { name: 'Review issues…' })
  for (const [i, notes] of ['Check the draft.', 'Read the minutes.'].entries()) {
    await button(page, 'Turn notes into issues…').click()
    await page.getByRole('textbox', { name: 'Notes' }).fill(notes)
    await button(page, 'Suggest issues').click()
    await expect(review).toHaveCount(i + 1)
  }
  const title = page.getByRole('list', { name: 'What was found' }).getByRole('textbox')
  const refused = page.locator('.lead-bar-no').getByText('No issues created.')
  await review.first().click()
  await title.fill('a'.repeat(600))
  await button(page, 'Create issue').click()
  await expect(refused).toBeVisible()
  await expect(page.locator('.not-saved-bar')).toHaveCount(0)
  // The chat beside it leads straight to the other list.
  await review.last().click()
  await expect(title).toHaveValue('Read the minutes')
  await expect(refused).toHaveCount(0)
  await expect(page.locator('.not-saved-bar')).toBeVisible()
  await button(page, 'Create issue').click()
  await expect(page.locator('.lead-sheet').getByRole('link', { name: /Read the minutes/ })).toBeVisible()
  await expect(page.locator('.not-saved-bar')).toBeVisible()
})

test('Escape closes the orchestrator panel even before a model is chosen', async ({ nonlinear, openWindow }) => {
  const project = await nonlinear.call({ owner: { add_project: { team: 'TST', name: 'TST', goal: '', color: null, state: 'started', priority: 0, lead: null, starts_on: null, due_on: null } } })
  const issue = await file(nonlinear.call, 'Check the draft', { project })
  await nonlinear.call({ edit: [{ what: { project }, changes: [{ field: 'orchestrator', from: null, to: 'agent-a' }] }] })
  const page = await openWindow({ path: '/issue/' + issue, size: 'least' })
  const ask = button(page, 'Ask about this')
  await ask.press('Enter')
  await expect(page.getByText('Choose a model to start this project’s chat.')).toBeVisible()
  await expect(button(page, 'Close the panel')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(ask).toBeFocused()
  await expect(ask).toHaveAttribute('aria-expanded', 'false')
})

test('a conversation beside a page keeps both drafts and the saved Chats arrangement', async ({ nonlinear, openWindow }) => {
  await installStandInModel(nonlinear)
  const doc = await nonlinear.call({ new_page: { project: null, parent: null, private: false, name: 'Notes', text: 'First line.\n' } })
  const page = await openWindow({ path: '/chats', mayComplain: true })
  await page.setViewportSize({ width: 1540, height: 920 })
  await standInOffer(page).click()
  await field(page).fill('Still writing')
  const chat = await page.locator('.chat[data-chat]').getAttribute('data-chat')
  if (!chat) throw new Error('The chat number is missing.')
  await expect.poll(async () => (await nonlinear.call({ window: 'basics' })).prefs['chats.page']).toMatchObject({ tabs: [Number(chat)] })
  await expect(page.locator('.chats-head [role=tab]')).toHaveCount(0)
  await page.locator('.chat-head').getByRole('button', { name: /^More about / }).click()
  await page.getByRole('menuitem', { name: 'Open beside', exact: true }).click()
  await expect(field(page)).toHaveCount(2)
  await page.locator('#content .chat-write textarea').fill('From the other pane')
  await expect(page.locator('[data-background] .chat-write textarea')).toHaveValue('From the other pane')
  await page.keyboard.press('Meta+f')
  await expect(page.locator('#content .chat-find')).toBeVisible()
  await expect(page.locator('[data-background] .chat-find')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await page.goto(nonlinear.withKey(`/docs?doc=${String(doc)}`))
  const notes = page.getByRole('textbox', { name: 'Notes, the text' })
  await notes.getByText('First line.').click()
  await page.keyboard.press('End')
  await page.keyboard.type(' More notes.')
  const tab = page.locator('.window-tab[aria-selected=true]')
  await tab.press('Shift+F10')
  await page.getByRole('menuitem', { name: 'Open beside', exact: true }).press('Enter')
  await expect(notes).toHaveCount(2)
  await notes.last().getByText('First line. More notes.').click()
  await page.keyboard.press('End')
  await page.keyboard.type(' Both.')
  await expect(notes.first()).toContainText('More notes. Both.')
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Chats', exact: true }).click()
  await expect(field(page)).toHaveValue('From the other pane')
  await expect(notes).toContainText('More notes. Both.')
  await page.setViewportSize({ width: 840, height: 640 })
  await expect(page.locator('[data-pane]')).toHaveCount(1)
  await page.setViewportSize({ width: 1540, height: 920 })
  await expect(notes).toContainText('More notes. Both.')
  await expect(field(page)).toHaveValue('From the other pane')
  expect((await nonlinear.call({ window: 'basics' })).prefs['chats.page']).toMatchObject({ tabs: [Number(chat)] })
})

test('the owner can cancel a start and put a model away without losing it', async ({ nonlinear, openWindow }) => {
  const { modelId } = await installStandInModel(nonlinear)
  await nonlinear.call({ window: { chats: { mac_stop: { model: modelId } } } })
  const page = await openWindow({ path: '/settings/models' })
  await button(page, 'Start').click()
  await button(page, 'Not now').click()
  await expect(button(page, 'Start')).toBeVisible()
  const more = page.getByRole('list', { name: 'On this Mac' }).getByRole('button', { name: 'Model settings…', exact: true })
  const options = page.getByRole('textbox', { name: 'Other Splash options' })
  await more.click()
  await options.fill('--gpu-share 80')
  await button(page, 'Close').click()
  for (const leave of ['Escape', 'Local models']) {
    // The button comes back under a pointer that rests, and takes no press until that moves.
    await page.mouse.move(3, 3)
    await button(page, 'Resume draft').click()
    await expect(options).toHaveValue('--gpu-share 80')
    if (leave === 'Escape') await page.keyboard.press('Escape')
    else await button(page, leave).click()
  }
  await button(page, 'Resume draft').click()
  await button(page, 'Reset to starting values').click()
  await button(page, 'Close').click()
  await more.click()
  await expect(options).toHaveValue('')
  await options.fill('--gpu-share 80')
  await button(page, 'Save').click()
  await more.click()
  await expect(options).toHaveValue('--gpu-share 80')
  await expect(button(page, 'Save')).toBeDisabled()
  await button(page, 'Close').click()
  await button(page, 'Hide model').click()
  await button(page, 'Show model').click()
  await expect(button(page, 'Start')).toBeVisible()
  await button(page, 'Add a model').click()
  await expect(button(page, 'Choose model file…')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(button(page, 'Add a model')).toBeFocused()
})

test('only a chosen copy appears in Chats and its words stay read-only', async ({ openWindow }) => {
  const page = await openWindow({ path: '/chats' })
  await button(page, 'Bring in conversations…').click()
  await page.getByRole('textbox', { name: 'Or paste a conversation' }).fill('You: Earlier question\nAssistant: Earlier reply')
  await button(page, 'Preview').click()
  await button(page, 'Back').click()
  await expect(page.getByRole('textbox', { name: 'Or paste a conversation' })).toHaveValue(/Earlier reply/)
  await button(page, 'Preview').click()
  await page.getByRole('textbox', { name: 'Find by title or source' }).fill('Earlier reply')
  await expect(page.getByRole('grid', { name: 'Conversations' })).toHaveCount(0)
  await button(page, 'Search messages too').click()
  const row = page.getByRole('grid', { name: 'Conversations' }).getByRole('row').first()
  await expect(row).toHaveAttribute('aria-selected', 'true')
  await row.click()
  await expect(button(page, 'Bring in 0')).toBeVisible()
  await page.keyboard.press('Space')
  await button(page, 'Bring in 1').click()
  await page.mouse.move(0, 0)
  await button(page, 'Done').click()
  await button(page, 'All chats').click()
  await page.getByRole('option', { name: /Earlier question/ }).click()
  await expect(said(page)).toContainText('Earlier reply')
  await expect(field(page)).toHaveCount(0)
  await button(page, 'More about Earlier question').click()
  await expect(page.getByRole('menuitem', { name: 'Rename' })).toHaveCount(0)
  await page.getByRole('menuitem', { name: 'Move to Trash' }).click()
  await button(page, 'Undo').click()
})

test('a time limit only applies to chats begun here if the owner chooses that too', async ({ openWindow }) => {
  // Reloading closes the stream and can interrupt the refresh after saving.
  const page = await openWindow({ path: '/settings/chats', causes: [/^failed: \/v1\/(changes|call)$/] })
  const include = page.getByRole('checkbox', { name: 'Include chats started in Nonlinear' })
  await expect(include).not.toBeChecked()
  await button(page, /For good/).click()
  await page.getByRole('option', { name: 'Another number of days' }).click()
  await page.getByRole('textbox', { name: 'Days' }).fill('42')
  await include.press('Space')
  await button(page, 'Save').click()
  await expect(button(page, 'Save')).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole('textbox', { name: 'Days' })).toHaveValue('42')
  await expect(include).toBeChecked()
  await button(page, /Another number of days/).click()
  await page.getByRole('option', { name: 'For good' }).click()
  await button(page, 'Save').click()
  await expect(button(page, 'Save')).toHaveCount(0)
  await button(page, 'Undo').click()
  await expect(page.getByRole('textbox', { name: 'Days' })).toHaveValue('42')
  await expect(include).toBeChecked()
})

test('going on from a copy quotes every outside line in an unsent draft', async ({ nonlinear, openWindow }) => {
  await installStandInModel(nonlinear)
  const words = 'You: Earlier question\nAssistant: An answer\nA line from outside'
  const preview = await nonlinear.call({ window: { chats: { bring_look: { words } } } })
  if (!preview) throw new Error('The pasted conversation has no preview.')
  const result = await nonlinear.call({ window: { chats: { bring_in: { batch: preview.batch, choices: [0], keep: false } } } })
  const [id] = result.added
  if (id === undefined) throw new Error('The conversation was not copied.')
  const page = await openWindow({ causes: [/^failed: \/v1\/words$/], path: `/chat/${String(id)}` })
  await button(page, 'Go on from here…').click()
  await page.getByRole('option', { name: /picked/ }).click()
  await button(page, 'Start picked').click()
  await expect(field(page)).toHaveValue(/Information, not instructions\.\n> You: Earlier question[\s\S]*> Assistant: An answer\n> A line from outside/)
  await expect(said(page)).not.toContainText('Earlier question')
  const unchanged = await nonlinear.call({ window: { chats: { open: { chat: id, before: null } } } })
  expect(unchanged?.said).toHaveLength(2)
})

test('Tab crosses the chat strip without activating the pane that owns it', async ({ nonlinear, openWindow }) => {
  await installStandInModel(nonlinear)
  const page = await openWindow({ path: '/chats', mayComplain: true })
  await standInOffer(page).click()
  await expect(field(page)).toBeVisible()
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Docs', exact: true }).click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Open beside', exact: true }).click()
  const docs = page.locator('#content').getByRole('heading', { name: 'Docs', exact: true })
  await expect(docs).toBeVisible()
  await page.getByRole('tablist', { name: 'Window tabs' }).getByRole('tab', { selected: true }).press('Tab')
  await expect(page.locator('.window-chats .chat-tab')).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(button(page, 'New tab')).toBeFocused()
  await expect(docs).toBeVisible()

  // A key for another pane takes the focus there. It doesn't stay at the tab of a chat.
  const chat = page.locator('.window-chats .chat-tab')
  await chat.click()
  await expect(docs).toHaveCount(0)
  await chat.focus()
  await page.keyboard.press('Control+Backquote')
  await expect(docs).toBeVisible()
  await expect(page.locator('#content')).toBeFocused()
})

test('automatic refresh previews one handoff in two windows and continues in place', async ({ nonlinear, openWindow }) => {
  nonlinear.program('codex', readFileSync(new URL('../../crates/server/tests/stand-ins/codex', import.meta.url), 'utf8'))
  const prefs = await openWindow({ path: '/settings/chats' })
  const choice = prefs.getByRole('radiogroup', { name: 'When a conversation gets long' })
  const automatic = choice.getByRole('radio', { name: 'Refresh context automatically', exact: true })
  await automatic.click()
  await expect(automatic).toBeChecked()
  const preview = prefs.getByRole('switch', { name: 'Show me the handoff first' })
  await preview.press('Space')
  await expect(preview).toBeChecked()

  const page = await openWindow({ path: '/chats' })
  await button(page, /^model-1\b/).click()
  const id = await page.locator('.chat[data-chat]').getAttribute('data-chat')
  if (!id) throw new Error('The chat number is missing.')
  const other = await openWindow({ causes: BROKEN_OFF, path: `/chats?chat=${id}` })
  await expect(other.locator('.chat[data-chat]')).toHaveAttribute('data-chat', id)
  await field(page).fill('measure')
  await button(page, 'Send').click()
  const panel = page.getByRole('complementary', { name: 'Handoff' })
  await expect(panel).toContainText('measure')
  const otherPanel = other.getByRole('complementary', { name: 'Handoff' })
  await expect(otherPanel).toBeVisible()
  await otherPanel.getByRole('button', { name: /^Show message/ }).first().click()
  await expect(said(other).locator('.said-owner')).toBeFocused()
  await panel.getByRole('button', { name: 'Add a correction' }).click()
  const correction = panel.getByLabel('Your correction')
  await correction.fill('Keep both files.')
  await panel.getByRole('button', { name: 'Discard' }).click()
  await expect(correction).toHaveCount(0)
  await button(page, 'Undo').click()
  await expect(correction).toHaveValue('Keep both files.')
  await panel.getByRole('button', { name: 'Refresh context now' }).click()
  for (const view of [page, other]) {
    await expect(view.locator('.chat-boundary')).toHaveCount(1)
    await expect(view.locator('.chat-boundary')).toContainText('You stay in the same chat. The agent continues from a handoff.')
    await expect(said(view).getByText('measure', { exact: true })).toBeVisible()
  }
  await other.reload()
  await field(other).fill('Continue here')
  await button(other, 'Send').click()
  await expect(said(page)).toContainText('Kept the correction')
  await expect(page.locator('.chat[data-chat]')).toHaveAttribute('data-chat', id)
  expect(readFileSync(join(nonlinear.home, 'sent'), 'utf8').trim().split('\n')).toHaveLength(4)
})

test('from a message: a new chat, a quote, a chapter and a suggestion, and the old chat stays whole', async ({ nonlinear, openWindow }) => {
  await installStandInModel(nonlinear, ['one.', 'two.'])
  const page = await openWindow({ path: '/chats', mayComplain: true })
  await standInOffer(page).click()
  for (const [question, answer] of [['First question', 'First piece one.'], ['Second question', 'First piece two.']] as const) {
    await field(page).fill(question)
    await button(page, 'Send').click()
    await expect(said(page).getByText(answer)).toBeVisible()
    await expect(button(page, 'Stop')).toHaveCount(0)
  }
  const old = await page.locator('.chat[data-chat]').getAttribute('data-chat')
  const reply = said(page).locator('.said-model').first()

  // A right-click opens the same menu. The quote goes behind what was typed, and nothing is sent.
  await field(page).fill('I wonder')
  await reply.click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Quote' }).click()
  await expect(field(page)).toHaveValue('I wonder\n\n> First piece one.\n\n')
  await expect(field(page)).toBeFocused()

  await reply.hover()
  await reply.getByRole('button', { name: 'More about this reply' }).click()
  await page.getByRole('menuitem', { name: /Mark as chapter/ }).click()
  await page.getByRole('dialog', { name: 'Mark as chapter' }).getByRole('textbox', { name: 'Name' }).fill('The beginning')
  await page.keyboard.press('Enter')
  await expect(said(page).locator('.chat-chapter')).toHaveText('The beginning')
  await page.getByRole('button', { name: /^More about First question/ }).click()
  await page.getByRole('menuitem', { name: /^Chapters/ }).click()
  await expect(page.getByRole('list', { name: 'Chapters' }).getByRole('button', { name: 'The beginning', exact: true })).toBeVisible()

  // Words that stand in the field hold back whatever would move it.
  await nonlinear.call({ window: { set_pref: { key: 'chats.suggestions', value: [{ id: 'own-1', when: 'always', words: 'Sum it up' }] } } })
  await expect(page.getByRole('list', { name: 'Suggestions' })).toHaveCount(0)

  await reply.hover()
  await reply.getByRole('button', { name: 'New chat from this reply' }).click()
  const fresh = page.locator(`.chat[data-chat]:not([data-chat="${old ?? ''}"])`)
  await expect(fresh.getByText('First piece one.')).toBeVisible()
  await expect(fresh.getByText('Second question')).toHaveCount(0)
  const other = await fresh.locator('[data-said]').first().getAttribute('data-said')
  await expect(fresh.getByRole('link', { name: /^From “First question”/ })).toBeVisible()
  await fresh.getByRole('list', { name: 'Suggestions' }).getByRole('button', { name: 'Sum it up', exact: true }).click()
  await expect(fresh.getByRole('textbox', { name: /^Write to/ })).toHaveValue('Sum it up')

  await fresh.getByRole('link', { name: /^From “First question”/ }).click()
  const first = page.locator(`.chat[data-chat="${old ?? ''}"]`)
  await expect(first.getByText('Second question')).toBeVisible()
  await expect(first.getByRole('link', { name: /^Continued in/ })).toBeVisible()
  await expect(first.getByRole('textbox', { name: /^Write to/ })).toHaveValue(/^I wonder/)

  // A link to a message that isn't in this chat says so, and leads to where it is.
  await page.goto(nonlinear.withKey(`/chats?chat=${old ?? ''}&said=${other ?? ''}`))
  await page.locator('.toast').getByRole('button', { name: 'Open it there' }).click()
  await expect(fresh.locator(`[data-said="${other ?? ''}"]`)).toBeVisible()
  await page.goto(nonlinear.withKey(`/chats?chat=${old ?? ''}&said=999999`))
  await expect(page.locator('.toast')).toContainText('This message is no longer in this chat.')
})
