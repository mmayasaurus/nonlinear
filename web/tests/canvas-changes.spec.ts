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

  await expect(beside(page).getByRole('button', { name: /^Pick this design/ })).toHaveCount(0)
  await beside(page).getByRole('button', { name: 'Keep version 1' }).click()
  await expect(beside(page)).toBeHidden()
  expect((await picked(page))?.kept?.version).toBe(1)
  const changed = page.getByRole('button', { name: 'Changed since you picked it. Compare Two big buttons with your choice' })
  await expect(changed).toBeHidden()
  // With that choice made, the comparison has room for names again.
  await page.getByRole('button', { name: 'More about Two big buttons' }).click()
  await page.getByRole('menuitem', { name: 'Compare versions…' }).click()
  await expect(beside(page).getByRole('button', { name: /^Name version [12]…$/ })).toHaveCount(2)
  await expect(beside(page).getByRole('button', { name: 'Keep version 1' })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(beside(page)).toBeHidden()
  await nextVersion(page)
  await changed.click()
  await beside(page).getByRole('button', { name: 'Pick version 3…', exact: true }).click()
  await page.getByRole('dialog', { name: 'Pick Two big buttons, version 3' }).getByRole('button', { name: 'Pick design' }).click()
  await expect(beside(page).getByText('Changed since you picked it')).toBeHidden()
  expect((await picked(page))?.kept?.version).toBe(3)

  // An older version gets a name, comes back as the newest, and leaves the pick where it is.
  await beside(page).getByRole('button', { name: 'Name version 3…' }).click()
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('One button')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(beside(page).getByRole('button', { name: /^Version 3 · One button/ })).toBeVisible()
  await beside(page).getByRole('button', { name: 'Name version 1…' }).click()
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Two buttons')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await beside(page).getByRole('button', { name: 'Star version 1' }).click()
  await expect(beside(page).getByRole('button', { name: /^Version 1 · Two buttons/ })).toBeVisible()
  await beside(page).getByRole('button', { name: 'Restore version 1…' }).click()
  await page.getByRole('dialog', { name: /^Restore version 1/ }).getByRole('button', { name: 'Restore', exact: true }).click()
  await expect(beside(page).getByText('No visible differences found.')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByText('Version 4, version 3 picked')).toBeVisible()
  expect((await picked(page))?.kept?.version).toBe(3)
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

// What is drawn is looked at in a real page: only a browser knows what a style or a reference comes to.
test('what somebody can see is a difference, and what nobody sees is none', async ({ page }) => {
  const svg = (name: string, inside: string, more = 'viewBox="0 0 24 24"') => `<svg data-name="${name}" width="40" height="40" ${more}>${inside}</svg>`
  const line = '<path d="M2 2h20v20" fill="none" stroke="#333" stroke-width="2"/>'
  const shade = '<path class="shade" d="M2 2h20v20z"/>'
  const fade = (id: string, color: string) => `<defs><linearGradient id="${id}"><stop offset="0" stop-color="${color}"/><stop offset="1" stop-color="#fff"/></linearGradient></defs><rect width="24" height="24" fill="url(#${id})"/>`
  /** Its role, how it was, how it is, and what has to be said of it. */
  const cases: readonly [role: string, was: string, is: string, says: string | null][] = [
    ['picture', svg('ratio', line, 'viewBox="0 0 24 12"'), svg('ratio', line, 'viewBox="0 0 24 12" preserveAspectRatio="none"'), 'Picture ratio may have changed.'],
    ['picture', svg('sprite', '<use href="#leaf"/>'), svg('sprite', '<use href="#leaf"/>'), 'Picture sprite may have changed.'],
    ['picture', svg('shade', shade), svg('shade', shade), 'Picture shade may have changed.'],
    ['picture', svg('used', fade('a', '#c00')), svg('used', fade('a', '#00c')), 'Picture used may have changed.'],
    ['picture', svg('renamed', fade('b', '#c00')), svg('renamed', fade('c', '#c00')), null],
    ['picture', svg('unused', `<defs><path id="d" d="M0 0h9"/></defs>${line}`), svg('unused', `<defs><path id="d" d="M0 0v9"/></defs>${line}`), null],
    ['picture', svg('bare', `<path d="M0 0h24v24H0z" fill="none"/>${line}`), svg('bare', line), null],
    ['button', '<button data-name="edge" style="border: 2px solid #c00"></button>', '<button data-name="edge" style="border: 2px solid #c00; border-bottom-color: #00c"></button>', 'Button edge: a new border.'],
    ['button', '<button data-name="bare-edge" style="border: 0 solid #c00"></button>', '<button data-name="bare-edge" style="border: 0 solid #00c"></button>', null],
    ['section', '<section data-name="card"><div style="height: 20px; background: #c00"></div></section>', '<section data-name="card"><div style="height: 20px; background: #00c"></div></section>', 'Area card may have changed.'],
    ['section', '<section data-name="wrapped"><p></p></section>', '<section data-name="wrapped"><div><p></p></div></section>', null],
    ['section', '<section data-name="dot" class="dot"></section>', '<section data-name="dot" class="dot"></section>', 'Area dot may have changed.'],
  ]
  const pageOf = (which: 1 | 2, css: string, leaf: string) => `<!DOCTYPE html><html><head><style>
    section { height: 24px; } button { display: block; width: 80px; height: 30px; background: #fff; } ${css}
    main { height: 1500px; } @media (min-height: 1000px) { main { background: #0c0; } }
  </style></head><body>${cases.map((one) => one[which]).join('')}<main></main><svg style="display: none"><path id="leaf" d="${leaf}"/></svg></body></html>`
  const parts = [...cases.map(([role, was], i) => ({ path: String(i), role, name: /data-name="([^"]*)"/.exec(was)?.[1] ?? '' })), { path: String(cases.length), role: 'main', name: 'long' }]
  await open(page, { has: 'screens' })
  for (const html of [
    pageOf(1, '.shade { fill-opacity: 1; } .dot::before { content: ""; display: block; width: 9px; height: 9px; background: #c00; }', 'M2 2h20v20z'),
    pageOf(2, '.shade { fill-opacity: .4; } .dot::before { content: ""; display: block; width: 9px; height: 9px; background: #00c; }', 'M2 2h9v9z'),
  ]) await page.evaluate(([one, all]) => { window.canvased.server.putScreen('agent-a', 'Two big buttons', one, all) }, [html, parts] as const)
  await page.getByRole('button', { name: 'More about Two big buttons' }).click()
  await page.getByRole('menuitem', { name: 'Compare versions…' }).click()
  const wanted = cases.flatMap(([, , , says]) => says ?? [])
  await expect(beside(page).getByText(`${String(wanted.length)} differences`).first()).toBeAttached()
  const rows = beside(page).locator('.canvas-differences [data-key]').filter({ has: page.locator('.canvas-difference') })
  expect((await rows.allInnerTexts()).map((one) => one.replace(/^\d+\s*/, ''))).toEqual(wanted)
  // In a higher window this page looks otherwise, although nothing in it moves. So it keeps its own height.
  await expect(beside(page).locator('.canvas-compare-scroll')).toHaveCount(2)
  // Each sign stands at the upper right of its part, also where the page scrolls below it.
  const offs = await beside(page).locator('.canvas-compare-paper').evaluateAll((papers, name) => papers.map((paper) => {
    const frame = paper.querySelector('iframe')
    const box = frame?.getBoundingClientRect()
    const first = frame?.contentDocument?.querySelector(`[data-name="${name}"]`)?.getBoundingClientRect()
    const sign = paper.querySelector('.canvas-difference')?.getBoundingClientRect()
    if (!frame || !box || !first || !sign) return null
    const scale = box.width / frame.clientWidth
    return [sign.x + sign.width / 2 - box.x - first.right * scale, sign.y + sign.height / 2 - box.y - first.top * scale].map((off) => Math.abs(off) < 1)
  }), 'ratio')
  expect(offs).toEqual([[true, true], [true, true]])
})
