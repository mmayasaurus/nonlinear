import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { Page } from '@playwright/test'
import type { NewIssue } from '../src/wire/NewIssue.ts'
import { expect, expectBigEnough, expectNoBarriers, expectNothingCutOff, expectRefusalIsSaid, expectWellMade, looks, picture, test, type Asks, type Nonlinear } from './nonlinear.ts'

// "Usage and stats" in the window that ships, on a real server with a real database. The session
// files of the AI programs are made up, and lie beside the data folder.

const issue = (title: string, more: Partial<NewIssue> = {}): NewIssue => ({
  team: 'TST', title, description: '', kind: 'feature', area: null, priority: 0, project: null, parent: null, labels: [],
  done_means: [], touches: [], outside: false, status: null, owners: [], due_on: null, files: [], ...more,
})
const file = (nonlinear: Nonlinear, title: string, more?: Partial<NewIssue>) => nonlinear.call({ create: { issue: issue(title, more), anyway: true } })
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name })
const radio = (page: Page, name: string) => page.getByRole('radio', { name, exact: true })
const heading = (page: Page, name: string) => page.getByRole('heading', { name, exact: true })
const tokens = (page: Page) => page.getByRole('region', { name: 'Tokens' })

let next = 1
/** Writes answers of a model into a session file of Claude Code, each of which read 1,000 and
    wrote 500. */
function answers(nonlinear: Nonlinear, count: number, { session = 'session-1', at = new Date() } = {}) {
  const folder = join(nonlinear.folder, '../home/.claude/projects/-Users-somebody-project')
  mkdirSync(folder, { recursive: true })
  const line = () => {
    const id = String(next++)
    const usage = { input_tokens: 1_000, output_tokens: 500, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }
    const message = { id: `msg_${id}`, type: 'message', role: 'assistant', model: 'claude-opus-5-6', content: [], usage }
    return `${JSON.stringify({ sessionId: session, type: 'assistant', requestId: `req_${id}`, timestamp: at.toISOString(), message })}\n`
  }
  appendFileSync(join(folder, `${session}.jsonl`), Array.from({ length: count }, line).join(''))
}
const isCounting = async (nonlinear: Nonlinear) => (await nonlinear.call({ window: { tokens: { days: 7 } } })).is_counting

