import { letterTime } from './typing.ts'
import type { Page } from '@playwright/test'
import { expect, test } from './nonlinear.ts'

test.use({ issues: 60 })
const shell = { shows: 'shell' } as const
const row = (page: Page) => page.getByRole('tablist', { name: 'Window tabs' })
const tabs = (page: Page) => row(page).getByRole('tab')
const selected = (page: Page) => row(page).getByRole('tab', { selected: true })
const entry = (page: Page, name: string) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name })
const menu = (page: Page, name: string) => page.getByRole('menuitem', { name, exact: true })
const fromMac = (page: Page, what: 'new-tab' | 'close-tab') =>
  page.evaluate((detail) => window.dispatchEvent(new CustomEvent('nonlinear:tab', { detail, cancelable: true })), what)

test('plain links, ⌘-click and the middle button keep separate histories, selections and scroll positions', async ({ openWindow }) => {
  const page = await openWindow({ ...shell, path: '/waiting' })
  await expect(tabs(page)).toHaveCount(1)
  await page.getByRole('textbox', { name: 'A note' }).fill('One more line')
  await entry(page, 'All issues').click()
  const lines = page.locator('[data-place="issues"]')
  const issue = page.getByRole('row', { name: /^TST-2 / })
  await issue.press('x')
  await page.getByRole('main').focus()
  await lines.evaluate((box) => { box.scrollTop = 420 })
  await expect.poll(() => lines.evaluate((box) => box.scrollTop)).toBe(420)
  await entry(page, 'Inbox').click({ modifiers: ['Meta'] })
  await expect(tabs(page)).toHaveCount(2)
  await expect(page.getByRole('button', { name: 'Back', exact: true })).toBeDisabled()
  await page.getByRole('link', { name: 'The board' }).click({ button: 'middle' })
  await expect(page).toHaveURL(/issues\?view=board$/)
  await expect(tabs(page)).toHaveCount(3)
  await page.keyboard.press('Control+Backquote')
  await expect(page).toHaveURL(/issues$/)
  await expect(page.getByRole('status', { name: 'Marked' })).toHaveText('TST-2 is marked')
  await expect.poll(() => lines.evaluate((box) => box.scrollTop)).toBe(420)
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await expect(page).toHaveURL(/waiting$/)
  await expect(page.getByRole('textbox', { name: 'A note' })).toHaveValue('One more line')
  await page.keyboard.press('Control+Shift+Backquote')
  await expect(page).toHaveURL(/issues\?view=board$/)
  await tabs(page).first().click()
  await page.getByRole('button', { name: 'Forward', exact: true }).click()
  await expect(page).toHaveURL(/issues$/)
})

test('the Mac menu, the number keys, moving and pinning tabs, and closing the window', async ({ openWindow }) => {
  const page = await openWindow({ ...shell, path: '/waiting' })
  await expect(selected(page)).toBeVisible()
  await page.evaluate(() => { window.givenWindow = 0 })
  await fromMac(page, 'new-tab')
  await entry(page, 'Inbox').click()
  await expect(tabs(page)).toHaveCount(2)
  await selected(page).press('Alt+ArrowLeft')
  await expect(tabs(page).first()).toHaveAccessibleName(/Inbox/)
  await tabs(page).first().dragTo(tabs(page).last())
  await expect(tabs(page).last()).toHaveAccessibleName(/Inbox/)
  await selected(page).hover()
  await selected(page).locator('.tab-more').click()
  await menu(page, 'Pin to sidebar').click()
  await expect(page.locator('.favorite-star')).toHaveAttribute('aria-pressed', 'true')
  await selected(page).press('Shift+F10')
  await menu(page, 'Pin tab').click()
  await expect(tabs(page).first()).toHaveAccessibleName(/pinned/)
  expect(await fromMac(page, 'close-tab')).toBe(false)
  await expect(tabs(page)).toHaveCount(2)
  await entry(page, 'Preferences').click()
  await expect(tabs(page)).toHaveCount(3)
  await page.keyboard.press('Control+Tab')
  await expect(page).toHaveURL(/inbox$/)
  await page.keyboard.press('Control+Shift+Tab')
  await expect(page).toHaveURL(/preferences$/)
  expect(await fromMac(page, 'close-tab')).toBe(false)
  await expect(tabs(page).last()).toBeFocused()
  await page.keyboard.press('Meta+Shift+t')
  await expect(page).toHaveURL(/preferences$/)
  await page.keyboard.press('Meta+1')
  await expect(page).toHaveURL(/inbox$/)
  await selected(page).click({ button: 'right' })
  await menu(page, 'Unpin tab').click()
  await selected(page).click({ button: 'right' })
  await menu(page, 'Close other tabs').click()
  await expect(tabs(page)).toHaveCount(1)
  // The app closes the window when the page leaves the command to it.
  expect(await fromMac(page, 'close-tab')).toBe(true)
})

