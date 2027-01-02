import { expect, expectRefusalIsSaid, expectWellMade, looks, picture, test, type Nonlinear } from './nonlinear.ts'

// What others changed in a page since the owner had it in front of them, and "Suggesting", on a real server.

const lines = Array.from({ length: 60 }, (_, i) => `Line ${String(i + 1)} stays as it is.`)
const text = `The first agent to ask gets it.\n\n${lines.join('\n\n')}\n\nThe last words.\n`
const plain = { section: null, from: null, start: null, take_out: false, append: false, beside: false, cuts: false }

async function changed(nonlinear: Nonlinear) {
  const page = await nonlinear.call({ new_page: { project: null, parent: null, private: false, name: 'How claims work', text } })
  const write = async (name: string, change: (text: string) => string) => {
    const agent = await nonlinear.asAgent(name)
    await agent.call({ sign_on: { hooked: false, wrapped: false, take_over: false } })
    const { text: now } = await agent.call({ page: { page, version: null, section: null } })
    await agent.call({ write_page: { ...plain, page, text: change(now) } })
  }
  const saved = async () => (await nonlinear.call({ page: { page, version: null, section: null } })).text
  const unread = async () => (await nonlinear.call({ window: { page_since: { page, read: null } } })).places.length
  return { page, write, saved, unread }
}

for (const { name, ...look } of looks) {
  test(`what two agents changed: ${name}`, async ({ nonlinear, openWindow }, testInfo) => {
    const { page, write } = await changed(nonlinear)
    await write('agent-a', (was) => was.replace('gets it.', 'is told that it has it.'))
    await write('agent-b', (was) => was.replace('Line 1 stays', 'Line 1 stays here'))
    const window = await openWindow({ path: `/docs?doc=${String(page)}`, ...look })
    await expect(window.locator('.docs-strip')).toContainText('changed 2 places since you last read this page')
    await expect(window.locator('.page-place .portrait')).toHaveCount(2)
    await expectWellMade(window)
    await picture(window, testInfo.outputPath('since.png'))
  })
}

test('only what stood in the window is read, and its marks are gone the next time', async ({ nonlinear, openWindow }) => {
  const { page, write, saved, unread } = await changed(nonlinear)
  await write('agent-a', (was) => was.replace('gets it.', 'is told that it has it.'))
  await write('agent-a', (was) => was.replace('The last words.', 'The very last words.'))
  const path = `/docs?doc=${String(page)}`
  const window = await openWindow({ path })
  const strip = window.locator('.docs-strip')
  await expect(strip).toContainText('agent-a changed 2 places')
  // The one below is far out of sight.
  await expect.poll(unread).toBe(1)
  await expect(window.locator('[data-changed]')).toHaveCount(2)
  await window.waitForTimeout(1500)
  expect(await unread()).toBe(1)
  await strip.getByRole('button', { name: 'Next change' }).click()
  await strip.getByRole('button', { name: 'Next change' }).click()
  await expect.poll(unread).toBe(0)
  // They stay as long as somebody is here, and nothing of them stands in the page.
  await expect(window.locator('[data-changed]')).toHaveCount(2)
  expect(await saved()).not.toContain('<')
  await write('agent-a', (was) => was.replace('Line 2 stays', 'Line 2 is new'))
  await expect(strip).toContainText('agent-a changed 1 place')
  const again = await openWindow({ path })
  await expect(again.locator('.docs-strip')).toContainText('agent-a changed 1 place')
})

test('the marks never take the text away from somebody who writes, and “Undo” takes only them back', async ({ nonlinear, openWindow }) => {
  const { page, write, saved } = await changed(nonlinear)
  const window = await openWindow({ path: `/docs?doc=${String(page)}`, mayComplain: true })
  const field = window.getByRole('textbox', { name: 'How claims work, the text' })
  await field.getByText('Line 3 stays').click()
  await window.keyboard.press('End')
  await window.keyboard.type(' Mine.')
  await write('agent-a', (was) => was.replace('gets it.', 'is told that it has it.'))
  await expect(window.locator('.docs-strip')).toContainText('agent-a changed 1 place')
  await window.keyboard.type(' And more.')
  await expect.poll(saved).toContain('it is. Mine. And more.')
  // It is marked in the very editor that they write in, and the old words are no part of its text.
  await expect(field.locator('[data-changed="1"]')).toHaveText('The first agent to ask is told that it has it.')
  await expect(field.locator('.changed-gone')).not.toHaveCount(0)
  await expectRefusalIsSaid(window, () => window.locator('.docs-strip').getByRole('button', { name: 'Undo' }).click())
  await window.locator('.docs-strip').getByRole('button', { name: 'Undo' }).click()
  await expect.poll(saved).toBe(text.replace('Line 3 stays as it is.', 'Line 3 stays as it is. Mine. And more.'))
  await expect(window.locator('.docs-strip')).toHaveCount(0)
})