test.describe('AI plans', () => {
  test('what a program once said about its limits stands there with its time', async ({ nonlinear, openWindow }) => {
    // Nobody asks the programs yet, so the reading is put into the database by hand.
    await nonlinear.stop()
    const data = new DatabaseSync(join(nonlinear.folder, 'nonlinear.db'))
    const [now, hour] = [Date.now(), 60 * 60_000]
    data.prepare('INSERT INTO limit_readings(account, name, used, window_minutes, full_again, at) VALUES(?, ?, ?, ?, ?, ?)')
      .run('claude', '5 hours', 35, 300, now + 2 * hour, now - 20 * 60_000)
    data.close()
    await nonlinear.startAgain()
    const page = await openWindow({ path: '/usage' })
    const plan = page.locator('.plan').first()
    await expect(plan).toContainText('5 hours')
    await expect(plan).toContainText('35% used')
    await expect(plan).toContainText('Full again')
    await expect(page.locator('.usage-asked')).toContainText('Asked 20 min')
    await expect(page.getByText('Your plan has room.')).toBeVisible()
    await expect(page.getByText('Nonlinear can’t ask Codex how much is left.')).toBeVisible()
  })

  test('counting is turned on by the keyboard, grows by itself in each window, and is stopped again', async ({ nonlinear, openWindow }) => {
    answers(nonlinear, 2)
    const page = await openWindow({ path: '/usage' })
    await expect(heading(page, 'Usage and stats')).toBeVisible()
    await expect(page.getByText('Nobody can say how much is left.')).toBeVisible()
    await expect(page.getByText('Nonlinear can’t ask Claude how much is left.')).toBeVisible()
    // Nobody can be asked yet, so nothing offers it.
    await expect(button(page, /Ask again/)).toHaveCount(0)
    await expect(tokens(page)).toContainText('Nothing is counted yet')
    await expect(tokens(page)).toContainText('~/.claude/projects')
    await button(page, 'Turn on counting tokens').focus()
    await page.keyboard.press('Enter')
    await expect(tokens(page)).toContainText('Read and written on Claude and Codex: 3,000 on the')
    expect(await isCounting(nonlinear)).toBe(true)
    await expect(tokens(page)).toBeFocused()
    const other = await openWindow({ path: '/usage' })
    await expect(tokens(other)).toContainText(': 3,000 on the')
    // Nobody in the crew has that session.
    await expect(tokens(other).getByRole('row', { name: /^Nobody in the crew/ })).toContainText('2K')
    // More comes, and neither window has to do anything.
    answers(nonlinear, 4)
    for (const window of [page, other]) await expect(tokens(window)).toContainText(': 9,000 on the')
    await button(other, 'Stop counting').click()
    for (const window of [page, other]) {
      await expect(tokens(window)).toContainText('Counting is off')
      await expect(tokens(window)).toContainText('What was counted until now is kept')
    }
    expect(await isCounting(nonlinear)).toBe(false)
    answers(nonlinear, 4)
    await button(page, 'Turn on counting tokens').click()
    for (const window of [page, other]) await expect(tokens(window)).toContainText(': 15,000 on the')
  })

  test('the days and how the numbers are put together stand in the address, and hold on both pages and after a reload', async ({ nonlinear, openWindow }) => {
    answers(nonlinear, 1)
    await nonlinear.call({ window: { count_tokens: { on: true } } })
    // Loading a page anew ends the stream that it had.
    const page = await openWindow({ path: '/usage', causes: [/^failed: \/v1\/changes$/] })
    await expect(tokens(page).getByRole('table')).toBeVisible()
    await radio(page, '7 days').click({ force: true })
    await radio(page, 'By account').click({ force: true })
    await button(page, 'Show as a table').click()
    await expect(tokens(page).getByRole('row', { name: /^Claude/ })).toContainText('1K')
    await expect(tokens(page).getByRole('row', { name: /^Codex/ })).toContainText('Nothing in these 7 days')
    await expect(tokens(page).getByRole('row', { name: /^Antigravity/ })).toContainText('Not counted')
    expect(Object.fromEntries(new URL(page.url()).searchParams)).toEqual({ days: '7', by: 'account', as: 'table' })
    await page.reload()
    await expect(radio(page, '7 days')).toBeChecked()
    await expect(radio(page, 'By account')).toBeChecked()
    await expect(page.getByRole('table', { name: 'Read and written, each day' })).toBeVisible()
    // Going back leads to the same place.
    await page.setViewportSize({ width: 960, height: 640 })
    const body = page.locator('[data-place="usage-plans"]')
    await body.evaluate((one) => { one.scrollTop = 90 })
    await page.getByRole('link', { name: 'Work', exact: true }).click()
    await expect(heading(page, 'The last 7 days')).toBeVisible()
    await page.goBack()
    await expect(radio(page, 'By account')).toBeChecked()
    await expect.poll(() => body.evaluate((one) => one.scrollTop)).toBe(90)
  })

  test('a no from the server stands where the button is, and is said also when the page has gone', async ({ nonlinear, openWindow }) => {
    answers(nonlinear, 1)
    const page = await openWindow({ path: '/usage', mayComplain: true })
    await expectRefusalIsSaid(page, () => button(page, 'Turn on counting tokens').click())
    await expect(tokens(page).getByRole('alert')).toBeVisible()
    // Pressed again, it works, and the no goes.
    await button(page, 'Turn on counting tokens').click()
    await expect(tokens(page).getByRole('table')).toBeVisible()
    await expect(tokens(page).getByRole('alert')).toHaveCount(0)
    // The answer comes when somebody is on the other page.
    let answer: () => void = () => undefined
    const held = new Promise<void>((resolve) => (answer = resolve))
    await page.route('**/v1/call', async (route) => {
      if (!(route.request().postData() ?? '').includes('count_tokens')) return route.fallback()
      await held
      return route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ stand_down: null, message: 'Not today.', detail: null, notice: null }) })
    })
    await button(page, 'Stop counting').click()
    await expect(button(page, 'Stop counting')).toHaveAttribute('aria-disabled', 'true')
    await page.getByRole('link', { name: 'Work', exact: true }).click()
    await expect(heading(page, 'The last 30 days')).toBeVisible()
    answer()
    await expect(page.locator('.toasts')).toContainText('Not today.')
    expect(await isCounting(nonlinear)).toBe(true)
  })

  test('new numbers don’t move the page, and while Nonlinear is away those that are there stay', async ({ nonlinear, openWindow }) => {
    answers(nonlinear, 1)
    await nonlinear.call({ window: { count_tokens: { on: true } } })
    const page = await openWindow({ path: '/usage?as=table', size: 'least', mayComplain: true })
    await expect(tokens(page).getByRole('table').first()).toBeVisible()
    const body = page.locator('[data-place="usage-plans"]')
    await body.evaluate((one) => { one.scrollTop = 120 })
    const at = () => body.evaluate((one) => one.scrollTop)
    const was = await at()
    expect(was).toBeGreaterThan(0)
    answers(nonlinear, 3)
    await expect(tokens(page).getByRole('row', { name: /^Nobody in the crew/ })).toContainText('4K')
    expect(await at()).toBe(was)
    await nonlinear.stop()
    await expect(page.getByText('Nonlinear doesn’t answer', { exact: false }).first()).toBeVisible()
    await expect(tokens(page).getByRole('row', { name: /^Nobody in the crew/ })).toContainText('4K')
    await button(page, 'Stop counting').focus()
    await expect(page.getByRole('tooltip')).toHaveText('Not while Nonlinear doesn’t answer')
    answers(nonlinear, 2)
    await nonlinear.startAgain()
    await expect(tokens(page).getByRole('row', { name: /^Nobody in the crew/ })).toContainText('6K')
    expect(await at()).toBe(was)
  })
})

