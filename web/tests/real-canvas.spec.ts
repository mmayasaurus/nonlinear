import type { Page } from '@playwright/test'
import { expect, test } from './nonlinear.ts'
import { file, finishedLongAgo } from './real-parts.ts'

// A canvas on a real server: the owner draws, an agent draws beside it, both stay.

const drawing = (page: Page) => page.locator('.canvas-drawing:not([data-hidden]) canvas.interactive')
const saved = (page: Page) => page.locator('.canvas-saved')

test('the owner and an agent draw on one canvas, and a note on a spot reaches the agent', async ({ nonlinear, openWindow }) => {
  const id = await file(nonlinear.call, 'Answer from the lock screen')
  const other = await file(nonlinear.call, 'Wake the watch')
  // Playwright wants to run something in every frame, and in that of a screen nothing runs.
  const page = await openWindow({ path: `/issue/${id}`, mayComplain: true, causes: [/ResizeObserver loop completed with undelivered notifications/, /Blocked script execution in '.*\/frame'/] })
  await page.getByRole('button', { name: 'New canvas' }).click()
  await page.getByRole('textbox', { name: 'Title' }).fill('First sketch')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { level: 1, name: 'First sketch' })).toBeVisible()
  await expect(drawing(page)).toBeVisible()
  await page.keyboard.press('r')
  await page.getByRole('toolbar', { name: 'Drawing tools' }).waitFor()
  await drawing(page).focus()
  const box = await drawing(page).boundingBox()
  if (!box) throw new Error('The drawing has no place on the page')
  await page.getByRole('button', { name: /Draw by hand/ }).click()
  await page.mouse.move(box.x + 420, box.y + 120)
  await page.mouse.down()
  await page.mouse.move(box.x + 520, box.y + 220, { steps: 6 })
  await page.mouse.up()
  await expect(saved(page)).toHaveText('Saved')

  const canvas = Number(/\/canvas\/(\d+)/.exec(page.url())?.[1])
  const agent = await nonlinear.asAgent('agent-a')
  const before = await agent.call({ canvas: { id: canvas, at: null } })
  expect(before.things).toHaveLength(1)
  await agent.call({ canvas_draw: { canvas, seen: before.canvas.change, say: 'Added a box', note: null, steps: [{ add: { type: 'rectangle', id: 'a', x: 300, y: 300, width: 160, height: 80, label: 'From an agent' } }] } })
  await expect(page.getByText('agent-a changed this')).toBeVisible()

  // A screen comes as HTML, is cleaned, and stands in a frame of its own beside what is there.
  const made = await agent.call({ canvas_screen: { canvas, name: 'Sign in', html: '<h1>Welcome</h1><button data-name="go">Go on</button><script>top.ran = 1</script>', part: null, size: [390, 500], seen: null, say: '', note: null } })
  expect([made.version, made.left_out]).toEqual([1, ['1 script']])
  await expect(page.locator('.canvas-page iframe').contentFrame().getByRole('button', { name: 'Go on' })).toBeVisible()
  await expect(page.getByText('Version 1', { exact: true })).toBeVisible()

  await page.getByRole('radio', { name: 'Things' }).click()
  const line = page.getByRole('row', { name: /From an agent/ })
  await line.focus()
  await page.waitForTimeout(500)
  await page.keyboard.press('n')
  await page.getByRole('textbox', { name: 'What do you think?' }).fill('Make it green.')
  // A second window moves the canvas to Trash while a note is still being written.
  const item = { kind: 'canvas' as const, id: String(canvas) }
  await nonlinear.call({ owner: { trash: [item] } })
  await expect(page.getByRole('heading', { name: 'This canvas is in Trash' })).toBeVisible()
  await expect(drawing(page)).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Unsent draft' })).toContainText('Make it green.')
  await nonlinear.call({ owner: { put_back: [item] } })
  await expect(drawing(page)).toBeVisible()
  const draft = page.getByRole('textbox', { name: 'What do you think?' })
  await expect(draft).toHaveValue('Make it green.')
  await expect(page.locator('.canvas-page iframe').contentFrame().getByRole('button', { name: 'Go on' })).toBeVisible()
  await draft.press('Meta+Enter')
  await expect.poll(async () => (await agent.call({ notes: { canvas } })).map(({ body }) => body)).toEqual(['Make it green.'])

  // The note becomes one issue, and says which.
  await page.getByRole('button', { name: 'Turn into issues…' }).click()
  await page.getByRole('button', { name: 'Create 1 issue' }).click()
  await page.getByRole('button', { name: 'Done', exact: true }).click()
  await expect.poll(async () => (await agent.call({ notes: { canvas } }))[0]?.issue).toMatch(/^TST-/)

  // Another name is there after a new start too.
  await page.getByRole('heading', { level: 1 }).getByRole('button').click()
  await page.getByRole('textbox', { name: 'Canvas name' }).fill('Lock screen')
  // The keys rest for a moment after the title has made way for the field.
  await page.waitForTimeout(500)
  await page.keyboard.press('Enter')
  await expect.poll(async () => (await agent.call({ canvas: { id: canvas, at: null } })).canvas.title).toBe('Lock screen')

  // Linked to another issue, it has a card there that opens it.
  await page.getByRole('button', { name: 'More', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Send to…' }).click()
  await page.getByRole('button', { name: 'Choose where…' }).click()
  await page.keyboard.type(other)
  // VoiceOver says the status first: "To do TST-2".
  await page.getByRole('menuitem', { name: new RegExp(other) }).click()
  await page.getByRole('radio', { name: 'Linked' }).click()
  await page.getByRole('button', { name: 'Send', exact: true }).click()
  await expect.poll(async () => (await agent.call({ canvas_list: { issue: other } })).map(({ id: one }) => one)).toEqual([canvas])

  await page.reload()
  await expect(drawing(page)).toBeVisible()
  await page.getByRole('radio', { name: 'Things' }).click()
  await expect(page.getByRole('row')).toHaveCount(5)
  await page.goBack()
  await expect(page.getByRole('link', { name: /Lock screen/ })).toBeVisible()
  const there = await openWindow({ path: `/issue/${other}`, mayComplain: true, causes: [/Blocked script execution in '.*\/frame'/] })
  await expect(there.getByRole('region', { name: 'Canvases' }).getByText(`Linked from ${id}`)).toBeVisible()

  // Pasted into another canvas, the screen brings its HTML along.
  const screen = (await agent.call({ canvas: { id: canvas, at: null } })).things.find(({ name }) => name === 'Sign in')
  const second = await agent.call({ canvas_new: { of: { issue: id }, title: 'Second sketch' } })
  await page.goto(`${new URL(page.url()).origin}/canvas/${String(second)}`)
  await expect(drawing(page)).toBeVisible()
  // Also while the pointer rests on the cards of an empty canvas.
  await page.getByRole('button', { name: /Start drawing/ }).hover()
  await page.evaluate((copied) => {
    const clipboardData = new DataTransfer()
    clipboardData.setData('text/plain', copied)
    document.activeElement?.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }))
  }, JSON.stringify({ type: 'excalidraw/clipboard', elements: [screen?.body], files: {} }))
  await expect(page.locator('.canvas-page iframe').contentFrame().getByRole('button', { name: 'Go on' })).toBeVisible()
})