test('nothing typed is lost between “Editing” and “Suggesting”, with an agent and a second window beside it', async ({ nonlinear, openWindow }) => {
  const { page, write, saved } = await changed(nonlinear)
  const path = `/docs?doc=${String(page)}`
  const window = await openWindow({ path, mayComplain: true })
  const field = window.getByRole('textbox', { name: 'How claims work, the text' })
  const mode = (name: string) => window.getByRole('radio', { name, exact: true })
  // Straight from an edit that isn't saved yet.
  await field.getByText('Line 3 stays').click()
  await window.keyboard.press('End')
  await window.keyboard.type(' My edit.')
  await mode('Suggesting').click()
  await expect.poll(saved).toContain('it is. My edit.')
  await expect(field).toContainText('My edit.')
  await field.getByText('Line 4 stays').click()
  await window.keyboard.press('End')
  await window.keyboard.type(' My suggestion.')
  await write('agent-a', (was) => was.replace('gets it.', 'is told that it has it.'))
  await expect(field).toContainText('My suggestion.')
  await mode('Editing').click()
  await expect(field).not.toContainText('My suggestion.')
  expect(await saved()).not.toContain('My suggestion.')
  // A second window finds it, and so does this one after it was opened anew.
  const other = await openWindow({ path })
  await expect(other.getByText('You have an unsent suggestion for this page.')).toBeVisible()
  await window.reload()
  await window.getByRole('button', { name: 'Resume draft' }).click()
  await expect(field).toContainText('My suggestion.')
  await window.getByRole('button', { name: 'Suggest…' }).click()
  const box = window.getByRole('dialog', { name: 'Suggest a change' })
  await expect(box).toContainText('My suggestion.')
  await box.getByRole('textbox', { name: 'Why? (optional)' }).fill('It is clearer.')
  await expectRefusalIsSaid(window, () => box.getByRole('button', { name: 'Suggest' }).click())
  await box.getByRole('button', { name: 'Suggest' }).click()
  const review = window.getByRole('region', { name: 'Suggestions', exact: true })
  await expect(review.getByText('1 suggestion', { exact: true })).toBeVisible()
  await expect(review).toContainText('It is clearer.')
  expect(await saved()).not.toContain('My suggestion.')
  await review.getByRole('button', { name: 'Accept', exact: true }).click()
  await expect.poll(saved).toBe(text
    .replace('gets it.', 'is told that it has it.')
    .replace('Line 3 stays as it is.', 'Line 3 stays as it is. My edit.')
    .replace('Line 4 stays as it is.', 'Line 4 stays as it is. My suggestion.'))
  await expect(other.getByText('unsent suggestion')).toHaveCount(0)
})

test('a page with changes can be written in at once, and as text its changes stand above it', async ({ nonlinear, openWindow }) => {
  const { page, write, saved, unread } = await changed(nonlinear)
  await write('agent-a', (was) => was.replace('gets it.', 'is told that it has it.'))
  const window = await openWindow({ path: `/docs?doc=${String(page)}` })
  const field = window.getByRole('textbox', { name: 'How claims work, the text' })
  await expect(field.locator('[data-changed="1"]')).toBeVisible()
  await field.getByText('is told that it has it.').click()
  await window.keyboard.press('End')
  await window.keyboard.type(' Mine.')
  await expect.poll(saved).toContain('The first agent to ask is told that it has it. Mine.')
  await write('agent-a', (was) => was.replace('Line 2 stays', 'Line 2 is new'))
  await window.getByRole('button', { name: 'More about this page' }).click()
  await window.getByRole('menuitem', { name: 'Show as text' }).click()
  const above = window.getByRole('group', { name: 'What changed' })
  await expect(above).toContainText('is new')
  await window.locator('.docs-strip').getByRole('button', { name: 'Undo' }).click()
  await expect.poll(saved).not.toContain('is new')
  await expect.poll(saved).toContain('Mine.')
  await expect.poll(unread).toBe(0)
})

test('a file isn’t taken into a suggestion, and it says why', async ({ nonlinear, openWindow }) => {
  const { page, saved } = await changed(nonlinear)
  const window = await openWindow({ path: `/docs?doc=${String(page)}` })
  const field = window.getByRole('textbox', { name: 'How claims work, the text' })
  await window.getByRole('radio', { name: 'Suggesting', exact: true }).click()
  await field.getByText('Line 3 stays').click()
  await field.evaluate((one) => {
    const data = new DataTransfer()
    data.items.add(new File(['words'], 'notes.txt', { type: 'text/plain' }))
    one.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
  })
  await expect(window.locator('.toast')).toContainText('Files can’t be part of a suggestion yet. Switch to Editing to add one.')
  expect(await saved()).toBe(text)
  expect((await nonlinear.call({ page: { page, version: null, section: null } })).files).toHaveLength(0)
})