test.describe('Work', () => {
  test('what an agent does shows by itself, and a number opens the issues behind it', async ({ nonlinear, openWindow }) => {
    const { teams } = await nonlinear.call({ window: 'basics' })
    const status = teams[0]?.statuses.find(({ name }) => name === 'To do')?.id ?? null
    const first = await file(nonlinear, 'Dye the wool', { status })
    await file(nonlinear, 'Card the fleece', { status })
    const page = await openWindow({ path: '/usage/work' })
    const other = await openWindow({ path: '/usage/work' })
    await expect(page.locator('.pile-sums')).toContainText('0finished2new')
    // Nonlinear itself has something to say in a copy that is new. That is answered first.
    const top = page.locator('.usage-now').first()
    const waiting = await nonlinear.call('ask_list')
    await expect(top).toContainText(`${String(waiting.length)} thing`)
    for (const { id } of waiting) await nonlinear.call({ owner: { answer: { ask: id, answer: 'Seen.' } } })
    await expect(top).toContainText('Nothing waits for you.')
    const agent = await nonlinear.asAgent('agent-a')
    await agent.call({ claim: { id: first, anyway: false, with: [] } })
    await agent.call({ stuck: { id: first, why: 'There is no dye.' } })
    for (const window of [page, other]) await expect(window.locator('.usage-now').first()).toContainText(`agent-a is stuck on ${first}`)
    await agent.call({ ask: { issue: first, question: 'Which color?', choices: [], pick: null, reason: null, meanwhile: null } as never })
    await expect(top).toContainText('1 thing waits for you')
    await nonlinear.call({ owner: { mark_done: { id: first, text: 'Good.', had: { crew: 'agent-a', since: (await nonlinear.call({ view: { id: first } })).claim?.since ?? 0 } } } })
    for (const window of [page, other]) await expect(window.locator('.pile-sums')).toContainText('1finished2new')
    await button(page, /^1 finished, show/).first().focus()
    await page.keyboard.press('Enter')
    const list = page.getByRole('dialog', { name: 'Finished' })
    await expect(list.getByRole('listitem')).toHaveText([new RegExp(`${first}.*Dye the wool`)])
    // It is current too: somebody gives the issue another name.
    await nonlinear.call({ edit: [{ what: { issue: first }, changes: [{ field: 'title', from: 'Dye the wool', to: 'Dye it blue' }] }] })
    await expect(list).toContainText('Dye it blue')
    await page.keyboard.press('Escape')
    await expect(list).toHaveCount(0)
    await expect(button(page, /^1 finished, show/).first()).toBeFocused()
  })
})

// ---- The files of an issue ----

