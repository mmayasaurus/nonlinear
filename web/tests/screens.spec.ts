import { expect, test, type Page } from '@playwright/test'
import { expectNoBarriers } from './gallery.ts'
import { isOnlySlow } from './said.ts'

// Screens that are HTML: what is in one stays in its frame, and every part of it can be pointed at. What the
// gallery keeps for the tests is declared in canvas.spec.ts.

test.use({ viewport: { width: 1194, height: 826 } })

const open = async (page: Page, more: Record<string, string> = {}) => {
  const said: string[] = []
  page.on('console', (message) => { if (!isOnlySlow(message)) said.push(`${message.type()}: ${message.text()}`) })
  page.on('pageerror', (error) => { said.push(`error: ${error.message}`) })
  await page.goto(`http://127.0.0.1:${process.env['GALLERY_PORT'] ?? ''}/gallery.html?${new URLSearchParams({ mode: 'light', only: 'canvas', has: 'screens', ...more }).toString()}`)
  await expect(page.locator('.canvas-drawing:not([data-hidden]) canvas.interactive')).toBeVisible()
  await expect(page.locator('.canvas-page iframe').first().contentFrame().getByText('Keep them', { exact: true })).toBeVisible()
  return said
}
const notes = (page: Page) => page.evaluate(() => window.canvased.server.notes)

/** The page inside of the frame of a screen. */
const inside = (page: Page, which: number) => page.locator('.canvas-page iframe').nth(which).contentFrame()

