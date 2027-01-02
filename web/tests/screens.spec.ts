import { expect, test, type Page } from '@playwright/test'
import { expectNoBarriers } from './gallery.ts'
import { undo } from './keys.ts'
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
    window.canvased.server.putScreen('agent-b', 'Bad', `<p data-go="javascript:no()">Here</p><script>top.ran = true</script><img src="https://no.example/a.png" onerror="top.ran = true">
      <iframe src="https://no.example"></iframe><svg onload="top.ran = true"></svg>
      <style>p{background:url(https://no.example/b.png)} @import "https://no.example/c.css";</style><form action="https://no.example"><button autofocus onfocus="top.ran = true">Go</button></form>`,
    [{ path: '0', role: 'text', text: 'Here' }], { x: 940, y: 60, w: 390, h: 700 })
  })
  await expect(inside(page, 2).getByText('Here')).toBeVisible()
  for (const action of ['Play', 'Compare widths']) {
    await page.getByRole('button', { name: 'More about Bad' }).press('Enter')
    await page.getByRole('menuitem', { name: action, exact: true }).press('Enter')
    const preview = page.locator('.canvas-over')
    await preview.getByRole('button', { name: 'Full screen' }).press('Enter')
    const frames = preview.locator('iframe')
    await expect(frames).toHaveCount(action === 'Play' ? 1 : 3)
    for (const frame of await frames.all()) {
      await expect(frame).toHaveAttribute('sandbox', 'allow-same-origin')
      await expect(frame.contentFrame().getByText('Here')).toBeVisible()
    }
    await expect(preview.getByRole('button', { name: /go to javascript/i })).toHaveCount(0)
    await page.keyboard.press('Escape')
  }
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
  await page.getByRole('button', { name: 'Ask for 2 alternatives' }).press('Enter')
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

test('three live widths share a version and a tablet note stays on its part', async ({ page }) => {
  await open(page)
  await page.getByRole('button', { name: 'More about Two big buttons' }).click()
  await page.getByRole('menuitem', { name: 'Compare widths' }).click()
  const columns = page.locator('.canvas-column')
  for (const width of [1440, 960]) {
    await page.setViewportSize({ width, height: width === 960 ? 640 : 900 })
    await expect(columns).toHaveCount(3)
    for (const [index, pixels] of [390, 768, 1280].entries()) {
      const column = columns.nth(index)
      await expect(column.getByText(`${String(pixels)} px`, { exact: true })).toBeInViewport()
      const frame = column.locator('iframe')
      await expect(frame).toHaveAttribute('sandbox', 'allow-same-origin')
      await expect.poll(() => frame.evaluate((el) => el.clientWidth)).toBe(pixels)
    }
  }
  const row = page.locator('.canvas-widths')
  await page.locator('.canvas-over').evaluate((el) => { el.style.width = '520px' })
  await expect.poll(() => columns.evaluateAll((all) => Math.min(...all.map((el) => el.clientWidth)))).toBeGreaterThanOrEqual(200)
  await row.press('ArrowRight')
  await expect.poll(() => row.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0)
  await page.locator('.canvas-over').evaluate((el) => { el.style.width = '' })
  const tablet = columns.nth(1)
  await tablet.getByRole('button', { name: /Add a note/ }).click()
  await page.getByRole('menuitem', { name: /Keep them/ }).click()
  await page.getByRole('textbox', { name: 'What do you think?' }).fill('Keep **this** on [one line](https://example.com).')
  await page.keyboard.press('Meta+Enter')
  await expect(tablet.locator('article .markdown strong')).toHaveText('this')
  await expect(tablet.getByRole('link', { name: /one line/ })).toBeInViewport()
  await expect(columns.nth(0).getByRole('article')).toHaveCount(0)
  await page.getByRole('button', { name: 'Done', exact: true }).click()
  const [one] = await notes(page)
  expect(one?.pin.canvas.spot.on[0]).toMatchObject({ thing: 1, preview: { width: 768, version: 1 }, part: { name: 'keep' } })
  expect(await page.evaluate(() => window.canvased.server.things.size)).toBe(2)
  await expect(page.getByRole('button', { name: /^Note 1:/ })).toBeVisible()
})

