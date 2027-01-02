import { expect, test, type Page } from '@playwright/test'
import { expectNoBarriers } from './gallery.ts'
import { isOnlySlow } from './said.ts'

// From picked to built: the issue that "Build this" makes, a note that isn't done yet, and a screen that nobody
// makes. What the gallery keeps for the tests is declared in canvas.spec.ts.

test.use({ viewport: { width: 1194, height: 826 } })

const open = async (page: Page) => {
  const said: string[] = []
  page.on('console', (message) => { if (!isOnlySlow(message)) said.push(`${message.type()}: ${message.text()}`) })
  page.on('pageerror', (error) => { said.push(`error: ${error.message}`) })
  await page.goto(`http://127.0.0.1:${process.env['GALLERY_PORT'] ?? ''}/gallery.html?${new URLSearchParams({ mode: 'light', only: 'canvas', has: 'screens' }).toString()}`)
  await expect(page.locator('.canvas-drawing:not([data-hidden]) canvas.interactive')).toBeVisible()
  await expect(page.locator('.canvas-page iframe').first().contentFrame().getByText('Keep them', { exact: true })).toBeVisible()
  return said
}
/** A note of the owner's on the first screen, or an agent's on it. */
const note = (page: Page, body: string, author = 'owner') => page.evaluate(async ([text, by]) => {
  const { server } = window.canvased
  const [screen] = [...server.things.values()]
  const spot = { change: server.row.change, mark: { point: { x: 20, y: 200 } }, on: [{ thing: screen?.n ?? 1, within: { x: 0, y: 0, w: 1, h: 1 } }] }
  return server.note({ pin: { canvas: { canvas: 7, spot } }, body: text, for_who: 'agent-a', picture: null }, by)
}, [body, author] as const)