test('thirty tabs have one page, the selected tab in sight and a way to another window', async ({ openWindow }) => {
  const page = await openWindow({ ...shell, path: '/inbox', size: 'least', colorScheme: 'dark' })
  await expect(selected(page)).toBeVisible()
  await page.evaluate(() => { window.givenWindow = 0 })
  for (let n = 1; n < 30; n++) await page.getByRole('button', { name: 'New tab' }).click()
  await expect(tabs(page)).toHaveCount(30)
  await expect(page.locator('main')).toHaveCount(1)
  await expect(selected(page)).toBeInViewport({ ratio: 1 })
  for (let n = 1; n <= 9; n++) {
    await page.keyboard.press(`Meta+${String(n)}`)
    await expect(tabs(page).nth(n === 9 ? 29 : n - 1)).toHaveAttribute('aria-selected', 'true')
    await expect(selected(page)).toBeInViewport({ ratio: 1 })
  }
  await selected(page).click({ button: 'right' })
  const asked = page.waitForRequest((request) => request.postData()?.includes('new_window') === true)
  await menu(page, 'Open in new window').click()
  expect((await asked).postDataJSON()).toMatchObject({ op: { window: { new_window: { address: '/waiting' } } } })
  // What the server answers if the app opens no window is said.
  const refusal = { stand_down: null, message: 'There are 8 more windows already. Close one of them, then try again.', detail: null, notice: null }
  const again = await openWindow({ ...shell, path: '/waiting', mayComplain: true })
  await again.route('**/v1/call', async (route) => {
    if (!(route.request().postData() ?? '').includes('new_window')) return route.fallback()
    await route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify(refusal) })
  })
  await selected(again).click({ button: 'right' })
  await menu(again, 'Open in new window').click()
  await expect(again.getByRole('region', { name: 'Messages' })).toContainText('Couldn’t open a new window.')
  await expect(again.getByRole('region', { name: 'Messages' })).toContainText('There are 8 more windows already.')
})

test('two windows come back separately after a quit and after a crash', async ({ openWindow, nonlinear }) => {
  for (const abrupt of [false, true]) {
    const one = await openWindow({ ...shell, givenWindow: 0 })
    await expect(selected(one)).toBeVisible()
    const two = await openWindow({ ...shell, givenWindow: 1 })
    if (!abrupt) {
      await entry(one, 'Inbox').click({ modifiers: ['Meta'] })
      await entry(two, 'Preferences').click({ button: 'middle' })
    }
    await expect(one).toHaveURL(/inbox$/)
    await expect(two).toHaveURL(/preferences$/)
    for (const page of [one, two]) {
      await expect(tabs(page)).toHaveCount(2)
      const id = await page.evaluate(() => (history.state as { windowNumber: number }).windowNumber)
      await expect.poll(async () => (await nonlinear.call({ window: { tabs: { window: id } } })).layout?.tabs.length).toBe(2)
      await page.close()
    }
    if (abrupt) await nonlinear.kill()
    else await nonlinear.stop()
    await nonlinear.startAgain()
  }
  const back = await openWindow({ ...shell, givenWindow: 0 })
  await expect(back).toHaveURL(/inbox$/)
  await expect(tabs(back)).toHaveCount(2)
})

const panes = (page: Page) => page.locator('[data-pane]')
async function layout(page: Page) {
  await expect(page.locator('.pop-search')).toHaveCount(0)
  await menu(page, 'Layout').press('ArrowRight')
}

