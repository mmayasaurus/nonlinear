import type { Page } from '@playwright/test'
import type { Area } from '../src/wire/Area.ts'
import type { CanvasShown } from '../src/wire/CanvasShown.ts'
import { expect, test } from './nonlinear.ts'
import { file } from './real-parts.ts'

// An agent sees what it drew. Any open window makes the picture and measures, whatever it shows, and what an
// agent wrote stays in its frame.

const html = `<style>
  body { margin: 0; font: 16px/1.5 sans-serif; background: #ffffff; color: #111111 }
  .faint { color: #999999 } .half { opacity: .4 } .glow { background: linear-gradient(#000, #fff) }
  .box { width: 120px; overflow: hidden; white-space: nowrap } .list { height: 70px; overflow: auto }
  button { display: block; width: 200px; height: 48px; border: 0; background: #2c4a86; color: #ffffff }
  .tiny { width: 20px; height: 20px } .low { position: absolute; top: 470px; left: 0 }
</style>
<h1 data-name="title">Welcome</h1>
<p data-name="faint" class="faint">Too light</p>
<p data-name="half" class="half">Too light as well</p>
<p data-name="glow" class="glow">Nobody knows</p>
<div class="box"><span data-name="long">A line that is much longer than its box</span></div>
<div class="list"><p>One</p><p>Two</p><p>Three</p><p>Four</p></div>
<button data-name="go">Go on</button>
<button data-name="tiny" class="tiny">x</button>
<p>Read the <a href="#terms" data-name="terms">terms</a> first.</p>
<button data-name="low" class="low">Cut by the edge</button>`

const causes = [/ResizeObserver loop completed with undelivered notifications/, /Blocked script execution in '.*\/frame'/]
/** Red, green and blue at a spot of a picture, from 0 to 1 each way. */
const colorAt = (page: Page, { picture: { kind, data } }: CanvasShown, x: number, y: number) => page.evaluate(async ([from, px, py]) => {
  const image = new Image()
  image.src = from
  await image.decode()
  const on = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height }).getContext('2d')
  on?.drawImage(image, 0, 0)
  return [...(on?.getImageData(px * image.width, py * image.height, 1, 1).data ?? [])].slice(0, 3)
}, [`data:${kind};base64,${data}`, x, y] as const)