test('width notes keep the measured part when it moves or disappears at canvas width', async ({ page }) => {
  await open(page)
  await page.evaluate(() => {
    window.canvased.server.putScreen('agent-a', 'Two big buttons',
      `<style>button{position:absolute;top:60px;left:12px;width:100px;height:40px}
      @media(min-width:700px){button{left:350px}}#extra{top:140px}@media(max-width:500px){#extra{display:none}}</style>
      <button data-name="move">Move</button><button id="extra" data-name="extra">Extra</button>`,
      [{ path: '0', role: 'button', name: 'move', text: 'Move' }, { path: '1', role: 'button', name: 'extra', text: 'Extra' }])
  })
  await expect(inside(page, 0).getByText('Move')).toBeVisible()
  await expect(inside(page, 0).getByText('Extra')).toBeHidden()
  await page.getByRole('button', { name: 'More about Two big buttons' }).click()
  await page.getByRole('menuitem', { name: 'Compare widths' }).click()
  const tablet = page.locator('.canvas-column').nth(1)
  for (const [label, y] of [['Move', 60], ['Extra', 140]] as const) {
    await tablet.getByRole('button', { name: /Add a note/ }).click()
    await page.getByRole('menuitem', { name: new RegExp(label) }).click()
    await page.getByRole('textbox', { name: 'What do you think?' }).fill(label)
    await page.keyboard.press('Meta+Enter')
    await expect(tablet.getByRole('article').filter({ hasText: label })).toBeVisible()
    expect((await notes(page)).at(-1)?.pin.canvas.spot.on[0]).toMatchObject({
      preview: { width: 768 }, part: { name: label.toLowerCase(), at: { x: 350, y, w: 100, h: 40 } },
    })
  }
})