test('a hand draft follows the named button across a reorder and an interrupted save', async ({ nonlinear, openWindow }) => {
  const issue = await file(nonlinear.call, 'Settings')
  const canvas = await nonlinear.call({ canvas_new: { of: { issue }, title: 'Settings' } })
  const agent = await nonlinear.asAgent('agent-a')
  const put = (html: string) => agent.call({ canvas_screen: { canvas, name: 'Settings', html, part: null, size: [390, 500], seen: null, say: '', note: null } })
  await put('<button data-name="go">Next</button><button data-name="back">Back</button>')
  const page = await openWindow({ path: `/canvas/${String(canvas)}`, mayComplain: true, causes: [/Blocked script execution/, /ResizeObserver loop/, /^info: Web Inspector blocked /] })
  const frame = page.locator('.canvas-page iframe').contentFrame()
  const next = frame.getByRole('button', { name: 'Next' })
  await expect(next).toBeVisible()
  const box = await next.boundingBox()
  if (!box) throw new Error('The button is missing')
  await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2)
  await page.getByRole('textbox', { name: 'Text', exact: true }).fill('Continue')
  await page.keyboard.press('Meta+Enter')
  await expect.poll(async () => (await nonlinear.call({ window: 'drafts' })).some(({ key, value }) =>
    key.startsWith(`draft.canvas-${String(canvas)}.hand `) && typeof value === 'object' && value !== null && 'text' in value &&
    typeof value.text === 'string' && value.text.includes('Continue') && value.text.includes('"typing":null'))).toBe(true)
  await put('<button data-name="back">Go back</button><button data-name="go">Next</button>')
  await expect(page.getByText(/changed while you were editing/)).toBeVisible()
  await expect(frame.getByText('Continue')).toBeVisible()
  // Commit the version but lose its answer. Keep the server out of reach
  // across the reload, until the new page has tried to talk to it.
  let interrupted = false
  let offline = false
  await page.route('**/v1/call', async (route) => {
    if (offline) return route.abort()
    if (interrupted || !route.request().postData()?.includes('change_part')) return route.fallback()
    await route.fetch()
    interrupted = true
    offline = true
    return route.abort()
  })
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect.poll(() => interrupted).toBe(true)
  const failed = page.waitForEvent('requestfailed', (request) => request.url().endsWith('/v1/call'))
  await page.reload()
  await failed
  offline = false
  const resume = page.getByRole('button', { name: 'Resume edits…' })
  await expect(resume).toBeVisible({ timeout: 30_000 })
  await resume.click()
  await page.getByRole('menuitem', { name: /Draft 1/ }).click()
  await expect(frame.getByText('Continue')).toBeVisible()
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect.poll(async () => (await nonlinear.call({ window: 'drafts' })).filter(({ key }) => key.includes('.hand '))).toHaveLength(0)
  await expect(page.getByText('Version 3', { exact: true })).toBeVisible()
  await expect(frame.getByRole('button')).toHaveText(['Go back', 'Continue'])
  expect((await agent.call({ canvas_html: { canvas, thing: '#1', version: null, part: null } })).versions).toHaveLength(3)

  // Even with the saved HTML already in the frame, a standalone file needs another check.
  await page.getByRole('button', { name: 'More', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Save as…' }).click()
  const dialog = page.getByRole('dialog', { name: 'Save as' })
  await dialog.getByRole('button', { name: /What to include/ }).click()
  await page.getByRole('option', { name: /Settings/ }).click()
  await dialog.getByRole('radio', { name: 'HTML' }).click()
  const message = 'This screen can’t be saved as HTML. Save it as a picture instead.'
  await page.route('**/v1/call', (route) => {
    const { op } = route.request().postDataJSON() as { op: { canvas_html?: { to_save?: boolean } } }
    if (!op.canvas_html?.to_save) return route.fallback()
    return route.fulfill({ status: 400, json: { stand_down: null, message, detail: null, notice: null } })
  })
  await dialog.getByRole('button', { name: 'Save…' }).click()
  await expect(dialog.getByText(message)).toBeVisible()
})

test('a picked design becomes an issue with its files, and each leads to the other', async ({ nonlinear, openWindow }) => {
  const id = await file(nonlinear.call, 'Settings')
  const agent = await nonlinear.asAgent('agent-a')
  const canvas = await nonlinear.call({ canvas_new: { of: { issue: id }, title: 'Notification settings' } })
  const put = (html: string) => agent.call({ canvas_screen: { canvas, name: 'B', html, part: null, size: [390, 500], seen: null, say: '', note: null } })
  await put('<h1>Notifications</h1><button data-name="save">Save</button>')
  const { thing, change } = await put('<h1>Notifications</h1><button data-name="save">Save both</button>')
  await nonlinear.call({ add_note: { pin: { canvas: { canvas, spot: { change, mark: { point: { x: 5, y: 5 } }, on: [{ thing, within: { x: 0, y: 0, w: 1, h: 1 } }] } } }, body: 'Save both times together.', for_who: null, picture: null } })
  await nonlinear.call({ edit: [{ what: { canvas }, changes: [{ field: 'picked', from: null, to: { thing, name: 'B', why: 'Shorter labels.', kept: { change, version: 2, size: [390, 500], dark: false } } }] }] })
  // The canvas goes on before anybody files it. The issue gets what was picked.
  await put('<h1>Notifications</h1><button data-name="save">Another one</button>')
  const page = await openWindow({ path: `/canvas/${String(canvas)}`, mayComplain: true, causes: [/ResizeObserver loop completed with undelivered notifications/, /Blocked script execution in '.*\/frame'/] })
  await page.getByRole('button', { name: 'Build this… B' }).click()
  const dialog = page.getByRole('dialog', { name: 'Build this' })
  await expect(dialog).toContainText('Changed since you picked it. The canvas now shows version 3. The issue gets version 2.')
  await expect(dialog).toContainText('Screen HTML · Picture')
  await dialog.getByRole('button', { name: 'Create issue' }).click()
  await expect(dialog).toBeHidden()
  const made = async () => (await nonlinear.call({ canvas: { id: canvas, at: null } })).canvas.picked_issue
  await expect.poll(made).toMatch(/^TST-/)
  const issue = await made() ?? ''
  expect((await agent.call({ notes: { canvas } }))[0]?.issue).toBe(issue)
  const there = await openWindow({ path: `/issue/${issue}`, mayComplain: true, causes: [/Blocked script execution in '.*\/frame'/] })
  const card = there.getByRole('region', { name: 'Canvases' })
  await expect(card).toContainText('Based on B, version 2.')
  await expect(card).toContainText('The canvas now shows version 3.')
  await expect(there.getByText('B version 2.html').first()).toBeVisible()
  await expect(there.getByText('Save both times together.').first()).toBeVisible()
})

test('a canvas begins from any issue and is sent to any: by words, and by its number if it was finished long ago', async ({ nonlinear, openWindow }) => {
  const old = await finishedLongAgo(nonlinear, 'Dye the wool')
  const own = await file(nonlinear.call, 'Card the fleece')
  const agent = await nonlinear.asAgent('agent-a')
  const canvas = await agent.call({ canvas_new: { of: { issue: own }, title: 'Colors' } })
  const page = await openWindow({ path: `/canvas/${String(canvas)}`, mayComplain: true, causes: [/ResizeObserver loop completed with undelivered notifications/] })
  await expect(drawing(page)).toBeVisible()
  const number = old.replace(/^.*-/, '')
  const nothing = page.getByText('No open or recently finished issues match. To find an older one, type its number.')
  await page.getByRole('button', { name: 'Start from an issue…' }).click()
  const search = page.getByRole('searchbox', { name: 'Find an issue' })
  await search.fill('fleece card')
  await expect(page.getByRole('menuitem')).toHaveCount(1)
  await search.fill('dye the')
  await expect(nothing).toBeVisible()
  await search.fill('9999')
  await expect(page.getByText('There’s no issue with this number.')).toBeVisible()
  await search.fill(number)
  await page.getByRole('menuitem', { name: /Dye the wool/ }).click()
  await expect.poll(async () => JSON.stringify((await agent.call({ canvas: { id: canvas, at: null } })).things)).toContain('Dye the wool')
  await expect(saved(page)).toHaveText('Saved')

  await page.getByRole('button', { name: 'More', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Send to…' }).click()
  await page.getByRole('button', { name: 'Choose where…' }).click()
  const place = page.getByRole('searchbox', { name: 'Find an issue, agent, chat, room, or page' })
  await place.fill('dye the')
  await expect(nothing).toBeVisible()
  await place.fill(number)
  await page.getByRole('menuitem', { name: new RegExp(`${old} Dye the wool`) }).click()
  await page.getByRole('radio', { name: 'Linked' }).click()
  await page.getByRole('button', { name: 'Send', exact: true }).click()
  await expect.poll(async () => (await agent.call({ canvas_list: { issue: old } })).map(({ id }) => id)).toEqual([canvas])
})
