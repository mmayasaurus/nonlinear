import type { Page, Route } from '@playwright/test'
import { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
import type { NewIssue } from '../src/wire/NewIssue.ts'
import { expect, expectBigEnough, expectNoBarriers, expectNothingCutOff, looks, picture, test, type Asks, type Nonlinear } from './nonlinear.ts'
import { waitForKeys } from './real-parts.ts'

// New issue, Search, Drafts, the command menu and the list of shortcuts, as they ship, on a real
// server with a real database.

const asks = (title: string, more: Partial<NewIssue> = {}): NewIssue => ({
  team: 'TST', title, description: '', kind: 'feature', area: null, priority: 0, project: null, parent: null, labels: [],
  done_means: [], touches: [], outside: false, status: null, owners: [], due_on: null, files: [], ...more,
})
const file = (call: Asks['call'], title: string, more?: Partial<NewIssue>) => call({ create: { issue: asks(title, more), anyway: true } })
const there = (nonlinear: Nonlinear, id: string) => nonlinear.call({ view: { id } })
/** Every issue that the server has. */
const titles = async (nonlinear: Nonlinear) => (await nonlinear.call({ window: { rows: { current: { team: null } } } })).rows.map(({ title }) => title).sort()
/** The texts of all drafts that the server keeps, by the names of their parts. */
const drafts = async (nonlinear: Nonlinear) =>
  (await nonlinear.call({ window: 'drafts' })).map(({ key, value }) => [key.split('.').at(-1), (value as { text: string }).text] as const)
const kept = (nonlinear: Nonlinear, part: string) => expect.poll(async () => (await drafts(nonlinear)).filter(([name]) => name === part).map(([, text]) => text))

const dialog = (page: Page) => page.getByRole('dialog', { name: 'New issue' })
const title = (page: Page) => dialog(page).getByRole('textbox', { name: 'Title' })
const text = (page: Page) => dialog(page).getByRole('textbox', { name: 'Description' })
const search = (page: Page) => page.getByRole('searchbox', { name: 'Search everything' })
const hits = (page: Page) => page.getByRole('listbox', { name: 'Search results' }).getByRole('option')
const marked = (page: Page) => page.locator('.search-hit[data-focused]')
const menu = (page: Page) => page.getByRole('dialog', { name: 'Command menu' })
const line = (page: Page, name: string | RegExp) => menu(page).getByRole('menuitem', { name })
/** The menu opens at the same place each time, and what comes up under a pointer that rests takes no press. */
const pick = async (page: Page, name: string | RegExp) => {
  await page.mouse.move(3, 3)
  await line(page, name).click()
}
const toast = (page: Page) => page.locator('.toast')
const heading = (page: Page, name: string) => page.getByRole('heading', { name, level: 1 })
/** The bar about what isn’t saved. */
const notSaved = (page: Page) => page.locator('.not-saved-bar')
const at = (page: Page) => new URL(page.url())
/** Whatever has just come up under a pointer that hasn't moved takes no press. */
const press = async (page: Page, name: string | RegExp, within = page.locator('body')) => {
  await page.mouse.move(3, 3)
  await within.getByRole('button', { name }).click()
}
const isThere = (page: Page) => waitForKeys(heading(page, 'Drafts').or(search(page)))
async function openNew(page: Page) {
  await isThere(page)
  await page.keyboard.press('c')
  await expect(title(page)).toBeFocused()
}
/** The Mac's window to choose files gives these. */
async function attach(page: Page, name: string, words = `The words of ${name}`) {
  const chooser = page.waitForEvent('filechooser')
  await press(page, 'Attach', dialog(page))
  await (await chooser).setFiles({ name, mimeType: 'text/plain', buffer: Buffer.from(words) })
}
/** The files on their way into the draft that is open. */
const coming = (page: Page) => dialog(page).locator('.files-going > li')
const UNCLEAR = 'Nonlinear can’t confirm yet whether the issue was created.'
const isFiling = (route: Route) => (route.request().postData() ?? '').includes('file_issue')
/** A window at Drafts, which has nothing that takes a letter. */
const start = { path: '/drafts' } as const

test.describe('New issue', () => {
  test('on the page of a team it begins in that team, by the button, the sidebar and the key', async ({ nonlinear, openWindow }) => {
    await nonlinear.call({ owner: { add_team: { prefix: 'WEB', name: 'Website' } } })
    await nonlinear.call({ window: { set_pref: { key: 'new.last', value: { team: 'TST', project: null } } } })
    const ways = {
      button: (page: Page) => page.getByRole('main').getByRole('button', { name: 'New issue', exact: true }).first().click(),
      sidebar: (page: Page) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'New issue', exact: true }).click(),
      'sidebar by Enter': (page: Page) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'New issue', exact: true }).press('Enter'),
      key: (page: Page) => page.keyboard.press('c'),
    }
    for (const way of Object.values(ways)) {
      const page = await openWindow({ path: '/team/WEB/issues' })
      await expect(page.getByText('Nothing here yet')).toBeVisible()
      // What has just opened rests the keys for a moment.
      await page.waitForTimeout(500)
      await way(page)
      await expect(title(page)).toBeVisible()
      await expect(dialog(page).getByRole('button', { name: /Website/ })).toBeVisible()
    }
    // With a title, from the command menu.
    const page = await openWindow({ path: '/team/WEB/issues' })
    await expect(page.getByText('Nothing here yet')).toBeVisible()
    await page.waitForTimeout(500)
    await page.keyboard.press('Meta+k')
    await page.keyboard.type('Dye the wool')
    await pick(page, /New issue called/)
    await expect(title(page)).toHaveValue('Dye the wool')
    await expect(dialog(page).getByRole('button', { name: /Website/ })).toBeVisible()
  })

  test('all that is written, picked and attached is filed once, and the window closes', async ({ nonlinear, openWindow }) => {
    await nonlinear.call({ owner: { add_team: { prefix: 'WEB', name: 'Website' } } })
    const project = await nonlinear.call({ owner: { add_project: { team: 'WEB', name: 'Wool', goal: '', color: null, state: null, priority: 0, lead: null, starts_on: null, due_on: null } as never } })
    const page = await openWindow(start)
    await isThere(page)
    await openNew(page)
    expect(at(page).pathname).toBe('/new')
    await page.keyboard.type('Dye the wool')
    await page.keyboard.press('Enter')
    await page.keyboard.type('Blue, and not too dark')
    await dialog(page).getByRole('button', { name: /^Team/ }).or(dialog(page).getByRole('button', { name: /Test/ })).first().click()
    await page.getByRole('option', { name: /Website/ }).click()
    await press(page, /^List the requirements/, dialog(page))
    await page.keyboard.type('It is blue')
    await page.keyboard.press('Enter')
    await page.keyboard.type('It is dry')
    for (const [button, choice] of [['Project', 'Wool'], ['Priority', 'High'], ['Owner', 'You']] as const) {
      await press(page, new RegExp(`${button}$`), dialog(page))
      await page.mouse.move(3, 3)
      await page.getByRole('option', { name: choice }).click()
      if (button === 'Owner') await page.keyboard.press('Escape')
    }
    await attach(page, 'colors.txt')
    await expect(dialog(page).getByRole('list', { name: 'Files' })).toContainText('colors.txt')
    // Two presses are one issue.
    await page.keyboard.press('Meta+Enter')
    await page.keyboard.press('Meta+Enter')
    await expect(dialog(page)).toHaveCount(0)
    await expect(toast(page)).toContainText('Created WEB-1.')
    expect(await there(nonlinear, 'WEB-1')).toMatchObject({
      title: 'Dye the wool', description: 'Blue, and not too dark', priority: 2, owners: ['owner'], project,
      done_means: [{ text: 'It is blue' }, { text: 'It is dry' }], attachments: [{ name: 'colors.txt' }],
    })
    expect(await titles(nonlinear)).toEqual(['Dye the wool'])
    await expect.poll(() => drafts(nonlinear)).toEqual([])
    // Where it was opened, with no step more in the history.
    expect(at(page).pathname).toBe('/drafts')

    // The last team and project are remembered, also by a new window.
    const later = await openWindow(start)
    await openNew(later)
    await expect(dialog(later).getByRole('button', { name: /Website/ })).toBeVisible()
    await expect(dialog(later).getByRole('button', { name: /Project/ })).toContainText('Wool')
    // And it can be taken back.
    await toast(page).getByRole('button', { name: 'Undo' }).click()
    await expect.poll(() => titles(nonlinear)).toEqual([])
  })

  test('what is typed survives Esc, a reload in the middle of a word, another window, and the end of the server', async ({ nonlinear, openWindow }) => {
    const page = await openWindow({ ...start, mayComplain: true })
    await isThere(page)
    await openNew(page)
    await page.keyboard.type('Dye the w')
    await page.keyboard.press('Escape')
    await expect(dialog(page)).toHaveCount(0)
    await expect(page).toHaveURL(/\/drafts$/)
    await openNew(page)
    await expect(title(page)).toHaveValue('Dye the w')
    await page.keyboard.type('ool bl')
    await page.reload()
    await expect(title(page)).toHaveValue('Dye the wool bl')
    await page.keyboard.type('ue')
    await kept(nonlinear, 'title').toEqual(['Dye the wool blue'])
    await page.context().close()
    await nonlinear.kill()
    await nonlinear.startAgain()
    const later = await openWindow(start)
    await expect(later.getByRole('listitem', { name: 'Dye the wool blue' })).toBeVisible()
    await openNew(later)
    await expect(title(later)).toHaveValue('Dye the wool blue')
  })

  test('two windows write in the same draft at once, and nothing of either is lost', async ({ nonlinear, openWindow }) => {
    // What one of them saves over the other is a no, and the window puts both together.
    const mayComplain = true
    const [one, other] = [await openWindow({ ...start, mayComplain }), await openWindow({ ...start, mayComplain })]
    await isThere(other)
    await openNew(one)
    await one.keyboard.type('Dye')
    await kept(nonlinear, 'title').toEqual(['Dye'])
    await press(other, 'Resume draft')
    await expect(title(other)).toHaveValue('Dye')
    await Promise.all([
      (async () => { await text(one).focus(); await one.keyboard.type('From the first window') })(),
      (async () => { await text(other).focus(); await other.keyboard.type('From the second window') })(),
    ])
    for (const page of [one, other]) {
      await expect(text(page)).toHaveValue(/From the first window/)
      await expect(text(page)).toHaveValue(/From the second window/)
    }
    expect(await text(one).inputValue()).toBe(await text(other).inputValue())
    // One of them files it. The other one has an empty draft then, and nothing is filed twice.
    await one.keyboard.press('Meta+Enter')
    await expect(dialog(one)).toHaveCount(0)
    await expect(title(other)).toHaveValue('')
    await expect(dialog(other).getByRole('button', { name: 'Create issue' })).toBeDisabled()
    expect(await titles(nonlinear)).toEqual(['Dye'])
  })

  test('an answer that gets lost on its way files nothing twice', async ({ nonlinear, openWindow }) => {
    const page = await openWindow({ ...start, mayComplain: true, causes: [/^info: Web Inspector blocked /] })
    await isThere(page)
    await openNew(page)
    await page.keyboard.type('Dye the wool')
    await kept(nonlinear, 'title').toEqual(['Dye the wool'])
    // The server files it, and its answer never arrives: twice.
    let lost = 0
    await page.route('**/v1/call', async (route) => {
      if (!(route.request().postData() ?? '').includes('file_issue') || lost >= 2) return route.fallback()
      lost += 1
      await route.fetch()
      await route.abort()
    })
    await page.keyboard.press('Meta+Enter')
    await expect(dialog(page)).toHaveCount(0)
    expect(lost).toBe(2)
    await expect(toast(page)).toContainText('Created TST-1.')
    expect(await titles(nonlinear)).toEqual(['Dye the wool'])
    await expect.poll(() => drafts(nonlinear)).toEqual([])
  })

  test('after a fault the next press finds out, and what it filed itself doesn’t count as another one', async ({ nonlinear, openWindow }) => {
    const page = await openWindow({ ...start, mayComplain: true, causes: [/./] })
    await openNew(page)
    await page.keyboard.type('Dye the wool dark blue')
    await kept(nonlinear, 'title').toEqual(['Dye the wool dark blue'])
    // The server files it, and breaks before it says so.
    let faults = 0
    await page.route('**/v1/call', async (route) => {
      if (!isFiling(route) || faults > 0) return route.fallback()
      faults += 1
      await route.fetch()
      await route.fulfill({ status: 500, json: { message: 'It broke.', detail: null, life: null } })
    })
    await page.keyboard.press('Meta+Enter')
    await expect(dialog(page).getByText(UNCLEAR)).toBeVisible()
    await expect(dialog(page).getByText('It wasn’t filed.')).toHaveCount(0)
    // By now it stands there as a likely copy of itself.
    await expect(dialog(page).getByText('This issue may already exist')).toBeVisible()
    await page.keyboard.press('Meta+Enter')
    await expect(dialog(page)).toHaveCount(0)
    await expect(toast(page)).toContainText('Created TST-1.')
    expect(await titles(nonlinear)).toEqual(['Dye the wool dark blue'])
    await expect.poll(() => drafts(nonlinear)).toEqual([])
  })

  test('loaded anew in the middle, it says so, and the next press files nothing twice', async ({ nonlinear, openWindow }) => {
    const page = await openWindow({ ...start, mayComplain: true, causes: [/./] })
    await openNew(page)
    await page.keyboard.type('Dye the wool')
    await kept(nonlinear, 'title').toEqual(['Dye the wool'])
    // It is filed, and the page is gone before the answer.
    let isDone = false
    await page.route('**/v1/call', async (route) => {
      if (!isFiling(route) || isDone) return route.fallback()
      await route.fetch()
      isDone = true
    })
    await page.keyboard.press('Meta+Enter')
    await expect.poll(() => isDone).toBe(true)
    await page.reload()
    await expect(title(page)).toHaveValue('Dye the wool')
    await expect(dialog(page).getByText(UNCLEAR)).toBeVisible()
    await title(page).focus()
    await page.keyboard.press('Meta+Enter')
    await expect(toast(page)).toContainText('Created TST-1.')
    expect(await titles(nonlinear)).toEqual(['Dye the wool'])
    await expect.poll(() => drafts(nonlinear)).toEqual([])
  })

  test('two windows press at once: one issue, and the other window hears which one', async ({ nonlinear, openWindow }) => {
    const mayComplain = true
    const [one, other] = [await openWindow({ ...start, mayComplain }), await openWindow({ ...start, mayComplain })]
    await isThere(other)
    await openNew(one)
    await one.keyboard.type('Dye the wool')
    await kept(nonlinear, 'title').toEqual(['Dye the wool'])
    await press(other, 'Resume draft')
    await expect(title(other)).toHaveValue('Dye the wool')
    await Promise.all([one, other].map((page) => page.keyboard.press('Meta+Enter')))
    const heard = [one, other].map((page) => toast(page).filter({ hasText: 'TST-1 was already created in another window.' }))
    await expect.poll(async () => (await Promise.all(heard.map((said) => said.count()))).reduce((sum, count) => sum + count)).toBe(1)
    for (const page of [one, other]) await expect(page.getByRole('alert').filter({ hasText: 'It wasn’t filed.' })).toHaveCount(0)
    expect(await titles(nonlinear)).toEqual(['Dye the wool'])
  })

  test('a file that comes too late makes no draft that nobody wrote, and says what became of it', async ({ nonlinear, openWindow }) => {
    const page = await openWindow({ ...start, mayComplain: true })
    let come: () => void = () => undefined
    let isComing = 0
    await page.route('**/v1/blobs', async (route) => {
      isComing += 1
      await new Promise<void>((resolve) => { come = resolve })
      return route.fallback()
    })
    await openNew(page)
    await page.keyboard.type('Dye the wool')
    await kept(nonlinear, 'title').toEqual(['Dye the wool'])
    await attach(page, 'colors.txt')
    await expect.poll(() => isComing).toBe(1)
    await title(page).focus()
    await page.keyboard.press('Escape')
    await expect(dialog(page)).toHaveCount(0)
    await press(page, /^Discard draft/)
    await expect.poll(() => drafts(nonlinear)).toEqual([])
    come()
    await expect(toast(page).filter({ hasText: '“colors.txt” wasn’t attached.' })).toContainText('The draft for this file is no longer available.')
    await expect(page.getByRole('list', { name: 'Drafts' }).getByRole('listitem')).toHaveCount(0)
    expect(await drafts(nonlinear)).toEqual([])
    // And if another window has filed it meanwhile.
    await openNew(page)
    await page.keyboard.type('Card the fleece')
    await kept(nonlinear, 'title').toEqual(['Card the fleece'])
    await attach(page, 'fleece.txt')
    await expect.poll(() => isComing).toBe(2)
    const other = await openWindow(start)
    await press(other, 'Resume draft')
    await expect(title(other)).toHaveValue('Card the fleece')
    await other.keyboard.press('Meta+Enter')
    await expect(toast(other)).toContainText('Created TST-1.')
    await expect(title(page)).toHaveValue('')
    come()
    // New issue is open at that very draft, so it stands there.
    await expect(coming(page)).toContainText('TST-1 was filed meanwhile. Attach it there.')
    expect(await drafts(nonlinear)).toEqual([])
  })

  test('a file shows how far it is, can be stopped, and tried again if it was refused', async ({ nonlinear, openWindow }) => {
    const page = await openWindow({ ...start, mayComplain: true })
    let isHeld = true
    let hasNo = false
    await page.route('**/v1/blobs', async (route) => {
      if (hasNo) return route.fulfill({ status: 507, json: { message: 'The disk is full.', detail: null, life: null } })
      await expect.poll(() => isHeld, { timeout: 20_000 }).toBe(false)
      return route.fallback()
    })
    await openNew(page)
    await page.keyboard.type('Dye the wool')
    await attach(page, 'colors.txt')
    await expect(coming(page)).toHaveCount(1)
    // Nothing is filed without a file that is on its way.
    await expect(dialog(page).getByRole('button', { name: 'Create issue' })).toHaveAttribute('aria-disabled', 'true')
    await press(page, 'Stop colors.txt', dialog(page))
    await expect(coming(page)).toContainText('Stopped, so it isn’t attached')
    await expect(dialog(page).getByRole('list', { name: 'Files' })).toHaveCount(0)
    isHeld = false
    hasNo = true
    await attach(page, 'fleece.txt')
    await expect(coming(page)).toHaveText(/fleece\.txt.*The disk is full\./)
    hasNo = false
    // It is said here, and nowhere else.
    await expect(toast(page)).toHaveCount(0)
    await press(page, 'Try again: fleece.txt', dialog(page))
    await expect(dialog(page).getByRole('list', { name: 'Files' }).getByRole('listitem')).toHaveText(['fleece.txt'])
    await expect(coming(page)).toHaveCount(0)
    await title(page).focus()
    await page.keyboard.press('Meta+Enter')
    await expect(toast(page)).toContainText('Created TST-1.')
    expect((await there(nonlinear, 'TST-1')).attachments.map(({ name }) => name)).toEqual(['fleece.txt'])
  })

  test('two files with the same contents and other names are both on the issue', async ({ nonlinear, openWindow }) => {
    const page = await openWindow(start)
    await openNew(page)
    await page.keyboard.type('Dye the wool')
    const files = dialog(page).getByRole('list', { name: 'Files' }).getByRole('listitem')
    await attach(page, 'notes.txt', 'The same')
    await expect(files).toHaveText(['notes.txt'])
    await attach(page, 'copy of notes.txt', 'The same')
    await expect(files).toHaveText(['notes.txt', 'copy of notes.txt'])
    await title(page).focus()
    await page.keyboard.press('Meta+Enter')
    await expect(toast(page)).toContainText('Created TST-1.')
    expect((await there(nonlinear, 'TST-1')).attachments.map(({ name }) => name).sort()).toEqual(['copy of notes.txt', 'notes.txt'])
  })

  const intoTrash = (nonlinear: Nonlinear, id: string) => nonlinear.call({ owner: { trash: [{ kind: 'issue', id }] } })

  test('what was filed before a fault and is in the trash by now is filed anew with the next press', async ({ nonlinear, openWindow }) => {
    const page = await openWindow({ ...start, mayComplain: true, causes: [/./] })
    await openNew(page)
    await page.keyboard.type('Dye the wool')
    await kept(nonlinear, 'title').toEqual(['Dye the wool'])
    let faults = 0
    await page.route('**/v1/call', async (route) => {
      if (!isFiling(route) || faults > 0) return route.fallback()
      faults += 1
      await route.fetch()
      await route.fulfill({ status: 500, json: { message: 'It broke.', detail: null, life: null } })
    })
    await page.keyboard.press('Meta+Enter')
    await expect(dialog(page).getByText(UNCLEAR)).toBeVisible()
    await intoTrash(nonlinear, 'TST-1')
    await title(page).focus()
    await page.keyboard.press('Meta+Enter')
    await expect(dialog(page)).toHaveCount(0)
    await expect(toast(page)).toContainText('Created TST-2.')
    expect(await titles(nonlinear)).toEqual(['Dye the wool'])
    await expect.poll(() => drafts(nonlinear)).toEqual([])
  })

  test('loaded anew, the same title written again files anew what is in the trash by now', async ({ nonlinear, openWindow }) => {
    const page = await openWindow({ ...start, mayComplain: true, causes: [/./] })
    await openNew(page)
    await page.keyboard.type('Dye the wool')
    await kept(nonlinear, 'title').toEqual(['Dye the wool'])
    let isDone = false
    await page.route('**/v1/call', async (route) => {
      if (!isFiling(route) || isDone) return route.fallback()
      await route.fetch()
      isDone = true
    })
    await page.keyboard.press('Meta+Enter')
    await expect.poll(() => isDone).toBe(true)
    await page.reload()
    await expect(dialog(page).getByText(UNCLEAR)).toBeVisible()
    await title(page).fill('')
    await intoTrash(nonlinear, 'TST-1')
    await title(page).fill('Dye the wool')
    await page.keyboard.press('Meta+Enter')
    await expect(toast(page)).toContainText('Created TST-2.')
    expect(await titles(nonlinear)).toEqual(['Dye the wool'])
    await expect.poll(() => drafts(nonlinear)).toEqual([])
  })

  test('without the server New issue says itself that it is only in this window, and nobody says it again', async ({ nonlinear, openWindow }) => {
    const page = await openWindow({ ...start, mayComplain: true })
    await openNew(page)
    await nonlinear.stop()
    await page.keyboard.type('Dye the wool')
    await expect(dialog(page).getByText('Only in this window until Nonlinear responds')).toBeVisible()
    await page.waitForTimeout(1_000)
    await expect(notSaved(page)).toHaveCount(0)
    await title(page).focus()
    await page.keyboard.press('Escape')
    await expect(dialog(page)).toHaveCount(0)
    // Nobody else says it now. It is one title, so it is one line, and called what it is.
    await expect(notSaved(page)).toContainText('1 change is only in this window until Nonlinear responds')
    await press(page, 'Review change', notSaved(page))
    const list = page.getByRole('dialog').filter({ hasText: 'The title of a new issue' })
    await expect(list).toContainText('Dye the wool')
    await expect(list).not.toContainText(/settings|team TST/)
    await page.keyboard.press('Escape')
    await expect(list).toHaveCount(0)
    await nonlinear.startAgain()
    await kept(nonlinear, 'title').toEqual(['Dye the wool'])
    await expect(notSaved(page)).toHaveCount(0)
  })

  test('a sub-issue is begun on the page of its issue, and belongs to it', async ({ nonlinear, openWindow }) => {
    const parent = await file(nonlinear.call, 'Dye the wool')
    const page = await openWindow({ path: `/issue/${parent}`, mayComplain: true })
    await press(page, 'Add a sub-issue')
    await expect(dialog(page).getByRole('heading', { name: `Sub-issue of ${parent} in` })).toBeVisible()
    await page.keyboard.type('Buy the dye')
    await page.keyboard.press('Meta+Enter')
    await expect(toast(page)).toContainText('Created TST-2.')
    expect(await there(nonlinear, 'TST-2')).toMatchObject({ title: 'Buy the dye', parent })
    // The next one belongs to nothing.
    await expect(dialog(page)).toHaveCount(0)
    // It closed by itself, so the keys rest for a moment.
    await page.waitForTimeout(500)
    await page.keyboard.press('c')
    await expect(dialog(page).getByRole('heading', { name: 'New issue in' })).toBeVisible()
  })

  test('a sub-issue of an issue finished 15 days ago keeps that issue’s team and project, also over a reload', async ({ nonlinear, openWindow }) => {
    await nonlinear.call({ owner: { add_team: { prefix: 'WEB', name: 'Website' } } })
    const wool = await nonlinear.call({ owner: { add_project: { team: 'WEB', name: 'Wool', goal: '', color: null, state: null, priority: 0, lead: null, starts_on: null, due_on: null } as never } })
    const yarn = await nonlinear.call({ owner: { add_project: { team: 'TST', name: 'Yarn', goal: '', color: null, state: null, priority: 0, lead: null, starts_on: null, due_on: null } as never } })
    const parent = await file(nonlinear.call, 'Dye the wool', { team: 'WEB', project: wool })
    const statuses = (await nonlinear.call({ window: 'basics' })).teams.find(({ prefix }) => prefix === 'WEB')?.statuses ?? []
    const [todo, done] = ['todo', 'done'].map((kind) => statuses.find((one) => one.kind === kind)?.id ?? 0)
    await nonlinear.call({ edit: [{ what: { issue: parent }, changes: [{ field: 'status', from: todo ?? 0, to: done ?? 0 }] }] })
    // 15 days ago, so the store doesn't keep its row among the current ones.
    await nonlinear.stop()
    const database = new DatabaseSync(join(nonlinear.folder, 'nonlinear.db'), { timeout: 5_000 })
    database.prepare('UPDATE issues SET finished_at = finished_at - ?').run(15 * 24 * 60 * 60_000)
    database.close()
    await nonlinear.startAgain()
    expect((await nonlinear.call({ window: { rows: { current: { team: null } } } })).rows.map(({ id }) => id)).not.toContain(parent)
    // Last filed elsewhere, in another team and project.
    await nonlinear.call({ window: { set_pref: { key: 'new.last', value: { team: 'TST', project: yarn } } } })

    const page = await openWindow({ path: `/issue/${parent}`, mayComplain: true })
    await expect(page.getByRole('button', { name: `More about ${parent}` })).toBeVisible()
    await press(page, 'Add a sub-issue')
    await expect(dialog(page).getByRole('heading', { name: `Sub-issue of ${parent} in` })).toBeVisible()
    await expect(dialog(page).getByRole('button', { name: /Website/ })).toBeVisible()
    await expect(dialog(page).getByRole('button', { name: /Project/ })).toContainText('Wool')

    // Type and erase so only its picks are kept, reload, and check that C begins a blank issue.
    await page.keyboard.type('Buy')
    await kept(nonlinear, 'title').toEqual(['Buy'])
    await title(page).fill('')
    await kept(nonlinear, 'title').toEqual([])
    await kept(nonlinear, 'picks').toEqual([`team WEB\nproject ${String(wool)}\nparent ${parent}`])
    await page.reload()
    await expect(dialog(page).getByRole('heading', { name: `Sub-issue of ${parent} in` })).toBeVisible()
    await expect(dialog(page).getByRole('button', { name: /Website/ })).toBeVisible()
    await expect(dialog(page).getByRole('button', { name: /Project/ })).toContainText('Wool')
    await expect(title(page)).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(page.locator('.veil')).toHaveCount(0)
    await expect.poll(() => at(page).pathname).not.toBe('/new')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await page.keyboard.press('c')
    await expect(dialog(page).getByRole('heading', { name: 'New issue in' })).toBeVisible()
    await expect(dialog(page).getByRole('button', { name: /Test/ })).toBeVisible()
    await expect(dialog(page).getByRole('button', { name: /Project/ })).toContainText('Yarn')
    await page.keyboard.press('Escape')
    await expect(page.locator('.veil')).toHaveCount(0)

    // Reopen from the old issue, reload while untouched, and file it in WEB / Wool.
    const again = await openWindow({ path: `/issue/${parent}`, mayComplain: true })
    await expect(again.getByRole('button', { name: `More about ${parent}` })).toBeVisible()
    await press(again, 'Add a sub-issue')
    await expect(dialog(again).getByRole('heading', { name: `Sub-issue of ${parent} in` })).toBeVisible()
    await expect(dialog(again).getByRole('button', { name: /Website/ })).toBeVisible()
    await expect(dialog(again).getByRole('button', { name: /Project/ })).toContainText('Wool')
    await again.reload()
    await expect(dialog(again).getByRole('heading', { name: `Sub-issue of ${parent} in` })).toBeVisible()
    await expect(dialog(again).getByRole('button', { name: /Website/ })).toBeVisible()
    await expect(dialog(again).getByRole('button', { name: /Project/ })).toContainText('Wool')
    await title(again).focus()
    await again.keyboard.type('Buy the dye')
    await again.keyboard.press('Meta+Enter')
    await expect(dialog(again)).toHaveCount(0)
    await expect(toast(again)).toContainText('Created WEB-2.')
    expect(await there(nonlinear, 'WEB-2')).toMatchObject({ team: 'WEB', project: wool, parent, title: 'Buy the dye' })
  })

  test('C begins an issue that belongs to nothing, also after a sub-issue in which nobody wrote', async ({ nonlinear, openWindow }) => {
    const parent = await file(nonlinear.call, 'Dye the wool')
    const page = await openWindow({ path: `/issue/${parent}`, mayComplain: true })
    const isSub = () => expect(dialog(page).getByRole('heading', { name: `Sub-issue of ${parent} in` })).toBeVisible()
    const leave = async () => {
      await page.keyboard.press('Escape')
      await expect(page.locator('.veil')).toHaveCount(0)
      await expect.poll(() => at(page).pathname).toBe(`/issue/${parent}`)
    }
    await press(page, 'Add a sub-issue')
    await isSub()
    await leave()
    await page.keyboard.press('c')
    await expect(title(page)).toBeFocused()
    await page.keyboard.type('Buy a new kettle')
    await page.keyboard.press('Meta+Enter')
    await expect(toast(page)).toContainText('Created TST-2.')
    expect(await there(nonlinear, 'TST-2')).toMatchObject({ title: 'Buy a new kettle', parent: null })
    await expect(page.locator('.veil')).toHaveCount(0)
    await page.waitForTimeout(500)
    // And after a sub-issue that was filed with "Create another".
    await press(page, 'Add a sub-issue')
    await isSub()
    await dialog(page).getByRole('switch', { name: 'Create another' }).click({ force: true })
    await title(page).focus()
    await page.keyboard.type('Buy the dye')
    await page.keyboard.press('Meta+Enter')
    await expect(dialog(page).getByText('TST-3 is filed')).toBeVisible()
    await isSub()
    await leave()
    await page.keyboard.press('c')
    await expect(title(page)).toBeFocused()
    await page.keyboard.type('Buy a second kettle')
    await page.keyboard.press('Meta+Enter')
    await expect(dialog(page).getByText('TST-4 is filed')).toBeVisible()
    expect((await there(nonlinear, 'TST-3')).parent).toBe(parent)
    expect((await there(nonlinear, 'TST-4')).parent).toBe(null)
  })

  test('another draft that is opened in a sub-issue is still open when the page is loaded anew', async ({ nonlinear, openWindow }) => {
    const parent = await file(nonlinear.call, 'Dye the wool')
    const page = await openWindow({ path: `/issue/${parent}`, mayComplain: true })
    await waitForKeys(page.getByRole('button', { name: `More about ${parent}` }))
    await page.keyboard.press('c')
    await expect(title(page)).toBeFocused()
    await page.keyboard.type('Buy a new kettle')
    await kept(nonlinear, 'title').toEqual(['Buy a new kettle'])
    await page.keyboard.press('Escape')
    await expect(page.locator('.veil')).toHaveCount(0)
    await expect.poll(() => at(page).pathname).toBe(`/issue/${parent}`)
    await press(page, 'Add a sub-issue')
    await expect(title(page)).toHaveValue('')
    await press(page, '1 draft', dialog(page))
    await page.mouse.move(6, 6)
    await page.getByRole('dialog', { name: 'Drafts' }).getByRole('button', { name: /^Buy a new kettle/ }).click()
    await expect(title(page)).toHaveValue('Buy a new kettle')
    // The first Esc would only be for the list of drafts while that goes.
    await expect(page.locator('.pop')).toHaveCount(0)
    // Esc still leads to where it was opened.
    await page.keyboard.press('Escape')
    await expect(page.locator('.veil')).toHaveCount(0)
    await expect.poll(() => at(page).pathname).toBe(`/issue/${parent}`)
    await press(page, 'Add a sub-issue')
    await press(page, '1 draft', dialog(page))
    await page.mouse.move(6, 6)
    await page.getByRole('dialog', { name: 'Drafts' }).getByRole('button', { name: /^Buy a new kettle/ }).click()
    await expect(title(page)).toHaveValue('Buy a new kettle')
    await page.reload()
    await expect(title(page)).toHaveValue('Buy a new kettle')
    await expect(dialog(page).getByRole('heading', { name: 'New issue in' })).toBeVisible()
  })

  test('if the server goes away in the middle, the fields wake up, say what is known, and lose nothing', async ({ nonlinear, openWindow }) => {
    const page = await openWindow({ ...start, mayComplain: true, causes: [/^info: Web Inspector blocked /] })
    await isThere(page)
    await openNew(page)
    await page.keyboard.type('Dye the wool')
    await kept(nonlinear, 'title').toEqual(['Dye the wool'])
    let isHeld = false
    await page.route('**/v1/call', async (route) => {
      if (!(route.request().postData() ?? '').includes('file_issue')) return route.fallback()
      isHeld = true
      await nonlinear.kill()
      await route.abort()
      await page.unroute('**/v1/call')
    })
    await page.keyboard.press('Meta+Enter')
    await expect.poll(() => isHeld).toBe(true)
    await expect(dialog(page).getByText(UNCLEAR)).toBeVisible()
    await title(page).press('End')
    await page.keyboard.type(' twice')
    await expect(title(page)).toHaveValue('Dye the wool twice')
    await page.keyboard.press('Meta+Enter')
    await nonlinear.startAgain()
    await expect(toast(page).filter({ hasText: 'Created TST-1.' })).toContainText('Later edits are still in your draft.')
    expect(await titles(nonlinear)).toEqual(['Dye the wool'])
    await expect(title(page)).toHaveValue('Dye the wool twice')
    await kept(nonlinear, 'title').toEqual(['Dye the wool twice'])
  })

  test('while it is being filed the keys go nowhere, and a no that comes late is said in the window', async ({ nonlinear, openWindow }) => {
    const page = await openWindow({ ...start, mayComplain: true })
    await isThere(page)
    const holds: (() => void)[] = []
    let says: string | undefined
    await page.route('**/v1/call', async (route) => {
      if (!(route.request().postData() ?? '').includes('file_issue')) return route.fallback()
      await new Promise<void>((go) => holds.push(go))
      if (says === undefined) return route.fallback()
      await route.fulfill({ status: 400, json: { message: says, detail: null, life: null } })
    })
    await openNew(page)
    await page.keyboard.type('Dye the wool')
    await page.keyboard.press('Meta+Enter')
    await expect(dialog(page).getByText('Creating the issue. You can continue writing when Nonlinear responds.')).toBeVisible()
    await page.keyboard.type(' / ? g d')
    await expect(title(page)).toHaveValue('Dye the wool')
    says = 'The server says no to this one.'
    holds.shift()?.()
    await expect(dialog(page).getByRole('alert')).toContainText('It wasn’t filed. The server says no to this one.')
    await expect(title(page)).toBeFocused()
    // It goes with the next letter.
    await page.keyboard.type('s')
    await expect(dialog(page).getByRole('alert')).toHaveCount(0)
    // Closed before the no comes: a message at the edge says it, and the words are among the drafts.
    await page.keyboard.press('Meta+Enter')
    await expect.poll(() => holds.length).toBe(1)
    await page.keyboard.press('Escape')
    await expect(dialog(page)).toHaveCount(0)
    holds.shift()?.()
    await expect(toast(page)).toContainText('It wasn’t filed.')
    await expect(page.getByRole('listitem', { name: 'Dye the wools' })).toContainText('It wasn’t taken: The server says no to this one.')
    // And the answer closes it only once, with the rest of a word on its way.
    says = undefined
    await openNew(page)
    await page.keyboard.press('Meta+Enter')
    await expect.poll(() => holds.length).toBe(1)
    holds.shift()?.()
    await page.keyboard.type('c/?c/?', { delay: 30 })
    await expect(dialog(page)).toHaveCount(0)
    await expect.poll(() => at(page).pathname).toBe('/drafts')
    await expect(heading(page, 'Drafts')).toBeVisible()
    expect(await titles(nonlinear)).toEqual(['Dye the wools'])
  })

  test('what an agent files meanwhile shows as a likely copy, and only a second look files it all the same', async ({ nonlinear, openWindow }) => {
    const page = await openWindow({ ...start, mayComplain: true })
    await isThere(page)
    await openNew(page)
    await page.keyboard.type('Dye the wool dark blue')
    const agent = await nonlinear.asAgent('agent-a')
    // Its answer for this title comes only after the press.
    await page.route('**/v1/call', (route) => ((route.request().postData() ?? '').includes('"alike"') ? new Promise((go) => setTimeout(go, 1_500)).then(() => route.fallback()) : route.fallback()))
    await file(agent.call, 'Dye the wool dark blue')
    await page.keyboard.press('Meta+Enter')
    await expect(dialog(page).getByRole('alert')).toContainText('This issue may already exist.')
    await expect(dialog(page).getByText('This issue may already exist')).toBeVisible()
    await expect(dialog(page).locator('.new-issue-alike')).toContainText('TST-1')
    expect(await titles(nonlinear)).toHaveLength(1)
    await page.keyboard.press('Meta+Enter')
    await expect(toast(page)).toContainText('Created TST-2.')
  })

  test('"Create another": the next one begins at once with its title, and what was filed is said above it', async ({ nonlinear, openWindow }) => {
    const page = await openWindow(start)
    await isThere(page)
    await openNew(page)
    await dialog(page).getByText('Create another').click()
    await title(page).focus()
    for (const name of ['Dye the wool', 'Card the fleece', 'Spin the yarn']) {
      await page.keyboard.type(name)
      // One after the other: while the one before is on its way, the button works, and a press does nothing.
      await expect(dialog(page).getByRole('button', { name: 'Create issue' })).not.toHaveAttribute('data-pending', 'true')
      await page.keyboard.press('Meta+Enter')
      await expect(title(page)).toHaveValue('')
      await expect(title(page)).toBeFocused()
    }
    await expect(dialog(page).getByText('TST-3 is filed,')).toBeVisible()
    expect(await titles(nonlinear)).toEqual(['Card the fleece', 'Dye the wool', 'Spin the yarn'])
    await page.keyboard.press('Escape')
    await expect.poll(() => drafts(nonlinear)).toEqual([])
  })
})