test('an agent gets a picture of its screen and what is wrong with it, also of what is selected', async ({ nonlinear, openWindow }) => {
  const id = await file(nonlinear.call, 'Answer from the lock screen')
  const agent = await nonlinear.asAgent('agent-a')
  const canvas = await agent.call({ canvas_new: { of: { issue: id }, title: 'First sketch' } })
  const made = await agent.call({ canvas_screen: { canvas, name: 'Sign in', html, part: null, size: [390, 500], seen: null, say: '', note: null } })
  await agent.call({ canvas_draw: { canvas, seen: made.change, say: '', note: null, steps: [{ add: { type: 'rectangle', id: 'a', x: 500, y: 0, width: 200, height: 100, backgroundColor: '#ff0000', fillStyle: 'solid' } }] } })
  const shot = (of: 'all' | 'selected' | { thing: string } | { area: Area }) => agent.call({ canvas_shot: { canvas, of, seen: null, large: false } })
  await expect(shot('all')).rejects.toThrow('No picture. Ask the owner to open a Nonlinear window, then try again.')

  // The page of the issue shows no canvas of its own, and answers all the same.
  const page = await openWindow({ path: `/issue/${id}`, mayComplain: true, causes })

  const screen = await shot({ thing: 'Sign in' })
  expect([screen.picture.width, screen.picture.height]).toEqual([780, 1000])
  // WebKit could stop drawing HTML into pictures. This is the blue of "Cut by the edge".
  expect(await colorAt(page, screen, 0.02, 0.97)).toEqual([44, 74, 134])
  const tablet = await agent.call({ canvas_shot: { canvas, of: { thing: 'Sign in' }, width: 768, seen: null, large: false } })
  expect(tablet.picture.width / tablet.picture.height).toBeCloseTo(768 / 500, 2)
  const whole = await shot('all')
  expect(whole.picture.width).toBeGreaterThan(whole.picture.height)
  // Of an area only that, in its place: the red box is in the middle of it.
  const area = await shot({ area: { x: 400, y: -50, w: 400, h: 200 } })
  expect([area.picture.width, area.picture.height]).toEqual([800, 400])
  expect([await colorAt(page, area, 0.5, 0.5), await colorAt(page, area, 0.1, 0.5)]).toEqual([[255, 0, 0], [255, 255, 255]])
  // Of a part of a screen too, as sharp as the screen: inside of "Cut by the edge".
  const part = await shot({ area: { x: 5, y: 476, w: 20, h: 20 } })
  expect([part.picture.width, part.picture.height]).toEqual([40, 40])
  expect(await colorAt(page, part, 0.5, 0.5)).toEqual([44, 74, 134])
  await expect(shot({ area: { x: 5000, y: 0, w: 10, h: 10 } })).rejects.toThrow('That area is empty. Check the coordinates or choose another area.')

  const { measured } = await agent.call({ canvas_check: { canvas, thing: 'Sign in', seen: null, after: 0 } })
  const found = measured.findings.map(({ part, what }) => `${part?.name ?? 'screen'} ${Object.keys(what)[0] ?? ''}`)
  expect(found).toEqual(['screen overflow', 'faint contrast', 'half contrast', 'long cut_off', 'tiny small', 'terms link', 'low cut_off'])
  // The one on a gradient, and the two that somebody has to scroll to.
  expect([measured.total, measured.unknown, measured.width, measured.version]).toEqual([7, 3, 390, 1])
  const faint = measured.findings[1]?.what
  expect(faint && 'contrast' in faint ? faint.contrast.is : 0).toBeCloseTo(2.85, 1)
  // Measuring leaves nothing behind in the window.
  await expect(page.locator('body > iframe')).toHaveCount(0)

  // What the owner selects, and only as long as it is selected.
  await page.goto(`${new URL(page.url()).origin}/canvas/${String(canvas)}`)
  const button = page.locator('.canvas-page iframe').contentFrame().getByRole('button', { name: 'Go on' })
  await expect(button).toBeVisible()
  const at = await button.boundingBox()
  if (!at) throw new Error('The button has no place on the page')
  await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2)
  const pointing = async () => (await agent.call({ canvas: { id: canvas, at: null } })).pointing?.map(({ thing, part }) => [thing, part?.name])
  await expect.poll(pointing).toEqual([[1, 'go']])
  expect((await shot('selected')).thing).toBe(1)
  await page.keyboard.press('Escape')
  await expect.poll(pointing).not.toEqual([[1, 'go']])

  // A part menu acts on the group. Taking it out of a message leaves it selected.
  const tiny = await page.locator('.canvas-page iframe').contentFrame().getByRole('button', { name: 'x', exact: true }).boundingBox()
  if (!tiny) throw new Error('The small button is missing')
  await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2)
  await page.keyboard.down('Meta')
  await page.mouse.click(tiny.x + tiny.width / 2, tiny.y + tiny.height / 2)
  await page.keyboard.up('Meta')
  await expect(page.locator('.canvas-ring[data-chosen]')).toContainText('Go on')
  await page.keyboard.down('Shift')
  await page.mouse.click(tiny.x + tiny.width / 2, tiny.y + tiny.height / 2)
  await page.keyboard.up('Shift')
  await expect.poll(pointing).toEqual([[1, 'go'], [1, 'tiny']])
  await page.mouse.click(tiny.x + tiny.width / 2, tiny.y + tiny.height / 2, { button: 'right' })
  const edit = page.getByRole('menuitem', { name: 'Edit by hand…' })
  await expect(edit).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(edit).toBeHidden()
  await expect(page.getByRole('group', { name: '2 parts selected', exact: true })).toBeVisible()
  const talk = page.getByRole('radio', { name: 'Talk' })
  if (!await talk.isVisible()) await page.getByRole('button', { name: 'Show the side panel' }).click()
  await talk.click()
  const remove = page.getByRole('button', { name: 'Remove selection from message' })
  await remove.click()
  await expect(remove).toBeHidden()
  await expect.poll(pointing).toEqual([[1, 'tiny'], [1, 'go']])
  expect((await shot('selected')).thing).toBe(1)
  await page.getByRole('link', { name: id }).first().click()
  await expect.poll(pointing).toBeUndefined()
})

