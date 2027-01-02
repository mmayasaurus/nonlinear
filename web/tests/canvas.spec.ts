import { expect, test, type Page } from '@playwright/test'
import type { CanvasServer } from '../src/gallery/canvas-server.ts'
import type { Sync } from '../src/screens/canvas/sync.ts'
import type { ProjectLook } from '../src/wire/ProjectLook.ts'
import { undo } from './keys.ts'
import { expectNoBarriers } from './gallery.ts'
import { isOnlySlow } from './said.ts'

/** What the gallery page of the canvas keeps for the tests, see `src/gallery/canvas.tsx`. */
declare global {
  var canvased: { server: CanvasServer; sync: Sync; setOff: (off: string | undefined) => void; setLook: (look: ProjectLook | null) => void }
}

test.use({ viewport: { width: 1194, height: 826 } })

const open = async (page: Page, more: Record<string, string> = {}) => {
  const said: string[] = []
  page.on('console', (message) => { if (!isOnlySlow(message)) said.push(`${message.type()}: ${message.text()}`) })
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
    if (!blob) throw new Error('No picture available.')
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
  await page.getByRole('textbox', { name: 'Box text (optional)' }).fill('Start')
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
  await page.getByRole('menuitem', { name: 'Name…' }).press('Enter')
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

test('a picture is touched up in its place, its original stays, and a saved drawing comes back beside itself', async ({ page }) => {
  const said = await open(page, { has: 'empty' })
  /** Drops a file of the made-up server, or a new picture that is red on the left and blue on the right. */
  const drop = (name: string | null) => page.evaluate(async (from) => {
    const { server } = window.canvased
    let file: Blob | null | undefined
    if (from === null) {
      const sheet = Object.assign(document.createElement('canvas'), { width: 200, height: 100 })
      const on = sheet.getContext('2d')
      if (!on) throw new Error('No picture available.')
      for (const [i, color] of ['red', 'blue'].entries()) {
        on.fillStyle = color
        on.fillRect(i * 100, 0, 100, 100)
      }
      file = await new Promise<Blob | null>((done) => { sheet.toBlob(done, 'image/png') })
    } else file = [...server.files.values()].at(-1)
    if (!file) throw new Error('There is no file.')
    const data = new DataTransfer()
    data.items.add(new File([file], from ?? 'photo.png', { type: file.type }))
    document.querySelector('.excalidraw')?.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, clientX: 300, clientY: 300, dataTransfer: data }))
  }, name)
  interface Kept { fileId: string; width: number; height: number; customData?: { touched?: { from: string; steps: object[]; look: { contrast: number } } } }
  const kept = () => page.evaluate(() => [...window.canvased.server.things.values()].filter(({ gone }) => !gone).map(({ body }) => body as unknown)) as Promise<Kept[]>
  await drop(null)
  await expect.poll(() => things(page)).toEqual(['image by owner'])
  const [photo] = await kept()

  await page.getByRole('button', { name: 'Touch up…' }).click()
  const editor = page.getByRole('group', { name: /^Touch up/ })
  const sheet = editor.locator('.picture-sheet canvas')
  await expect(sheet).toBeVisible()
  await expectNoBarriers(page, '.picture-editor')
  await editor.getByRole('button', { name: 'Turn right' }).click()
  await editor.getByRole('button', { name: 'Fill', exact: true }).click()
  await editor.locator('label').filter({ has: page.getByRole('radio', { name: 'Green' }) }).click()
  // Red is at the top now, and blue stays as it is.
  const box = await sheet.boundingBox()
  if (!box) throw new Error('The picture has no place on the page.')
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 4)
  const colorAt = (share: number) => sheet.evaluate((its: HTMLCanvasElement, at) => [...its.getContext('2d')?.getImageData(its.width / 2, its.height * at, 1, 1).data ?? []], share)
  await expect.poll(() => colorAt(0.25)).toEqual([47, 158, 68, 255])
  expect(await colorAt(0.75)).toEqual([0, 0, 255, 255])
  // Red and blue are almost the same gray, and still nothing more is filled.
  await editor.getByRole('button', { name: /Filter/ }).click()
  await page.getByRole('option', { name: 'Black and white' }).click()
  await expect.poll(() => colorAt(0.75)).toEqual([18, 18, 18, 255])
  await editor.getByRole('button', { name: 'Undo (⌘Z)' }).click()
  await editor.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(editor).toHaveCount(0)
  await expect(saved(page)).toHaveText('Saved')
  const [touched] = await kept()
  expect(touched).toMatchObject({ width: photo?.height, height: photo?.width, customData: { touched: { from: photo?.fileId, steps: [{ turn: 1 }, { fill: {} }] } } })
  expect(touched?.fileId).not.toBe(photo?.fileId)

  // Cropped on the canvas after that, it opens cropped, and nothing of it is stretched or comes back.
  await page.evaluate(() => {
    const { server } = window.canvased
    const body = [...server.things.values()][0]?.body as { height: number }
    server.save('owner', server.row.change, '', [{ whole: { ...body, height: body.height / 2, crop: { x: 0, y: 0, width: 100, height: 100, naturalWidth: 100, naturalHeight: 200 } } }])
  })
  await expect(async () => {
    await page.getByRole('button', { name: 'Touch up…' }).click()
    try {
      await expect(editor.getByRole('textbox', { name: 'Height' })).toHaveValue('100', { timeout: 1_000 })
    } catch (why) {
      await editor.getByRole('button', { name: 'Close', exact: true }).click()
      throw why
    }
  }).toPass()
  await editor.getByRole('button', { name: 'Flip left to right' }).click()
  await editor.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(editor).toHaveCount(0)
  await expect.poll(async () => (await kept())[0]).toMatchObject({ width: 100, height: 100, customData: { touched: { steps: [{ turn: 1 }, { fill: {} }, { crop: { x: 0, y: 0, w: 100, h: 100 } }, { mirror: 'x' }] } } })

  await page.getByRole('button', { name: 'Touch up…' }).click()
  await editor.getByRole('button', { name: 'Remove background' }).click()
  await expect(editor.getByText('only in the Nonlinear app for Mac')).toBeVisible()
  await editor.getByRole('button', { name: 'Restore original' }).click()
  await editor.getByRole('button', { name: 'Save', exact: true }).click()
  await expect.poll(async () => (await kept())[0]?.fileId).toBe(photo?.fileId)
  expect((await kept())[0]).toMatchObject({ width: photo?.width, height: photo?.height })

  await page.getByRole('button', { name: 'More', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Save as…' }).click()
  await page.getByRole('radio', { name: 'Excalidraw' }).click()
  await page.getByRole('button', { name: 'Save…' }).click()
  await expect(page.getByText(/^Saved “.*\.excalidraw”/)).toBeVisible()
  await drop('again.excalidraw')
  await expect.poll(() => things(page)).toEqual(['image by owner', 'image by owner'])

  // An SVG brings its letters along. Nobody else finds them at the address of this window.
  await page.evaluate(() => { const { server } = window.canvased; server.save('agent-a', server.row.change, '', [{ add: { type: 'text', id: 't', x: 100, y: 500, text: 'Keep them' } }]) })
  await expect.poll(() => things(page)).toHaveLength(3)
  await page.getByRole('button', { name: 'More', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Save as…' }).click()
  await page.getByRole('radio', { name: 'SVG' }).click()
  await page.getByRole('button', { name: 'Save…' }).click()
  await expect(page.getByText(/^Saved “.*\.svg”/)).toBeVisible()
  const svg = await page.evaluate(() => [...window.canvased.server.files.values()].at(-1)?.text())
  expect(svg).toContain('data:font/woff2;base64,')
  expect(svg).not.toContain('127.0.0.1')
  // Excalidraw gives each text a style of its own. The rules of the page keep that from the page, and it stays in the file.
  expect(svg).toContain('white-space: pre')

  expect(svg).not.toMatch(/[0-9a-f]{64}/)

  // In the dark the page turns all colors of a drawing around, so a picture has to be turned around before.
  await open(page, { has: 'empty', mode: 'dark' })
  await drop(null)
  await expect.poll(() => page.locator('canvas.static').evaluate((its: HTMLCanvasElement) => {
    const { left, top, width } = its.getBoundingClientRect()
    const sharp = its.width / width
    // Its red half. Turned around it is a pale red.
    const [, green = 0, , clear] = its.getContext('2d')?.getImageData((320 - left) * sharp, (320 - top) * sharp, 1, 1).data ?? []
    return [clear, green > 60]
  })).toEqual([255, true])

  // A text that stands there is saved, also if nobody pressed "Add text". No key reaches the window behind.
  await page.getByRole('button', { name: 'Touch up…' }).click()
  await page.evaluate(() => { window.addEventListener('keydown', ({ key }) => { document.title += ` ${key}` }) })
  const title = await page.title()
  await editor.getByRole('slider', { name: 'Contrast' }).focus()
  for (const key of ['ArrowRight', 'c', 'Meta+z']) await page.keyboard.press(key)
  expect(await page.title()).toBe(title)
  await editor.getByRole('button', { name: 'Text', exact: true }).click()
  await editor.getByRole('textbox', { name: 'Text' }).fill('Mine')
  await editor.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(editor).toHaveCount(0)
  await expect.poll(async () => (await kept())[0]?.customData?.touched).toMatchObject({ look: { contrast: 0 }, steps: [{ text: { words: 'Mine' } }] })

  // Without the focus on the drawing, Backspace would go one page back.
  await expect(page.locator('.excalidraw-container')).toBeFocused()

  // A drawing that leaves the app has the picture, and nothing of how it was made or where.
  await page.getByRole('button', { name: 'More', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Save as…' }).click()
  await page.getByRole('radio', { name: 'Excalidraw' }).click()
  await page.getByRole('button', { name: 'Save…' }).click()
  await expect(page.getByText(/^Saved “.*\.excalidraw”/)).toBeVisible()
  const given = await page.evaluate(() => [...window.canvased.server.files.values()].at(-1)?.text())
  expect(given).toContain('data:image/png;base64,')
  expect(given).not.toMatch(/[0-9a-f]{64}|touched|Mine|127\.0\.0\.1/)

  // Another window saves another picture there meanwhile. Neither of the two is lost.
  await page.getByRole('button', { name: 'Touch up…' }).click()
  await editor.getByRole('button', { name: 'Turn right' }).click()
  await page.evaluate(() => {
    const { server } = window.canvased
    const [picture] = [...server.things.values()]
    const body = picture?.body as { customData: { touched: { from: string } } }
    server.save('owner', server.row.change, '', [{ whole: { ...body, fileId: body.customData.touched.from, customData: null } }])
  })
  await editor.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(editor.getByText('changed in another window')).toBeVisible()
  await editor.getByRole('button', { name: 'Save as a copy' }).click()
  await expect(editor).toHaveCount(0)
  await expect.poll(async () => (await kept()).map(({ customData }) => customData?.touched?.steps.length ?? 0)).toEqual([0, 2])

  // An agent deletes the picture meanwhile. The editor stays, and what was done to it can still be kept.
  await page.getByRole('button', { name: 'Touch up…' }).click()
  await editor.getByRole('button', { name: 'Turn left' }).click()
  await page.evaluate(() => {
    const { server } = window.canvased
    const copy = [...server.things.values()].at(-1)
    if (copy) server.save('agent-a', server.row.change, '', [{ remove: { thing: copy.id } }])
  })
  await expect.poll(async () => (await kept()).length).toBe(1)
  await editor.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(editor.getByText('was removed from the canvas')).toBeVisible()
  await editor.getByRole('button', { name: 'Save as a copy' }).click()
  await expect(editor).toHaveCount(0)
  await expect.poll(async () => (await kept()).length).toBe(2)
  await expect(page.getByRole('toolbar', { name: 'Drawing tools' })).toBeVisible()
  expect(said.filter((one) => !one.includes('style-src'))).toEqual([])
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
