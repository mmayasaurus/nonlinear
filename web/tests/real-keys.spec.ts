import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import { callName } from '../src/store/calls.ts'
import type { CompanyKeys } from '../src/wire/CompanyKeys.ts'
import type { Op } from '../src/wire/Op.ts'
import { expect, test, type Nonlinear } from './nonlinear.ts'

// End-to-end API keys tests against the real `test_copy` server.
// No real AI company is contacted and no secret is ever placed in a browser call.
// With “yes” the Mac stand-in confirms the service. The test copy supplies an
// invented key and routes every request to its own local company stand-in.

const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' })
const chatField = (page: Page) => page.getByRole('textbox', { name: /^Write to/ })
const said = (page: Page) => page.getByRole('group', { name: 'What was said' })

async function enableStandInKeys(nonlinear: Nonlinear) {
  mkdirSync(nonlinear.home, { recursive: true })
  writeFileSync(join(nonlinear.home, 'company-keys'), 'yes')
  await nonlinear.stop()
  await nonlinear.startAgain()
}

test('add a company key with the Mac stand-in, pick model-a, chat, see the cost, and remove the key', async ({ nonlinear, openWindow }) => {
  await enableStandInKeys(nonlinear)
  // As another version may have left it. Bringing up a chat from here mustn't be the end of it.
  const scrambled = 'a layout of another version'
  await nonlinear.call({ window: { set_pref: { key: 'chats.page', value: scrambled } } })
  const page = await openWindow({ path: '/settings/accounts', mayComplain: true })

  await expect(page.getByRole('heading', { name: 'API keys and spending' })).toBeVisible()
  await button(page, 'Add a key…').click()

  const dialog = page.getByRole('dialog', { name: 'Add an API key' })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByText('This page never asks for your API key')).toBeVisible()
  await expect(dialog.locator('input[type="password"]')).toHaveCount(0)

  await dialog.getByRole('textbox', { name: 'Name' }).fill('Stand-in company key')
  await dialog.getByRole('radiogroup', { name: 'Daily limit' }).getByRole('radio', { name: 'No limit' }).click()
  await dialog.getByRole('radiogroup', { name: 'Monthly limit' }).getByRole('radio', { name: 'Set a limit' }).click()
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
  expect((await nonlinear.call({ window: 'basics' })).prefs['chats.page.broken']).toBe(scrambled)
  await chatField(page).fill('Say hello')
  await button(page, 'Send').click()
  await expect(said(page).getByText('Say hello')).toBeVisible()
  await expect(page.locator('.said-bill')).toBeVisible()
  await expect(page.getByText(/spent in this chat/)).toBeVisible()

  // Remove the key from AI accounts and confirm its spending history stays visible.
  await page.goto(nonlinear.withKey('/settings/accounts'))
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
  const page = await openWindow({ path: '/settings/accounts', mayComplain: true })

  await button(page, 'Add a key…').click()
  const dialog = page.getByRole('dialog', { name: 'Add an API key' })
  await expect(dialog).toBeVisible()

  // Pick the custom service option (always listed last under Company).
  await dialog.getByRole('radiogroup', { name: 'Company' }).getByRole('radio').last().press('Space')
  await dialog.getByRole('textbox', { name: 'Service address (base URL)' }).fill('http://127.0.0.1:9000/v1')
  await dialog.getByRole('radiogroup', { name: 'Does this service need a key?' }).getByRole('radio', { name: 'No key needed' }).press('Space')
  const price = dialog.getByRole('switch', { name: 'I know the price per million tokens' })
  await price.press('Space')
  await expect(price).toBeChecked()
  await dialog.getByRole('textbox', { name: 'Input ($ per 1M tokens)' }).fill('10')
  await dialog.getByRole('textbox', { name: 'Output ($ per 1M tokens)' }).fill('10')
  await dialog.getByRole('textbox', { name: 'Name' }).fill('Local metered service')

  await dialog.getByRole('radiogroup', { name: 'Daily limit' }).getByRole('radio', { name: 'Set a limit' }).click()
  await dialog.getByRole('textbox', { name: 'Daily limit in US dollars' }).fill('1')
  await dialog.getByRole('radiogroup', { name: 'Monthly limit' }).getByRole('radio', { name: 'No limit' }).click()

  await dialog.getByRole('button', { name: 'Add service' }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByRole('list', { name: 'API keys' }).getByText('Local metered service')).toBeVisible()

  // Type `metered` directly in the model list and start a chat.
  await button(page, 'More about Local metered service').click()
  await page.getByRole('menuitem', { name: 'Models…' }).click()
  const modelsDialog = page.getByRole('dialog', { name: /Models · Local metered service/ })
  await modelsDialog.getByRole('textbox', { name: 'Search models or type a model ID' }).fill('metered')
  await modelsDialog.getByRole('button', { name: 'Start chat' }).click()

  // The service ignores the ceiling and reports the full charge after its last word.
  await expect(page.getByText('Costs real money.')).toBeVisible()
  await chatField(page).fill('First metered question')
  await button(page, 'Send').click()
  await expect(said(page).getByText('Hello from the local stand-in.')).toBeVisible()
  await expect(page.locator('.said-bill')).toContainText('$1.20')
  // It said all it had to say, so nothing claims that it was stopped.
  await expect(page.getByText(/This reply stopped at/)).toHaveCount(0)
  await expect(page.getByText(/\$1\.20 spent in this chat/)).toBeVisible()

  // Second message is refused or halted by the daily spending limit.
  await chatField(page).fill('Second question past the limit')
  // Send took the place of Stop under the pointer.
  await page.mouse.move(0, 0)
  await button(page, 'Send').click()
  await expect(page.getByText(/exceed your daily limit|reached its spending limit/)).toBeVisible()

  // Remove the service and verify spending history stays recorded.
  await page.goto(nonlinear.withKey('/settings/accounts'))
  await button(page, 'More about Local metered service').click()
  await page.getByRole('menuitem', { name: 'Remove…' }).click()
  const removeDialog = page.getByRole('alertdialog', { name: /Remove “Local metered service”/ })
  await removeDialog.getByRole('button', { name: 'Remove key' }).click()
  await expect(removeDialog).toBeHidden()
  await expect(page.getByRole('heading', { name: 'Removed keys (kept for spending history)' })).toBeVisible()
})

