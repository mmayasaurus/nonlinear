import type { Locator } from '@playwright/test'
import { expect, test } from './nonlinear.ts'
import { attach, file } from './real-parts.ts'

async function compare(row: Locator, focus: Locator, dots: Locator, first = 'Open in new tab') {
  const page = row.page()
  const menu = page.getByRole('menu')
  const items = menu.getByRole('menuitem')
  let lines: string[] | undefined
  for (const open of [
    () => row.dispatchEvent('contextmenu', { button: 2 }),
    async () => { await row.hover(); await dots.click() },
    () => focus.press('Shift+F10'),
    () => focus.press('Meta+k'),
  ]) {
    await open()
    await expect(items.first()).toHaveText(first)
    if (first === 'Open in new tab') {
      await expect(items.nth(1)).toHaveText('Pin to sidebar')
      await expect(items.nth(2)).toHaveText('Copy link')
    }
    if (lines) await expect(items).toHaveText(lines)
    else lines = await items.allTextContents()
    await page.keyboard.press('Escape')
    await expect(menu).toHaveCount(0)
  }
}

test('right-click, the dots, Shift F10 and Command K offer the same actions at the chosen line', async ({ nonlinear, openWindow }) => {
  const project = await nonlinear.call({ owner: { add_project: { team: 'TST', name: 'First part', goal: '', color: null, state: 'started', priority: 0, lead: null, starts_on: null, due_on: null } } })
  const issue = await file(nonlinear.call, 'Check the sketch', { project })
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
  await page.goto(new URL('/team/TST/issues?view=list', page.url()).href)
  const path = '/project/' + String(project)
  const prevented = (line: Locator) => line.evaluate((at) => !at.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })))
  expect(await prevented(page.getByRole('main'))).toBe(true)
  await expect(page.getByRole('menu')).toHaveCount(0)
  const tab = page.locator('[data-window-tab]').first()
  await compare(tab, tab, tab.locator('.tab-more'))
  for (const [kind, address, selector, key, more, first] of [
    ['sidebar', '', '.side-group li[data-actions]', 'a'],
    ['saved view', '', '.saved-links [data-actions]', 'a'],
    ['issue', '', '.issue-row[data-issue]', '', '.issue-more button'],
    ['cycle', '/team/TST/cycles', '.cycle .page-head[data-actions]', '[data-action-button]'],
    ['project', '/projects', '.projects-columns[data-project-id]', '', '.project-actions button'],
    ['milestone', path, '.step[data-actions]'],
    ['page', path + '/pages', '.docs-line[data-actions][data-tab-href]'],
    ['room', '/rooms', '.rooms-list li[data-actions]', 'a'],
    ['agent', '/crew', '.crew-row[data-actions]', '[data-action-button]'],
    ['waiting', '/waiting', '.pane-item[data-actions]'],
    ['inbox', '/inbox', '.pane-item[data-actions]'],
    ['file', '/issue/' + issue, '.files li[data-actions]', 'a'],
    ['canvas', '', '.canvas-card[data-actions], .canvas-best[data-actions], .canvas-row[data-actions]', 'a'],
    ['column', '/team/TST/issues?view=board', '.issue-column[data-actions]', '[data-action-button]', undefined, 'New issue here'],
    ['day', '/team/TST/issues?view=calendar', '.calendar-day[data-actions]', '[data-new-day]', undefined, 'New issue here'],
  ] as const) {
    await test.step(kind, async () => {
      if (address) await page.goto(new URL(address, page.url()).href)
      const row = page.locator(selector).first()
      await expect(row).toBeVisible()
      await compare(row, key ? row.locator(key).first() : row, row.locator(more ?? '[data-action-button]').first(), first)
    })
  }
  await page.goto(new URL('/new', page.url()).href)
  const writing = page.getByRole('textbox', { name: 'Title', exact: true })
  await expect(writing).toBeVisible()
  expect(await prevented(writing)).toBe(false)
  await expect(page.getByRole('menu')).toHaveCount(0)
})