test('what stands in “Build this” is what the issue gets, once', async ({ page }) => {
  await open(page)
  await note(page, 'Save both times together.')
  await note(page, 'I would use another blue.', 'agent-b')
  await page.getByRole('button', { name: 'Pick this design… Two big buttons' }).click()
  await page.getByRole('textbox', { name: /Why/ }).fill('Easy to hit.')
  await page.getByRole('button', { name: 'Pick design' }).click()
  await page.getByRole('button', { name: 'Build this… Two big buttons' }).click()
  const dialog = page.getByRole('dialog', { name: 'Build this' })
  await expect(dialog).toContainText('Linked to version 1')
  await expect(dialog).toContainText('Screen HTML · Picture · Project colors and fonts')
  await expect(dialog.getByRole('checkbox', { name: 'Save both times together.' })).toBeChecked()
  // What an agent thinks is a line only if somebody says so.
  await expect(dialog.getByRole('checkbox', { name: 'I would use another blue. (from a note by agent-b)' })).not.toBeChecked()
  await expectNoBarriers(page, '[role=dialog]')
  await dialog.getByRole('button', { name: /Who does it/ }).click()
  await page.getByRole('option', { name: 'agent-b' }).click()
  await dialog.getByRole('button', { name: 'Create issue' }).dblclick()
  await expect(dialog).toBeHidden()
  const filed = await page.evaluate(() => window.canvased.server.filed)
  expect(filed).toHaveLength(1)
  expect(filed[0]?.owner).toBe('agent-b')
  expect(filed[0]?.description).toContain('Easy to hit.')
  expect(filed[0]?.design?.kept?.version).toBe(1)
  expect(filed[0]?.build).toMatchObject({ notes: [{ note: expect.any(Number), line: 'Save both times together.' }], doneMeans: ['The result matches the selected design “Two big buttons”, version 1.'] })
  expect(filed[0]?.build?.files.map(({ name }) => name)).toEqual(['Two big buttons version 1.html', 'Two big buttons version 1.png', 'project-look.css'])
  // It leads to its issue now, and nobody can make a second one.
  await expect(page.getByRole('link', { name: /Open issue TST-16/ })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Build this… Two big buttons' })).toHaveCount(0)
})

test('an issue gets the picked version although the screen went on, and nothing once another one is picked', async ({ page }) => {
  await open(page)
  await page.getByRole('button', { name: 'Pick this design… Two big buttons' }).click()
  await page.getByRole('button', { name: 'Pick design' }).click()
  await expect(page.getByRole('button', { name: 'Build this… Two big buttons' })).toBeVisible()
  // The same page once more is version 2.
  await page.evaluate(() => {
    const { server } = window.canvased
    return server.screenBack([...server.things.values()][0]?.n ?? 1, 1, 1)
  })
  await expect(page.getByRole('button', { name: /^Changed since you picked it/ })).toBeVisible()
  /** Another window picks this version. */
  const pickVersion = (version: number) => page.evaluate((to) => {
    const { server } = window.canvased
    const { picked } = server.row
    if (picked?.kept) server.pick({ ...picked, kept: { ...picked.kept, version: to } })
  }, version)
  const changed = 'Your pick changed while this was open.'
  const build = page.getByRole('dialog', { name: 'Build this' })
  await page.getByRole('button', { name: 'Build this… Two big buttons' }).click()
  await expect(build).toContainText('Changed since you picked it. The canvas now shows version 2. The issue gets version 1.')
  await expect(build).toContainText('Screen HTML · Picture · Project colors and fonts')
  await pickVersion(2)
  await expect(build).toContainText(changed)
  await expect(build.getByRole('button', { name: 'Create issue' })).toHaveAttribute('aria-disabled', 'true')
  await build.getByRole('button', { name: 'Turn into issues…' }).click()
  const separate = page.getByRole('dialog', { name: 'Turn into issues' })
  await expect(separate.getByRole('button', { name: /^Create \d+ issue/ })).toBeEnabled()
  await pickVersion(1)
  await expect(separate).toContainText(changed)
  await expect(separate.getByRole('checkbox', { name: /from the design you picked/ })).not.toBeChecked()
  expect(await page.evaluate(() => window.canvased.server.filed)).toHaveLength(0)
  await separate.getByRole('button', { name: 'Cancel' }).click()
  await page.getByRole('button', { name: 'Build this… Two big buttons' }).click()
  await build.getByRole('button', { name: 'Create issue' }).click()
  await expect.poll(() => page.evaluate(() => window.canvased.server.filed[0]?.design?.kept?.version)).toBe(1)
  expect(await page.evaluate(() => window.canvased.server.filed[0]?.build?.files[0]?.name)).toBe('Two big buttons version 1.html')
})

test('a picture that couldn’t be made is said before the issue is created without it', async ({ page }) => {
  await open(page)
  await page.getByRole('button', { name: 'Pick this design… Two big buttons' }).click()
  await page.getByRole('button', { name: 'Pick design' }).click()
  await page.evaluate(() => { window.canvased.server.addFile = () => Promise.reject(new Error('The disk is full.')) })
  await page.getByRole('button', { name: 'Build this… Two big buttons' }).click()
  // The page behind has such a button too, and nobody reaches that while the window is open.
  await page.getByRole('dialog', { name: 'Build this' }).getByRole('button', { name: 'Turn into issues…' }).click()
  const dialog = page.getByRole('dialog', { name: 'Turn into issues' })
  await expect(dialog).toContainText('Couldn’t create the picture. The disk is full. You can create the issue without it.')
  await dialog.getByRole('button', { name: /^Create \d+ issue/ }).click()
  await expect.poll(() => page.evaluate(() => window.canvased.server.filed.find(({ note: of }) => of === null)?.picture)).toBeNull()
})

test('“Not yet” asks what is missing first, and sends that', async ({ page }) => {
  await open(page)
  const id = await note(page, 'Make it taller.')
  await page.evaluate((to) => window.canvased.server.reply(to, 'agent-a', 'Done.', true), id)
  const list = page.getByRole('radio', { name: /Notes/ })
  if (!await list.isVisible()) await page.getByRole('button', { name: 'Show the side panel' }).click()
  await list.click()
  await page.getByRole('button', { name: new RegExp(`Open note ${String(id)}:`) }).click()
  await page.getByRole('button', { name: 'Not yet' }).click()
  await expect(page.getByText('agent-a gets this at the next step.')).toBeVisible()
  await expect(page.getByRole('button', { name: /Send back/ })).toBeDisabled()
  const state = () => page.evaluate((of) => window.canvased.server.notes.find((one) => one.id === of)?.state, id)
  expect(await state()).toBe('did')
  await page.getByRole('textbox', { name: 'Reply' }).fill('Only the left one is.')
  await page.getByRole('button', { name: /Send back/ }).click()
  await expect.poll(state).toBe('open')
  expect(await page.evaluate((of) => window.canvased.server.notes.find((one) => one.id === of)?.replies.at(-1)?.body, id)).toBe('Only the left one is.')
})

test('a screen that nobody makes says why, and somebody else can be asked', async ({ page }) => {
  await open(page)
  await page.evaluate(() => window.canvased.server.askScreens({ text: 'Something calmer', who: ['agent-a'], size: [390, 700] }))
  // Nobody asked in this window, so it stays where it was, and the new screen is beside what is in sight.
  await page.getByRole('button', { name: /^Show everything/ }).click()
  await page.getByRole('button', { name: /^Waiting for agent-a\./ }).click()
  // The list of notes has the same words.
  const details = page.getByRole('dialog', { name: /^Alternative A:/ })
  await expect(details.getByText('Something calmer')).toBeVisible()
  await page.getByRole('textbox', { name: 'Reason for stopping' }).fill('Two are enough.')
  // It is still there after somebody looked at something else.
  await page.keyboard.press('Escape')
  await expect(details).toBeHidden()
  // With the key: two quick clicks on one place would count as a double press, which is meant once.
  await page.getByRole('button', { name: /^Waiting for agent-a\./ }).press('Enter')
  await expect(page.getByRole('textbox', { name: 'Reason for stopping' })).toHaveValue('Two are enough.')
  await page.getByRole('button', { name: 'Stop waiting' }).click()
  await page.getByRole('button', { name: /^You stopped waiting\./ }).click()
  await expect(details.getByText('Two are enough.')).toBeVisible()
  await page.getByRole('button', { name: /Ask another agent/ }).click()
  await page.getByRole('option', { name: /agent-b/ }).click()
  await page.getByRole('button', { name: 'Ask', exact: true }).click()
  await expect(page.getByText('Waiting for agent-b')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Unsent draft' })).toHaveCount(0)
  // The screen comes while somebody writes why it needn’t.
  await page.getByRole('button', { name: /^Waiting for agent-b\./ }).click()
  await page.getByRole('textbox', { name: 'Reason for stopping' }).fill('We have one.')
  await page.evaluate(() => window.canvased.server.putScreen('agent-b', 'Alternative A', '<p>Here</p>', []))
  await expect(page.getByRole('region', { name: 'Unsent draft' })).toContainText('We have one.')
})

test('“Add to existing issue” waits for the title that stands there', async ({ page }) => {
  await open(page)
  await page.getByRole('button', { name: 'Pick this design… Two big buttons' }).click()
  await page.getByRole('button', { name: 'Pick design' }).click()
  await page.getByRole('button', { name: 'Build this… Two big buttons' }).click()
  const dialog = page.getByRole('dialog', { name: 'Build this' })
  const there = dialog.getByRole('button', { name: /^Add to existing issue TST-9/ })
  await expect(there).toBeEnabled()
  await dialog.getByRole('textbox', { name: 'Title' }).fill('Build the slow lock screen')
  await expect(there).toBeDisabled()
  await expect(there).toBeVisible()
})

test('an issue on its own canvas is compared with the design that it was made of', async ({ page }) => {
  await page.goto(`http://127.0.0.1:${process.env['GALLERY_PORT'] ?? ''}/gallery.html?${new URLSearchParams({ mode: 'light', only: 'canvas', has: 'issue' }).toString()}`)
  const card = page.getByRole('region', { name: 'Canvases' })
  await expect(card).toContainText('Based on Two big buttons, as you picked it.')
  await card.getByRole('button', { name: 'Compare' }).click()
  await expect(page.getByRole('dialog', { name: 'Compare with the design' })).toContainText('Design as you picked it')
})