test('a saved screen keeps its HTML separate from drawing files', async ({ page }) => {
  await open(page)
  const save = async (format: string) => {
    await page.getByRole('button', { name: 'More', exact: true }).click()
    await page.getByRole('menuitem', { name: 'Save as…' }).click()
    const dialog = page.getByRole('dialog', { name: 'Save as' })
    await dialog.getByRole('button', { name: /What to include/ }).click()
    await page.getByRole('option', { name: /Two big buttons/ }).click()
    await dialog.getByRole('radio', { name: format }).click()
    await dialog.getByRole('button', { name: 'Save…' }).click()
    await expect(dialog).toBeHidden()
    return page.evaluate(() => [...window.canvased.server.files.values()].at(-1)?.text())
  }
  const svg = await save('SVG')
  expect(svg).toContain('data:image/png')
  expect(svg).not.toMatch(/foreignObject|data:image\/svg|Keep them|127\.0\.0\.1/i)
  const html = await save('HTML')
  expect(html).toContain('Keep them')
  expect(html).not.toMatch(/<script|<iframe|127\.0\.0\.1|customData/i)

  await page.getByRole('button', { name: 'More', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Send to…' }).click()
  await page.getByRole('button', { name: 'Choose where…' }).click()
  await page.getByRole('menuitem', { name: /agent-a/ }).click()
  await page.getByRole('button', { name: 'Send', exact: true }).click()
  await expect.poll(async () => (await notes(page))[0]?.body).toContain('Keep them')
  expect((await notes(page))[0]?.picture).toBeTruthy()
})

test('a part is found, chosen and noted, and the note follows it into the next version', async ({ page }) => {
  const said = await open(page)
  const keep = inside(page, 0).getByText('Keep them', { exact: true })
  const at = await keep.boundingBox()
  if (!at) throw new Error('The button has no place on the page')
  const [x, y] = [at.x + at.width / 2, at.y + at.height / 2]
  await page.mouse.move(x, y)
  await expect(page.locator('.canvas-ring')).toHaveText('Button “Keep them”')
  await page.mouse.click(x, y)
  const more = page.getByRole('button', { name: 'More about button “Keep them”' })
  await expect(more).toBeVisible()
  // The part around it, and back to it.
  await page.keyboard.press('Alt+ArrowUp')
  await expect(page.locator('.canvas-ring[data-chosen]')).toHaveText(/^Area/)
  await page.mouse.move(x + 30, y + 14)
  await page.mouse.click(x, y)

  // Drawn over: the strokes belong to the note, and the agent gets two pictures.
  await more.click()
  await page.getByRole('menuitem', { name: 'Draw on this part' }).click()
  await page.mouse.move(x - 40, y)
  await page.mouse.down()
  await page.mouse.move(x + 40, y + 6, { steps: 5 })
  await page.mouse.up()
  await page.getByRole('textbox', { name: 'What do you think?' }).fill('Taller, please.')
  // The second upload fails once. No note goes out without its plain picture.
  await page.evaluate(() => {
    const { server } = window.canvased
    const save = server.addFile.bind(server)
    let count = 0
    server.addFile = (file) => ++count === 2 ? Promise.reject(new Error('Interrupted')) : save(file)
  })
  await page.keyboard.press('Meta+Enter')
  await expect(page.getByText(/the unmarked one wasn’t/)).toBeVisible()
  expect(await notes(page)).toHaveLength(0)
  await expect(page.getByRole('textbox', { name: 'What do you think?' })).toHaveValue('Taller, please.')
  await page.getByRole('button', { name: 'Try again', exact: true }).click()
  await expect.poll(async () => (await notes(page)).map(({ body, picture, plain }) => [body, picture !== null, typeof plain === 'string'])).toEqual([['Taller, please.', true, true]])
  const [note] = await notes(page)
  // The screen itself is in the picture, and not only the stroke: WebKit could stop drawing HTML into pictures.
  const blue = await page.evaluate(async (sha) => {
    const drawn = await createImageBitmap(window.canvased.server.files.get(sha) ?? new Blob())
    const on = new OffscreenCanvas(drawn.width, drawn.height).getContext('2d')
    on?.drawImage(drawn, 0, 0)
    return [...(on?.getImageData(60, drawn.height / 2, 1, 1).data ?? [])]
  }, note?.plain ?? '')
  expect(blue).toEqual([44, 74, 134, 255])
  expect(note?.pin.canvas.spot.on[0]?.part?.name).toBe('keep')
  expect(await page.evaluate(() => [...window.canvased.server.things.values()].length)).toBe(2)

  // The button moves down in the next version, and the sign of the note goes with it.
  const sign = page.getByRole('button', { name: /^Note 1:/ })
  const before = await sign.boundingBox()
  await page.evaluate(() => {
    const { server } = window.canvased
    const parts = [{ path: '0', role: 'main' }, { path: '0/1', role: 'button', name: 'keep', text: 'Keep them' }]
    server.putScreen('agent-a', 'Two big buttons', '<main><div style="height:400px"></div><button data-name="keep">Keep them</button></main>', parts)
    server.changeNote(1, (one) => {
      const pin = structuredClone(one.pin)
      const [on] = pin.canvas.spot.on
      if (on?.part) on.part.path = '0/1'
      return { pin }
    })
  })
  await expect(page.getByText('Version 2')).toBeVisible()
  await expect.poll(async () => (await sign.boundingBox())?.y).toBeGreaterThan((before?.y ?? 0) + 40)
  // Playwright wants to run something in every frame, and in that of a screen nothing runs.
  expect(said.filter((line) => !/Blocked script execution in '.*\/frame'/.test(line))).toEqual([])
})

test('nothing in a screen runs, asks for something or leads out of its frame', async ({ page }) => {
  await open(page)
  const asked: string[] = []
  page.on('request', (request) => { asked.push(request.url()) })
  // The core takes all of this out. If it ever missed something, the frame still has to hold: no scripts, and a
  // policy that lets nothing load. What leads the frame itself away is held by the policy of the window, which
  // only the real server sends.
  await page.evaluate(() => {
    window.canvased.server.putScreen('agent-b', 'Bad', `<p>Here</p><script>top.ran = true</script><img src="https://no.example/a.png" onerror="top.ran = true">
      <iframe src="https://no.example"></iframe><svg onload="top.ran = true"></svg>
      <style>p{background:url(https://no.example/b.png)} @import "https://no.example/c.css";</style><form action="https://no.example"><button autofocus onfocus="top.ran = true">Go</button></form>`,
    [{ path: '0', role: 'text', text: 'Here' }], { x: 940, y: 60, w: 390, h: 700 })
  })
  await expect(inside(page, 2).getByText('Here')).toBeVisible()
  await page.waitForTimeout(500)
  expect(await page.evaluate(() => 'ran' in window)).toBe(false)
  expect(asked.filter((address) => address.includes('no.example'))).toEqual([])
  // Nor can the keyboard go into one: everybody would type into a field that isn't there.
  for (let i = 0; i < 30; i++) {
    await page.keyboard.press('Tab')
    expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe('IFRAME')
  }
  expect(await page.locator('.canvas-page iframe').first().getAttribute('sandbox')).toBe('allow-same-origin')
})

test('with the keyboard alone: change the words of a part, and ask two agents for versions', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 640 })
  await open(page)
  await page.getByRole('button', { name: 'Show the side panel' }).press('Enter')
  await page.getByRole('radio', { name: 'Things' }).click()
  // The newest screen stands first in the list.
  const line = page.getByRole('row', { name: /Button “Keep them”/ }).first()
  await line.focus()
  // The keys rest for a moment after a line has come.
  await page.waitForTimeout(500)
  const other = page.getByRole('row', { name: /Button “Remove them”/ }).first()
  await line.press('Shift+Space')
  await other.press('Shift+Space')
  await expect(line).toHaveAttribute('aria-selected', 'true')
  await expect(other).toHaveAttribute('aria-selected', 'true')
  await other.press('Shift+Space')
  await expect(other).toHaveAttribute('aria-selected', 'false')
  await line.press('Enter')
  await page.getByRole('menuitem', { name: 'Edit text…' }).press('Enter')
  // Escape cancels the unfinished label.
  await page.getByRole('textbox', { name: 'Text' }).fill('Yes')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('textbox', { name: 'Text' })).toBeHidden()
  await page.waitForTimeout(500)
  await line.press('Enter')
  await page.getByRole('menuitem', { name: 'Edit text…' }).press('Enter')
  await expect(page.getByRole('textbox', { name: 'Text' })).toHaveValue('Keep them')
  await page.getByRole('textbox', { name: 'Text' }).fill('Yes, keep them')
  await page.keyboard.press('Meta+Enter')
  const changed = inside(page, 1).getByText('Yes, keep them')
  await expect(changed).toBeVisible()
  await page.getByRole('button', { name: 'Undo screen edit' }).press('Enter')
  await expect(changed).toBeHidden()
  await page.getByRole('button', { name: 'Redo screen edit' }).press('Enter')
  await expect(changed).toBeVisible()
  await page.getByRole('button', { name: 'Show original', exact: true }).press('Enter')
  await expect(changed).toBeHidden()
  await page.getByRole('button', { name: 'Show changes', exact: true }).press('Enter')
  await page.getByRole('button', { name: 'Save', exact: true }).press('Enter')
  await expect(page.getByText('Version 2')).toBeVisible()
  await expect(changed).toBeVisible()
  await expectNoBarriers(page, '.canvas-side')

  await page.getByRole('button', { name: 'Add a screen' }).press('Enter')
  await page.getByRole('menuitem', { name: 'Ask agents for a screen…' }).press('Enter')
  await page.getByRole('textbox', { name: 'What would you like to see?' }).fill('Something calmer')
  await page.getByRole('button', { name: /Agents/ }).press('Enter')
  for (const name of ['agent-a', 'agent-b']) {
    const choice = page.getByRole('option', { name: new RegExp(name) })
    if ((await choice.getAttribute('aria-selected')) !== 'true') await choice.click()
  }
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Ask for 2 versions' }).press('Enter')
  await expect(page.getByText('Waiting for agent-a')).toBeVisible()
  await expect(page.getByText('Waiting for agent-b')).toBeVisible()
})