/** Saves a file as an agent's program does, and puts it on an issue. */
async function attach(nonlinear: Nonlinear, to: string, name: string, content: string | Buffer, by: Asks = nonlinear) {
  const key = new URL(nonlinear.withKey()).hash.slice('#key='.length)
  const response = await fetch(`${nonlinear.address}/v1/blobs`, { method: 'PUT', headers: { Authorization: `Bearer ${key}` }, body: new Uint8Array(Buffer.from(content)) })
  const { ok: { sha } } = (await response.json()) as { ok: { sha: string } }
  return by.call({ attach: { issue: to, name, sha } })
}
/** A small picture: 2 by 2, all in one color. */
const PICTURE = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEklEQVR4nGNkSJjBwMDAxAAGAA0kAR+mTVJ+AAAAAElFTkSuQmCC', 'base64')
const at = (id: string, file: number, version?: number) => `/issue/${id}/file/${String(file)}${version === undefined ? '' : `?version=${String(version)}`}`
const versions = (page: Page) => page.getByRole('complementary', { name: 'About this file' }).getByRole('listitem')
const text = (page: Page) => page.locator('.text-view')
/** What the Mac was asked for until now. */
const askedOfMac = (nonlinear: Nonlinear) => {
  const log = join(nonlinear.folder, '../mac.jsonl')
  return existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n').map((line) => JSON.parse(line) as Record<string, { name?: string; path?: string }>) : []
}