async function beside(page: Page) {
  await selected(page).press('Shift+F10')
  await menu(page, 'Open beside').press('Enter')
}

test('a window opens again with both pages beside each other and the line where it was left', async ({ openWindow, nonlinear }) => {
  const line = (page: Page) => page.getByRole('separator', { name: 'Make bigger or smaller' })
  const page = await openWindow({ ...shell, givenWindow: 0, path: '/waiting' })
  await entry(page, 'Inbox').click({ button: 'right' })
  await menu(page, 'Open beside').click()
  await expect(line(page)).toHaveAttribute('aria-valuenow', '50')
  await line(page).press('ArrowRight')
  await expect(line(page)).toHaveAttribute('aria-valuenow', '55')
  // Quit waits for the last save. A new window has no browser history to recover from.
  const revision = await page.evaluate(() => (history.state as { resume: { revision: number[] } }).resume.revision)
  await expect.poll(async () => (await nonlinear.call({ window: { tabs: { window: 0 } } })).layout?.revision).toEqual(revision)
  await page.close()
  await nonlinear.stop()
  await nonlinear.startAgain()
  const back = await openWindow({ ...shell, givenWindow: 0 })
  await expect(tabs(back)).toHaveCount(2)
  await expect(panes(back)).toHaveCount(2)
  await expect(panes(back).first().getByRole('heading', { name: 'Waiting on you', exact: true })).toBeVisible()
  await expect(panes(back).last().getByRole('heading', { name: 'Inbox', exact: true })).toBeVisible()
  await expect(back).toHaveURL(/inbox$/)
  await expect(line(back)).toHaveAttribute('aria-orientation', 'vertical')
  await expect(line(back)).toHaveAttribute('aria-valuenow', '55')
})

test('a pane can be dragged beside another, resized, hidden and brought back with keys', async ({ openWindow }) => {
  const page = await openWindow({ ...shell, path: '/waiting' })
  await page.setViewportSize({ width: 1440, height: 900 })
  await entry(page, 'Inbox').click({ modifiers: ['Meta'] })
  await tabs(page).first().dragTo(page.locator('.window-panes'), { targetPosition: { x: 16, y: 200 } })
  await expect(panes(page)).toHaveCount(2)
  await expect(page).toHaveURL(/waiting$/)
  const line = page.getByRole('separator', { name: 'Make bigger or smaller' })
  await expect(line).toHaveAttribute('aria-valuenow', '50')
  await line.press('ArrowRight')
  await expect(line).toHaveAttribute('aria-valuenow', '55')
  await line.press('Home')
  await expect.poll(() => panes(page).evaluateAll((all) => Math.min(...all.map((one) => one.clientWidth)))).toBe(320)
  await line.dblclick()
  await expect(line).toHaveAttribute('aria-valuenow', '50')
  const head = page.locator('#content .page-head h1')
  await head.dblclick()
  await expect(panes(page)).toHaveCount(1)
  await head.dblclick()
  await expect(panes(page)).toHaveCount(2)
  await selected(page).press('Shift+F10')
  await layout(page)
  await menu(page, 'Hide pane, keep tab').press('Enter')
  await expect(panes(page)).toHaveCount(1)
  await expect(tabs(page)).toHaveCount(2)
  await tabs(page).first().press('Shift+F10')
  await layout(page)
  await menu(page, 'Move pane').press('ArrowRight')
  await page.getByRole('menuitem', { name: /^Above Inbox/ }).press('Enter')
  await expect(line).toHaveAttribute('aria-orientation', 'horizontal')
  await page.getByRole('textbox', { name: 'A note' }).fill('Keep writing')
  await page.setViewportSize({ width: 960, height: 640 })
  await expect(panes(page)).toHaveCount(1)
  await page.setViewportSize({ width: 1440, height: 900 })
  await expect(panes(page)).toHaveCount(2)
  await expect(page.getByRole('textbox', { name: 'A note' })).toHaveValue('Keep writing')
  await page.locator('[data-background]').getByRole('link', { name: 'The board' }).click()
  await expect(page).toHaveURL(/issues\?view=board$/)
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await expect(page).toHaveURL(/inbox$/)
  await page.getByRole('textbox', { name: 'A note' }).focus()
  await expect(page).toHaveURL(/waiting$/)
  await fromMac(page, 'close-tab')
  await expect(page).toHaveURL(/inbox$/)
  await expect(panes(page)).toHaveCount(1)
})