test('a dark screen without a background of its own is measured and drawn on a dark one', async ({ nonlinear, openWindow }) => {
  const id = await file(nonlinear.call, 'Answer at night')
  const agent = await nonlinear.asAgent('agent-a')
  const canvas = await agent.call({ canvas_new: { of: { issue: id }, title: 'First sketch' } })
  const words = '<style>.dim { color: #222222 }</style><p data-name="plain">Good evening</p><p data-name="dim" class="dim">Hard to read</p>'
  await agent.call({ canvas_screen: { canvas, name: 'Night', html: words, part: null, size: [600, 400], seen: null, say: '', note: null } })
  const page = await openWindow({ path: `/canvas/${String(canvas)}`, mayComplain: true, causes })
  const check = async () => {
    const { measured } = await agent.call({ canvas_check: { canvas, thing: 'Night', seen: null, after: 0 } })
    return [measured.dark, measured.unknown, ...measured.findings.map(({ part, what }) => `${part?.name ?? 'screen'} ${Object.keys(what)[0] ?? ''}`)]
  }
  expect(await check()).toEqual([false, 0])
  await page.getByRole('button', { name: 'Show in dark mode: Night' }).click()
  await expect.poll(check).toEqual([true, 0, 'dim contrast'])
  const shown = await agent.call({ canvas_shot: { canvas, of: { thing: 'Night' }, seen: null, large: false } })
  // Each browser has a dark of its own.
  expect(Math.max(...await colorAt(page, shown, 0.5, 0.9))).toBeLessThan(64)

  // Words that stand in the page itself, and in no other element.
  await agent.call({ canvas_screen: { canvas, name: 'Bare', html: '<style>body { background: #ffffff; color: #ffffff }</style>Nobody reads this', part: null, size: [600, 400], seen: null, say: '', note: null } })
  const { measured } = await agent.call({ canvas_check: { canvas, thing: 'Bare', seen: null, after: 0 } })
  expect(measured.findings).toEqual([{ part: null, what: { contrast: { is: 1, needs: 4.5 } } }])
})