test('Play follows hand and agent links, scrolls, and leaves a note on the screen that was showing', async ({ page }) => {
  await open(page)
  await page.evaluate(() => {
    const { server } = window.canvased
    const screen = server.screen.bind(server)
    const wait = new Promise<void>((resolve) => { window.addEventListener('show-calm', () => { resolve() }, { once: true }) })
    server.screen = (n, version) => n === 2 ? wait.then(() => screen(n, version)) : screen(n, version)
    server.putScreen('agent-b', 'Calm',
      '<button data-name="gone" data-go="Missing">Where?</button><button data-name="shared" data-go="Two big buttons">Wrong</button><div data-name="shared" style="height:1100px"></div><button data-name="back" data-go="Two big buttons">Again</button>',
      [{ path: '0', role: 'button', name: 'gone', text: 'Where?' }, { path: '1', role: 'button', name: 'shared', text: 'Wrong' }, { path: '3', role: 'button', name: 'back', text: 'Again' }])
  })
  const keep = await inside(page, 0).getByText('Keep them', { exact: true }).boundingBox()
  if (!keep) throw new Error('Missing button')
  await page.mouse.click(keep.x + keep.width / 2, keep.y + keep.height / 2)
  await page.getByRole('button', { name: 'More about button “Keep them”' }).click()
  await page.getByRole('menuitem', { name: 'Go to screen' }).press('ArrowRight')
  await page.getByRole('menuitem', { name: 'Calm' }).press('Enter')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(inside(page, 0).getByText('Keep them', { exact: true })).toHaveAttribute('data-go', 'Calm')
  const more = page.getByRole('button', { name: 'More about Two big buttons' })
  await more.press('Enter')
  await page.getByRole('menuitem', { name: 'Play', exact: true }).press('Enter')
  const play = page.locator('.canvas-over')
  await play.getByRole('button', { name: 'Full screen' }).click()
  await expect.poll(() => play.evaluate((el) => [el.clientWidth, el.clientHeight])).toEqual([1194, 826])
  const frame = play.locator('iframe')
  await expect(frame).toHaveAttribute('sandbox', 'allow-same-origin')
  const first = play.getByRole('button', { name: /Keep them.*go to Calm/ })
  await expect(first).toBeAttached()
  await play.locator('.canvas-scroll').press('Tab')
  await expect(first).toBeFocused()
  await page.keyboard.press('Space')
  await expect(play.getByText('Loading screen…')).toBeVisible()
  await page.evaluate(() => window.dispatchEvent(new Event('show-calm')))
  await expect(play.locator('.canvas-path').filter({ hasText: 'Two big buttons › Calm' })).toBeVisible()
  await expect(play.getByText(/can’t open “Missing”/)).toBeVisible()
  await expect(play.getByRole('button', { name: /go to Missing/ })).toHaveCount(0)
  await expect(play.getByText(/Wrong.*unique name/)).toBeVisible()
  await expect(play.getByRole('button', { name: /Wrong.*go to/ })).toHaveCount(0)
  await play.locator('.canvas-scroll').press('End')
  const again = frame.contentFrame().getByText('Again')
  await expect(again).toBeInViewport()
  // It glides there. A press before it stands still would land beside the link.
  await expect(async () => {
    const was = await again.boundingBox()
    await page.waitForTimeout(100)
    expect(await again.boundingBox()).toEqual(was)
  }).toPass()
  const at = await again.boundingBox()
  if (!at) throw new Error('Missing link')
  await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2)
  await expect(play.locator('.canvas-path').filter({ hasText: 'Calm › Two big buttons' })).toBeVisible()
  await play.getByRole('button', { name: 'Back', exact: true }).press('Enter')
  await expect(play.locator('.canvas-path').filter({ hasText: 'Two big buttons › Calm' })).toBeVisible()
  await play.getByRole('button', { name: /Add a note at/ }).click()
  await page.getByRole('menuitem', { name: /Again/ }).click()
  await page.getByRole('textbox', { name: 'What do you think?' }).fill('This should go back.')
  await page.keyboard.press('Meta+Enter')
  // The editor also contains these words while the picture is still being saved.
  await expect(play.getByRole('article').filter({ hasText: 'This should go back.' })).toBeVisible()
  const start = play.getByRole('button', { name: 'Start over' })
  await expect(start).toBeEnabled()
  await expect(play).toBeFocused()
  await start.press('Enter')
  await expect(play.locator('.canvas-path')).toHaveText('Two big buttons')
  await expect(first).toBeAttached()
  await page.keyboard.press('Escape')
  await expect(more).toBeFocused()
  expect((await notes(page))[0]?.pin.canvas.spot.on[0]).toMatchObject({ thing: 2, preview: { width: 390, version: 2 }, part: { name: 'back' } })
})

