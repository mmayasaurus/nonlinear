import { expect, test, type Page } from '@playwright/test'
import type { CanvasServer } from '../src/gallery/canvas-server.ts'
import type { Draw } from '../src/wire/Draw.ts'
import { expectNoBarriers } from './gallery.ts'

// Two of something side by side, and a pick that stays at its version, with the made-up server of the gallery.

test.use({ viewport: { width: 1194, height: 826 } })

const open = async (page: Page, more: Record<string, string> = {}) => {
  await page.goto(`http://127.0.0.1:${process.env['GALLERY_PORT'] ?? ''}/gallery.html?${new URLSearchParams({ mode: 'light', only: 'canvas', ...more }).toString()}`)
  await expect(page.locator('.canvas-drawing:not([data-hidden]) canvas.interactive')).toBeVisible()
}
const picked = (page: Page): Promise<CanvasServer['row']['picked']> => page.evaluate(() => structuredClone(window.canvased.server.row.picked))
const beside = (page: Page) => page.getByRole('region', { name: 'Side by side' })
/** What an agent sends next: other words on the button, which is taller, and no second button. */
const nextVersion = (page: Page) => page.evaluate(() => {
  const html = '<!DOCTYPE html><html><head><style>button{display:block;width:200px;height:90px;border:0}</style></head><body><main><p>Saturday, December 26</p><h1 data-name="clock">2:47</h1><section data-name="question"><p>Keep answered questions for a day?</p><button data-name="keep">Keep all</button></section></main></body></html>'
  window.canvased.server.putScreen('agent-a', 'Two big buttons', html, [
    { path: '0', role: 'main' }, { path: '0/0', role: 'text', text: 'Saturday, December 26' }, { path: '0/1', role: 'heading', name: 'clock', text: '2:47' },
    { path: '0/2', role: 'section', name: 'question' }, { path: '0/2/0', role: 'text', text: 'Keep answered questions for a day?' }, { path: '0/2/1', role: 'button', name: 'keep', text: 'Keep all' },
  ])
})

test('a pick stays at its version, says that the screen changed, and moves on only when somebody says so', async ({ page }) => {
  await open(page, { has: 'screens' })
  await page.getByRole('button', { name: 'Pick this design… Two big buttons' }).click()
  const dialog = page.getByRole('dialog', { name: 'Pick Two big buttons, version 1' })
  await dialog.getByRole('textbox', { name: 'Why? (optional)' }).fill('Hard to get wrong.')
  await expect(dialog.getByRole('checkbox', { name: 'Calm' })).toBeChecked()
  // A newer version comes while the question is open. It isn't what they saw.
  await nextVersion(page)
  await expect(dialog.getByText('You’re picking version 1. The canvas currently shows a different version.')).toBeVisible()
  await dialog.getByRole('button', { name: 'Pick design' }).click()
  await expect(dialog).toBeHidden()
  expect(await picked(page)).toMatchObject({ name: 'Two big buttons', why: 'Hard to get wrong.', instead: [{ name: 'Calm' }], kept: { version: 1, size: [390, 700] } })

  await page.getByRole('button', { name: 'Changed since you picked it. Compare Two big buttons with your choice' }).click()
  await expect(beside(page).getByText('You picked version 1: Hard to get wrong.')).toBeVisible()
  await expect(beside(page).getByText(/^Button “Keep them”:.*taller/)).toBeVisible()
  await expect(beside(page).getByText('Removed: button “Remove them”.')).toBeVisible()
  await expectNoBarriers(page, '.canvas-compare')
  // Nothing in either of them takes the focus or a press, and both have one scale.
  await expect(beside(page).locator('.canvas-page[inert] iframe')).toHaveCount(2)
  const widths = await beside(page).locator('.canvas-compare-paper').evaluateAll((all) => all.map((one) => one.getBoundingClientRect().width))
  expect(widths[0]).toBeCloseTo(widths[1] ?? 0, 0)

  await beside(page).getByRole('button', { name: 'Keep version 1' }).click()
  await expect(beside(page)).toBeHidden()
  expect((await picked(page))?.kept?.version).toBe(1)
  await page.getByRole('button', { name: 'Changed since you picked it. Compare Two big buttons with your choice' }).click()
  await beside(page).getByRole('button', { name: 'Pick version 2…', exact: true }).last().click()
  await page.getByRole('dialog', { name: 'Pick Two big buttons, version 2' }).getByRole('button', { name: 'Pick design' }).click()
  await expect(beside(page).getByText('Changed since you picked it')).toBeHidden()
  expect((await picked(page))?.kept?.version).toBe(2)

  // An older version gets a name, comes back as the newest, and leaves the pick where it is.
  await beside(page).getByRole('button', { name: 'Name version 1…' }).click()
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Two buttons')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await beside(page).getByRole('button', { name: 'Star version 1' }).click()
  await expect(beside(page).getByRole('button', { name: /^Version 1 · Two buttons/ })).toBeVisible()
  await beside(page).getByRole('button', { name: 'Restore version 1…' }).click()
  await page.getByRole('dialog', { name: /^Restore version 1/ }).getByRole('button', { name: 'Restore', exact: true }).click()
  await expect(beside(page).getByText('No visible differences found.')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByText('Version 3, version 2 picked')).toBeVisible()
  expect((await picked(page))?.kept?.version).toBe(2)
})

test('two ideas stand side by side, and an earlier canvas comes back without taking anything away', async ({ page }) => {
  await open(page, { has: 'screens' })
  await page.getByRole('button', { name: 'More about Calm' }).click()
  await page.getByRole('menuitem', { name: 'Compare with an alternative…' }).click()
  await expect(beside(page).getByRole('heading', { level: 1, name: 'Calm and Two big buttons' })).toBeVisible()
  await expect(beside(page).getByText('The whole screen has a new background.')).toBeVisible()
  await beside(page).getByRole('button', { name: 'Done' }).click()

  // Each change is taken in by the page before the next one, as with a real server.
  const save = (by: string, say: string, step: Draw['steps'][number]) => page.evaluate(([who, what, one]) => {
    const { server } = window.canvased
    server.save(who, server.row.change, what, [JSON.parse(one) as Draw['steps'][number]])
  }, [by, say, JSON.stringify(step)] as const)
  const box = { type: 'rectangle', x: 940, y: 60, width: 200, height: 100 }
  await page.getByRole('radio', { name: 'Changes' }).click()
  await save('owner', 'Drew a box', { add: { ...box, id: 'first', name: 'First' } })
  await expect(page.getByText('Drew a box')).toBeVisible()
  await save('agent-a', 'Cleaned up', { remove: { thing: 'first' } })
  await expect(page.getByText('Cleaned up')).toBeVisible()
  await save('agent-a', 'Added another', { add: { ...box, y: 300, id: 'second', name: 'Second' } })
  await page.getByRole('button', { name: 'Compare: Cleaned up' }).click()
  await expect(beside(page).getByText('Removed: box First.')).toBeVisible()
  await beside(page).getByRole('button', { name: 'Restore canvas…' }).click()
  const dialog = page.getByRole('dialog', { name: /^Restore the canvas/ })
  await expect(dialog.getByText('1 item added since then.')).toBeVisible()
  await dialog.getByRole('button', { name: 'Restore canvas' }).click()
  await expect(dialog).toBeHidden()
  expect(await page.evaluate(() => [...window.canvased.server.things.values()].filter(({ gone }) => !gone).map(({ name }) => name))).toEqual(['Two big buttons', 'Calm', 'First', 'Second'])
})