test('Check and the agent find the same parts, including those past the first page', async ({ nonlinear, openWindow }) => {
  const id = await file(nonlinear.call, 'Check the layout')
  const agent = await nonlinear.asAgent('agent-a')
  const canvas = await agent.call({ canvas_new: { of: { issue: id }, title: 'Layout' } })
  const labels = Array.from({ length: 26 }, (_, i) => `<div data-name="label-${String(i)}">Line ${String(i)}</div>`).join('')
  const pageText = `<style>body { color: #aaa; background: white; line-height: 20px }
    button { position: absolute; top: 600px; width: 100px; height: 48px; color: black; background: white }</style>
    ${labels}<svg data-name="map" width="30" height="30"></svg>
    <button data-name="first" style="left:10px">First</button>
    <button data-name="next" style="left:80px" data-go="Missing">Next</button>`
  await agent.call({ canvas_screen: { canvas, name: 'Form', html: pageText, part: null, size: [390, 844], seen: null, say: '', note: null } })
  const page = await openWindow({ path: `/canvas/${String(canvas)}`, mayComplain: true, causes })
  const count = page.getByRole('button', { name: '29 findings' })
  await expect(count).toBeVisible()
  const { measured } = await agent.call({ canvas_check: { canvas, thing: 'Form', seen: null, after: 20 } })
  expect(measured.total).toBe(29)
  expect(measured.findings).toHaveLength(9)
  await count.click()
  const panel = page.getByRole('complementary', { name: 'Check' })
  await expect(panel.getByText('This link leads nowhere.')).toBeVisible()
  await panel.getByRole('button', { name: 'Show 15 more' }).click()
  await panel.getByRole('button', { name: 'Show 4 more' }).click()
  await expect(panel.getByText('This picture has no description.')).toBeVisible()
  // The line itself, not its two buttons, which name the finding as well.
  await panel.getByRole('button', { name: /^(?!Ask for|Not a).*Two parts overlap/ }).press('Enter')
  await expect(page.locator('.canvas-ring[data-chosen]')).toContainText('Next')

  // The decision belongs to that button, even after a reload and a change somewhere else.
  await panel.locator('[data-key]').filter({ hasText: 'This link leads nowhere.' }).getByRole('button', { name: 'Not a problem' }).click()
  await expect(panel.getByText('28 findings')).toBeVisible()
  const countForAgent = async () => (await agent.call({ canvas_check: { canvas, thing: 'Form', seen: null, after: 0 } })).measured.total
  await expect.poll(countForAgent).toBe(28)
  await page.reload()
  await expect(page.getByRole('button', { name: '28 findings' })).toBeVisible()
  const revise = async (html: string) => {
    const seen = (await agent.call({ canvas: { id: canvas, at: null } })).canvas.change
    await agent.call({ canvas_screen: { canvas, name: 'Form', html, part: null, size: null, seen, say: '', note: null } })
  }
  const revised = pageText.replace('Line 0', 'Line one')
  await revise(revised)
  await expect(page.getByText('Version 2', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: '28 findings' })).toBeVisible()
  await revise(revised.replace('>Next<', '>Go on<'))
  await expect(count).toBeVisible()
})

test('a problem only on the phone opens that width and follows the part through a fix', async ({ nonlinear, openWindow }) => {
  const id = await file(nonlinear.call, 'Compare the widths')
  const agent = await nonlinear.asAgent('agent-a')
  const canvas = await agent.call({ canvas_new: { of: { issue: id }, title: 'Settings' } })
  const text = '<div data-name="days">Monday to Friday</div>'
  const css = '<style>@media(max-width: 400px) { div { width: 48px; overflow: hidden; white-space: nowrap } }</style>'
  await agent.call({ canvas_screen: { canvas, name: 'Days', html: css + text, part: null, size: [768, 844], seen: null, say: '', note: null } })
  const page = await openWindow({ path: `/canvas/${String(canvas)}`, mayComplain: true, causes })
  await page.getByRole('button', { name: '1 finding' }).click()
  const panel = page.getByRole('complementary', { name: 'Check' })
  const line = panel.getByRole('button', { name: /cut off.*Phone/ })
  await expect(line).not.toContainText('Tablet')
  await line.press('Enter')
  await expect(page.getByRole('region', { name: 'Preview at Phone · 390 px' }).locator('.canvas-ring')).toBeVisible()
  await page.getByRole('region', { name: /^Compare/ }).getByRole('button', { name: 'Done', exact: true }).click()
  await panel.getByRole('button', { name: 'Not a problem' }).click()
  await expect(panel.getByText('0 findings')).toBeVisible()
  await page.getByRole('button', { name: 'Undo', exact: true }).last().click()
  await expect(line).toBeVisible()
  await panel.getByRole('button', { name: 'Ask for a fix…' }).click()
  await page.getByRole('button', { name: 'Send note' }).click()
  const notes = () => agent.call({ notes: { canvas } })
  await expect.poll(notes).toMatchObject([{ for_who: 'agent-a', pin: { canvas: { spot: { on: [{ part: { name: 'days' }, preview: { width: 390, version: 1 } }] } } } }])
  await page.getByRole('button', { name: 'Turn into issues…' }).click()
  const handoff = page.getByRole('dialog', { name: 'Turn into issues' })
  await expect(handoff.getByText('1 finding.')).toBeVisible()
  await expect(handoff.getByRole('button', { name: 'Create 1 issue' })).toBeEnabled()
  await handoff.getByRole('button', { name: 'Cancel' }).click()
  const seen = (await agent.call({ canvas: { id: canvas, at: null } })).canvas.change
  await agent.call({ canvas_screen: { canvas, name: 'Days', html: text, part: null, size: null, seen, say: '', note: null } })
  await expect(panel.getByText('0 findings')).toBeVisible()
  await panel.getByRole('button', { name: 'Show notes' }).click()
  await expect(page.getByText('Done. Review changes').first()).toBeVisible()
})

