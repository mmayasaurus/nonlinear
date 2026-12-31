import type { Page } from '@playwright/test'
import { expect, test } from './nonlinear.ts'
import { file } from './real-parts.ts'

// A canvas on a real server: the owner draws, an agent draws beside it, both stay.

const drawing = (page: Page) => page.locator('.canvas-drawing:not([data-hidden]) canvas.interactive')
const saved = (page: Page) => page.locator('.canvas-saved')

test('the owner and an agent draw on one canvas, and a note on a spot reaches the agent', async ({ nonlinear, openWindow }) => {
  const id = await file(nonlinear.call, 'Answer from the lock screen')
  const other = await file(nonlinear.call, 'Wake the watch')
  const page = await openWindow({ path: `/issue/${id}`, mayComplain: true, causes: [/ResizeObserver loop completed with undelivered notifications/] })
  await page.getByRole('button', { name: 'New canvas' }).click()
  await page.getByRole('textbox', { name: 'Title' }).fill('First sketch')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { level: 1, name: 'First sketch' })).toBeVisible()
  await expect(drawing(page)).toBeVisible()
  await page.keyboard.press('r')
  await page.getByRole('toolbar', { name: 'Drawing tools' }).waitFor()
  await drawing(page).focus()
  const box = await drawing(page).boundingBox()
  if (!box) throw new Error('The drawing has no place on the page')
  await page.getByRole('button', { name: /Draw by hand/ }).click()
  await page.mouse.move(box.x + 420, box.y + 120)
  await page.mouse.down()
  await page.mouse.move(box.x + 520, box.y + 220, { steps: 6 })
  await page.mouse.up()
  await expect(saved(page)).toHaveText('Saved')

  const canvas = Number(/\/canvas\/(\d+)/.exec(page.url())?.[1])
  const agent = await nonlinear.asAgent('agent-a')
  const before = await agent.call({ canvas: { id: canvas, at: null } })
  expect(before.things).toHaveLength(1)
  await agent.call({ canvas_draw: { canvas, seen: before.canvas.change, say: 'Added a box', note: null, steps: [{ add: { type: 'rectangle', id: 'a', x: 300, y: 300, width: 160, height: 80, label: 'From an agent' } }] } })
  await expect(page.getByText('agent-a changed this')).toBeVisible()

  await page.getByRole('radio', { name: 'Things' }).click()
  const line = page.getByRole('row', { name: /From an agent/ })
  await line.focus()
  await page.waitForTimeout(500)
  await page.keyboard.press('n')
  await page.getByRole('textbox', { name: 'What do you think?' }).fill('Make it green.')
  await page.keyboard.press('Meta+Enter')
  await expect.poll(async () => (await agent.call({ notes: { canvas } })).map(({ body }) => body)).toEqual(['Make it green.'])

  // The note becomes one issue, and says which.
  await page.getByRole('button', { name: 'Turn into issues…' }).click()
  await page.getByRole('button', { name: 'Create 1 issue' }).click()
  await page.getByRole('button', { name: 'Done', exact: true }).click()
  await expect.poll(async () => (await agent.call({ notes: { canvas } }))[0]?.issue).toMatch(/^TST-/)

  // Another name is there after a new start too.
  await page.getByRole('heading', { level: 1 }).getByRole('button').click()
  await page.getByRole('textbox', { name: 'Name of this canvas' }).fill('Lock screen')
  // The keys rest for a moment after the title has made way for the field.
  await page.waitForTimeout(500)
  await page.keyboard.press('Enter')
  await expect.poll(async () => (await agent.call({ canvas: { id: canvas, at: null } })).canvas.title).toBe('Lock screen')

  // Linked to another issue, it has a card there that opens it.
  await page.getByRole('button', { name: 'More', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Send to…' }).click()
  await page.getByRole('button', { name: 'Choose where…' }).click()
  await page.keyboard.type(other)
  // VoiceOver says the status first: "To do TST-2".
  await page.getByRole('menuitem', { name: new RegExp(other) }).click()
  await page.getByRole('radio', { name: 'Linked' }).click()
  await page.getByRole('button', { name: 'Send', exact: true }).click()
  await expect.poll(async () => (await agent.call({ canvas_list: { issue: other } })).map(({ id: one }) => one)).toEqual([canvas])

  await page.reload()
  await expect(drawing(page)).toBeVisible()
  await page.getByRole('radio', { name: 'Things' }).click()
  await expect(page.getByRole('row')).toHaveCount(2)
  await page.goBack()
  await expect(page.getByRole('link', { name: /Lock screen/ })).toBeVisible()
  const there = await openWindow({ path: `/issue/${other}`, mayComplain: true })
  await expect(there.getByRole('region', { name: 'Canvases' }).getByText(`Linked from ${id}`)).toBeVisible()
})