test.describe('Search', () => {
  const words = async (nonlinear: Nonlinear) => {
    const agent = await nonlinear.asAgent('agent-a')
    for (const name of ['Dye the wool', 'Card the wool', 'Wash the wool', 'Count the sheep']) await file(nonlinear.call, name)
    await agent.call({ comment: { id: 'TST-4', body: 'They gave a lot of wool' } })
  }

  test('a search result opens the matching fact in Shared brain', async ({ nonlinear, openWindow }) => {
    const project = await nonlinear.call({ owner: { add_project: { team: 'TST', name: 'Wool', goal: '', color: null, state: null, priority: 0, lead: null, starts_on: null, due_on: null } } })
    const learn = (text: string) => nonlinear.call({ learn: { project, kind: 'learned', text, source: null } })
    const id = await learn('Use cold water.')
    await learn('Allow time to dry.')
    const page = await openWindow({ path: '/search?words=cold' })
    await hits(page).filter({ hasText: 'cold' }).click()
    const found = page.locator('.brain-lines > [data-match]')
    await expect(found).toHaveAttribute('data-key', String(id))
    await expect(found).toBeFocused()
    await expect(found).toBeInViewport()
  })

  test('hits come from the core, the words stand in the address, and it leads back to the same line', async ({ nonlinear, openWindow }) => {
    await words(nonlinear)
    // The reload breaks what is on its way.
    const page = await openWindow({ ...start, mayComplain: true })
    await isThere(page)
    await page.keyboard.press('/')
    await expect(search(page)).toBeFocused()
    await page.keyboard.type('wool')
    await expect(hits(page)).toHaveCount(4)
    await expect.poll(() => at(page).search).toBe('?words=wool')
    await expect(page.getByText('agent-a on TST-4')).toBeVisible()
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowDown')
    const name = (await marked(page).textContent()) ?? ''
    expect(name).not.toBe('')
    // To New issue and back by the page itself, and through another screen.
    await page.keyboard.press('Meta+k')
    await line(page, /^Drafts/).click()
    await expect(heading(page, 'Drafts')).toBeVisible()
    await page.keyboard.press('Meta+[')
    await expect(search(page)).toHaveValue('wool')
    await expect(hits(page)).toHaveCount(4)
    await expect(marked(page)).toHaveText(name)
    // The same address says the same in another window, and after a reload.
    const other = await openWindow({ path: '/search?words=wool' })
    await expect(hits(other)).toHaveCount(4)
    await page.reload()
    await expect(hits(page)).toHaveCount(4)
    // Esc leads back.
    await page.keyboard.press('Escape')
    await expect(search(page)).toHaveCount(0)
  })

  test('Settings show the cost in space before a download, and what another search model could do', async ({ nonlinear, openWindow }) => {
    await file(nonlinear.call, 'Wash the cups')
    const page = await openWindow({ path: '/settings/search', size: 'least', font: 'lexend' })
    const panel = page.locator('[data-setting="find-by-meaning"]')
    const download = panel.getByRole('button', { name: /Download search files.*310 MB.*17[.]2 MB/ })
    await expect(download).toBeVisible()
    // The test copy must never start a download.
    await expect(download).toBeDisabled()
    await expect(panel.getByText(/huggingface.*Apache 2[.]0/)).toBeVisible()
    await expect(panel.getByText(/github.*MIT/)).toBeVisible()
    await expect(page.getByText(/Nonlinear can’t tell whether the program sends them elsewhere/)).toBeVisible()
    const more = page.getByRole('button', { name: /^More options/ })
    await more.click()
    const map = page.getByRole('switch', { name: 'Include the page map' })
    await expect(map).toBeChecked()
    await map.press('Space')
    await expect(map).not.toBeChecked()
    await expectNoBarriers(page)
    await expectNothingCutOff(page)
    // A limit that another window turns off comes out of the fold, and can't be folded away.
    await more.press('Enter')
    await expect(map).toHaveCount(0)
    await nonlinear.call({ window: { set_pref: { key: 'finding.memory_mb', value: 0 } } })
    await expect(map).toBeVisible()
    await more.press('Enter')
    await expect(map).toBeVisible()
    await nonlinear.call({ window: { set_pref: { key: 'finding.memory_mb', value: 1024 } } })
    await expect(more).not.toHaveAttribute('aria-disabled', 'true')
    await more.press('Enter')
    await expect(map).toHaveCount(0)
    const toggle = page.getByRole('switch', { name: 'Search and briefings', exact: true })
    await toggle.press('Space')
    await expect(toggle).not.toBeChecked()
    const result = await openWindow({ path: '/search?words=cups' })
    await expect(hits(result).filter({ hasText: 'Wash the cups' })).toBeVisible()
  })

  test('Search and the command menu open the passage under the right heading', async ({ nonlinear, openWindow }) => {
    await nonlinear.call({ new_page: { project: null, parent: null, private: false, name: 'Washing', text: '## Steps\n\nRinse the café cups.\n\n## Steps\n\nUse lukewarm water.\n\n- Rinse again.\n- Dry thoroughly.\n\nStore in a cupboard.\n' } })
    const page = await openWindow({ path: '/search?words=lukewarm', size: 'least' })
    const match = hits(page).filter({ hasText: 'Washing' })
    await expect(match).toContainText('Same words')
    await expect(page.getByText('By words only', { exact: false }).first()).toBeVisible()
    await expect(page.getByRole('region', { name: 'Preview' })).toContainText('lukewarm')
    await press(page, 'Open page')
    const marked = page.locator('.page-write [data-found-passage]')
    await expect(marked).toContainText('Use lukewarm water.')
    await page.keyboard.press('Meta+[')
    await expect(match).toBeVisible()
    await page.keyboard.press('Meta+k')
    await menu(page).getByRole('searchbox').fill('lukewarm')
    await pick(page, /Washing/)
    await expect(marked).toContainText('Use lukewarm water.')
    await page.keyboard.press('Meta+[')
    await search(page).fill('thoroughly')
    await hits(page).filter({ hasText: 'Washing' }).click()
    await expect(marked).toContainText('Dry thoroughly.')
    await expect(marked).not.toContainText('Store in a cupboard.')
    await marked.click()
    await page.keyboard.type('x')
    await expect(marked).toHaveCount(0)
    await expect(page).not.toHaveURL(/found=/)
  })

  test('a new tab keeps the matched page passage or issue line and leaves Search in its tab', async ({ nonlinear, openWindow }) => {
    await file(nonlinear.call, 'Wash the wool', { done_means: ['Rinse twice', 'Use lukewarm water'] })
    await nonlinear.call({ new_page: { project: null, parent: null, private: false, name: 'Washing', text: 'Rinse twice.\n\nUse lukewarm water.' } })
    const page = await openWindow({ path: '/search?words=lukewarm' })
    const tabs = page.getByRole('tablist', { name: 'Window tabs' }).getByRole('tab')
    const doc = hits(page).filter({ hasText: 'Washing' })
    await doc.click({ button: 'right' })
    await page.getByRole('menuitem', { name: 'Open in new tab' }).click()
    await expect(tabs).toHaveCount(2)
    await expect(page.locator('.page-write [data-found-passage]')).toContainText('Use lukewarm water.')
    await tabs.first().click()
    await expect(search(page)).toHaveValue('lukewarm')
    const issue = hits(page).filter({ hasText: 'Wash the wool' })
    await issue.hover()
    await issue.locator('[data-action-button]').click()
    await expect(page.getByRole('menuitem', { name: 'Flag issue' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(search(page)).toBeFocused()
    await issue.click({ modifiers: ['Meta'] })
    await expect(tabs).toHaveCount(3)
    await expect(page.locator('.issue-line[data-found-passage]')).toContainText('Use lukewarm water')
  })

  test('a near miss stands apart, and more from one outside author wait for a press', async ({ nonlinear, openWindow }) => {
    for (const title of ['Wash the fleece', 'Wash the cups', 'Wash the cloth']) await file(nonlinear.call, title, { outside: true })
    const page = await openWindow({ path: '/search?words=wash+marigolds' })
    await expect(page.getByRole('heading', { name: 'Closest by words' })).toBeVisible()
    await expect(hits(page)).toHaveCount(0)
    await search(page).fill('wash')
    await expect(hits(page)).toHaveCount(2)
    await press(page, 'Show them')
    await expect(hits(page)).toHaveCount(3)
  })

  test('the map folds with the keyboard and links to the page', async ({ nonlinear, openWindow }) => {
    const project = await nonlinear.call({ owner: { add_project: { team: 'TST', name: 'Washing', goal: '', color: null, state: null, priority: 0, lead: null, starts_on: null, due_on: null } } })
    const parent = await nonlinear.call({ new_page: { project, parent: null, private: false, name: 'Cups', text: '' } })
    const child = await nonlinear.call({ new_page: { project, parent, private: false, name: 'Rinsing', text: 'Leave the cups to dry.' } })
    const page = await openWindow({ path: `/project/${String(project)}/pages?shows=map`, size: 'least' })
    const toggle = page.getByRole('button', { name: /the pages inside Cups/ })
    const link = page.getByRole('link', { name: 'Rinsing' })
    await expect(page.getByText('Leave the cups to dry.')).toBeVisible()
    await toggle.press('Enter')
    await expect(link).toBeHidden()
    await toggle.press('Enter')
    await link.press('Enter')
    await expect.poll(() => at(page).searchParams.get('doc')).toBe(String(child))
  })

  test('a comment leads to the right one, and guide articles open in the guide', async ({ nonlinear, openWindow }) => {
    const id = await file(nonlinear.call, 'Which day?', { done_means: ['Pick a date', 'Send invitations'] })
    await nonlinear.call({ comment: { id, body: 'Try Tuesday.' } })
    await nonlinear.call({ comment: { id, body: 'Try Wednesday.' } })
    const page = await openWindow({ path: '/search?words=Wednesday' })
    await hits(page).filter({ hasText: 'Try Wednesday' }).click()
    await expect(page.locator('.issue-said[data-found-passage]')).toContainText('Try Wednesday.')
    await page.keyboard.press('Meta+[')
    await search(page).fill('invitations')
    await expect(hits(page).filter({ hasText: 'Which day?' })).toBeVisible()
    // A newly arrived row under a resting pointer is protected against stray clicks.
    await page.mouse.move(1, 1)
    await hits(page).filter({ hasText: 'Which day?' }).click()
    await expect(page.locator('.issue-line[data-found-passage]')).toContainText('Send invitations')
    await page.keyboard.press('Meta+[')
    await search(page).fill('Restore an item from Trash')
    const article = hits(page).filter({ hasText: 'Restore an item from Trash' }).first()
    await expect(article).toBeVisible()
    await page.mouse.move(1, 1)
    await article.click()
    await expect(page.locator('.guide').getByRole('heading', { name: 'Restore an item from Trash' })).toBeVisible()
  })

  test('a file stands there by its own name, below it its issue and how many versions it has', async ({ nonlinear, openWindow }) => {
    await file(nonlinear.call, 'Dye the fleece')
    const issue = await openWindow({ path: '/issue/TST-1' })
    const files = issue.getByRole('region', { name: 'Files' })
    for (const [name, words, version] of [['wool.csv', 'a,b', undefined], ['wool.csv', 'c,d', 'Version 2'], ['wool-colors.txt', 'blue', undefined]] as const) {
      await files.locator('input[type=file]').setInputFiles({ name, mimeType: 'text/plain', buffer: Buffer.from(words) })
      await expect(files.locator('.file-chip').filter({ hasText: name })).toContainText(version ?? name)
    }
    const page = await openWindow({ path: '/search?words=wool' })
    await expect(hits(page)).toHaveCount(2)
    const words = (name: string) => hits(page).filter({ hasText: name }).locator('.search-words > span')
    await expect(words('wool.csv')).toHaveText(['wool.csv', 'On TST-1, Dye the fleece, 2 versions'])
    await expect(words('wool-colors.txt')).toHaveText(['wool-colors.txt', 'On TST-1, Dye the fleece'])
    await expect(hits(page).filter({ hasText: 'wool.csv' }).locator('mark')).toHaveText('wool')
    // It opens the file itself.
    await page.mouse.move(3, 3)
    await hits(page).filter({ hasText: 'wool.csv' }).click()
    await expect(heading(page, 'wool.csv')).toBeVisible()
    await page.keyboard.press('Meta+[')
    await search(page).fill('blue')
    await expect(hits(page)).toHaveCount(1)
    await page.mouse.move(3, 3)
    await hits(page).filter({ hasText: 'wool-colors.txt' }).click()
    await expect(page.locator('.text-view [data-found-passage]')).toContainText('blue')
  })

  test('the last word is there again, also if a key led away right behind it', async ({ nonlinear, openWindow }) => {
    await words(nonlinear)
    const page = await openWindow(start)
    await isThere(page)
    await page.keyboard.press('/')
    await page.keyboard.type('dye')
    await expect.poll(() => at(page).search).toBe('?words=dye')
    await page.keyboard.type(' wool')
    await page.keyboard.press('Meta+[')
    await expect(heading(page, 'Drafts')).toBeVisible()
    await page.keyboard.press('Meta+]')
    await expect(search(page)).toHaveValue('dye wool')
    await expect.poll(() => at(page).search).toBe('?words=dye+wool')
    // And by the command menu, which leads to other words on the same screen.
    await page.keyboard.type('s')
    await page.keyboard.press('Meta+k')
    await page.keyboard.type('fleece')
    await line(page, /^Search everything for/).click()
    await expect(search(page)).toHaveValue('fleece')
    await page.keyboard.press('Meta+[')
    await expect(search(page)).toHaveValue('dye wools')
    await expect.poll(() => at(page).search).toBe('?words=dye+wools')
    // Right behind a letter to other words on this screen: the letter doesn't come after them.
    await page.keyboard.type('x')
    await page.keyboard.press('Meta+]')
    await expect(search(page)).toHaveValue('fleece')
    await page.waitForTimeout(500)
    await expect(search(page)).toHaveValue('fleece')
    expect(at(page).search).toBe('?words=fleece')
  })

  // The window is at the new address before React has drawn it. On a busy Mac the pause behind a
  // letter can end in between.
  test('a letter never comes after the words that somebody went to, also if their page takes long to be drawn', async ({ nonlinear, openWindow }) => {
    await words(nonlinear)
    const page = await openWindow(start)
    await isThere(page)
    await page.keyboard.press('/')
    await page.keyboard.type('dye wool')
    await expect.poll(() => at(page).search).toBe('?words=dye+wool')
    await page.evaluate(() => {
      const push = history.pushState.bind(history)
      history.pushState = (...entry) => {
        push(...entry)
        const until = performance.now() + 400
        while (performance.now() < until);
      }
    })
    await page.keyboard.type('s')
    await page.keyboard.press('Meta+k')
    await page.keyboard.type('fleece')
    await line(page, /^Search everything for/).click()
    await expect(search(page)).toHaveValue('fleece')
    await expect.poll(() => at(page).search).toBe('?words=fleece')
    await page.keyboard.press('Meta+[')
    await expect(search(page)).toHaveValue('dye wools')
    await expect.poll(() => at(page).search).toBe('?words=dye+wools')
  })

  test('hits that come in leave the mark on its line, and a late answer never takes the place of a newer one', async ({ nonlinear, openWindow }) => {
    await words(nonlinear)
    const page = await openWindow({ path: '/search' })
    await isThere(page)
    await page.keyboard.type('wool')
    await expect(hits(page)).toHaveCount(4)
    await page.keyboard.press('ArrowDown')
    const name = (await marked(page).textContent()) ?? ''
    const agent = await nonlinear.asAgent('agent-a')
    await file(agent.call, 'Wool, wool, wool')
    await file(agent.call, 'More wool')
    await expect(hits(page)).toHaveCount(6)
    await expect(marked(page)).toHaveText(name)
    // The answer for "sheep" waits until that for "sheep the" is long here.
    let go: () => void = () => undefined
    const late = new Promise<void>((resolve) => (go = resolve))
    await page.route('**/v1/call', async (route) => {
      if ((route.request().postData() ?? '').includes('"words":"sheep"')) await late
      return route.fallback()
    })
    await search(page).fill('sheep')
    await expect(page.getByText('Searching…')).toBeVisible()
    await page.waitForTimeout(400)
    await search(page).fill('sheep count')
    await expect(hits(page)).toHaveCount(1)
    go()
    await page.waitForTimeout(300)
    await expect(search(page)).toHaveValue('sheep count')
    await expect(hits(page)).toHaveCount(1)
    await expect(page.getByText('Searching…')).toHaveCount(0)
  })

  test('nothing found becomes an issue with the same words, and without the server it says so', async ({ nonlinear, openWindow }) => {
    const page = await openWindow({ path: '/search', mayComplain: true })
    await isThere(page)
    await page.keyboard.type('Shear the sheep')
    await press(page, 'New issue called “Shear the sheep”')
    await expect(title(page)).toHaveValue('Shear the sheep')
    await page.keyboard.press('Meta+Enter')
    await expect(toast(page)).toContainText('Created TST-1.')
    // The very same words find it now, without anybody asking again.
    await expect(hits(page).first()).toContainText('Shear the sheep')
    await nonlinear.stop()
    await search(page).fill('sheep')
    await expect(hits(page).first()).toContainText('Shear the sheep')
    await search(page).fill('goat')
    await expect(page.getByRole('heading', { name: /^Nothing fits/ })).toHaveCount(0)
    await nonlinear.startAgain()
    await expect(page.getByRole('heading', { name: 'Nothing fits.' })).toBeVisible()
    // A no says why, and it is asked again by itself.
    let isBroken = true
    await page.route('**/v1/call', (route) =>
      isBroken && (route.request().postData() ?? '').includes('"find"') ? route.fulfill({ status: 500, json: { message: 'It broke.', detail: null, life: null } }) : route.fallback())
    await search(page).fill('lamb')
    await expect(page.getByText('It broke.')).toBeVisible()
    isBroken = false
    await expect(page.getByRole('heading', { name: 'Nothing fits.' })).toBeVisible()
  })

  test.describe('of very many', () => {
    test('the next results arrive before the end of the list', async ({ nonlinear, openWindow }) => {
      for (let i = 0; i < 201; i++) await file(nonlinear.call, `Wool number ${String(i)}`)
      const page = await openWindow({ path: '/search?words=wool' })
      await expect(hits(page)).toHaveCount(200)
      await hits(page).last().scrollIntoViewIfNeeded()
      await expect(hits(page)).toHaveCount(201)
    })
  })
})

test.describe('Drafts', () => {
  test('every draft says what it belongs to, one of an issue that is gone too, and comes back when it is thrown away', async ({ nonlinear, openWindow }) => {
    const id = await file(nonlinear.call, 'Dye the wool')
    const set = (key: string, text: string) => nonlinear.call({ window: { set_draft: { key, there: null, value: { from: '', text } } } })
    await set(`draft.${id}.comment`, 'It should be blue')
    await set('draft.new-1.title', 'Card the fleece')
    await set('draft.new-1.description', 'With the small combs')
    const page = await openWindow({ ...start, mayComplain: true })
    await isThere(page)
    const lines = page.getByRole('list', { name: 'Drafts' }).getByRole('listitem')
    await expect(lines).toHaveCount(2)
    await expect(page.getByRole('listitem', { name: `A comment on ${id}` })).toContainText('It should be blue')
    await expect(page.getByRole('listitem', { name: 'Card the fleece' })).toContainText('With the small combs')
    // An agent can't put it there, but the owner can, in another window.
    await nonlinear.call({ owner: { trash: [{ kind: 'issue', id }] } })
    await expect(page.getByRole('listitem', { name: `A comment on ${id}` })).toContainText(`${id} is in Trash or was removed. Your draft is still here.`)
    // By the keys: it goes, and the next line has the focus.
    await page.getByRole('button', { name: 'Discard draft: Card the fleece' }).focus()
    await page.keyboard.press('Enter')
    await expect(lines).toHaveCount(1)
    await expect(lines).toBeFocused()
    await expect.poll(async () => (await drafts(nonlinear)).map(([name]) => name)).toEqual(['comment'])
    await press(page, /^Discard draft: A comment/)
    await expect(page.getByText('No drafts yet')).toBeVisible()
    await expect(toast(page)).toContainText('Discarded 2 drafts')
    await toast(page).getByRole('button', { name: 'Undo', exact: true }).click()
    await expect(lines).toHaveCount(2)
    await expect.poll(async () => (await drafts(nonlinear)).map(([, one]) => one).sort()).toEqual(['Card the fleece', 'It should be blue', 'With the small combs'])
    // It opens where it is written on.
    await press(page, 'Resume draft')
    await expect(title(page)).toHaveValue('Card the fleece')
    await expect(text(page)).toHaveValue('With the small combs')
  })

  test('several new issues are kept beside each other, also in the list of New issue', async ({ openWindow }) => {
    const page = await openWindow(start)
    await isThere(page)
    await openNew(page)
    await page.keyboard.type('Dye the wool')
    await page.keyboard.press('Escape')
    await expect(page).toHaveURL(/\/drafts$/)
    // The command menu writes the next one, and the first one stays.
    await page.keyboard.press('Meta+k')
    await page.keyboard.type('Card the fleece')
    await line(page, /New issue called/).click()
    await expect(title(page)).toHaveValue('Card the fleece')
    await press(page, '2 drafts', dialog(page))
    const list = page.getByRole('dialog', { name: 'Drafts' })
    await expect(list.getByRole('listitem')).toHaveCount(2)
    await list.getByRole('button', { name: /^Dye the wool/ }).click()
    await expect(title(page)).toHaveValue('Dye the wool')
    await expect(title(page)).toBeFocused()
  })

  test('a project draft keeps its team when opened from Drafts while another team is shown', async ({ nonlinear, openWindow }) => {
    await nonlinear.call({ owner: { add_team: { prefix: 'WEB', name: 'Website' } } })
    const page = await openWindow(start)
    await isThere(page)
    // Begin a project in the first team (Test), then cancel.
    await page.getByRole('link', { name: 'Add a project' }).click()
    const projectDialog = page.getByRole('dialog', { name: 'Add a project' })
    await expect(projectDialog.getByRole('textbox', { name: 'Name' })).toBeFocused()
    await page.keyboard.type('Night shift')
    await projectDialog.getByRole('textbox', { name: 'Description' }).fill('In the morning I see what they did.')
    await kept(nonlinear, 'new project name').toEqual(['Night shift'])
    await press(page, 'Cancel', projectDialog)
    await expect(page.locator('.veil')).toHaveCount(0)
    const entry = page.getByRole('listitem', { name: 'A new project in Test' })
    await expect(entry).toContainText('Night shift')
    // Choose the other team (Website) in the sidebar.
    await press(page, 'Test, go to another team')
    await page.mouse.move(3, 3)
    await page.getByRole('menuitemradio', { name: /Website/ }).click()
    await expect(page.locator('.pop')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Website, go to another team' })).toBeVisible()
    // "Resume draft" in Drafts opens the form for Test with its words, and makes the project in Test.
    await press(page, 'Resume draft', entry)
    await expect(projectDialog.getByRole('textbox', { name: 'Name' })).toHaveValue('Night shift')
    await expect(projectDialog.getByRole('textbox', { name: 'Description' })).toHaveValue('In the morning I see what they did.')
    expect(at(page).pathname).toBe('/projects/new')
    expect(at(page).search).toBe('?team=TST')
    await press(page, 'Add Night shift', projectDialog)
    await expect(projectDialog).toHaveCount(0)
    await expect.poll(async () => (await nonlinear.call({ window: 'basics' })).projects).toMatchObject([
      { team: 'TST', name: 'Night shift', goal: 'In the morning I see what they did.' },
    ])
    await expect.poll(() => drafts(nonlinear)).toEqual([])
  })

  test('drafts whose page can’t show their words keep Copy draft, and project agreement opens Shared brain', async ({ nonlinear, openWindow }) => {
    const id = await file(nonlinear.call, 'Dye the wool')
    const project = await nonlinear.call({ owner: { add_project: { team: 'TST', name: 'Wool', goal: '', color: null, state: null, priority: 0, lead: null, starts_on: null, due_on: null } } })
    const set = (key: string, value: string) => nonlinear.call({ window: { set_draft: { key, there: null, value: { from: '', text: value } } } })
    await set(`draft.project-${String(project)}.agreement`, 'Ask before dyeing')
    await set(`draft.${id}.done_means`, 'It is blue')
    await set('draft.welcome.team', 'Leftover')
    const page = await openWindow(start)
    await isThere(page)
    for (const name of [`The requirements under “Done means” of ${id}`, 'Your first team']) {
      const item = page.getByRole('listitem', { name })
      await expect(item.getByRole('button', { name: 'Copy draft' })).toBeVisible()
      await expect(item.getByRole('button', { name: 'Resume draft' })).toHaveCount(0)
    }
    await press(page, 'Resume draft', page.getByRole('listitem', { name: 'The text “How to work here” of Wool' }))
    await expect.poll(() => at(page).pathname).toBe(`/project/${String(project)}/brain`)
    await expect(page.getByText('Changes aren’t saved yet.')).toBeVisible()
  })
})

test.describe('the command menu', () => {
  test('team commands work with the main sidebar hidden', async ({ nonlinear, openWindow }) => {
    await nonlinear.call({ owner: { add_team: { prefix: 'TST2', name: 'Second' } } })
    const page = await openWindow({ path: '/team/TST/issues' })
    await waitForKeys(heading(page, 'All issues'))
    await page.keyboard.press('Control+Meta+s')
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeHidden()
    await page.keyboard.press('Meta+k')
    await pick(page, 'Switch to Second')
    await expect(page).toHaveURL(/\/team\/TST2\/issues/)
    // A fading dialog still holds the shortcuts.
    await expect(page.locator('.veil, .pop')).toHaveCount(0)
    await page.keyboard.press('Meta+k')
    await pick(page, 'Team settings')
    await expect(page).toHaveURL(/\/team\/TST2\/settings$/)
  })

  test('a setting found by another name opens its page and takes focus', async ({ openWindow }) => {
    const page = await openWindow(start)
    await isThere(page)
    await page.keyboard.press('Meta+k')
    await menu(page).getByRole('searchbox').fill('density')
    await line(page, /Row height/).click()
    await expect(page.getByRole('radiogroup', { name: 'Row height' }).getByRole('radio', { checked: true })).toBeFocused()
    await page.keyboard.press('Meta+k')
    await menu(page).getByRole('searchbox').fill('Your saved looks')
    await pick(page, /^Your saved looks/)
    await expect(page.locator('[data-setting="saved-looks"]')).toBeFocused()
    expect(at(page).search).toBe('?setting=saved-looks')

    await page.getByRole('link', { name: 'General', exact: true }).click()
    const sendWith = page.getByRole('button', { name: /Send with$/ })
    await expect(sendWith).toBeVisible()
    await page.keyboard.press('Meta+k')
    await menu(page).getByRole('searchbox').fill('Send with')
    await pick(page, /^Send with/)
    await expect(sendWith).toBeFocused()
    expect(at(page).pathname).toBe('/settings')
  })

  test('it offers only what is there, goes there, and takes the last change back after a look at what it was', async ({ nonlinear, openWindow }) => {
    const id = await file(nonlinear.call, 'Dye the wool')
    const page = await openWindow({ ...start, mayComplain: true })
    await isThere(page)
    await page.keyboard.press('Meta+k')
    await expect(line(page, 'Drafts')).toBeVisible()
    await expect(line(page, 'New issue')).toBeVisible()
    await expect(line(page, 'Search everything')).toBeVisible()
    // Nothing was changed that could be taken back, and Enter does what the first line says.
    await expect(line(page, /^Undo last change/)).toHaveAttribute('aria-disabled', 'true')
    await page.keyboard.press('Escape')
    await expect(menu(page)).toHaveCount(0)
    await nonlinear.call({ edit: [{ what: { issue: id }, changes: [{ field: 'priority', from: 0, to: 1 }] }] })
    await nonlinear.call({ edit: [{ what: { issue: id }, changes: [{ field: 'title', from: 'Dye the wool', to: 'Dye the wool blue' }] }] })
    await page.waitForTimeout(300)
    await page.keyboard.press('Meta+k')
    const undo = line(page, /^Undo last change/)
    await expect(undo).toContainText(`${id}, you changed the title: Dye the wool → Dye the wool blue`)
    await expect(menu(page).getByRole('searchbox')).toBeFocused()
    // Typing and Enter never do it.
    await page.keyboard.type('undo')
    await expect(menu(page).getByRole('menuitem').first()).toHaveText(/^Undo last change/)
    await page.keyboard.press('Enter')
    await expect(menu(page)).toBeVisible()
    expect((await there(nonlinear, id)).title).toBe('Dye the wool blue')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await expect.poll(async () => (await there(nonlinear, id)).title).toBe('Dye the wool')
    await expect(menu(page)).toHaveCount(0)
    // The next one is the change before that, and not the way back.
    await page.waitForTimeout(300)
    await page.keyboard.press('Meta+k')
    await expect(undo).toContainText(`${id}, you changed the priority`)
    await page.keyboard.press('Escape')
    await expect(menu(page)).toHaveCount(0)
    // What is typed goes on to Search.
    await page.keyboard.press('Meta+k')
    await page.keyboard.type('wool')
    await line(page, /^Search everything for “wool”/).click()
    await expect(menu(page)).toHaveCount(0)
    await expect(hits(page)).toHaveCount(1)
    expect(at(page).search).toBe('?words=wool')
    // The server is gone: what changes something is off, and the rest goes on.
    await nonlinear.stop()
    await expect(page.getByRole('status', { name: 'Nonlinear isn’t responding', exact: true })).toBeVisible()
    await page.keyboard.press('Meta+k')
    await expect(undo).toHaveAttribute('aria-disabled', 'true')
    await line(page, 'Drafts').click()
    await expect(heading(page, 'Drafts')).toBeVisible()
  })
})

test.describe('the last change', () => {
  const edit = (call: Asks['call'], ...of: [id: string, field: 'title' | 'priority', from: string | number, to: string | number][]) =>
    call({ edit: of.map(([issue, field, from, to]) => ({ what: { issue }, changes: [{ field, from, to }] })) })
  const undoLine = async (page: Page) => {
    await expect(page.locator('.veil, .pop')).toHaveCount(0)
    await page.keyboard.press('Meta+k')
    return line(page, /^Undo last change/)
  }

  test('the command menu names what ⌘Z takes back: first the changes of this window, then the owner’s last one', async ({ nonlinear, openWindow }) => {
    const [first, second] = [await file(nonlinear.call, 'Dye the wool'), await file(nonlinear.call, 'Card the fleece')]
    const page = await openWindow({ path: `/issue/${first}`, mayComplain: true })
    await waitForKeys(heading(page, 'Dye the wool').or(page.getByRole('heading', { name: /Dye the wool/ })).first())
    await page.keyboard.press('Meta+k')
    await pick(page, 'Flag issue')
    await expect.poll(async () => (await nonlinear.call({ window: { rows: { these: [first] } } })).rows[0]?.flags).toEqual(['flagged'])
    // Another window is the last one that changed something.
    await edit(nonlinear.call, [second, 'title', 'Card the fleece', 'Card the grey fleece'])
    await expect(toast(page)).toHaveCount(0, { timeout: 20_000 })
    await expect(await undoLine(page)).toContainText(first)
    await page.keyboard.press('Escape')
    await expect(menu(page)).toHaveCount(0)
    await page.keyboard.press('Meta+z')
    await expect.poll(async () => (await nonlinear.call({ window: { rows: { these: [first] } } })).rows[0]?.flags).toEqual([])
    expect((await there(nonlinear, second)).title).toBe('Card the grey fleece')
    // This window has none left. Now it is the other one, which isn’t on this page.
    await expect(await undoLine(page)).toContainText(`${second}, you changed the title`)
    await page.keyboard.press('Escape')
    await expect(menu(page)).toHaveCount(0)
    await page.keyboard.press('Meta+z')
    const ask = page.getByRole('alertdialog', { name: 'Undo a change that isn’t on this page?' })
    await expect(ask).toContainText(`Your last change was “${second}, you changed the title”.`)
    await press(page, 'Undo', ask)
    await expect.poll(async () => (await there(nonlinear, second)).title).toBe('Card the fleece')
  })

  test('⌘Z twice in a row takes back two changes, and not one of them twice', async ({ nonlinear, openWindow }) => {
    const id = await file(nonlinear.call, 'Dye the wool')
    await edit(nonlinear.call, [id, 'title', 'Dye the wool', 'Dye the wool blue'])
    const page = await openWindow({ path: '/team/TST/issues', mayComplain: true })
    await expect(page.locator(`[data-issue="${id}"]`)).toBeVisible()
    await page.waitForTimeout(500)
    await page.locator(`[data-issue="${id}"]`).focus()
    await page.keyboard.press('Meta+k')
    await pick(page, 'Flag issue')
    await expect(toast(page)).toContainText('was changed.')
    await expect(page.locator('.veil')).toHaveCount(0)
    await page.keyboard.press('Meta+z')
    await page.keyboard.press('Meta+z')
    await expect.poll(async () => (await nonlinear.call({ window: { rows: { these: [id] } } })).rows[0]).toMatchObject({ title: 'Dye the wool', flags: [] })
    await expect(toast(page).filter({ hasText: 'Couldn’t undo this change.' })).toHaveCount(0)
  })

  test('⌘Z takes back what was just filed, and never an older change instead', async ({ nonlinear, openWindow }) => {
    const id = await file(nonlinear.call, 'Dye the wool')
    await edit(nonlinear.call, [id, 'title', 'Dye the wool', 'Dye the wool blue'])
    const page = await openWindow(start)
    await openNew(page)
    await page.keyboard.type('Card the fleece')
    await page.keyboard.press('Meta+Enter')
    await expect(toast(page)).toContainText('Created TST-2.')
    await expect(toast(page)).toHaveCount(0, { timeout: 20_000 })
    await expect(await undoLine(page)).toContainText('TST-2, you filed it')
    await page.keyboard.press('Escape')
    await expect(menu(page)).toHaveCount(0)
    await page.keyboard.press('Meta+z')
    await expect.poll(() => titles(nonlinear)).toEqual(['Dye the wool blue'])
  })

  test('what was taken back in between hides no older change', async ({ nonlinear, openWindow }) => {
    const ids: string[] = []
    for (let i = 1; i <= 12; i++) ids.push(await file(nonlinear.call, `Dye the wool, bath ${String(i)}`))
    const [first = ''] = ids
    await edit(nonlinear.call, [first, 'title', 'Dye the wool, bath 1', 'Dye the wool blue'])
    const [event = 0] = await edit(nonlinear.call, ...ids.map((id) => [id, 'priority', 0, 2] as [string, 'priority', number, number]))
    await nonlinear.call({ owner: { undo: { event, anyway: null } } })
    const page = await openWindow(start)
    await isThere(page)
    await expect(await undoLine(page)).toContainText(`${first}, you changed the title`)
  })
})

test.describe('the command menu about issues', () => {
  const row = (page: Page, id: string) => page.locator(`[data-issue="${id}"]`)
  async function openList(openWindow: (how: { path: string; mayComplain: boolean }) => Promise<Page>, path = '/team/TST/issues') {
    const page = await openWindow({ path, mayComplain: true })
    // The page has another heading before the window is there, and until then no key counts.
    const id = /TST-\d+$/.exec(path)?.[0]
    await expect(id === undefined ? heading(page, 'All issues') : page.getByRole('button', { name: `More about ${id}` })).toBeVisible()
    return page
  }
  /** Keys rest on a line for a moment after somebody else changed the list. */
  const seen = (page: Page) => page.waitForTimeout(500)
  /** What was opened before has to be gone: the menu opens over nothing else. */
  const openMenu = async (page: Page) => {
    await expect(page.locator('.veil, .pop')).toHaveCount(0)
    // With a row focused, ⌘K opens that row’s actions. The window button searches all commands.
    await page.getByRole('button', { name: 'Command menu', exact: true }).click()
    await expect(menu(page)).toBeVisible()
  }
  const has = (nonlinear: Nonlinear, id: string, what: Partial<Awaited<ReturnType<typeof there>>>) => expect.poll(() => there(nonlinear, id)).toMatchObject(what)

  // An issue row offers the same four links first as its right-click menu.
  const markStatus = async (page: Page) => {
    for (const name of ['Open in new tab', 'Open beside', 'Pin to sidebar', 'Copy link']) {
      await expect(line(page, name)).toHaveAttribute('data-focused', 'true')
      await page.keyboard.press('ArrowDown')
    }
    await expect(line(page, /^Change status/)).toHaveAttribute('data-focused', 'true')
  }

  test('one in the list: a choice opens at its line, and what changes it at once needs more than Enter', async ({ nonlinear, openWindow }) => {
    const [first, second] = [await file(nonlinear.call, 'Dye the wool'), await file(nonlinear.call, 'Card the fleece')]
    const page = await openList(openWindow)
    await seen(page)
    await row(page, first).focus()
    await openMenu(page)
    await expect(menu(page).getByText(`${first}, Dye the wool`)).toBeVisible()
    await markStatus(page)
    await page.keyboard.press('Enter')
    await expect(menu(page)).toHaveCount(0)
    const statuses = page.getByRole('menu', { name: `Status of ${first}` })
    await expect(statuses).toBeVisible()
    await page.mouse.move(3, 3)
    await statuses.getByRole('menuitemradio', { name: 'In progress' }).click()
    await has(nonlinear, first, { status: 'In progress' })
    await expect(row(page, first)).toBeFocused()
    await toast(page).getByRole('button', { name: 'Undo' }).click()
    await has(nonlinear, first, { status: 'To do' })
    // On the board the card is another one in the other column, and the focus is on that.
    await page.mouse.move(3, 3)
    await page.getByRole('radio', { name: 'Board' }).click({ force: true })
    await seen(page)
    await row(page, first).focus()
    await openMenu(page)
    await markStatus(page)
    await page.keyboard.press('Enter')
    await expect(statuses).toBeVisible()
    await page.mouse.move(3, 3)
    await statuses.getByRole('menuitemradio', { name: 'In progress' }).click()
    await has(nonlinear, first, { status: 'In progress' })
    await expect(row(page, first)).toBeFocused()
    await page.getByRole('radio', { name: 'List' }).click({ force: true })
    // Several labels or owners in one go: that menu stays open.
    await seen(page)
    await row(page, first).focus()
    await openMenu(page)
    await pick(page, /^Change owner/)
    const owners = page.getByRole('menu', { name: `Owners of ${first}` })
    await page.mouse.move(3, 3)
    await owners.getByRole('menuitemcheckbox', { name: 'agent-a' }).click()
    await owners.getByRole('menuitemcheckbox', { name: 'agent-b' }).click()
    await has(nonlinear, first, { owners: ['agent-a', 'agent-b'] })
    await page.keyboard.press('Escape')
    // "trash" and Enter goes nowhere near the issue. By an arrow it asks, and Enter alone says nothing.
    await seen(page)
    await row(page, first).focus()
    await openMenu(page)
    await page.keyboard.type('put it in the trash')
    await page.keyboard.press('Enter')
    await expect(menu(page)).toBeVisible()
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    const ask = page.getByRole('dialog', { name: `Put ${first} in the trash?` })
    await expect(ask).toBeVisible()
    await page.keyboard.press('Enter')
    await expect(row(page, first)).toBeVisible()
    await press(page, 'Put in the trash', ask)
    await expect(row(page, first)).toHaveCount(0)
    await expect(row(page, second)).toBeVisible()
    await toast(page).filter({ hasText: 'to Trash' }).getByRole('button', { name: 'Undo' }).click()
    await expect(row(page, first)).toBeVisible()
  })

  test('the end of a claim asks what the page of the issue asks, and never ends another one', async ({ nonlinear, openWindow }) => {
    const id = await file(nonlinear.call, 'Dye the wool')
    const [a, b] = [await nonlinear.asAgent('agent-a'), await nonlinear.asAgent('agent-b')]
    await a.call({ claim: { id, anyway: false, with: [] } })
    const page = await openList(openWindow, `/issue/${id}`)
    await openMenu(page)
    await pick(page, 'End agent-a’s claim')
    const ask = page.getByRole('dialog', { name: /^End agent-a’s claim\?/ })
    await expect(ask).toContainText('The issue goes back to To do, and what agent-a found out stays with it. agent-a is told at its next step.')
    // Another one takes it over while the question stands there.
    await a.call({ unclaim: { id, reason: null } })
    await b.call({ claim: { id, anyway: false, with: [] } })
    await expect(ask).toHaveCount(0)
    await expect(toast(page)).toContainText(`agent-a doesn’t have ${id} any more, so nothing was changed.`)
    await has(nonlinear, id, { claim: expect.objectContaining({ crew: 'agent-b' }) as never })
    // The menu keeps the lines with which it opens, and hears of the new claim by itself, a moment
    // before or after the page around it.
    await openMenu(page)
    await expect(async () => {
      // Esc closes the menu. Without one it would leave the page.
      if (!(await line(page, 'End agent-b’s claim').isVisible())) {
        await page.keyboard.press('Escape')
        await openMenu(page)
      }
      await expect(line(page, 'End agent-b’s claim')).toBeVisible({ timeout: 500 })
    }).toPass()
    await pick(page, 'End agent-b’s claim')
    await press(page, 'End claim', page.getByRole('dialog', { name: /^End agent-b’s claim/ }))
    await has(nonlinear, id, { claim: null, status: 'To do' })
    // A choice that ends a claim asks as well.
    await b.call({ claim: { id, anyway: false, with: [] } })
    await expect(page.getByRole('region', { name: 'Claimed by agent-b', exact: true })).toBeVisible()
    await openMenu(page)
    await pick(page, /^Change status/)
    await page.mouse.move(3, 3)
    await page.getByRole('menuitemradio', { name: 'To do' }).click()
    await press(page, 'Leave it', page.getByRole('dialog', { name: /agent-b has/ }))
    await has(nonlinear, id, { claim: expect.objectContaining({ crew: 'agent-b' }) as never })
  })

  test('the question about the trash goes if an agent takes the issue meanwhile', async ({ nonlinear, openWindow }) => {
    const id = await file(nonlinear.call, 'Dye the wool')
    const agent = await nonlinear.asAgent('agent-a')
    const page = await openList(openWindow)
    await seen(page)
    await row(page, id).focus()
    await openMenu(page)
    await pick(page, /^Move to Trash/)
    const ask = page.getByRole('dialog', { name: `Put ${id} in the trash?` })
    await expect(ask).toBeVisible()
    await agent.call({ claim: { id, anyway: false, with: [] } })
    await expect(ask).toHaveCount(0)
    await expect(toast(page)).toContainText('Nothing went to the trash.')
    await expect(row(page, id)).toBeVisible()
    // The bar over several asks the same question.
    await page.mouse.move(3, 3)
    await seen(page)
    await row(page, id).press('x')
    await press(page, 'Trash', page.getByRole('toolbar', { name: /1 issue selected/ }))
    await expect(ask).toContainText(`agent-a has ${id}. Its claim ends`)
    await agent.call({ unclaim: { id, reason: null } })
    await expect(ask).toHaveCount(0)
    await expect(row(page, id)).toBeVisible()
  })

  test('on the page of an issue the first ⌘K has all that its own menu has, also for one that was finished long ago', async ({ nonlinear, openWindow }) => {
    await nonlinear.call({ owner: { add_team: { prefix: 'WEB', name: 'Website' } } })
    const id = await file(nonlinear.call, 'Dye the wool')
    const statuses = (await nonlinear.call({ window: 'basics' })).teams.find(({ prefix }) => prefix === 'TST')?.statuses ?? []
    const [todo, done] = ['todo', 'done'].map((kind) => statuses.find((one) => one.kind === kind)?.id ?? 0)
    await nonlinear.call({ edit: [{ what: { issue: id }, changes: [{ field: 'status', from: todo ?? 0, to: done ?? 0 }] }] })
    // A month ago. Nothing but the database can say so.
    await nonlinear.stop()
    const database = new DatabaseSync(join(nonlinear.folder, 'nonlinear.db'), { timeout: 5_000 })
    database.prepare('UPDATE issues SET finished_at = finished_at - ?').run(30 * 24 * 60 * 60_000)
    database.close()
    await nonlinear.startAgain()
    const page = await openWindow({ path: `/issue/${id}`, mayComplain: true })
    await waitForKeys(page.getByRole('button', { name: `More about ${id}` }))
    await page.keyboard.press('Meta+k')
    await expect(menu(page)).toBeVisible()
    for (const name of ['Change status', 'Change project', 'Move to another team…', 'Copy branch name', 'Move to Trash']) await expect(line(page, new RegExp(`^${name}`))).toBeVisible()
    await pick(page, 'Copy branch name')
    await expect(toast(page)).toContainText('Branch name')
    await openMenu(page)
    await pick(page, 'Move to another team…')
    await expect(page.getByRole('dialog').filter({ hasText: 'Website' })).toBeVisible()
    await page.keyboard.press('Escape')
    // From its line in a list, too. There nobody has asked for it before, and the answer takes a while.
    const { teams } = await nonlinear.call({ window: 'basics' })
    await nonlinear.call({ window: { set_pref: { key: `view.team-${String(teams.find(({ prefix }) => prefix === 'TST')?.id)}`, value: { finished: 'all' } } } })
    const list = await openList(openWindow)
    await list.route('**/v1/call', async (route) => {
      if ((route.request().postData() ?? '').includes('"these"')) await new Promise((resolve) => setTimeout(resolve, 400))
      return route.fallback()
    })
    await seen(list)
    await row(list, id).focus()
    await openMenu(list)
    await expect(line(list, /^Change status/)).toBeVisible()
    await markStatus(list)
  })

  test('several that are selected change together, and in one step back', async ({ nonlinear, openWindow }) => {
    const [first, second, third] = [await file(nonlinear.call, 'Dye the wool'), await file(nonlinear.call, 'Card the fleece'), await file(nonlinear.call, 'Spin the yarn')]
    const page = await openList(openWindow)
    await row(page, first).press('x')
    await row(page, second).press('x')
    await openMenu(page)
    await expect(menu(page).getByText(/^2 issues selected: /)).toBeVisible()
    await pick(page, /^Change priority/)
    await page.mouse.move(3, 3)
    await page.getByRole('menuitemradio', { name: 'High' }).click()
    for (const [id, priority] of [[first, 2], [second, 2], [third, 0]] as const) await has(nonlinear, id, { priority })
    await toast(page).filter({ hasText: 'The priority of 2 issues was changed.' }).getByRole('button', { name: 'Undo' }).click()
    for (const id of [first, second]) await has(nonlinear, id, { priority: 0 })
    await openMenu(page)
    await pick(page, /^Move to Trash…/)
    await press(page, 'Put in the trash', page.getByRole('dialog', { name: /^Put 2 issues in the trash/ }))
    await expect(row(page, first)).toHaveCount(0)
    await expect(row(page, second)).toHaveCount(0)
    await expect(row(page, third)).toBeVisible()
    await toast(page).filter({ hasText: 'Moved 2 issues to Trash.' }).getByRole('button', { name: 'Undo' }).click()
    await expect(row(page, second)).toBeVisible()
  })

  test('it finds an issue by its ID and its words, and Search leads to one and back to its line', async ({ nonlinear, openWindow }) => {
    for (const name of ['Dye the wool', 'Card the wool', 'Spin the wool']) await file(nonlinear.call, name)
    const page = await openList(openWindow)
    await openMenu(page)
    await page.keyboard.type('tst-2')
    await expect(line(page, /Card the wool/)).toBeVisible()
    await page.keyboard.press('Enter')
    await expect.poll(() => at(page).pathname).toBe('/issue/TST-2')
    // While the menu goes, no key counts.
    await expect(page.locator('.veil')).toHaveCount(0)
    await page.keyboard.press('/')
    await expect(search(page)).toBeFocused()
    await page.keyboard.type('wool')
    await expect(hits(page)).toHaveCount(3)
    await page.keyboard.press('ArrowDown')
    const name = (await marked(page).textContent()) ?? ''
    await page.keyboard.press('Enter')
    await expect.poll(() => at(page).pathname).toMatch(/^\/issue\/TST-/)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await page.keyboard.press('Meta+[')
    await expect(hits(page)).toHaveCount(3)
    await expect(marked(page)).toHaveText(name)
  })
})

test('the list of shortcuts names only keys that do something here, and each does it', async ({ openWindow }) => {
  const page = await openWindow(start)
  await isThere(page)
  await page.keyboard.press('?')
  const list = page.getByRole('dialog', { name: 'Shortcuts' })
  const named = await list.locator('.shortcuts-line dt').allTextContents()
  await page.keyboard.press('Escape')
  await expect(list).toHaveCount(0)
  // A line that leads somewhere is there exactly if the place is.
  await page.keyboard.press('Meta+k')
  await expect(menu(page)).toBeVisible()
  const places = await menu(page).getByRole('menuitem').allTextContents()
  const isPlace = (name: string) => places.some((one) => one.startsWith(name))
  await page.keyboard.press('Escape')
  await expect(page.locator('.veil')).toHaveCount(0)
  const leads = ['Waiting on you', 'Inbox', 'My issues', 'All issues', 'Projects', 'Chats', 'Crew']
  expect(named.filter((name) => leads.includes(name)).sort()).toEqual(leads.filter(isPlace).sort())
  const chatKeys = ['New chat', 'Next chat that needs you', 'Change model', 'Change effort', 'Find in this chat', 'Go to the end', 'Expand or restore a chat', 'Show or hide the sidebar', 'Reopen a closed chat sidebar tab (when the sidebar has focus)', 'Recall a message in an empty field']
  for (const name of chatKeys) expect(named.includes(name)).toBe(isPlace('Chats'))
  // And what is done to an issue in a list, if there is a list.
  if (!isPlace('All issues') && !isPlace('My issues')) expect(named).not.toContain('Up and down')
  /** Each line, what to press for it, and how one sees that it did something. */
  const does: Record<string, () => Promise<void>> = {
    'Find a command or issue': async () => {
      await page.keyboard.press('Meta+k')
      await expect(menu(page)).toBeVisible()
      await line(page, 'Drafts').click()
      await expect(menu(page)).toHaveCount(0)
    },
    'New issue': async () => {
      await page.keyboard.press('c')
      await expect(dialog(page)).toBeVisible()
    },
    'Send or create': async () => {
      await page.keyboard.type('Dye the wool')
      await page.keyboard.press('Meta+Enter')
      await expect(toast(page)).toContainText('Created TST-1.')
    },
    'Undo last change': async () => {
      await page.waitForTimeout(500)
      await page.keyboard.press('Meta+z')
      await expect(toast(page).filter({ hasText: 'Created TST-1.' })).toHaveCount(0)
    },
    'Search everything': async () => {
      await page.keyboard.press('/')
      await expect(search(page)).toBeFocused()
    },
    'Close, stop a chat answer, or go back': async () => {
      await page.keyboard.press('Escape')
      await expect(heading(page, 'Drafts')).toBeVisible()
    },
    'Show shortcuts': async () => {
      await page.keyboard.press('?')
      await expect(list).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(list).toHaveCount(0)
    },
    'Show or hide the main sidebar': async () => {
      const side = page.getByRole('navigation', { name: 'Main' })
      await page.keyboard.press('Control+Meta+s')
      await expect(side).toBeHidden()
      await page.getByRole('button', { name: 'Show main sidebar' }).click()
      await expect(side).toBeVisible()
    },
    'Open guide for this screen': async () => {
      const pressGuide = () => page.evaluate(() => (document.activeElement ?? window).dispatchEvent(new KeyboardEvent('keydown', { key: '/', code: 'Slash', metaKey: true, shiftKey: true, bubbles: true, cancelable: true })))
      await pressGuide()
      const guide = page.getByRole('complementary', { name: 'Guide' })
      await expect(guide).toBeVisible()
      await pressGuide()
      await expect(guide).toHaveCount(0)
    },
    'Settings': async () => {
      await page.keyboard.press('Meta+,')
      await expect(heading(page, 'General')).toBeVisible()
      await page.getByRole('button', { name: 'Back to app' }).click()
      await expect(heading(page, 'Drafts')).toBeVisible()
    },
  }
  // Those of other screens come with them, and are tried there.
  const others = [...leads, ...chatKeys, 'Back', 'Forward', 'Next tab', 'Previous tab', 'Move the focused tab', 'Pin or unpin the current page in the sidebar', 'Actions for the focused item', 'Snooze an open issue', 'Up and down', 'Open the issue', 'Select the issue', 'Select all', 'Preview issue', 'Move a card', 'Save a view', 'Leave a note on selected text', 'Switch between views', 'Search in this view', 'Status', 'Priority', 'Label', 'Owner']
  expect(named.filter((name) => !others.includes(name)).sort()).toEqual(Object.keys(does).sort())
  for (const it of Object.values(does)) await it()
})

/** As `expectWellMade`, of what stands over the page if something does: nothing can be pressed
    behind it. */
async function expectWell(page: Page, inside: string) {
  await expectNoBarriers(page)
  await expectNothingCutOff(page)
  await expectBigEnough(page, inside)
}

for (const { name, ...look } of looks) {
  test(`how they look: ${name}`, async ({ nonlinear, openWindow }, testInfo) => {
    const agent = await nonlinear.asAgent('agent-a')
    for (const one of ['Dye the wool dark blue', 'Card the wool', 'Wash the wool twice']) await file(nonlinear.call, one, { description: 'All of the wool from this spring' })
    await agent.call({ claim: { id: 'TST-1', anyway: false, with: [] } })
    await agent.call({ comment: { id: 'TST-2', body: 'Half of the wool is carded.' } })
    await nonlinear.call({ window: { set_draft: { key: 'draft.TST-2.comment', there: null, value: { from: '', text: 'Leave the brown one for later' } } } })
    const page = await openWindow({ ...start, ...look })
    await isThere(page)
    await openNew(page)
    await page.keyboard.type('Dye the wool blue')
    await expect(dialog(page).locator('.new-issue-alike')).toBeVisible()
    await expect(dialog(page).getByRole('button', { name: '1 draft' })).toBeVisible()
    await expectWell(page, '.dialog')
    await picture(page, testInfo.outputPath('new.png'))
    await page.keyboard.press('Escape')
    await expect(page.getByRole('list', { name: 'Drafts' }).getByRole('listitem')).toHaveCount(2)
    await expectWell(page, 'body')
    await picture(page, testInfo.outputPath('drafts.png'))
    await page.keyboard.press('Meta+k')
    await expect(line(page, 'Drafts')).toBeVisible()
    await expectWell(page, '.dialog')
    await picture(page, testInfo.outputPath('command.png'))
    await page.keyboard.type('wool')
    await line(page, /^Search everything for/).click()
    await expect(hits(page)).toHaveCount(4)
    await expectWell(page, 'body')
    await picture(page, testInfo.outputPath('search.png'))
    await search(page).evaluate((one) => { (one as HTMLElement).blur() })
    await page.keyboard.press('?')
    await expect(page.getByRole('dialog', { name: 'Shortcuts' })).toBeVisible()
    await expectWell(page, '.dialog')
    await picture(page, testInfo.outputPath('shortcuts.png'))
  })
}