test('a title typed for one picked design isn’t given to the next one', async ({ nonlinear, openWindow }) => {
  const id = await file(nonlinear.call, 'Choose a sign-in')
  const agent = await nonlinear.asAgent('agent-a')
  const canvas = await agent.call({ canvas_new: { of: { issue: id }, title: 'Two ways' } })
  const box = (name: string, x: number) => ({ add: { type: 'rectangle', id: name, x, y: 100, width: 160, height: 80, label: name } })
  const { canvas: { change: seen } } = await agent.call({ canvas: { id: canvas, at: null } })
  await agent.call({ canvas_draw: { canvas, seen, say: 'Two ways', note: null, steps: [box('First way', 100), box('Second way', 400)] } })
  const { things } = await agent.call({ canvas: { id: canvas, at: null } })
  const picks = things.slice(0, 2).map(({ n }, i) => ({ thing: n, name: `Way ${String(i + 1)}`, why: '' }))
  const pick = (from: number | null, to: number) => nonlinear.call({ edit: [{ what: { canvas }, changes: [{ field: 'picked', from: from === null ? null : picks[from] ?? null, to: picks[to] ?? null }] }] })
  await pick(null, 0)
  const page = await openWindow({ path: `/canvas/${String(canvas)}`, mayComplain: true, causes })
  const dialog = page.getByRole('dialog', { name: 'Turn into issues' })
  const title = dialog.getByRole('textbox', { name: 'Title' })
  const turn = page.getByRole('button', { name: 'Turn into issues…' })
  await turn.click()
  await expect(title).toHaveValue('Build “Way 1”')
  await title.fill('Build the first way')
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await pick(0, 1)
  await expect(async () => {
    await turn.click()
    try {
      await expect(dialog.getByText('From the design you picked')).toBeVisible()
      await expect(title).toHaveValue('Build “Way 2”', { timeout: 1_000 })
    } finally {
      await dialog.getByRole('button', { name: 'Cancel' }).click()
    }
  }).toPass()
})