test('at 10% the selection has one menu, Play keeps the zoom and tidying the screens takes one undo', async ({ page }) => {
  await open(page)
  await page.evaluate(() => {
    window.canvased.server.putScreen('agent-a', 'Third', '<p>Third</p>', [], { x: 200, y: 900, w: 1280, h: 700 })
  })
  await expect(inside(page, 2).getByText('Third')).toBeVisible()
  await page.getByRole('button', { name: 'Select Calm' }).click()
  for (let i = 0; i < 12; i++) await page.getByRole('button', { name: 'Zoom out' }).press('Enter')
  const zoom = page.getByRole('button', { name: 'Show everything. Zoom is 10%' })
  await expect(zoom).toBeVisible()
  await expect(page.locator('.canvas-label')).toHaveCount(1)
  const selected = page.getByRole('button', { name: 'More about Calm' })
  await selected.press('Enter')
  await page.getByRole('menuitem', { name: 'Play', exact: true }).press('Enter')
  await expect(page.getByRole('region', { name: 'Playing Calm' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(selected).toBeFocused()
  await expect(zoom).toBeVisible()
  const third = () => page.evaluate(() => [...window.canvased.server.things.values()].find((one) => one.name === 'Third')?.body)
  await page.getByRole('button', { name: 'More', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Tidy up in rows' }).click()
  await expect.poll(third).toMatchObject({ x: 0, y: 910 })
  await page.locator('.canvas-drawing .excalidraw-container, .canvas-drawing .excalidraw').first().focus()
  await page.keyboard.press(undo)
  await expect.poll(third).toMatchObject({ x: 200, y: 900 })
})

test('a suggested project size previews as one hand edit and Check follows Undo', async ({ page }) => {
  await open(page)
  await page.getByRole('button', { name: 'More about Two big buttons' }).click()
  await page.getByRole('menuitem', { name: 'Check', exact: true }).click()
  const panel = page.getByRole('complementary', { name: 'Check' })
  const clock = inside(page, 0).getByText('2:47', { exact: true })
  const line = panel.locator('[data-key]').filter({ hasText: '2:47' }).filter({ hasText: '28px' }).last()
  await expect(clock).toHaveCSS('font-size', '58px')
  await line.getByRole('button', { name: 'Use suggested style' }).click()
  await expect(clock).toHaveCSS('font-size', '28px')
  await expect(panel.getByText('These results include unsaved changes.')).toBeVisible()
  await expect(line).toBeHidden()
  await page.getByRole('button', { name: 'Undo screen edit' }).click()
  await expect(clock).toHaveCSS('font-size', '58px')
  await expect(line).toBeVisible()

  await open(page, { backup: '1' })
  await page.getByRole('button', { name: 'More about Two big buttons' }).click()
  await page.getByRole('menuitem', { name: 'Check', exact: true }).click()
  for (const words of ['Use suggested style', 'Ask for a fix…', 'Not a problem']) {
    const action = line.getByRole('button', { name: words })
    await expect(action).toHaveAccessibleName(new RegExp(words + '.*2:47'))
    await expect(action).toHaveAccessibleDescription('This is a backup. Nothing can be changed in it.')
    await action.press('Enter')
  }
  await expect(clock).toHaveCSS('font-size', '58px')
  await expect(line).toBeVisible()
  await expect(page.getByRole('dialog', { name: 'Ask for a fix' })).toHaveCount(0)
})

test('the canvas picker previews and sends a project look opinion for every selected agent', async ({ page }) => {
  await open(page)
  const before = (await notes(page)).length
  await page.getByRole('button', { name: 'More about Two big buttons' }).click()
  await page.getByRole('menuitem', { name: 'Ask for opinions…' }).click()
  const dialog = page.getByRole('dialog', { name: /Ask for opinions on/ })
  for (const name of ['First-time user', 'Keyboard and VoiceOver', 'Small window', 'Wording']) {
    await dialog.getByRole('checkbox', { name }).press('Space')
    await expect(dialog.getByRole('checkbox', { name })).not.toBeChecked()
  }
  await dialog.getByRole('button', { name: /Agents/ }).click()
  for (const name of ['agent-a', 'agent-b']) {
    const choice = page.getByRole('option', { name: new RegExp(name) })
    if ((await choice.getAttribute('aria-selected')) !== 'true') await choice.click()
  }
  await page.keyboard.press('Escape')
  await expect(dialog.getByText('agent-a · Project look')).toBeVisible()
  await expect(dialog.getByText('agent-b · Project look')).toBeVisible()
  await dialog.getByRole('button', { name: 'Ask for opinions' }).click()
  await expect(dialog).toBeHidden()
  const added = (await notes(page)).slice(before)
  expect(added.map((note) => note.for_who).sort()).toEqual(['agent-a', 'agent-b'])
  expect(added.every(({ body }) => body.includes('notes only') && body.includes('project’s look'))).toBe(true)
})
