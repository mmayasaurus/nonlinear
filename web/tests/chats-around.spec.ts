import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import { expect, test, type Nonlinear } from './nonlinear.ts'

// One browser story for tips above the chat message box:
// handoff sentence -> quiet tip -> Learn more & Show setting -> close (✕) -> stays away after reload -> Show closed tips again.

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
const standInOffer = (page: Page) => button(page, 'picked Stays on this Mac. Costs nothing.')
const field = (page: Page) => page.getByRole('textbox', { name: /^Write to/ })
const shellQuote = (text: string) => `'${text.replace(/'/g, "'\\''")}'`

const standInSplashScript = () => `
import { existsSync, unlinkSync } from 'node:fs'
import { createServer } from 'node:http'

const args = process.argv.slice(2)
const hostIndex = args.indexOf('--host')
const host = hostIndex >= 0 ? (args[hostIndex + 1] ?? '') : ''
const socket = host.startsWith('unix:') ? host.slice(5) : ''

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
      send(res, { choices: [{ delta: { content: 'Here is a short handoff summary.' } }] })
      send(res, { choices: [{ delta: {}, finish_reason: 'stop' }] })
      send(res, { choices: [], usage: { prompt_tokens: 7, completion_tokens: 4 } })
      send(res, '[DONE]')
      res.end()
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

async function installStandInModel(nonlinear: Nonlinear) {
  const pickedDir = join(nonlinear.folder, '../picked')
  mkdirSync(pickedDir, { recursive: true })
  writeFileSync(join(pickedDir, 'weights.bin'), 'x')
  await nonlinear.stop()
  await nonlinear.startAgain()

  mkdirSync(nonlinear.home, { recursive: true })
  const scriptPath = join(nonlinear.home, 'stand-in-splash-tips.mjs')
  writeFileSync(scriptPath, standInSplashScript())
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
}

const BROKEN_OFF = [/^failed: \/v1\/(changes|call|words)$/]

test('a handoff request brings the tip, opens its setting, and stays gone after closing and reloading', async ({ nonlinear, openWindow }) => {
  await installStandInModel(nonlinear)
  const page = await openWindow({ causes: BROKEN_OFF, path: '/chats', mayComplain: true })

  await standInOffer(page).click()
  await expect(field(page)).toBeVisible()

  // Sending a handoff ask brings one quiet tip line without stealing focus from the field.
  // Typed, and not filled in: words that come in one go can be somebody else's, and bring none.
  await field(page).pressSequentially('Can you write a handoff for the next agent?')
  await button(page, 'Send').click()
  const tip = page.locator('.around-tip[data-tip="long-chat"]')
  await expect(tip).toBeVisible()
  await expect(tip).toContainText('Nonlinear can write the handoff and continue in this chat when it gets long.')
  await expect(field(page)).toBeFocused()

  // Learn more opens the guide article beside the chat.
  await tip.getByRole('button', { name: 'Learn more' }).click()
  await expect(page.locator('.guide')).toBeVisible()
  await page.keyboard.press('Escape')

  // Show setting opens Settings > Chats and memory directly at "When a conversation gets long".
  await tip.getByRole('button', { name: 'Show setting' }).click()
  await expect(page).toHaveURL(/\/settings\/chats\?setting=long-chat/)
  await expect(page.locator('[data-setting="long-chat"]')).toBeVisible()
  await expect(page.locator('[data-setting="long-chat"] :focus')).toHaveCount(1)

  // Start a second chat so we can close the tip and confirm it stays gone across reloads.
  await page.goto(nonlinear.withKey('/chats'))
  await button(page, 'New chat').click()
  const picker = page.getByRole('dialog', { name: 'New chat' })
  await picker.getByRole('button', { name: /picked/ }).click()
  const activeField = page.locator('.chat[data-now] .chat-write textarea')
  await expect(activeField).toBeVisible()
  await activeField.pressSequentially('Can you summarize where we are so I can start a new chat?')
  await page.locator('.chat[data-now]').getByRole('button', { name: 'Send', exact: true }).click()

  const activeTip = page.locator('.chat[data-now] .around-tip[data-tip="long-chat"]')
  await expect(activeTip).toBeVisible()
  await activeTip.getByRole('button', { name: 'Close tip' }).click()
  await expect(activeTip).toHaveCount(0)

  // After reloading, the closed tip stays away and does not return for another handoff message.
  await page.reload()
  await expect(page.locator('.around-tip[data-tip="long-chat"]')).toHaveCount(0)
  await button(page, 'New chat').click()
  await page.getByRole('dialog', { name: 'New chat' }).getByRole('button', { name: /picked/ }).click()
  const thirdField = page.locator('.chat[data-now] .chat-write textarea')
  await expect(thirdField).toBeVisible()
  await thirdField.pressSequentially('Please draft a handoff note for the next agent.')
  await page.locator('.chat[data-now]').getByRole('button', { name: 'Send', exact: true }).click()
  await expect(page.locator('.chat[data-now]')).toContainText('Here is a short handoff summary.')
  await expect(page.locator('.around-tip[data-tip="long-chat"]')).toHaveCount(0)

  // Settings > Chats and memory > Around the message box has the Tips switch and Show closed tips again.
  await page.goto(nonlinear.withKey('/settings/chats?setting=around'))
  const reset = button(page, 'Show closed tips again')
  await expect(reset).toBeVisible()
  await reset.click()
  await expect(reset).toHaveCount(0)

  // That is for the next time. The lines that were closed or used don't stand in their chats again.
  await page.goto(nonlinear.withKey('/chats'))
  await expect(page.locator('.chat[data-now] .chat-write textarea')).toBeVisible()
  await expect(page.locator('.around-tip')).toHaveCount(0)
})
