import { expect, test, type Page } from '@playwright/test'
import type { CanvasServer } from '../src/gallery/canvas-server.ts'
import type { Sync } from '../src/screens/canvas/sync.ts'
import type { ProjectLook } from '../src/wire/ProjectLook.ts'
import { undo } from './keys.ts'
import { expectNoBarriers } from './gallery.ts'

/** What the gallery page of the canvas keeps for the tests, see `src/gallery/canvas.tsx`. */
declare global {
  var canvased: { server: CanvasServer; sync: Sync; setOff: (off: string | undefined) => void; setLook: (look: ProjectLook | null) => void }
}

test.use({ viewport: { width: 1194, height: 826 } })

const open = async (page: Page, more: Record<string, string> = {}) => {
  const said: string[] = []
  page.on('console', (message) => { said.push(`${message.type()}: ${message.text()}`) })
  page.on('pageerror', (error) => { said.push(`error: ${error.message}`) })
  page.on('requestfailed', (request) => { said.push(`failed: ${request.url()}`) })
  await page.goto(`http://127.0.0.1:${process.env['GALLERY_PORT'] ?? ''}/gallery.html?${new URLSearchParams({ mode: 'light', only: 'canvas', ...more }).toString()}`)
  await expect(page.locator('.canvas-drawing:not([data-hidden]) canvas.interactive')).toBeVisible()
  return said
}
const drag = async (page: Page, from: [number, number], to: [number, number]) => {
  await page.mouse.move(...from)
  await page.mouse.down()
  await page.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, { steps: 4 })
  await page.mouse.move(...to, { steps: 4 })
  await page.mouse.up()
}
/** The server's things, as "rectangle by owner". */
const things = (page: Page) => page.evaluate(() => [...window.canvased.server.things.values()].filter(({ gone }) => !gone).map(({ body, by }) => `${(body as { type: string }).type} by ${by}`))
const saved = (page: Page) => page.locator('.canvas-saved')

test('what is drawn is saved, an undo leaves what an agent drew, and the window keeps its keys', async ({ page }) => {
  const said = await open(page, { has: 'empty' })
  await page.getByRole('button', { name: 'Draw by hand (P)' }).click()
  await drag(page, [400, 250], [560, 330])
  await expect(saved(page)).toHaveText('Saved')
  await expect.poll(() => things(page)).toEqual(['freedraw by owner'])
  // An agent's box comes whole, with its words, and is nothing that was drawn here.
  await page.evaluate(() => { window.canvased.server.save('agent-a', 1, 'Added a box', [{ add: { type: 'rectangle', id: 'a', x: 300, y: 100, width: 160, height: 80, label: 'From an agent' } }]) })
  await expect(page.getByText('agent-a changed this')).toBeVisible()
  // ⌘Z in the drawing takes back what was drawn here.
  await page.keyboard.press(undo)
  await expect.poll(() => things(page)).toEqual(['rectangle by agent-a'])
  expect(await page.evaluate(() => window.canvased.server.draws.length)).toBe(2)
  // Away: drawing goes on, and is saved once the server is back.
  await page.evaluate(() => { window.canvased.setOff('Not while Nonlinear doesn’t answer') })
  await page.keyboard.press('r')
  await drag(page, [400, 480], [510, 560])
  await expect(saved(page)).toHaveText('1 change not saved yet')
  await page.evaluate(() => { window.canvased.setOff(undefined) })
  await expect(saved(page)).toHaveText('Saved')
  expect(await things(page)).toHaveLength(2)
  // The command menu is the window's, and a letter is the canvas's.
  await page.evaluate(() => { window.addEventListener('keydown', ({ key }) => { document.title += ` ${key}` }) })
  await page.keyboard.press('Meta+k')
  await page.keyboard.press('c')
  await page.keyboard.press('?')
  expect((await page.title()).split(' ').slice(-3).filter((key) => ['k', 'c', '?'].includes(key))).toEqual(['k', '?'])
  await expect(page.locator('.HelpDialog, .Modal')).toHaveCount(0)
  expect(said).toEqual([])
})

test('a dropped picture is kept in full, and nobody else is asked for anything', async ({ page }) => {
  const asked: string[] = []
  page.on('request', (request) => { asked.push(request.url()) })
  const said = await open(page, { has: 'empty' })
  // Excalidraw itself makes everything smaller that is wider than 1,440.
  const size = await page.evaluate(async () => {
    const big = Object.assign(document.createElement('canvas'), { width: 2400, height: 900 })
    big.getContext('2d')?.fillRect(100, 100, 900, 500)
    const blob = await new Promise<Blob | null>((done) => { big.toBlob(done, 'image/png') })
    if (!blob) throw new Error('There is no picture.')
    const data = new DataTransfer()
    data.items.add(new File([blob], 'big.png', { type: 'image/png' }))
    document.querySelector('.excalidraw')?.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, clientX: 400, clientY: 300, dataTransfer: data }))
    return blob.size
  })
  await expect.poll(() => things(page)).toEqual(['image by owner'])
  expect(await page.evaluate(() => [...window.canvased.server.files.values()].map(({ size }) => size))).toEqual([size])
  // Letters that none of the canvas's fonts has.
  await page.evaluate(() => { window.canvased.server.save('agent-a', 1, '', [{ add: { type: 'text', id: 't', x: 100, y: 100, text: '你好 🙂 Žluťoučký' } }]) })
  await expect.poll(() => things(page)).toHaveLength(2)
  const own = new URL(page.url()).origin
  expect(asked.filter((address) => !address.startsWith(own) && !/^(?:data|blob):/.test(address))).toEqual([])
  expect(said).toEqual([])
})