test.describe('the page of a file', () => {
  test('a version that somebody adds doesn’t take the place of the one that is read', async ({ nonlinear, openWindow }) => {
    const id = await file(nonlinear, 'Dye the wool')
    const agent = await nonlinear.asAgent('agent-a')
    await attach(nonlinear, id, 'notes.txt', 'one\ntwo\n')
    const { id: number } = await attach(nonlinear, id, 'notes.txt', 'one\ntwo\nthree\n')
    const page = await openWindow({ path: at(id, number), causes: [/^failed: \/v1\/changes$/] })
    await expect(text(page)).toContainText('three')
    await expect(page.getByText('3 lines, 14 bytes')).toBeVisible()
    await expect(versions(page)).toHaveCount(2)
    await attach(nonlinear, id, 'notes.txt', 'four\n', agent)
    await expect(page.getByText('This is version 2. Version 3 is newer.')).toBeVisible()
    await expect(text(page)).toContainText('three')
    await page.getByRole('link', { name: 'Show the newest' }).click()
    await expect(text(page)).toHaveText(/four/)
    await expect(versions(page).first()).toContainText('agent-a')
    await versions(page).last().getByRole('link').focus()
    await page.keyboard.press('Enter')
    await expect(page.getByText('This is version 1. Version 3 is newer.')).toBeVisible()
    expect(new URL(page.url()).search).toBe('?version=1')
    await page.reload()
    await expect(page.getByText('This is version 1. Version 3 is newer.')).toBeVisible()
    await page.goBack()
    await expect(text(page)).toHaveText(/four/)
  })

  test('a new version is added under the name of the file, whatever the other one is called, and shows how far it is', async ({ nonlinear, openWindow }, testInfo) => {
    const id = await file(nonlinear, 'Dye the wool')
    const { id: number } = await attach(nonlinear, id, 'notes.txt', 'one\n')
    const page = await openWindow({ path: at(id, number) })
    await expect(text(page)).toContainText('one')
    let go: () => void = () => undefined
    const held = new Promise<void>((resolve) => (go = resolve))
    await page.route('**/v1/blobs', async (route) => {
      await held
      await route.continue()
    })
    const chooser = page.waitForEvent('filechooser')
    await button(page, 'Add a new version').click()
    await (await chooser).setFiles({ name: 'notes (1).txt', mimeType: 'text/plain', buffer: Buffer.from('two\n') })
    await expect(button(page, 'Stop notes.txt')).toBeVisible()
    await expectNothingCutOff(page)
    await picture(page, testInfo.outputPath('adding.png'))
    go()
    await expect(page.getByText('This is version 1. Version 2 is newer.')).toBeVisible()
    await expect(versions(page)).toHaveCount(3) // the two versions, and the line that says "Attached"
    await expect(page.getByText('Attached, 4 bytes')).toBeVisible()
    const { attachments } = await nonlinear.call({ view: { id } })
    expect(attachments.map(({ name, versions: all }) => [name, all.length])).toEqual([['notes.txt', 2]])
  })

  test('a copy is saved, opened and shown in the Finder: each press asks the Mac once', async ({ nonlinear, openWindow }) => {
    const id = await file(nonlinear, 'Dye the wool')
    const { id: number } = await attach(nonlinear, id, 'notes.txt', 'one\n')
    const page = await openWindow({ path: at(id, number) })
    await expect(text(page)).toContainText('one')
    // A real dialog stays open for a while. This Mac answers at once, so the calls are held back
    // until each button was pressed twice.
    let go = () => {}
    const pressed = new Promise<void>((yes) => { go = yes })
    await page.route('**/v1/call', async (route) => {
      await pressed
      await route.continue()
    })
    for (const name of ['Save as…', 'Open', 'Show in Finder']) {
      await button(page, name).focus()
      await page.keyboard.press('Enter')
      await page.keyboard.press('Enter')
    }
    go()
    await expect.poll(() => askedOfMac(nonlinear).map((one) => Object.keys(one)[0]).sort()).toEqual(['open_file', 'save_as', 'show_in_finder'])
    // The dialog was closed, so nothing says that something was saved.
    await expect(page.locator('.toast')).toHaveCount(0)
  })

  test('nothing in a file ever runs, and a broken picture says so', async ({ nonlinear, openWindow }) => {
    const id = await file(nonlinear, 'Dye the wool')
    const code = '<html><script>window.itRan = true</script><img src=x onerror="window.itRan = true"></html>'
    const { id: html } = await attach(nonlinear, id, 'report.html', code)
    const { id: svg } = await attach(nonlinear, id, 'drawing.svg', `<svg xmlns="http://www.w3.org/2000/svg">${code}</svg>`)
    const { id: lies } = await attach(nonlinear, id, 'photo.png', code)
    const { id: zip } = await attach(nonlinear, id, 'old.zip', 'PK')
    const page = await openWindow({ path: at(id, html) })
    await expect(page.getByText('This is a web page, shown as text.')).toBeVisible()
    await expect(text(page)).toContainText('itRan = true')
    const other = await openWindow({ path: at(id, svg) })
    await expect(other.getByText('This is a picture made of text, shown as text.')).toBeVisible()
    const third = await openWindow({ path: at(id, lies) })
    await expect(third.getByText('This picture can’t be shown here')).toBeVisible()
    const fourth = await openWindow({ path: at(id, zip) })
    await expect(fourth.getByText('This kind of file can’t be shown')).toBeVisible()
    for (const window of [other, third, fourth]) expect(await window.evaluate(() => 'itRan' in window)).toBe(false)
  })

  test('it goes into the trash and comes back, and says so in each window where it is open', async ({ nonlinear, openWindow }) => {
    const id = await file(nonlinear, 'Dye the wool')
    const { id: number } = await attach(nonlinear, id, 'color.png', PICTURE)
    // Of a file that was removed the server says no, and the browser writes that down.
    const page = await openWindow({ path: at(id, number), mayComplain: true })
    const other = await openWindow({ path: at(id, number), mayComplain: true })
    for (const window of [page, other]) await expect(window.getByText('2 × 2')).toBeVisible()
    await button(page, 'More').click()
    await page.getByRole('menuitem', { name: 'Put it in the trash' }).click()
    for (const window of [page, other]) await expect(window.getByRole('heading', { name: 'This file is in the trash' })).toBeVisible()
    await page.locator('.toast').getByRole('button', { name: 'Undo' }).click()
    for (const window of [page, other]) await expect(window.getByText('2 × 2')).toBeVisible()
    await nonlinear.call({ owner: { trash: [{ kind: 'file', id: String(number) }] } })
    await button(other, 'Put it back').focus()
    await other.keyboard.press('Enter')
    for (const window of [page, other]) await expect(window.getByText('2 × 2')).toBeVisible()
    // Removed for good, while it is open.
    await nonlinear.call({ owner: { trash: [{ kind: 'file', id: String(number) }] } })
    await nonlinear.call({ owner: { empty_trash: [{ kind: 'file', id: String(number), at: (await nonlinear.call({ window: 'trash' })).items[0]?.at ?? 0 }] } })
    for (const window of [page, other]) {
      await expect(window.getByRole('heading', { name: `This file isn’t on ${id}` })).toBeVisible()
      await expect(window.getByText(`File number ${String(number)} was removed for good.`)).toBeVisible()
      await expect(button(window, 'Put it back')).toHaveCount(0)
    }
  })

  test('a file that didn’t come because Nonlinear was away comes once it is back', async ({ nonlinear, openWindow }) => {
    const id = await file(nonlinear, 'Dye the wool')
    const { id: number } = await attach(nonlinear, id, 'notes.txt', 'one\n')
    await attach(nonlinear, id, 'notes.txt', 'two\n')
    const page = await openWindow({ path: at(id, number), mayComplain: true })
    await expect(text(page)).toContainText('two')
    await nonlinear.stop()
    await expect(page.getByText('Nonlinear doesn’t answer', { exact: false }).first()).toBeVisible()
    await versions(page).last().getByRole('link').click()
    await expect(page.getByText('This file didn’t come')).toBeVisible()
    await nonlinear.startAgain()
    await expect(text(page)).toContainText('one')
  })
})