test('two views of an issue share every letter, including after closing and reopening', async ({ openWindow }) => {
  const page = await openWindow({ path: '/issue/TST-1' })
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.evaluate(() => { window.givenWindow = 0 })
  const drafts = page.getByPlaceholder('Add comment')
  await drafts.fill('Before splitting')
  await beside(page)
  await expect(drafts).toHaveCount(2)
  await drafts.last().fill('Still writing')
  await expect(drafts.first()).toHaveValue('Still writing')
  await expect(drafts.last()).toBeFocused()
  await fromMac(page, 'close-tab')
  await expect(drafts).toHaveValue('Still writing')
  await page.keyboard.press('Meta+Shift+t')
  await expect(drafts).toHaveValue('Still writing')
})

test('a letter shows within the same budget with one room and with four panes', { tag: '@clock' }, async ({ nonlinear, openWindow }) => {
  await nonlinear.call({ window: { list_room: { issue: 'TST-1', hide: false } } })
  const page = await openWindow({ path: '/rooms?room=TST-1' })
  await page.setViewportSize({ width: 1800, height: 960 })
  const field = page.locator('#content .room-write textarea')
  const measure = async () => {
    await field.fill('')
    const time = await letterTime(field)
    await expect(field).toHaveValue('Hello')
    return time
  }
  const one = await measure()
  for (let count = 2; count <= 4; count++) {
    await beside(page)
    await expect(page.locator('.room-write textarea')).toHaveCount(count)
  }
  const four = await measure()
  test.info().annotations.push({ type: 'milliseconds per letter', description: JSON.stringify({ one, four }) })
  // GitHub's computers are about a third slower than a Mac.
  expect(four).toBeLessThan(process.env['CI'] ? 130 : 100)
})

test('a saved layout can be pinned and restored without replacing another tab', async ({ openWindow }) => {
  const page = await openWindow({ ...shell, path: '/waiting' })
  await page.setViewportSize({ width: 1400, height: 900 })
  await entry(page, 'Inbox').click({ button: 'right' })
  await menu(page, 'Open beside').click()
  await expect(panes(page)).toHaveCount(2)
  await selected(page).press('Shift+F10')
  await layout(page)
  await menu(page, 'Save this layout…').press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Save layout' })
  await dialog.getByRole('textbox', { name: 'Name' }).fill('A pair')
  await dialog.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await selected(page).press('Shift+F10')
  await layout(page)
  await menu(page, 'Saved layouts').press('ArrowRight')
  await menu(page, 'A pair').press('ArrowRight')
  await menu(page, 'Pin layout “A pair” to sidebar').press('Enter')
  const pin = page.locator('.favorite').filter({ hasText: 'A pair' })
  await expect(pin).toBeVisible()
  await pin.press('Shift+F10')
  await menu(page, 'Move to section').press('ArrowRight')
  await menu(page, 'New section').last().press('Enter')
  const section = page.getByRole('textbox', { name: 'Section name' })
  await section.fill('Daily')
  await section.press('Enter')
  await expect(pin).toHaveAttribute('data-inside', 'true')
  await fromMac(page, 'close-tab')
  await expect(panes(page)).toHaveCount(1)
  await entry(page, 'All issues').click({ modifiers: ['Meta'] })
  await pin.click()
  await expect(panes(page)).toHaveCount(2)
  await expect(tabs(page)).toHaveCount(3)
  await expect(page).toHaveURL(/inbox$/)
  await expect(page.getByRole('textbox', { name: 'A note' })).toBeVisible()
})