test('what another window saved of the styles isn’t replaced unseen', async ({ page }) => {
  await open(page)
  await page.getByRole('button', { name: 'More', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Colors and fonts…' }).click()
  const [accent, card] = [page.getByRole('textbox', { name: 'accent in light mode' }), page.getByRole('textbox', { name: 'card in light mode' })]
  await accent.fill('#aa0000')
  await page.evaluate(() => { window.canvased.setLook({ colors: [{ name: 'card', light: '#00bb00', dark: '#00bb00' }], fonts: [], sizes: [], corners: [] }) })
  await expect(page.getByText('These styles were changed in another window.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Save styles' })).toBeDisabled()
  await page.getByRole('button', { name: 'Use new styles' }).click()
  await expect(card).toHaveValue('#00bb00')
  await expect(accent).toBeHidden()
  // The one that is removed last leaves the focus in the dialog.
  await page.getByRole('button', { name: 'Remove card' }).press('Enter')
  await expect.poll(() => page.evaluate(() => document.activeElement?.closest('[role=dialog]') !== null)).toBe(true)
})

test('two selected labels use the dark project color together and save as one version', async ({ page }) => {
  await open(page)
  await page.getByRole('button', { name: 'Show in dark mode: Two big buttons' }).click()
  const screen = inside(page, 0)
  const keep = screen.getByText('Keep them', { exact: true })
  const remove = screen.getByText('Remove them', { exact: true })
  const at = await keep.boundingBox()
  if (!at) throw new Error('The first button is missing')
  await page.mouse.dblclick(at.x + at.width / 2, at.y + at.height / 2)
  await page.getByRole('textbox', { name: 'Text', exact: true }).fill('<b>Yes</b>')
  const second = await remove.boundingBox()
  if (!second) throw new Error('The second button is missing')
  await page.keyboard.down('Shift')
  await page.mouse.click(second.x + second.width / 2, second.y + second.height / 2)
  await page.keyboard.up('Shift')
  const label = screen.getByText('<b>Yes</b>', { exact: true })
  await expect(label).toBeVisible()
  await expect(label.locator('b')).toHaveCount(0)
  const panel = page.getByRole('group', { name: '2 parts selected', exact: true })
  await panel.getByRole('button', { name: 'More', exact: true }).click()
  await panel.getByRole('radio', { name: 'accent' }).press('Space')
  for (const part of [label, remove]) await expect(part).toHaveCSS('color', 'rgb(143, 176, 255)')
  await expect(page.getByText('2 changes · Version not yet saved')).toBeVisible()
  // The gallery must also keep an unrelated edit made after the draft started.
  await page.evaluate(async () => {
    const { server } = window.canvased
    const first = await server.screen(1)
    const parts = first.parts.map((part) => part.name === 'clock' ? { ...part, text: '3:00' } : part)
    server.putScreen('agent-a', first.name, first.html.replace('2:47', '3:00'), parts)
  })
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByText('Version 3')).toBeVisible()
  await expect(screen.getByText('3:00')).toBeVisible()
  await expect(label).toBeVisible()
  await expect(inside(page, 1).getByText('Keep them', { exact: true })).toBeVisible()
})
