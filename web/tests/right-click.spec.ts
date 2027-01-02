import type { Locator } from '@playwright/test'
import { expect, test } from './nonlinear.ts'
import { attach, file } from './real-parts.ts'

async function compare(row: Locator, focus: Locator, dots: Locator, first = 'Open in new tab', kind = 'tab') {
  const page = row.page()
  const menu = page.getByRole('menu')
  const items = menu.getByRole('menuitem')
  let lines: string[] | undefined
  const words = items.locator('.pop-words')
  for (const open of [
    // Pressed for real: a Mac selects the word under the pointer before it asks for the menu.
    () => focus.click({ button: 'right' }),
    async () => { await row.hover(); await dots.click() },
    () => focus.press('Shift+F10'),
    () => focus.press('ContextMenu'),
  ]) {
    // What still arrives on a page can move its lines, and a menu goes when its line moves.
    await expect(async () => {
      if (await menu.count() === 0) await open()
      await expect(items.first()).toHaveText(first, { timeout: 2000 })
      if (first === 'Open in new tab') {
        await expect(items.nth(1)).toHaveText('Open beside', { timeout: 2000 })
        await expect(items.nth(2)).toHaveText('Pin to sidebar', { timeout: 2000 })
        await expect(items.nth(3)).toHaveText('Copy link', { timeout: 2000 })
      }
    }).toPass()
    if (lines) await expect(words).toHaveText(lines)
    else lines = await words.allTextContents()
    await page.keyboard.press('Escape')
    await expect(menu).toHaveCount(0)
    await expect(focus).toBeFocused()
  }
  await focus.press('Meta+k')
  const command = page.getByRole('dialog', { name: 'Command menu' })
  await expect(command).toBeVisible()
  const offered = command.getByRole('menuitem')
  await expect(offered.first()).toContainText(first)
  if (kind === 'issue') {
    for (const [i, line] of (lines ?? []).slice(0, 4).entries()) {
      await expect(offered.nth(i).locator('.pop-words')).toHaveText(line)
    }
    await expect(offered.nth(4)).toContainText('Change status')
    await expect(command.getByRole('menuitem', { name: 'Flag issue' })).toBeVisible()
  } else {
    for (const [i, line] of (lines ?? []).entries()) {
      await expect(offered.nth(i).locator('.pop-words')).toHaveText(line)
    }
  }
  await command.getByRole('searchbox').fill('Waiting on you')
  await expect(command.getByRole('menuitem', { name: /Waiting on you/ }).first()).toBeVisible()
  await command.getByRole('searchbox').clear()
  await expect(offered.first()).toContainText(first)
  await page.keyboard.press('Escape')
  await expect(command).toHaveCount(0)
}