test('at 320 px the issue head keeps its actions on one line and Docs stacks its folder button', async ({ openWindow }) => {
  const page = await openWindow({ path: '/team/TST/issues?view=list' })
  await page.setViewportSize({ width: 1440, height: 900 })
  await entry(page, 'Docs').click({ button: 'right' })
  await menu(page, 'Open beside').click()
  const line = page.getByRole('separator', { name: 'Make bigger or smaller' })
  await line.press('Home')
  const issues = panes(page).filter({ has: page.getByRole('heading', { name: 'All issues', exact: true }) })
  await expect.poll(() => issues.evaluate((box) => box.clientWidth)).toBe(320)
  const head = issues.locator('.page-head')
  const make = head.getByRole('button', { name: 'New issue', exact: true })
  await expect(make).toBeVisible()
  await expect(make.locator('.button-caption')).toBeHidden()
  await make.hover()
  await expect(page.getByRole('tooltip')).toHaveText('New issue')
  const centers = await head.locator('button:visible').evaluateAll((buttons) => buttons.map((button) => {
    const rect = button.getBoundingClientRect()
    return rect.y + rect.height / 2
  }))
  expect(Math.max(...centers) - Math.min(...centers)).toBeLessThan(2)
  await head.locator('[data-action-button]').click()
  await expect(menu(page, 'History')).toBeVisible()
  await expect(menu(page, 'Open beside')).toBeVisible()
  await page.keyboard.press('Escape')
  await line.press('End')
  const folders = page.locator('.folder-home-head')
  await expect(folders).toBeVisible()
  await expect.poll(() => folders.evaluate((box) =>
    (box.querySelector('button')?.getBoundingClientRect().top ?? 0) >= (box.querySelector('h2')?.getBoundingClientRect().bottom ?? Infinity),
  )).toBe(true)
})

test('two panes save strokes on the same canvas and closing one leaves the other drawing', async ({ nonlinear, openWindow }) => {
  const id = await nonlinear.call({ canvas_new: { of: { issue: 'TST-1' }, title: 'Shared drawing' } })
  const page = await openWindow({ path: `/canvas/${String(id)}` })
  await page.setViewportSize({ width: 1800, height: 960 })
  const board = '.canvas-drawing:not([data-hidden]) canvas.interactive'
  await expect(page.locator(board)).toBeVisible()
  await beside(page)
  await expect(page.locator(board)).toHaveCount(2)
  const draw = async (index: number, y: number) => {
    const pane = panes(page).nth(index)
    await pane.getByRole('button', { name: /Draw by hand/ }).click()
    const box = await pane.locator(board).boundingBox()
    if (!box) throw new Error('The drawing has no place on the page.')
    await page.mouse.move(box.x + 220, box.y + y)
    await page.mouse.down()
    await page.mouse.move(box.x + 330, box.y + y + 60, { steps: 6 })
    await page.mouse.up()
  }
  const strokes = async () => (await nonlinear.call({ canvas: { id, at: null } })).things
    .filter(({ body, gone }) => !gone && (body as { type: string }).type === 'freedraw').map(({ id }) => id)
  await draw(0, 140)
  await draw(1, 260)
  await expect.poll(strokes).toHaveLength(2)
  const both = await strokes()
  const first = await panes(page).first().getAttribute('data-pane')
  await expect(panes(page).nth(1)).toHaveAttribute('data-active', 'true')
  await fromMac(page, 'close-tab')
  await expect(page.locator(board)).toHaveCount(1)
  await expect(tabs(page)).toHaveCount(1)
  await expect(panes(page)).toHaveAttribute('data-pane', first ?? '')
  await draw(0, 380)
  await expect.poll(strokes).toHaveLength(3)
  expect(await strokes()).toEqual(expect.arrayContaining(both))
})

test('Preview issue follows the last list used when the same list is open twice', async ({ openWindow }) => {
  const page = await openWindow({ path: '/team/TST/issues?view=list' })
  await beside(page)
  await expect(panes(page)).toHaveCount(2)
  for (const index of [1, 0]) {
    const pane = panes(page).nth(index)
    const line = pane.locator('.issue-row').nth(index)
    await line.focus()
    await expect(pane).toHaveAttribute('data-active', 'true')
    const id = await line.getAttribute('data-issue')
    // Aim anew. The second menu opens directly under the previous click.
    await page.mouse.move(3, 3)
    await page.keyboard.press('Meta+k')
    await page.getByRole('menuitem', { name: /^Preview issue/ }).click()
    const preview = page.getByRole('region', { name: `A look at ${String(id)}` })
    await expect(preview).toBeVisible()
    await expect(line).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(preview).toHaveCount(0)
  }
})

