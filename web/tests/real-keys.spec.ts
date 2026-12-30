import { mkdirSync, writeFileSync } from 'node:fs'
import { createServer, type Server, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import { expect, test, type Nonlinear } from './nonlinear.ts'

// End-to-end API keys tests against the real `test_copy` server.
// No real AI company is contacted and no secret is ever placed in a browser call.
// Following WIRE-READY.md: placing an empty `company-keys` file in `nonlinear.home` makes
// `test_copy`'s Mac stand-in supply one invented key and route company traffic to 127.0.0.1.

const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' })
const chatField = (page: Page) => page.getByRole('textbox', { name: /^Write to/ })
const said = (page: Page) => page.getByRole('group', { name: 'What was said' })

async function enableStandInKeys(nonlinear: Nonlinear) {
  mkdirSync(nonlinear.home, { recursive: true })
  writeFileSync(join(nonlinear.home, 'company-keys'), '')
  await nonlinear.stop()
  await nonlinear.startAgain()
}

/** Local Chat Completions stand-in on 127.0.0.1 that streams a short reply with large token usage
    so spending limit enforcement is deterministic without talking to any outside host. */
async function startLocalService(): Promise<{ url: string; close: () => Promise<void> }> {
  const send = (res: ServerResponse, data: unknown) => {
    if (!res.destroyed) {
      res.write(`data: ${typeof data === 'string' ? data : JSON.stringify(data)}\n\n`)
    }
  }
  const server: Server = createServer((req, res) => {
    if (req.url === '/v1/chat/completions' && req.method === 'POST') {
      req.resume()
      req.on('end', () => {
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' })
        send(res, { model: 'model-a', choices: [{ delta: { role: 'assistant', content: '' } }] })
        send(res, { choices: [{ delta: { content: 'Hello from the local stand-in.' } }] })
        send(res, { choices: [{ delta: {}, finish_reason: 'stop' }] })
        // At $10/1M input and $10/1M output, 60k + 60k tokens = $1.20, exceeding a $1.00 daily limit.
        send(res, { choices: [], usage: { prompt_tokens: 60_000, completion_tokens: 60_000 } })
        send(res, '[DONE]')
        res.end()
      })
      return
    }
    res.writeHead(404, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ error: { message: 'not found' } }))
  })
  await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve) })
  const address = server.address() as AddressInfo
  return {
    url: `http://127.0.0.1:${String(address.port)}/v1`,
    close: () => new Promise<void>((resolve) => { server.close(() => { resolve() }) }),
  }
}

test('add a company key with the Mac stand-in, pick model-a, chat, see the cost, and remove the key', async ({ nonlinear, openWindow }) => {
  await enableStandInKeys(nonlinear)
  const page = await openWindow({ path: '/crew/accounts', mayComplain: true })

  await expect(page.getByRole('heading', { name: 'API keys' })).toBeVisible()
  await button(page, 'Add a key').click()

  const dialog = page.getByRole('dialog', { name: 'Add an API key' })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByText('This page never has a field for your API key')).toBeVisible()
  await expect(dialog.locator('input[type="password"]')).toHaveCount(0)

  await dialog.getByRole('textbox', { name: 'Name' }).fill('Stand-in company key')
  await dialog.getByRole('group', { name: 'Daily limit' }).getByRole('button', { name: 'No limit' }).click()
  await dialog.getByRole('group', { name: 'Monthly limit' }).getByRole('button', { name: 'Set a limit' }).click()
  await dialog.getByRole('textbox', { name: 'Monthly limit in US dollars' }).fill('2')
  await dialog.getByRole('button', { name: 'Save and enter key…' }).click()

  await expect(dialog).toBeHidden()
  await expect(page.getByText('Stand-in company key')).toBeVisible()
  await expect(page.getByText('Key saved in Keychain')).toBeVisible()

  // Open the model list, choose or type `model-a`, and start a chat.
  await button(page, 'More about Stand-in company key').click()
  await page.getByRole('menuitem', { name: 'Models…' }).click()

  const modelsDialog = page.getByRole('dialog', { name: /Models · Stand-in company key/ })
  await expect(modelsDialog).toBeVisible()
  await modelsDialog.getByRole('textbox', { name: 'Search models or type a model ID' }).fill('model-a')
  await modelsDialog.getByRole('button', { name: 'Start chat' }).first().click()

  // Chat shows the real-money footer and streams a reply with its cost.
  await expect(page.getByText('Costs real money.')).toBeVisible()
  await chatField(page).fill('Say hello')
  await button(page, 'Send').click()
  await expect(said(page).getByText('Say hello')).toBeVisible()
  await expect(page.locator('.said-bill')).toBeVisible()
  await expect(page.getByText(/spent in this chat/)).toBeVisible()

  // Remove the key from AI accounts and confirm its spending history stays visible.
  await page.goto(nonlinear.withKey('/crew/accounts'))
  await button(page, 'More about Stand-in company key').click()
  await page.getByRole('menuitem', { name: 'Remove…' }).click()

  const removeDialog = page.getByRole('alertdialog', { name: /Remove “Stand-in company key”/ })
  await expect(removeDialog).toBeVisible()
  await removeDialog.getByRole('button', { name: 'Remove key' }).click()
  await expect(removeDialog).toBeHidden()
  await expect(page.getByRole('heading', { name: 'Removed keys (kept for spending history)' })).toBeVisible()
})