test.describe('files on their way to an issue', () => {
  const open = async (page: Page) => { await button(page, 'The files of an issue').click() }
  const choose = async (page: Page, files: { name: string; content: string }[]) => {
    const chooser = page.waitForEvent('filechooser')
    await button(page, 'Attach').click()
    await (await chooser).setFiles(files.map(({ name, content }) => ({ name, mimeType: 'text/plain', buffer: Buffer.from(content) })))
  }
  const names = async (nonlinear: Nonlinear, id: string) => (await nonlinear.call({ view: { id } })).attachments.map(({ name, versions: { length } }) => `${name} ${String(length)}`)
  const going = (page: Page) => page.locator('.files-going li')
  /** Holds back what the window sends of files, until what this gives back is called. */
  const hold = async (page: Page) => {
    let go: () => void = () => undefined
    const held = new Promise<void>((resolve) => (go = resolve))
    await page.route('**/v1/blobs', async (route) => {
      await held
      await route.continue()
    })
    return go
  }

  test('several go one after the other, a name that is there gets a version, and every window sees them', async ({ nonlinear, openWindow }) => {
    const id = await file(nonlinear, 'Dye the wool')
    await attach(nonlinear, id, 'a.txt', 'before')
    const page = await openWindow({ shows: 'dev' })
    await open(page)
    const go = await hold(page)
    await choose(page, [{ name: 'b.txt', content: 'b' }, { name: 'a.txt', content: 'a' }])
    await expect(going(page).nth(0)).toHaveAttribute('data-state', 'going')
    await expect(going(page).nth(1)).toContainText('Comes next, as version 2')
    // Somebody leaves the page. They go on, and nothing is said about it.
    await open(page)
    await expect(going(page)).toHaveCount(0)
    // The app asks whether the window may go.
    const asks = (how: string) => page.evaluate((how) => {
      const detail: { how: string; state?: string } = { how }
      window.dispatchEvent(new CustomEvent('nonlinear:leaving', { detail }))
      return detail.state
    }, how)
    expect(await asks('begin')).toBe('saving')
    expect(await asks('stayed')).toBe('saving')
    await expect(page.locator('.toast')).toContainText('This window stays, because 2 files are still on their way.')
    go()
    await expect.poll(() => names(nonlinear, id)).toEqual(['a.txt 2', 'b.txt 1'])
    await expect.poll(() => asks('begin')).toBe('done')
    await open(page)
    await expect(page.locator('.files-there li')).toHaveText([/a\.txt.*Version 2/, /b\.txt/])
  })

  test('one that is stopped isn’t attached, and one that is refused says why and can go again', async ({ nonlinear, openWindow }) => {
    const id = await file(nonlinear, 'Dye the wool')
    const page = await openWindow({ shows: 'dev', mayComplain: true })
    await open(page)
    const go = await hold(page)
    await choose(page, [{ name: 'a.txt', content: 'a' }, { name: 'b.txt', content: 'b' }])
    await button(page, 'Stop a.txt').click()
    await expect(going(page).nth(0)).toContainText('Stopped, so it isn’t attached')
    go()
    await expect.poll(() => names(nonlinear, id)).toEqual(['b.txt 1'])
    await page.unroute('**/v1/blobs')
    await page.route('**/v1/call', async (route) => {
      if (!(route.request().postData() ?? '').includes('"attach"')) return route.fallback()
      return route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ stand_down: null, message: 'That name is odd.', detail: null, notice: null }) })
    })
    await choose(page, [{ name: 'c.txt', content: 'c' }])
    const line = going(page).filter({ hasText: 'c.txt' })
    await expect(line).toContainText('That name is odd.')
    // It is said there, and nowhere a second time.
    await expect(page.locator('.not-saved-bar')).toHaveCount(0)
    await page.unroute('**/v1/call')
    await line.getByRole('button', { name: 'Try again: c.txt' }).click()
    await expect.poll(() => names(nonlinear, id)).toEqual(['b.txt 1', 'c.txt 1'])
    await expect(line).toHaveAttribute('data-state', 'attached')
  })

  test('one that Nonlinear went away from is kept: the window doesn’t close over it', async ({ nonlinear, openWindow }) => {
    const id = await file(nonlinear, 'Dye the wool')
    const page = await openWindow({ shows: 'dev', mayComplain: true })
    await open(page)
    const go = await hold(page)
    await choose(page, [{ name: 'a.txt', content: 'a' }])
    await expect(going(page)).toHaveAttribute('data-state', 'going')
    await open(page)
    await nonlinear.stop()
    go()
    await expect(page.locator('.toast')).toContainText('“a.txt” wasn’t attached.')
    await nonlinear.startAgain()
    const state = () => page.evaluate(() => {
      const detail: { how: string; state?: string } = { how: 'begin' }
      window.dispatchEvent(new CustomEvent('nonlinear:leaving', { detail }))
      return detail.state
    })
    await expect.poll(state).toBe('needs_you')
    await expect(page.locator('.toast').filter({ hasText: 'This window stays, because 1 file wasn’t attached.' }).first()).toBeVisible()
    await page.unroute('**/v1/blobs')
    await page.locator('.toast').getByRole('button', { name: 'Try again' }).click()
    await expect.poll(() => names(nonlinear, id)).toEqual(['a.txt 1'])
    await expect.poll(state).toBe('done')
  })
})