test('Fill the page ignores a key pressed inside a pane’s Display popup', async ({ openWindow }) => {
  const page = await openWindow({ path: '/team/TST/issues?view=list' })
  await beside(page)
  const main = page.locator('#content')
  await main.getByRole('button', { name: 'Display', exact: true }).press('Enter')
  const popup = page.getByRole('dialog', { name: 'Display' })
  await expect(popup).toBeVisible()
  await page.keyboard.press('Shift+Meta+Enter')
  await expect(popup).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(popup).toHaveCount(0)
  await expect(panes(page)).toHaveCount(2)
  await main.press('Shift+Meta+Enter')
  await expect(panes(page)).toHaveCount(1)
})

test.describe('Narrow panes', () => {
  test.use({ issues: 24 })

  test('at 320 and 470 px labels stay whole, content fits and issue titles keep 120 px', async ({ nonlinear, openWindow }) => {
    const project = await nonlinear.call({ owner: { add_project: { team: 'TST', name: 'A small project', goal: '', color: null, state: 'started', priority: 0, lead: null, starts_on: null, due_on: null } } })
    await nonlinear.call({ new_page: { project, parent: null, private: false, name: 'Meeting notes', text: 'Our first meeting.' } })
    for (const [path, content] of [
      ['/team/TST/issues?view=list', '.issue-row-title'],
      ['/team/TST/issues?view=board', '.issue-card-title'],
      ['/docs', '.docs-table-name'],
      ['/issue/TST-1', '.issue-page'],
      [`/project/${String(project)}`, '.project-screen'],
      ['/chats', '.chats-open'],
      ['/crew', '.crew-list'],
    ] as const) {
      const page = await openWindow({ path })
      await expect(page.locator(content).first()).toBeVisible()
      await beside(page)
      const line = page.getByRole('separator', { name: 'Make bigger or smaller', exact: true })
      await expect(panes(page)).toHaveCount(2)
      const pane = panes(page).first()
      const width = () => pane.evaluate((box) => box.clientWidth)
      await line.press('Home')
      for (const px of [320, 470]) {
        if (px === 470) {
          await line.press('Enter')
          const outside = await page.locator('.window-panes').evaluate((box) => innerWidth - box.clientWidth)
          await page.setViewportSize({ width: outside + 2 * px + 9, height: 900 })
        }
        const what = `${path} at ${String(px)} px`
        await expect.poll(width, { message: what }).toBe(px)
        await expect(pane.locator(content).first()).toBeVisible()
        await expect.poll(() => pane.evaluate((box) => {
          const problems: string[] = []
          const range = document.createRange()
          for (const node of box.querySelectorAll<HTMLElement>('*')) {
            if (node.closest('svg, .unseen, [aria-hidden=true], .issue-pull-words') || !node.checkVisibility()) continue
            const rect = node.getBoundingClientRect()
            if (rect.width > box.clientWidth + 1) problems.push(`Too wide: ${node.outerHTML.slice(0, 100)}`)
            if (node.matches('.issue-row-title, .issue-card-title') && rect.width < 120) problems.push(`Too narrow: ${node.innerText}`)
            if (node.matches('.issue-row, .issue-card, .docs-table, .page-head, .issue-head, .chats-head, .crew-list, main') && node.scrollWidth > node.clientWidth + 1) {
              problems.push(`Overflow in ${node.className}`)
            }
            if (!node.closest('button, [role=radio], .issue-fact, .flag, .docs-fact, th, label, .page-tab, .issue-number, .issue-id')) continue
            for (const text of node.childNodes) {
              if (text.nodeType !== Node.TEXT_NODE) continue
              for (const word of (text.textContent ?? '').matchAll(/\p{L}+/gu)) {
                range.setStart(text, word.index)
                range.setEnd(text, word.index + word[0].length)
                const tops = new Set([...range.getClientRects()].map((rect) => Math.round(rect.top)))
                if (tops.size > 1) problems.push(`Broken word: ${word[0]}`)
              }
            }
          }
          return problems
        }), { message: what }).toEqual([])
      }
      await page.close()
    }
  })
})