test('a local service tracks reply cost, stops when a daily spending limit is reached, and can be removed', async ({ nonlinear, openWindow }) => {
  await enableStandInKeys(nonlinear)
  const local = await startLocalService()
  try {
    const page = await openWindow({ path: '/crew/accounts', mayComplain: true })

    await button(page, 'Add a key').click()
    const dialog = page.getByRole('dialog', { name: 'Add an API key' })
    await expect(dialog).toBeVisible()

    // Pick the custom service option (always listed last under Company).
    await dialog.getByRole('radiogroup', { name: 'Company' }).getByRole('radio').last().click()
    await dialog.getByRole('textbox', { name: 'Base URL' }).fill(local.url)
    await dialog.getByRole('group', { name: 'Authentication' }).getByRole('button', { name: 'No key needed' }).click()
    await dialog.getByRole('switch', { name: 'I know the price per million tokens' }).click()
    await dialog.getByRole('textbox', { name: 'Input ($ per 1M tokens)' }).fill('10')
    await dialog.getByRole('textbox', { name: 'Output ($ per 1M tokens)' }).fill('10')
    await dialog.getByRole('textbox', { name: 'Name' }).fill('Local metered service')

    await dialog.getByRole('group', { name: 'Daily limit' }).getByRole('button', { name: 'Set a limit' }).click()
    await dialog.getByRole('textbox', { name: 'Daily limit in US dollars' }).fill('1')
    await dialog.getByRole('group', { name: 'Monthly limit' }).getByRole('button', { name: 'No limit' }).click()

    await dialog.getByRole('button', { name: 'Add service' }).click()
    await expect(dialog).toBeHidden()
    await expect(page.getByText('Local metered service')).toBeVisible()

    // Type `model-a` directly in the model list and start a chat.
    await button(page, 'More about Local metered service').click()
    await page.getByRole('menuitem', { name: 'Models…' }).click()
    const modelsDialog = page.getByRole('dialog', { name: /Models · Local metered service/ })
    await modelsDialog.getByRole('textbox', { name: 'Search models or type a model ID' }).fill('model-a')
    await modelsDialog.getByRole('button', { name: 'Start chat' }).click()

    // First message streams an answer and records $1.20 cost (passing the $1.00 daily limit).
    await expect(page.getByText('Costs real money.')).toBeVisible()
    await chatField(page).fill('First metered question')
    await button(page, 'Send').click()
    await expect(said(page).getByText('Hello from the local stand-in.')).toBeVisible()
    await expect(page.locator('.said-bill')).toContainText('$1.20')
    await expect(page.getByText(/\$1\.20 spent in this chat/)).toBeVisible()

    // Second message is refused or halted by the daily spending limit.
    await chatField(page).fill('Second question past the limit')
    await button(page, 'Send').click()
    await expect(page.getByText(/exceed your daily limit|reached its spending limit/)).toBeVisible()

    // Remove the service and verify spending history stays recorded.
    await page.goto(nonlinear.withKey('/crew/accounts'))
    await button(page, 'More about Local metered service').click()
    await page.getByRole('menuitem', { name: 'Remove…' }).click()
    const removeDialog = page.getByRole('alertdialog', { name: /Remove “Local metered service”/ })
    await removeDialog.getByRole('button', { name: 'Remove key' }).click()
    await expect(removeDialog).toBeHidden()
    await expect(page.getByRole('heading', { name: 'Removed keys (kept for spending history)' })).toBeVisible()
  } finally {
    await local.close()
  }
})
