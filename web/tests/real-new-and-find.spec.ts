import type { Page } from '@playwright/test'
import type { NewIssue } from '../src/wire/NewIssue.ts'
import { expect, expectBigEnough, expectNoBarriers, expectNothingCutOff, looks, picture, test, type Asks, type Nonlinear } from './nonlinear.ts'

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
const hits = (page: Page) => page.getByRole('listbox', { name: 'What was found' }).getByRole('option')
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
const at = (page: Page) => new URL(page.url())
/** Whatever has just come up under a pointer that hasn't moved takes no press. */
const press = async (page: Page, name: string | RegExp, within = page.locator('body')) => {
  await page.mouse.move(3, 3)
  await within.getByRole('button', { name }).click()
}
/** The keys count once the window is there. */
const isThere = (page: Page) => expect(heading(page, 'Drafts').or(search(page))).toBeVisible()
async function openNew(page: Page) {
  await isThere(page)
  await page.keyboard.press('c')
  await expect(title(page)).toBeFocused()
}
/** The Mac's window to choose files gives these. */
async function attach(page: Page, name: string) {
  const chooser = page.waitForEvent('filechooser')
  await press(page, 'Attach', dialog(page))
  await (await chooser).setFiles({ name, mimeType: 'text/plain', buffer: Buffer.from(`The words of ${name}`) })
}
/** A window at Drafts, which has nothing that takes a letter. */
const start = { path: '/drafts' } as const

