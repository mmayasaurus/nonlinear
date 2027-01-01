import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import type { NewIssue } from '../src/wire/NewIssue.ts'
import { expect, test, type Asks } from './nonlinear.ts'
import { waitForKeys } from './real-parts.ts'

// "Recent" in ⌘K: up to 8 places of any kind, newest first, without the current page, shared
// across windows, persisted in lately.json, and never written in a read-only backup copy.

const asks = (title: string): NewIssue => ({
  team: 'TST', title, description: '', kind: 'feature', area: null, priority: 0, project: null, parent: null, labels: [],
  done_means: [], touches: [], outside: false, status: null, owners: [], due_on: null, files: [],
})
const file = (call: Asks['call'], title: string) => call({ create: { issue: asks(title), anyway: true } })
const menu = (page: Page) => page.getByRole('dialog', { name: 'Command menu' })
const latelyGroup = (page: Page) => menu(page).getByRole('group', { name: 'Recent' })
const at = (page: Page) => new URL(page.url())

test('⌘K shows up to 8 places opened lately with live names, shares them across windows, and ignores quick pass-throughs', { tag: '@clock' }, async ({ browser, nonlinear, openWindow }) => {
  const first = await file(nonlinear.call, 'Dye the wool')
  const second = await file(nonlinear.call, 'Card the fleece')
  const trashed = await file(nonlinear.call, 'Sweep the shed')
  const project = await nonlinear.call({ owner: { add_project: { team: 'TST', name: 'Autumn yarn', goal: '', color: null, state: null, priority: 0, lead: null, starts_on: null, due_on: null } } })

  const doc = await nonlinear.call({ new_page: { name: 'Draft notes', text: '', project: null, parent: null, private: false } })
  const [view] = await nonlinear.call({ owner: { save_view: {
    id: 0, revision: 0, team: null, project: null, name: 'Review queue', icon: 'list', view: { v: 2, filter: [], layout: 'table' }, table: {},
  } } })

  // Seed enough places so we exceed 8 once we stay on our own pages too.
  for (const addr of [
    '/history',
    '/trash',
    '/drafts',
    `/docs?doc=${String(doc)}`,
    `/view/${String(view)}`,
    `/project/${String(project)}`,
    `/issue/${trashed}`,
    '/team/TST/issues?view=list',
    `/issue/${first}`,
  ]) {
    await nonlinear.call({ window: { keep_lately: { address: addr } } })
  }

  // It is loaded anew below, and its open line to the server breaks off then.
  const page = await openWindow({ path: `/issue/${second}`, mayComplain: true })
  await expect(page.getByRole('heading', { name: /Card the fleece/ })).toBeVisible()

  await nonlinear.call({ owner: { set_favorites: { from: [], to: [
    { id: 1, href: `/docs?doc=${String(doc)}`, name: '', position: 1, folder: null },
    { id: 2, href: `/view/${String(view)}`, name: '', position: 2, folder: null },
  ] } } })
  await expect(page.locator('.favorites-list')).toContainText('Draft notes')
  await expect(page.locator('.favorites-list .side-count')).toHaveText('3')

  // Stay less than a second on /inbox: it isn't kept.
  await page.goto(nonlinear.withKey('/inbox'))
  await page.waitForTimeout(250)
  await page.goto(nonlinear.withKey(`/issue/${second}`))
  await expect(page.getByRole('heading', { name: /Card the fleece/ })).toBeVisible()
  await page.waitForTimeout(1_200)

  // Open ⌘K with nothing typed: Lately stands first, 8 items, without the current issue.
  await page.keyboard.press('Meta+k')
  await expect(menu(page)).toBeVisible()
  const items = latelyGroup(page).getByRole('menuitem')
  await expect(items).toHaveCount(8)
  await expect(items.first()).toContainText(`${first}, Dye the wool`)
  await expect(latelyGroup(page)).toContainText('Draft notes')
  await expect(latelyGroup(page)).toContainText('Review queue')
  await expect(latelyGroup(page)).not.toContainText(second)
  await expect(latelyGroup(page)).not.toContainText('Inbox')

  // Enter on the first item goes back to the last page.
  await page.keyboard.press('Enter')
  await expect(menu(page)).toHaveCount(0)
  await expect.poll(() => at(page).pathname).toBe(`/issue/${first}`)

  // Live names & trashed items: rename the issue and project, trash one issue.
  await nonlinear.call({ edit: [{ what: { issue: first }, changes: [{ field: 'title', from: 'Dye the wool', to: 'Dye the blue wool' }] }] })
  await nonlinear.call({ edit: [{ what: { project }, changes: [{ field: 'name', from: 'Autumn yarn', to: 'Winter yarn' }] }] })
  await nonlinear.call({ owner: { trash: [{ kind: 'issue', id: trashed }] } })

  await nonlinear.call({ owner: { change_page: { page: doc, change: { rename: { from: 'Draft notes', name: 'Final notes' } } } } })
  await expect(page.locator('.favorites-list')).toContainText('Final notes')
  await expect(page.locator('.favorites-list .side-count')).toHaveText('2')
  // A second window shares the list, shows the live names, and omits what is in the trash.
  const other = await openWindow({ path: '/waiting', mayComplain: true })
  await waitForKeys(other.getByRole('heading', { name: 'Waiting on you', level: 1 }))
  await other.keyboard.press('Meta+k')
  await expect(latelyGroup(other)).toContainText(`${second}, Card the fleece`)
  await expect(latelyGroup(other)).toContainText(`${first}, Dye the blue wool`)
  await expect(latelyGroup(other)).toContainText('Winter yarn')
  await expect(latelyGroup(other)).toContainText('Final notes')
  await expect(latelyGroup(other)).not.toContainText('Sweep the shed')
  await other.keyboard.press('Escape')

  // Reload keeps the list without flickering or dropping it.
  await other.reload()
  await expect(other.getByRole('heading', { name: 'Waiting on you', level: 1 })).toBeVisible()
  await other.keyboard.press('Meta+k')
  await expect(latelyGroup(other)).toContainText(`${second}, Card the fleece`)
  await other.keyboard.press('Escape')

  await nonlinear.call({ owner: { trash: [{ kind: 'page', id: String(doc) }] } })
  await expect(other.locator('.favorites-list')).toContainText('Final notes (in Trash)')

  // The page that was loaded anew keeps itself once more, and that has to be over first.
  await other.waitForTimeout(1_200)

  // A broken file reads as empty and is only overwritten by the next page stayed on.
  const filePath = join(nonlinear.folder, 'lately.json')
  writeFileSync(filePath, '{not valid json')
  const fresh = await openWindow({ path: '/drafts' })
  await waitForKeys(fresh.getByRole('heading', { name: 'Drafts', level: 1 }))
  await fresh.keyboard.press('Meta+k')
  await expect(latelyGroup(fresh)).toHaveCount(0)
  await fresh.keyboard.press('Escape')
  expect(readFileSync(filePath, 'utf8')).toBe('{not valid json')
  await fresh.waitForTimeout(1_200)
  await expect.poll(() => readFileSync(filePath, 'utf8')).toContain('/drafts')

  // A backup copy opened to look into writes no lately.json and refuses keep_lately.
  const backups = await nonlinear.call({ window: 'backups' })
  const [snapshot] = backups.snapshots
  if (!snapshot) throw new Error('The test copy has no backup.')
  await nonlinear.call({ window: { look_inside: { backup: snapshot.dir } } })
  const copiesFile = join(nonlinear.folder, '../copies.jsonl')
  await expect.poll(() => existsSync(copiesFile) && readFileSync(copiesFile, 'utf8').endsWith('\n')).toBe(true)
  const [copy] = readFileSync(copiesFile, 'utf8').trim().split('\n').map((line) => JSON.parse(line) as { port: number; key: string })
  if (!copy) throw new Error('The backup copy did not start.')
  const inside = await browser.newPage()
  await inside.goto(`http://127.0.0.1:${String(copy.port)}/waiting#key=${copy.key}`)
  await expect(inside.getByRole('status', { name: 'About this copy' })).toBeVisible()
  await inside.waitForTimeout(1_200)
  const copyCall = (op: unknown) =>
    fetch(`http://127.0.0.1:${String(copy.port)}/v1/call`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${copy.key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ request_id: crypto.randomUUID(), place: { program: 'test', folder: '/', worktree: null, session: null }, op }),
    })
  const listed = (await (await copyCall({ window: 'lately' })).json()) as { ok: string[] }
  expect(listed.ok).toEqual([])
  expect((await copyCall({ window: { keep_lately: { address: '/waiting' } } })).status).toBe(403)
  expect(existsSync(join(nonlinear.folder, 'backups', snapshot.dir, 'lately.json'))).toBe(false)
  await inside.close()
})