for (const { name, ...look } of looks) {
  test(`the page of a file can be read: ${name}`, async ({ nonlinear, openWindow }, testInfo) => {
    const id = await file(nonlinear, 'Dye the wool', { done_means: ['The color holds'] })
    const agent = await nonlinear.asAgent('agent-a')
    const { id: notes } = await attach(nonlinear, id, 'notes.md', '# Dyes\n\nMadder gives red.\n'.repeat(30))
    await attach(nonlinear, id, 'notes.md', '# Dyes\n\nWeld gives yellow.\n'.repeat(30), agent)
    const { id: color } = await attach(nonlinear, id, 'color.png', PICTURE)
    const page = await openWindow({ path: at(id, notes, 1), ...look })
    await expect(text(page)).toContainText('Madder')
    await expectWellMade(page)
    await picture(page, testInfo.outputPath('text.png'))
    const other = await openWindow({ path: at(id, color), ...look })
    await expect(other.getByText('2 × 2')).toBeVisible()
    await expectWellMade(other)
    await picture(other, testInfo.outputPath('picture.png'))
    await nonlinear.call({ owner: { trash: [{ kind: 'file', id: String(color) }] } })
    await expect(other.getByRole('heading', { name: 'This file is in the trash' })).toBeVisible()
    await expectWellMade(other)
    await picture(other, testInfo.outputPath('trash.png'))
  })
  test.describe(name, () => {
    test.use({ issues: 40 })
    test('both pages can be read', async ({ nonlinear, openWindow }, testInfo) => {
      const day = 24 * 60 * 60_000
      for (let i = 0; i < 20; i++) answers(nonlinear, (i * 7) % 11 + 1, { session: `session-${String(i)}`, at: new Date(Date.now() - i * day) })
      await nonlinear.call({ window: { count_tokens: { on: true } } })
      const page = await openWindow({ path: '/usage', ...look })
      await expect(tokens(page).getByRole('table')).toBeVisible()
      await expect(tokens(page)).not.toContainText('still being read')
      await expectWellMade(page)
      await picture(page, testInfo.outputPath('plans.png'))
      await page.getByRole('link', { name: 'Work', exact: true }).click()
      await expect(page.getByRole('table', { name: 'Work, by agent' })).toBeVisible()
      await expectWellMade(page)
      await picture(page, testInfo.outputPath('work.png'))
      await page.locator('.pile-sums').getByRole('button', { name: /show/ }).first().click()
      await expect(page.getByRole('dialog').getByRole('listitem').first()).toBeVisible()
      await expectNoBarriers(page)
      await expectNothingCutOff(page)
      // Nothing behind it can be pressed now.
      await expectBigEnough(page, '[role=dialog]')
      await picture(page, testInfo.outputPath('behind.png'))
    })
  })
}
