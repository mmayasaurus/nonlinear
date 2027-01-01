import type { Area } from '../src/wire/Area.ts'
import type { CanvasShown } from '../src/wire/CanvasShown.ts'
import { expect, test } from './nonlinear.ts'
import { file } from './real-parts.ts'

// An agent sees what it drew. Any open window makes the picture and measures, whatever it shows, and what an
// agent wrote stays in its frame.

const html = `<style>
  body { margin: 0; font: 16px/1.5 sans-serif; background: #ffffff; color: #111111 }
  .faint { color: #999999 } .half { opacity: .4 } .glow { background: linear-gradient(#000, #fff) }
  .box { width: 120px; overflow: hidden; white-space: nowrap } .list { height: 60px; overflow: auto }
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

test('an agent gets a picture of its screen and what is wrong with it, also of what is selected', async ({ nonlinear, openWindow }) => {
  const id = await file(nonlinear.call, 'Answer from the lock screen')
  const agent = await nonlinear.asAgent('agent-a')
  const canvas = await agent.call({ canvas_new: { of: { issue: id }, title: 'First sketch' } })
  const made = await agent.call({ canvas_screen: { canvas, name: 'Sign in', html, part: null, size: [390, 500], seen: null, say: '', note: null } })
  await agent.call({ canvas_draw: { canvas, seen: made.change, say: '', note: null, steps: [{ add: { type: 'rectangle', id: 'a', x: 500, y: 0, width: 200, height: 100, backgroundColor: '#ff0000', fillStyle: 'solid' } }] } })
  const shot = (of: 'all' | 'selected' | { thing: string } | { area: Area }) => agent.call({ canvas_shot: { canvas, of, seen: null, large: false } })
  await expect(shot('all')).rejects.toThrow('Nonlinear\'s window is closed. No picture.')

  // The page of the issue shows no canvas of its own, and answers all the same.
  const page = await openWindow({ path: `/issue/${id}`, mayComplain: true, causes: [/ResizeObserver loop completed with undelivered notifications/, /Blocked script execution in '.*\/frame'/] })
  const colorAt = ({ picture: { kind, data } }: CanvasShown, x: number, y: number) => page.evaluate(async ([from, px, py]) => {
    const image = new Image()
    image.src = from
    await image.decode()
    const on = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height }).getContext('2d')
    on?.drawImage(image, 0, 0)
    return [...(on?.getImageData(px * image.width, py * image.height, 1, 1).data ?? [])].slice(0, 3)
  }, [`data:${kind};base64,${data}`, x, y] as const)

  const screen = await shot({ thing: 'Sign in' })
  expect([screen.picture.width, screen.picture.height]).toEqual([780, 1000])
  // WebKit could stop drawing HTML into pictures. This is the blue of "Cut by the edge".
  expect(await colorAt(screen, 0.02, 0.97)).toEqual([44, 74, 134])
  const whole = await shot('all')
  expect(whole.picture.width).toBeGreaterThan(whole.picture.height)
  // Of an area only that, in its place: the red box is in the middle of it.
  const area = await shot({ area: { x: 400, y: -50, w: 400, h: 200 } })
  expect([area.picture.width, area.picture.height]).toEqual([800, 400])
  expect([await colorAt(area, 0.5, 0.5), await colorAt(area, 0.1, 0.5)]).toEqual([[255, 0, 0], [255, 255, 255]])
  await expect(shot({ area: { x: 5000, y: 0, w: 10, h: 10 } })).rejects.toThrow('Nothing is drawn in that area.')

  const { measured } = await agent.call({ canvas_check: { canvas, thing: 'Sign in', seen: null, after: 0 } })
  const found = measured.findings.map(({ part, what }) => `${part?.name ?? 'screen'} ${Object.keys(what)[0] ?? ''}`)
  expect(found).toEqual(['screen cut_off', 'faint contrast', 'half contrast', 'long cut_off', 'tiny small', 'low cut_off'])
  expect([measured.total, measured.unknown, measured.width, measured.version]).toEqual([6, 1, 390, 1])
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
  await page.getByRole('link', { name: id }).first().click()
  await expect.poll(pointing).toBeUndefined()
})