test.describe('New issue', () => {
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
    await press(page, /^Add what has to be so/, dialog(page))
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
    await expect(toast(page)).toContainText('WEB-1 is filed.')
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
    await press(other, 'Go on writing')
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
    await expect(toast(page)).toContainText('TST-1 is filed.')
    expect(await titles(nonlinear)).toEqual(['Dye the wool'])
    await expect.poll(() => drafts(nonlinear)).toEqual([])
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
    await expect(dialog(page).getByText('Nobody knows yet whether it is filed.')).toBeVisible()
    await title(page).press('End')
    await page.keyboard.type(' twice')
    await expect(title(page)).toHaveValue('Dye the wool twice')
    await page.keyboard.press('Meta+Enter')
    await nonlinear.startAgain()
    await expect(toast(page).filter({ hasText: 'TST-1 is filed.' })).toContainText('What you wrote since then is still a draft.')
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
    await expect(dialog(page).getByText('It is being filed. Write on once Nonlinear has answered.')).toBeVisible()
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
    expect(at(page).pathname).toBe('/drafts')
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
    await expect(dialog(page).getByRole('alert')).toContainText('It looks like it is filed already.')
    await expect(dialog(page).getByText('This looks like it is filed already')).toBeVisible()
    await expect(dialog(page).locator('.new-issue-alike')).toContainText('TST-1')
    expect(await titles(nonlinear)).toHaveLength(1)
    await page.keyboard.press('Meta+Enter')
    await expect(toast(page)).toContainText('TST-2 is filed.')
  })

  test('"Create another": the next one begins at once with its title, and what was filed is said above it', async ({ nonlinear, openWindow }) => {
    const page = await openWindow(start)
    await isThere(page)
    await openNew(page)
    await dialog(page).getByText('Create another').click()
    await title(page).focus()
    for (const name of ['Dye the wool', 'Card the fleece', 'Spin the yarn']) {
      await page.keyboard.type(name)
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
    await expect(toast(page)).toContainText('TST-1 is filed.')
    // The very same words find it now, without anybody asking again.
    await expect(hits(page)).toHaveCount(1)
    await nonlinear.stop()
    await search(page).fill('sheep')
    await expect(hits(page)).toHaveCount(1)
    await search(page).fill('goat')
    await expect(page.getByRole('heading', { name: /^Nothing found/ })).toHaveCount(0)
    await nonlinear.startAgain()
    await expect(page.getByRole('heading', { name: 'Nothing found for “goat”' })).toBeVisible()
    // A no says why, and it is asked again by itself.
    let isBroken = true
    await page.route('**/v1/call', (route) =>
      isBroken && (route.request().postData() ?? '').includes('"search"') ? route.fulfill({ status: 500, json: { message: 'It broke.', detail: null, life: null } }) : route.fallback())
    await search(page).fill('lamb')
    await expect(page.getByText('It broke.')).toBeVisible()
    isBroken = false
    await expect(page.getByRole('heading', { name: 'Nothing found for “lamb”' })).toBeVisible()
  })

  test.describe('of very many', () => {
    test('200 are shown, and it says that there are more', async ({ nonlinear, openWindow }) => {
      for (let i = 0; i < 201; i++) await file(nonlinear.call, `Wool number ${String(i)}`)
      const page = await openWindow({ path: '/search?words=wool' })
      await expect(hits(page)).toHaveCount(200)
      await expect(page.getByText('These are the first 200. Add a word to find the others.')).toBeVisible()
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
    await expect(page.getByRole('listitem', { name: `A comment on ${id}` })).toContainText(`${id} is in the trash, or was removed. Your words are still here.`)
    // By the keys: it goes, and the next line has the focus.
    await page.getByRole('button', { name: 'Throw this draft away: Card the fleece' }).focus()
    await page.keyboard.press('Enter')
    await expect(lines).toHaveCount(1)
    await expect(lines).toBeFocused()
    await expect.poll(async () => (await drafts(nonlinear)).map(([name]) => name)).toEqual(['comment'])
    await press(page, /^Throw this draft away: A comment/)
    await expect(page.getByText('No draft is kept')).toBeVisible()
    await expect(toast(page)).toContainText('2 drafts are thrown away')
    await toast(page).getByRole('button', { name: 'Put them back' }).click()
    await expect(lines).toHaveCount(2)
    await expect.poll(async () => (await drafts(nonlinear)).map(([, one]) => one).sort()).toEqual(['Card the fleece', 'It should be blue', 'With the small combs'])
    // It opens where it is written on.
    await press(page, 'Go on writing')
    await expect(title(page)).toHaveValue('Card the fleece')
    await expect(text(page)).toHaveValue('With the small combs')
  })

  test('several new issues are kept beside each other, also in the list of New issue', async ({ openWindow }) => {
    const page = await openWindow(start)
    await isThere(page)
    await openNew(page)
    await page.keyboard.type('Dye the wool')
    await page.keyboard.press('Escape')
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
})

test.describe('the command menu', () => {
  test('it offers only what is there, goes there, and takes the last change back after a look at what it was', async ({ nonlinear, openWindow }) => {
    const id = await file(nonlinear.call, 'Dye the wool')
    const page = await openWindow({ ...start, mayComplain: true })
    await isThere(page)
    await page.keyboard.press('Meta+k')
    await expect(line(page, 'Drafts')).toBeVisible()
    await expect(line(page, 'New issue')).toBeVisible()
    await expect(line(page, 'Search everything')).toBeVisible()
    // Nothing was changed that could be taken back, and Enter does what the first line says.
    await expect(line(page, /^Undo the last change/)).toHaveAttribute('aria-disabled', 'true')
    await page.keyboard.press('Escape')
    await nonlinear.call({ edit: [{ what: { issue: id }, changes: [{ field: 'priority', from: 0, to: 1 }] }] })
    await nonlinear.call({ edit: [{ what: { issue: id }, changes: [{ field: 'title', from: 'Dye the wool', to: 'Dye the wool blue' }] }] })
    await page.waitForTimeout(300)
    await page.keyboard.press('Meta+k')
    const undo = line(page, /^Undo the last change/)
    await expect(undo).toContainText(`${id}, you changed the title: Dye the wool → Dye the wool blue`)
    // Typing and Enter never do it.
    await page.keyboard.type('undo')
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
    await expect(hits(page)).toHaveCount(1)
    expect(at(page).search).toBe('?words=wool')
    // The server is gone: what changes something is off, and the rest goes on.
    await nonlinear.stop()
    await expect(page.getByText(/doesn’t answer/).first()).toBeVisible()
    await page.keyboard.press('Meta+k')
    await expect(undo).toHaveAttribute('aria-disabled', 'true')
    await line(page, 'Drafts').click()
    await expect(heading(page, 'Drafts')).toBeVisible()
  })
})

test.describe('the command menu about issues', () => {
  const row = (page: Page, id: string) => page.locator(`[data-issue="${id}"]`)
  /** The list of issues comes with another piece. Until it is in the window, there is no issue to
      be at, and these wait. */
  async function openList(openWindow: (how: { path: string; mayComplain: boolean }) => Promise<Page>, path = '/team/TST/issues') {
    const page = await openWindow({ path, mayComplain: true })
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    test.skip((await page.title()) === 'Nothing here', 'The screens of issues are not in the window yet')
    return page
  }
  /** Keys rest on a line for a moment after somebody else changed the list. */
  const seen = (page: Page) => page.waitForTimeout(500)
  /** What was opened before has to be gone: the menu opens over nothing else. */
  const openMenu = async (page: Page) => {
    await expect(page.locator('.veil, .pop')).toHaveCount(0)
    await page.keyboard.press('Meta+k')
    await expect(menu(page)).toBeVisible()
  }
  const has = (nonlinear: Nonlinear, id: string, what: Partial<Awaited<ReturnType<typeof there>>>) => expect.poll(() => there(nonlinear, id)).toMatchObject(what)

  test('one in the list: a choice opens at its line, and what changes it at once needs more than Enter', async ({ nonlinear, openWindow }) => {
    const [first, second] = [await file(nonlinear.call, 'Dye the wool'), await file(nonlinear.call, 'Card the fleece')]
    const page = await openList(openWindow)
    await seen(page)
    await row(page, first).focus()
    await openMenu(page)
    await expect(menu(page).getByText(`${first}, Dye the wool`)).toBeVisible()
    // The first line is marked. It only opens a choice.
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
    await pick(page, /^Change the owner/)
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
    await toast(page).filter({ hasText: 'in the trash' }).getByRole('button', { name: 'Undo' }).click()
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
    await openMenu(page)
    await pick(page, 'End agent-b’s claim')
    await press(page, 'End the claim', page.getByRole('dialog', { name: /^End agent-b’s claim/ }))
    await has(nonlinear, id, { claim: null, status: 'To do' })
    // A choice that ends a claim asks as well.
    await b.call({ claim: { id, anyway: false, with: [] } })
    await expect(page.getByText('agent-b has this').first()).toBeVisible()
    await openMenu(page)
    await pick(page, /^Change the status/)
    await page.mouse.move(3, 3)
    await page.getByRole('menuitemradio', { name: 'To do' }).click()
    await press(page, 'Leave it', page.getByRole('dialog', { name: /agent-b has/ }))
    await has(nonlinear, id, { claim: expect.objectContaining({ crew: 'agent-b' }) as never })
  })

  test('several that are selected change together, and in one step back', async ({ nonlinear, openWindow }) => {
    const [first, second, third] = [await file(nonlinear.call, 'Dye the wool'), await file(nonlinear.call, 'Card the fleece'), await file(nonlinear.call, 'Spin the yarn')]
    const page = await openList(openWindow)
    await row(page, first).click({ modifiers: ['Meta'] })
    await row(page, second).click({ modifiers: ['Meta'] })
    await openMenu(page)
    await expect(menu(page).getByText(/^2 issues selected: /)).toBeVisible()
    await pick(page, /^Change the priority/)
    await page.mouse.move(3, 3)
    await page.getByRole('menuitemradio', { name: 'High' }).click()
    for (const [id, priority] of [[first, 2], [second, 2], [third, 0]] as const) await has(nonlinear, id, { priority })
    await toast(page).filter({ hasText: 'The priority of 2 issues was changed.' }).getByRole('button', { name: 'Undo' }).click()
    for (const id of [first, second]) await has(nonlinear, id, { priority: 0 })
    await openMenu(page)
    await pick(page, /^Put them in the trash/)
    await press(page, 'Put in the trash', page.getByRole('dialog', { name: /^Put 2 issues in the trash/ }))
    await expect(row(page, first)).toHaveCount(0)
    await expect(row(page, second)).toHaveCount(0)
    await expect(row(page, third)).toBeVisible()
    await toast(page).filter({ hasText: '2 issues are in the trash.' }).getByRole('button', { name: 'Undo' }).click()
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
  const leads = ['Waiting on you', 'Inbox', 'My issues', 'All issues', 'Crew and accounts']
  expect(named.filter((name) => leads.includes(name)).sort()).toEqual(leads.filter(isPlace).sort())
  // And what is done to an issue in a list, if there is a list.
  if (!isPlace('All issues') && !isPlace('My issues')) expect(named).not.toContain('Up and down')
  /** Each line, what to press for it, and how one sees that it did something. */
  const does: Record<string, () => Promise<void>> = {
    'Do something, or find an issue': async () => {
      await page.keyboard.press('Meta+k')
      await expect(menu(page)).toBeVisible()
      await line(page, 'Drafts').click()
      await expect(menu(page)).toHaveCount(0)
    },
    'New issue': async () => {
      await page.keyboard.press('c')
      await expect(dialog(page)).toBeVisible()
    },
    'Send, or create': async () => {
      await page.keyboard.type('Dye the wool')
      await page.keyboard.press('Meta+Enter')
      await expect(toast(page)).toContainText('is filed.')
    },
    'Undo the last change': async () => {
      await page.waitForTimeout(500)
      await page.keyboard.press('Meta+z')
      await expect(toast(page).filter({ hasText: 'is filed.' })).toHaveCount(0)
    },
    'Search everything': async () => {
      await page.keyboard.press('/')
      await expect(search(page)).toBeFocused()
    },
    'Close, or go back': async () => {
      await page.keyboard.press('Escape')
      await expect(heading(page, 'Drafts')).toBeVisible()
    },
    'Show this list': async () => {
      await page.keyboard.press('?')
      await expect(list).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(list).toHaveCount(0)
    },
  }
  // Those of other screens come with them, and are tried there.
  const others = [...leads, 'Up and down', 'Open it', 'Select it', 'Select all', 'Pick a card up, and put it down', 'Move the card you picked up', 'Status', 'Priority', 'Label', 'Owner']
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
    await expect(dialog(page).getByText('Draft saved')).toBeVisible()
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