test('right-click, the dots, the menu key, Shift F10 and Command K offer the same actions at the chosen line', async ({ nonlinear, openWindow }) => {
  const project = await nonlinear.call({ owner: { add_project: { team: 'TST', name: 'First part', goal: '', color: null, state: 'started', priority: 0, lead: null, starts_on: null, due_on: null } } })
  // Without any due date there is no calendar, only how to begin one.
  const issue = await file(nonlinear.call, 'Check the sketch', { project, due_on: new Date().toLocaleDateString('en-CA') })
  const agent = await nonlinear.asAgent('agent-a')
  await agent.call({ ask: { issue, question: 'Which shade?', choices: [], pick: null, reason: null, meanwhile: null } })
  await agent.call({ canvas_new: { of: { issue }, title: 'First sketch' } })
  await attach(nonlinear, issue, 'notes.txt', 'Details')
  await nonlinear.call({ new_page: { project, name: 'Choices', text: '', parent: null, private: false } })
  await nonlinear.call({ owner: { save_milestone: { from: null, before: null, to: { project, id: 0, name: 'Sketch', note: '', due_on: null, due_by: 'day' } } } })
  await nonlinear.call({ owner: { save_view: {
    id: 0, revision: 0, team: null, project: null, name: 'Review queue', icon: 'list', view: { v: 2, filter: [], layout: 'table' }, table: {},
  } } })
  const page = await openWindow({ path: '/team/TST/settings' })
  await page.getByRole('group', { name: 'Cycles', exact: true }).getByRole('switch', { name: 'Cycles', exact: true }).press('Space')
  await expect.poll(async () => (await nonlinear.call({ cycles: { team: 'TST' } })).length).toBeGreaterThan(0)
  const go = async (address: string) => {
    await page.evaluate((detail) => window.dispatchEvent(new CustomEvent('nonlinear:go', { cancelable: true, detail })), address)
    await expect(page).toHaveURL(new URL(address, page.url()).href)
  }
  await go('/team/TST/issues?view=list')
  const path = '/project/' + String(project)
  const prevented = (line: Locator) => line.evaluate((at) => !at.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })))
  expect(await prevented(page.getByRole('main'))).toBe(true)
  await expect(page.getByRole('menu')).toHaveCount(0)
  const tab = page.locator('[data-window-tab]').first()
  await compare(tab, tab, tab.locator('.tab-more'))
  // Text that somebody chose keeps the Mac's own menu.
  const words = page.locator('.side-group li[data-actions] a').nth(1)
  await words.evaluate((at) => window.getSelection()?.selectAllChildren(at))
  await words.click({ button: 'right' })
  expect(await page.evaluate(() => window.getSelection()?.toString().trim())).toBeTruthy()
  await expect(page.getByRole('menu')).toHaveCount(0)
  await page.evaluate(() => window.getSelection()?.removeAllRanges())
  for (const [kind, address, selector, key, more, first] of [
    ['sidebar', '', '.side-group li[data-actions]', 'a'],
    ['saved view', '', '.saved-links [data-actions]', 'a'],
    ['issue', '', '.issue-row[data-issue]', '', '.issue-more button'],
    ['cycle', '/team/TST/cycles', '.cycle .page-head[data-actions]', '[data-action-button]', undefined, 'New issue'],
    ['project', '/projects', '.projects-columns[data-project-id]', '', '.project-actions button'],
    ['milestone', path, '.step[data-actions]'],
    ['Docs table', '/docs', '.docs-table tr[data-actions]', '.docs-table-name'],
    ['page', path + '/pages', '.docs-line[data-actions][data-tab-href]'],
    ['room', '/rooms', '.rooms-list li[data-actions]', 'a'],
    ['agent', '/crew', '.crew-row[data-actions]', '.crew-line'],
    ['waiting', '/waiting', '.pane-item[data-actions]'],
    ['inbox', '/inbox', '.pane-item[data-actions]'],
    ['file', '/issue/' + issue, '.files li[data-actions]', 'a'],
    ['canvas', '', '.canvas-card[data-actions], .canvas-best[data-actions], .canvas-row[data-actions]', 'a'],
    ['column', '/team/TST/issues?view=board', '.issue-column[data-actions]', '[data-action-button]', undefined, 'New issue in this column'],
    ['day', '/team/TST/issues?view=calendar', '.calendar-day[data-actions]', '[data-new-day]', undefined, 'New issue due this day'],
  ] as const) {
    await test.step(kind, async () => {
      if (kind === 'inbox') {
        // A question only waits. The Inbox lists what happened.
        const empty = await file(nonlinear.call, 'Wind the yarn')
        await agent.call({ claim: { id: empty, anyway: false, with: [] } })
        await agent.call({ stuck: { id: empty, why: 'There is no yarn left.' } })
      }
      if (address) await go(address)
      const row = page.locator(selector).first()
      await expect(row).toBeVisible()
      await compare(row, key ? row.locator(key).first() : row, row.locator(more ?? '[data-action-button]').first(), first, kind)
    })
  }
  await go('/new')
  const writing = page.getByRole('textbox', { name: 'Title', exact: true })
  await expect(writing).toBeVisible()
  expect(await prevented(writing)).toBe(false)
  await expect(page.getByRole('menu')).toHaveCount(0)
})