test('importing project styles asks before replacing a value and one undo restores the whole look', async ({ nonlinear, openWindow }) => {
  const project = await nonlinear.call({ owner: { add_project: { team: 'TST', name: 'Cards', goal: '', color: null, state: null, priority: 0, lead: null, starts_on: null, due_on: null } } })
  const agent = await nonlinear.asAgent('agent-a')
  const canvas = await agent.call({ canvas_new: { of: { project }, title: 'Layout' } })
  await agent.call({ canvas_screen: { canvas, name: 'Label', html: '<p style="color:var(--accent)">Sample label</p>', part: null, size: null, seen: null, say: '', note: null } })
  const before = { colors: [{ name: 'accent', light: '#123', dark: '' }], fonts: [], sizes: [], corners: [] }
  await nonlinear.call({ edit: [{ what: { project }, changes: [{ field: 'look', from: null, to: before }] }] })
  const page = await openWindow({ path: `/canvas/${String(canvas)}`, mayComplain: true, causes })
  await page.setViewportSize({ width: 960, height: 640 })
  await page.getByRole('button', { name: 'More', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Colors and fonts…' }).click()
  const dialog = page.getByRole('dialog', { name: 'Project look' })
  const chooser = page.waitForEvent('filechooser')
  await dialog.getByRole('button', { name: 'Import CSS…' }).click()
  const name = 'wide'.repeat(10)
  await (await chooser).setFiles([
    { name: 'day.css', mimeType: 'text/css', buffer: Buffer.from('@import "other.css"; :root { --accent: #abc; --space-row: 8px; --photo: url(other.png) }') },
    { name: 'night.css', mimeType: 'text/css', buffer: Buffer.from('.dark { --accent: #ffe }') },
    { name: name + '.css', mimeType: 'text/css', buffer: Buffer.from(`:root { --font-${name}: "${name.repeat(3)}" }`) },
  ])
  const use = dialog.getByRole('button', { name: 'Use these styles' })
  await expect(use).toBeDisabled()
  await dialog.getByText('Skipped or changed (2)').click()
  await expect(dialog.getByText(/other\.css/)).toBeVisible()
  await expect(dialog.getByText(/other\.png/)).toBeVisible()
  await dialog.locator('.canvas-look-options > div').filter({ hasText: '#abc' }).getByRole('button', { name: 'Use this value' }).click()
  await use.click()
  const details = dialog.getByRole('button', { name: `Details for ${name}` })
  await expect(details.locator('svg')).toBeInViewport({ ratio: 1 })
  await expect(dialog.getByRole('button', { name: `Remove ${name}` })).toBeInViewport({ ratio: 1 })
  const saved = () => agent.call({ canvas_look: canvas })
  expect(await saved()).toEqual(before)
  await dialog.getByRole('button', { name: 'Save styles' }).click()
  await expect.poll(saved).toMatchObject({
    colors: [{ name: 'accent', light: '#abc', dark: '#ffe', source: ['day.css', '--accent'], dark_source: ['night.css', '--accent'] }],
    spacing: [{ name: 'row', value: '8px' }],
  })
  const label = page.locator('.canvas-page iframe').first().contentFrame().getByText('Sample label')
  await expect(label).toHaveCSS('color', 'rgb(170, 187, 204)')
  // The canvas has an Undo of its own, for what is drawn by hand.
  await page.getByRole('region', { name: 'Messages' }).getByRole('button', { name: 'Undo', exact: true }).click()
  await expect.poll(saved).toEqual(before)
  await expect(label).toHaveCSS('color', 'rgb(17, 34, 51)')
})

test('a dropped HTML file cannot run code, load files or replace a screen of the same name', async ({ nonlinear, openWindow }) => {
  const issue = await file(nonlinear.call, 'Check the card')
  const agent = await nonlinear.asAgent('agent-a')
  const canvas = await agent.call({ canvas_new: { of: { issue }, title: 'Layout' } })
  await agent.call({ canvas_screen: { canvas, name: 'Card', html: '<p>Original</p>', part: null, size: null, seen: null, say: '', note: null } })
  const page = await openWindow({ path: `/canvas/${String(canvas)}`, mayComplain: true, causes })
  const asked: string[] = []
  page.on('request', (request) => { if (request.url().includes('elsewhere')) asked.push(request.url()) })
  const ground = page.locator('.canvas-ground .excalidraw').first()
  await ground.evaluate((node) => {
    const data = new DataTransfer()
    data.items.add(new File(['<script src="elsewhere.js"></script><img src="elsewhere.png"><p>Imported</p>'], 'Card.html', { type: 'text/html' }))
    node.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data }))
  })
  const dialog = page.getByRole('dialog', { name: 'HTML import results' })
  await dialog.getByText('Skipped or changed (2)').click()
  await expect(dialog.getByText(/elsewhere\.js/)).toBeVisible()
  await expect(dialog.getByText(/elsewhere\.png/)).toBeVisible()
  await dialog.getByRole('button', { name: 'Done' }).click()
  const screen = (thing: string) => agent.call({ canvas_html: { canvas, thing, version: null, part: null } })
  expect((await screen('Card')).html).toContain('Original')
  const added = await screen('Card 2')
  expect(added.outside).toBe(true)
  expect(added.html).toContain('Imported')
  expect(added.html).not.toContain('elsewhere')
  expect(asked).toEqual([])
})