test('what an API key cost “today” begins at nothing on a new day', { tag: '@clock' }, async ({ nonlinear, openWindow }) => {
  // The page lives through a real midnight, so that it hears the server all the while. Anything else
  // would connect it anew, and then it asks for everything.
  test.setTimeout(180_000)
  await nonlinear.call({ window: { save_company_key: { id: null, seen: null, settings: {
    name: 'A key', company: 'openai', limits: { day: { cents: 500 }, month: 'no', month_day: 31 }, service: null, hosts: null, retry_seconds: 300,
  } } } })
  const page = await openWindow({ path: '/settings/accounts', mayComplain: true })
  // What the server would say: it counts from the beginning of the day.
  let today = 1_200_000
  await page.route('**/v1/call', async (route) => {
    if (callName((route.request().postDataJSON() as { op: Op }).op) !== 'company_keys') return route.fallback()
    const response = await route.fetch()
    const all = (await response.json()) as { ok: CompanyKeys }
    return route.fulfill({ response, json: { ...all, ok: { ...all.ok, keys: all.ok.keys.map((one) => ({ ...one, today })) } } })
  })
  const late = new Date()
  late.setHours(23, 59, 40, 0)
  await page.clock.install({ time: late })
  await page.reload()
  const key = page.getByRole('list', { name: 'API keys' }).getByRole('listitem')
  await expect(key).toContainText('$1.20 of $5 today')
  today = 0
  await expect.poll(() => page.evaluate(() => new Date().getHours()), { timeout: 60_000 }).toBe(0)
  // The window looks again at what goes by the clock once a minute.
  await expect(key).toContainText('$0.00 of $5 today', { timeout: 70_000 })
})