test('with the keyboard alone: add a box, name it, move it, write a note on it, delete it', async ({ page }) => {
  const said = await open(page, { has: 'empty' })
  await page.getByRole('radio', { name: 'Things' }).click()
  await page.getByRole('button', { name: 'Add', exact: true }).press('Enter')
  await page.getByRole('menuitem', { name: 'Box…' }).press('Enter')
  await page.getByRole('textbox', { name: 'Words in the box (optional)' }).fill('Start')
  await page.keyboard.press('Enter')
  const line = page.getByRole('row', { name: /Start/ })
  await expect(line).toBeVisible()
  const x = () => page.evaluate(() => [...window.canvased.server.things.values()].filter(({ body }) => (body as { type: string }).type === 'rectangle').map(({ body, name, gone }) => [Math.round((body as { x: number }).x), name, gone])[0])
  const [before] = (await x()) ?? []
  await line.focus()
  // The keys rest for a moment after a line has come.
  await page.waitForTimeout(500)
  await page.keyboard.press('Alt+ArrowRight')
  await expect.poll(async () => (await x())?.[0]).toBe(Number(before) + 8)
  await page.keyboard.press('Enter')
  await page.getByRole('menuitem', { name: 'Name it…' }).press('Enter')
  await page.getByRole('textbox', { name: 'Name' }).fill('First step')
  await page.keyboard.press('Enter')
  await expect.poll(async () => (await x())?.[1]).toBe('First step')
  await page.getByRole('row', { name: /First step/ }).focus()
  await page.keyboard.press('n')
  const note = page.getByRole('textbox', { name: 'What do you think?' })
  await expect(note).toBeFocused()
  await note.fill('Say more here.')
  await page.keyboard.press('Escape')
  // The keys rest for a moment after the note has gone.
  await page.waitForTimeout(500)
  await page.getByRole('button', { name: 'Resume note' }).press('Enter')
  await expect(note).toHaveValue('Say more here.')
  await expect(note).toBeFocused()
  await page.keyboard.press('Meta+Enter')
  await expect.poll(() => page.evaluate(() => window.canvased.server.notes.map(({ body, pin, picture }) => [body, pin.canvas.spot.on.length, picture !== null]))).toEqual([['Say more here.', 1, true]])
  // What is ours. Excalidraw's own menus have names that axe doesn't like.
  await expectNoBarriers(page, '.canvas-side')
  // The window rests for a moment after the note has gone.
  await page.waitForTimeout(500)
  await page.locator('.canvas-side-head').getByText('Things', { exact: true }).first().click()
  await page.getByRole('row', { name: /First step/ }).focus()
  await page.keyboard.press('Backspace')
  await expect.poll(async () => (await x())?.[2]).toBe(true)
  // An agent can remove just the box. Its words should still be on the canvas.
  await page.evaluate(() => {
    const { server } = window.canvased
    server.takeBack(server.row.change)
  })
  await expect(page.getByRole('row', { name: /First step/ })).toBeVisible()
  await page.evaluate(() => {
    const { server } = window.canvased
    const box = [...server.things.values()].find(({ name }) => name === 'First step')
    if (!box) throw new Error('The box is missing.')
    server.save('agent-a', server.row.change, '', [{ remove: { thing: box.id } }])
  })
  await expect(line).toBeVisible()
  await expect(page.locator('canvas.interactive')).toBeVisible()
  expect(said).toEqual([])
})

test('an agent draws first while somebody describes what they’d like: the words go on beside the canvas', async ({ page }) => {
  const said = await open(page, { has: 'empty' })
  await page.getByRole('textbox', { name: 'What would you like to see?' }).pressSequentially('Two big bu')
  await page.evaluate(() => { window.canvased.server.save('agent-a', 0, 'Added a box', [{ add: { type: 'rectangle', id: 'a', x: 300, y: 100, width: 160, height: 80 } }]) })
  const message = page.getByRole('textbox', { name: 'Message', exact: true })
  await expect(message).toHaveValue('Two big bu')
  await expect(message).toBeFocused()
  expect(said).toEqual([])
})

test('the name can be written right after “Rename” in the menu, and its field stays', async ({ page }) => {
  await open(page)
  await page.getByRole('button', { name: 'More', exact: true }).press('Enter')
  await page.getByRole('menuitem', { name: 'Rename' }).press('Enter')
  const name = page.getByRole('textbox', { name: 'Canvas name' })
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect(name).toBeFocused()
  await name.fill('Lock screen')
  await expect(name).toHaveValue('Lock screen')
  await expect(name).toBeFocused()
})
