import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import type { NewIssue } from '../src/wire/NewIssue.ts'
import { expect, expectBigEnough, expectNoBarriers, expectNothingCutOff, expectRefusalIsSaid, expectWellMade, looks, picture, test, type Nonlinear } from './nonlinear.ts'
import { attach, hold as holdCall } from './real-parts.ts'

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
    const usage = { speed: 'standard', input_tokens: 1_000, output_tokens: 500, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }
    const message = { id: `msg_${id}`, type: 'message', role: 'assistant', model: 'claude-opus-5-6', content: [], usage }
    return `${JSON.stringify({ sessionId: session, type: 'assistant', requestId: `req_${id}`, timestamp: at.toISOString(), message })}\n`
  }
  appendFileSync(join(folder, `${session}.jsonl`), Array.from({ length: count }, line).join(''))
}
const isCounting = async (nonlinear: Nonlinear) => (await nonlinear.call({ window: { tokens: { days: 7 } } })).is_counting

test.describe('AI plans', () => {
  test('one model group can be used up while another still has room', async ({ nonlinear, openWindow }) => {
    await nonlinear.stop()
    const home = join(nonlinear.folder, '../home')
    mkdirSync(home, { recursive: true })
    const reset = new Date(Date.now() + 2 * 60 * 60_000).toISOString()
    writeFileSync(join(home, 'usage.json'), JSON.stringify({ groups: [
      { name: 'Anthropic and OpenAI', window: 'weekly', remaining_fraction: 0.65 },
      { name: 'Gemini', window: '5h', remaining_fraction: 0, reset_time: reset },
    ] }))
    await nonlinear.startAgain()
    const page = await openWindow({ path: '/usage', size: 'least' })
    const plan = page.locator('.plan').filter({ has: heading(page, 'Antigravity') })
    const limits = plan.locator('.limit')
    await expect(limits).toHaveCount(2)
    await expect(limits.first()).toContainText('Gemini')
    await expect(limits.first()).toContainText('Exhausted')
    await expect(limits.first()).toContainText('Resets')
    await expect(limits.last()).toContainText('65% left')
    await expect(limits.last().locator('rect')).toHaveAttribute('width', '35%')
    await expect(page.locator('.usage-now')).not.toContainText('Antigravity is used up')
    await expect(button(page, 'Refresh')).toHaveAttribute('aria-disabled', 'true')
    await expectWellMade(page)
  })

  test('counting is turned on by the keyboard, grows by itself in each window, and is stopped again', async ({ nonlinear, openWindow }) => {
    answers(nonlinear, 2)
    const page = await openWindow({ path: '/usage' })
    await expect(heading(page, 'Usage and stats')).toBeVisible()
    await expect(page.getByText('Remaining usage unknown.')).toBeVisible()
    await expect(page.getByText('Nonlinear can’t ask Claude how much is left.')).toBeVisible()
    // This home has session files but no program to ask.
    await expect(button(page, /Refresh/)).toHaveCount(0)
    await expect(tokens(page)).toContainText('Nothing is counted yet')
    await expect(tokens(page)).toContainText('~/.claude/projects')
    await button(page, 'Turn on token counting').focus()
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
      await expect(tokens(window)).toContainText('Previous counts will reappear')
    }
    expect(await isCounting(nonlinear)).toBe(false)
    answers(nonlinear, 4)
    await button(page, 'Turn on token counting').click()
    for (const window of [page, other]) await expect(tokens(window)).toContainText(': 15,000 on the')
  })

  test('the days and how the numbers are put together stand in the address, and hold on both pages and after a reload', async ({ nonlinear, openWindow }) => {
    answers(nonlinear, 1)
    await nonlinear.call({ window: { count_tokens: { on: true } } })
    // Loading a page anew ends the stream that it had.
    const page = await openWindow({ path: '/usage', causes: [/^failed: \/v1\/changes$/] })
    await expect(tokens(page).getByRole('table', { name: 'Tokens, by agent' })).toBeVisible()
    await radio(page, '7 days').click({ force: true })
    await radio(page, 'By account').click({ force: true })
    await button(page, 'Show as a table').click()
    await expect(tokens(page).locator('.by-what').getByRole('row', { name: /^Claude/ })).toContainText('1K')
    await expect(tokens(page).locator('.by-what').getByRole('row', { name: /^Codex/ })).toContainText('No usage in the past 7 days')
    await expect(tokens(page).getByRole('row', { name: /^Antigravity/ })).toContainText('Not counted')
    expect(Object.fromEntries(new URL(page.url()).searchParams)).toEqual({ days: '7', by: 'account', as: 'table' })
    await page.reload()
    await expect(radio(page, '7 days')).toBeChecked()
    await expect(radio(page, 'By account')).toBeChecked()
    await expect(page.getByRole('table', { name: 'Tokens read and written per day' })).toBeVisible()
    // Going back leads to the same place.
    await page.setViewportSize({ width: 960, height: 640 })
    const body = page.locator('[data-place="usage-plans"]')
    // This line comes last, above the rest. What moves down keeps its place, so the number would be another.
    await expect(page.getByText('This is a comparison, not a bill.')).toBeVisible()
    await body.evaluate((one) => { one.scrollTop = 90 })
    await page.getByRole('link', { name: 'Work', exact: true }).click()
    await expect(heading(page, 'The last 7 days')).toBeVisible()
    await page.goBack()
    await expect(radio(page, 'By account')).toBeChecked()
    await expect.poll(() => body.evaluate((one) => one.scrollTop)).toBe(90)
    // And so does the link of the other page. By keys: the pointer hasn't moved since its last press.
    await page.getByRole('link', { name: 'Work', exact: true }).focus()
    await page.keyboard.press('Enter')
    await expect(heading(page, 'The last 7 days')).toBeVisible()
    await page.getByRole('link', { name: 'AI plans', exact: true }).focus()
    await page.keyboard.press('Enter')
    await expect(radio(page, 'By account')).toBeChecked()
    expect(Object.fromEntries(new URL(page.url()).searchParams)).toEqual({ days: '7', by: 'account', as: 'table' })
    await radio(page, 'Custom').click()
    await expect(page.getByRole('link', { name: 'Work', exact: true })).not.toHaveAttribute('href', /days=|dates=/)
  })

  test('a no from the server stands where the button is, and is said also when the page has gone', async ({ nonlinear, openWindow }) => {
    answers(nonlinear, 1)
    const page = await openWindow({ path: '/usage', mayComplain: true })
    await expectRefusalIsSaid(page, () => button(page, 'Turn on token counting').click())
    await expect(tokens(page).getByRole('alert')).toBeVisible()
    // Pressed again, it works, and the no goes.
    await button(page, 'Turn on token counting').click()
    await expect(tokens(page).getByRole('table', { name: 'Tokens, by agent' })).toBeVisible()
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

  test('the tokens are asked for again when an issue comes out of the trash, which no number here names yet', async ({ nonlinear, openWindow }) => {
    answers(nonlinear, 1)
    await nonlinear.call({ window: { count_tokens: { on: true } } })
    const id = await file(nonlinear, 'Dye the wool')
    await nonlinear.call({ owner: { trash: [{ kind: 'issue', id }] } })
    const page = await openWindow({ path: '/usage' })
    await expect(tokens(page)).toContainText(': 1,500 on the')
    // What was on its way when the page opened is over.
    await page.waitForTimeout(500)
    let asked = 0
    page.on('request', (one) => { if (/"window":\s*{\s*"tokens"/.test(one.postData() ?? '')) asked++ })
    await nonlinear.call({ owner: { put_back: [{ kind: 'issue', id }] } })
    await expect.poll(() => asked).toBeGreaterThan(0)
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
    await expect(page.getByText('Nonlinear isn’t responding', { exact: false }).first()).toBeVisible()
    await expect(tokens(page).getByRole('row', { name: /^Nobody in the crew/ })).toContainText('4K')
    await button(page, 'Stop counting').focus()
    await expect(page.getByRole('tooltip')).toHaveText('Unavailable while Nonlinear isn’t responding')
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
    const second = await file(nonlinear, 'Card the fleece', { status })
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
    // What the owner put out of sight waits for nobody, here as little as in the sidebar.
    await agent.call({ ask: { issue: second, question: 'Which wheel?', choices: [], pick: null, reason: null, meanwhile: null } })
    await expect(top).toContainText('2 things wait for you')
    await nonlinear.call({ owner: { snooze: { id: second, until: null, end_claim: null, wake: false } } })
    await expect(top).toContainText('1 thing waits for you')
    expect((await nonlinear.call({ window: 'numbers' })).waiting).toBe(1)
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

const names = async (nonlinear: Nonlinear, id: string) => (await nonlinear.call({ view: { id } })).attachments.map(({ name, versions: { length } }) => `${name} ${String(length)}`)
/** The lines about files on their way. */
const going = (page: Page) => page.locator('.files-going li')
/** Holds back what the window sends of files, until what this gives back is called. */
const hold = async (page: Page) => {
  let go: () => void = () => undefined
  const held = new Promise<void>((resolve) => (go = resolve))
  await page.route('**/v1/blobs', async (route) => {
    await held
    // The page can have been loaded again meanwhile.
    await route.continue().catch(() => undefined)
  })
  return go
}
const choose = async (page: Page, press: string, ...files: { name: string; content: string }[]) => {
  const chooser = page.waitForEvent('filechooser')
  // A text of the issue has such a button too.
  await button(page, press).last().click()
  await (await chooser).setFiles(files.map(({ name, content }) => ({ name, mimeType: 'text/plain', buffer: Buffer.from(content) })))
}
const toast = (page: Page, words: string) => page.locator('.toast').filter({ hasText: words })

test.describe('the page of a file', () => {
  test('a new version goes to the file whose page it is, also if another one has the same name', async ({ nonlinear, openWindow }) => {
    const id = await file(nonlinear, 'Dye the wool')
    const { id: first } = await attach(nonlinear, id, 'a.txt', 'one')
    await nonlinear.call({ owner: { trash: [{ kind: 'file', id: String(first) }] } })
    const { id: second } = await attach(nonlinear, id, 'a.txt', 'another')
    await nonlinear.call({ owner: { put_back: [{ kind: 'file', id: String(first) }] } })
    const page = await openWindow({ path: at(id, second) })
    const other = await openWindow({ path: at(id, first) })
    await choose(page, 'Add a new version', { name: 'x.txt', content: 'the newest' })
    await expect(page.getByText('This is version 1. Version 2 is newer.')).toBeVisible()
    await expect(going(page)).toHaveAttribute('data-state', 'attached')
    const { attachments } = await nonlinear.call({ view: { id } })
    expect(attachments.map((one) => [one.id, one.versions.length]).sort()).toEqual([[first, 1], [second, 2]])
    await expect(versions(other)).toHaveCount(1)
  })

  test('a file that goes into the trash while its new version is on its way gets it once it is put back', async ({ nonlinear, openWindow }, testInfo) => {
    const id = await file(nonlinear, 'Dye the wool')
    const { id: number } = await attach(nonlinear, id, 'a.txt', 'one')
    const page = await openWindow({ path: at(id, number), mayComplain: true })
    const go = await hold(page)
    await choose(page, 'Add a new version', { name: 'a.txt', content: 'two' })
    await expect(going(page)).toHaveAttribute('data-state', 'going')
    await nonlinear.call({ owner: { trash: [{ kind: 'file', id: String(number) }] } })
    await expect(heading(page, 'This file is in Trash')).toBeVisible()
    go()
    await expect(going(page)).toContainText(`File ${String(number)} is in Trash. No new version was added. Restore the file first.`)
    expect(await names(nonlinear, id)).toEqual([])
    // It is no warning: its words look like those of any other page.
    const color = (at: string) => page.locator(at).first().evaluate((one) => getComputedStyle(one).color)
    expect(await color('.file-not-here h1')).toBe(await color('body'))
    await expectNothingCutOff(page)
    await picture(page, testInfo.outputPath('trash-while-sending.png'))
    await button(page, 'Restore and retry: a.txt').click()
    await expect.poll(() => names(nonlinear, id)).toEqual(['a.txt 2'])
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('a.txt')
    await expect(versions(page).filter({ hasText: 'Version 2' })).toHaveCount(1)
  })

  test('a version for a file that was removed for good can only be let go, and the window says once why it stays', async ({ nonlinear, openWindow }, testInfo) => {
    const id = await file(nonlinear, 'Dye the wool')
    const { id: number } = await attach(nonlinear, id, 'a.txt', 'one')
    const page = await openWindow({ path: at(id, number), mayComplain: true })
    const go = await hold(page)
    await choose(page, 'Add a new version', { name: 'a.txt', content: 'two' })
    await expect(going(page)).toHaveAttribute('data-state', 'going')
    await nonlinear.call({ owner: { trash: [{ kind: 'file', id: String(number) }] } })
    const since = (await nonlinear.call({ window: 'trash' })).items[0]?.event ?? 0
    await nonlinear.call({ owner: { empty_trash: [{ kind: 'file', id: String(number), event: since }] } })
    await expect(heading(page, `This file isn’t on ${id}`)).toBeVisible()
    go()
    await expect(going(page)).toContainText(`File ${String(number)} was permanently removed. No new version was added.`)
    await expect(going(page).getByRole('button')).toHaveCount(1)
    const leaves = () => page.evaluate(() => {
      const detail: { how: string; state?: string } = { how: 'begin' }
      window.dispatchEvent(new CustomEvent('nonlinear:leaving', { detail }))
      return detail.state
    })
    for (let tries = 0; tries < 3; tries++) expect(await leaves()).toBe('needs_you')
    await expect(toast(page, 'This window stays open because 1 file wasn’t attached.')).toHaveCount(1)
    await expect(toast(page, 'This window stays')).toContainText('a.txt. Discard before closing this window.')
    await expectNothingCutOff(page)
    await picture(page, testInfo.outputPath('removed-while-sending.png'))
    await button(page, 'Dismiss a.txt').focus()
    await page.keyboard.press('Enter')
    await expect(going(page)).toHaveCount(0)
    expect(await leaves()).toBe('done')
  })

  test('whoever stops a version while its file is being put back reads that the file is back', async ({ nonlinear, openWindow }, testInfo) => {
    const id = await file(nonlinear, 'Dye the wool')
    const { id: number } = await attach(nonlinear, id, 'a.txt', 'one')
    const page = await openWindow({ path: at(id, number), mayComplain: true })
    const go = await hold(page)
    await choose(page, 'Add a new version', { name: 'a.txt', content: 'two' })
    await nonlinear.call({ owner: { trash: [{ kind: 'file', id: String(number) }] } })
    go()
    // The server puts it back at once. Only its answer takes until the test says so.
    let answer: () => void = () => undefined
    const held = new Promise<void>((resolve) => (answer = resolve))
    await page.route('**/v1/call', async (route) => {
      if (!(route.request().postData() ?? '').includes('"put_back"')) return route.fallback()
      const response = await route.fetch()
      await held
      return route.fulfill({ response })
    })
    await button(page, 'Restore and retry: a.txt').click()
    await expect.poll(() => names(nonlinear, id)).toEqual(['a.txt 1'])
    // Its own page takes the place of the one that said where it was. By pointer: right after that
    // the keys rest for a moment.
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('a.txt')
    await button(page, 'Stop a.txt').click()
    await expect(going(page)).toContainText('Stopped, so it isn’t attached')
    answer()
    await expect(going(page)).toContainText('Stopped, so it isn’t attached. The file was restored from Trash')
    await expectNothingCutOff(page)
    await picture(page, testInfo.outputPath('stopped-and-back.png'))
    expect(await names(nonlinear, id)).toEqual(['a.txt 1'])
  })

  test('a file that wasn’t attached is spoken of on the page of another one, and shows on its own', async ({ nonlinear, openWindow }) => {
    const id = await file(nonlinear, 'Dye the wool')
    const { id: number } = await attach(nonlinear, id, 'a.txt', 'one')
    await attach(nonlinear, id, 'b.txt', 'b')
    const page = await openWindow({ path: at(id, number), mayComplain: true })
    const go = await hold(page)
    await choose(page, 'Add a new version', { name: 'a.txt', content: 'two' })
    await page.getByRole('main').getByRole('link', { name: id }).click()
    // The page of the issue shows it too: there is one line of files for all of them.
    await expect(going(page)).toHaveAttribute('data-state', 'going')
    await page.locator('.files-there').getByRole('link', { name: /b\.txt/ }).click()
    await expect(text(page)).toContainText('b')
    await expect(going(page)).toHaveCount(0)
    await nonlinear.stop()
    go()
    await expect(toast(page, '“a.txt” wasn’t attached.')).toBeVisible()
    await nonlinear.startAgain()
    await page.unroute('**/v1/blobs')
    await expect(page.locator('.away-bar')).toHaveCount(0)
    await toast(page, '“a.txt” wasn’t attached.').getByRole('button', { name: 'Try again' }).click()
    await expect.poll(() => names(nonlinear, id)).toEqual(['a.txt 2', 'b.txt 1'])
  })

  test('"Try again" doesn’t attach a file twice if Nonlinear had done it and stumbled then', async ({ nonlinear, openWindow }) => {
    const id = await file(nonlinear, 'Dye the wool')
    const { id: number } = await attach(nonlinear, id, 'a.txt', 'one')
    const page = await openWindow({ path: at(id, number), mayComplain: true })
    await page.route('**/v1/call', async (route) => {
      if (!(route.request().postData() ?? '').includes('"attach"')) return route.fallback()
      await route.fetch()
      return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ stand_down: null, message: 'Something went wrong.', detail: null, notice: null }) })
    })
    await choose(page, 'Add a new version', { name: 'a.txt', content: 'two' })
    await expect(going(page)).toContainText('Something went wrong.')
    await expect(page.locator('.not-saved-bar')).toHaveCount(0)
    await attach(nonlinear, id, 'a.txt', 'three', await nonlinear.asAgent('agent-a'))
    await page.unroute('**/v1/call')
    // The agent's version may be just coming in, and what moves under a pointer takes no press.
    await button(page, 'Try again: a.txt').press('Enter')
    await expect(going(page)).toHaveAttribute('data-state', 'attached')
    expect(await names(nonlinear, id)).toEqual(['a.txt 3'])
  })

  test('if the trash can’t be read, the page of a file that is gone says so', async ({ nonlinear, openWindow }) => {
    const id = await file(nonlinear, 'Dye the wool')
    const page = await openWindow({ path: '/usage', mayComplain: true })
    await page.route('**/v1/call', async (route) => {
      if (!/"window":\s*"trash"/.test(route.request().postData() ?? '')) return route.fallback()
      return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ stand_down: null, message: 'The disk is broken.', detail: null, notice: null }) })
    })
    await page.goto(nonlinear.address + at(id, 9))
    await expect(page.getByRole('heading', { level: 1 })).toContainText(`File attached to ${id}`)
    await expect(page.getByText('Nonlinear couldn’t check Trash for this file. The disk is broken.')).toBeVisible()
  })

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
    await page.getByRole('link', { name: 'Show latest version' }).click()
    await expect(text(page)).toHaveText(/four/)
    await expect(versions(page).first()).toContainText('agent-a')
    await versions(page).last().getByRole('link').focus()
    await page.keyboard.press('Enter')
    await expect(page.getByText('This is version 1. Version 3 is newer.')).toBeVisible()
    expect(new URL(page.url()).search).toBe('?version=1')
    // Each time its text has to be here, or the browser cuts the file off on its way.
    await expect(text(page)).toHaveText(/two/)
    await page.reload()
    await expect(page.getByText('This is version 1. Version 3 is newer.')).toBeVisible()
    await expect(text(page)).toHaveText(/two/)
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
      await page.getByRole('button', { name, exact: true }).focus()
      await page.keyboard.press('Enter')
      await page.keyboard.press('Enter')
    }
    go()
    // Its notices and the number on its icon come by themselves.
    const pressedFor = () => askedOfMac(nonlinear).flatMap((one) => Object.keys(one)).filter((what) => what !== 'badge' && what !== 'tell')
    await expect.poll(() => pressedFor().sort()).toEqual(['open_file', 'save_as', 'show_in_finder'])
    // The dialog was closed, so nothing says that something was saved.
    await expect(page.locator('.toast')).toHaveCount(0)
  })

  test('a damaged attachment is offered only as a copy after a warning', async ({ nonlinear, openWindow }) => {
    const id = await file(nonlinear, 'Dye the wool')
    const { id: number } = await attach(nonlinear, id, 'notes.txt', 'one')
    const { attachments } = await nonlinear.call({ view: { id } })
    const sha = attachments[0]?.versions[0]?.sha
    if (!sha) throw new Error('The attachment has no version.')
    writeFileSync(join(nonlinear.folder, 'files', sha.slice(0, 2), sha), 'spoiled')
    const page = await openWindow({ path: at(id, number), mayComplain: true })
    await expect(heading(page, 'notes.txt is damaged')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Open', exact: true })).toHaveCount(0)
    for (const [name, action] of [['Save as it is…', 'save_as'], ['Show in Finder', 'show_in_finder']] as const) {
      await button(page, name).click()
      await expect.poll(() => askedOfMac(nonlinear).some((one) => Object.hasOwn(one, action))).toBe(true)
    }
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
    await expect(fourth.getByText('No preview for this file type')).toBeVisible()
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
    await page.getByRole('menuitem', { name: 'Move to Trash' }).click()
    for (const window of [page, other]) await expect(window.getByRole('heading', { name: 'This file is in Trash' })).toBeVisible()
    await page.locator('.toast').getByRole('button', { name: 'Undo' }).click()
    for (const window of [page, other]) await expect(window.getByText('2 × 2')).toBeVisible()
    await nonlinear.call({ owner: { trash: [{ kind: 'file', id: String(number) }] } })
    await button(other, 'Restore file').focus()
    await other.keyboard.press('Enter')
    for (const window of [page, other]) await expect(window.getByText('2 × 2')).toBeVisible()
    // The button is gone, and the keys go on from the page.
    await expect(other.locator('.file-screen[tabindex]')).toBeFocused()
    // Removed for good, while it is open.
    await nonlinear.call({ owner: { trash: [{ kind: 'file', id: String(number) }] } })
    await nonlinear.call({ owner: { empty_trash: [{ kind: 'file', id: String(number), event: (await nonlinear.call({ window: 'trash' })).items[0]?.event ?? 0 }] } })
    for (const window of [page, other]) {
      await expect(window.getByRole('heading', { name: `This file isn’t on ${id}` })).toBeVisible()
      await expect(window.getByText(`File number ${String(number)} was permanently removed.`)).toBeVisible()
      await expect(button(window, 'Restore file')).toHaveCount(0)
    }
  })

  test('a file that didn’t come because Nonlinear was away comes once it is back', async ({ nonlinear, openWindow }) => {
    const id = await file(nonlinear, 'Dye the wool')
    const { id: number } = await attach(nonlinear, id, 'notes.txt', 'one\n')
    await attach(nonlinear, id, 'notes.txt', 'two\n')
    const page = await openWindow({ path: at(id, number), mayComplain: true })
    await expect(text(page)).toContainText('two')
    await nonlinear.stop()
    await expect(page.getByText('Nonlinear isn’t responding', { exact: false }).first()).toBeVisible()
    await versions(page).last().getByRole('link').click()
    await expect(page.getByText('Couldn’t load this file')).toBeVisible()
    await nonlinear.startAgain()
    await expect(text(page)).toContainText('one')
  })
})

test.describe('files on their way to an issue', () => {
  const open = async (page: Page) => { await button(page, 'The files of an issue').click() }

  test('a version from the file page waits for one from the issue page that failed', async ({ nonlinear, openWindow }) => {
    const id = await file(nonlinear, 'Dye the wool')
    await attach(nonlinear, id, 'a.txt', 'one')
    const page = await openWindow({ path: `/issue/${id}`, mayComplain: true })
    const first = await holdCall(page, '"attach"')
    await choose(page, 'Attach', { name: 'a.txt', content: 'two' })
    await first.isHeld()
    await page.locator('.files-there').getByRole('link', { name: /a\.txt/ }).click()
    await choose(page, 'Add a new version', { name: 'x.txt', content: 'three' })
    await expect(going(page).nth(1)).toContainText('Queued as version 3')
    first.go('no')
    await expect(going(page).nth(1)).toContainText('Waiting for the previous version to attach.')
    await button(page, 'Try again: a.txt').click()
    await expect.poll(() => names(nonlinear, id)).toEqual(['a.txt 3'])
    await expect(page.getByText('This is version 1. Version 3 is newer.')).toBeVisible()
    await page.getByRole('link', { name: 'Show latest version' }).click()
    await expect(text(page)).toContainText('three')
  })

  test('after a reload another name with the same bytes doesn’t stand for the missing file', async ({ nonlinear, openWindow }) => {
    const id = await file(nonlinear, 'Dye the wool')
    await attach(nonlinear, id, 'original.txt', 'one')
    const page = await openWindow({ path: `/issue/${id}`, mayComplain: true })
    // Also the one that a page sends once more when it goes.
    const held = await holdCall(page, '"attach"', { times: 2 })
    await choose(page, 'Attach', { name: 'copy.txt', content: 'one' })
    await held.isHeld()
    await page.reload()
    held.go('no')
    await expect(toast(page, '“copy.txt” wasn’t attached.')).toBeVisible()
    expect(await names(nonlinear, id)).toEqual(['original.txt 1'])
  })

  test('several go one after the other, a name that is there gets a version, and every window sees them', async ({ nonlinear, openWindow }) => {
    const id = await file(nonlinear, 'Dye the wool')
    await attach(nonlinear, id, 'a.txt', 'before')
    const page = await openWindow({ shows: 'dev' })
    await open(page)
    const go = await hold(page)
    await choose(page, 'Attach', { name: 'b.txt', content: 'b' }, { name: 'a.txt', content: 'a' })
    await expect(going(page).nth(0)).toHaveAttribute('data-state', 'going')
    await expect(going(page).nth(1)).toContainText('Queued as version 2')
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
    await expect(page.locator('.toast')).toContainText('This window stays open because 2 files are still uploading.')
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
    await choose(page, 'Attach', { name: 'a.txt', content: 'a' }, { name: 'b.txt', content: 'b' })
    await button(page, 'Stop a.txt').click()
    await expect(going(page).nth(0)).toContainText('Stopped, so it isn’t attached')
    go()
    await expect.poll(() => names(nonlinear, id)).toEqual(['b.txt 1'])
    await page.unroute('**/v1/blobs')
    await page.route('**/v1/call', async (route) => {
      if (!(route.request().postData() ?? '').includes('"attach"')) return route.fallback()
      return route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ stand_down: null, message: 'That name is odd.', detail: null, notice: null }) })
    })
    await choose(page, 'Attach', { name: 'c.txt', content: 'c' })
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
    await choose(page, 'Attach', { name: 'a.txt', content: 'a' })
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
    await expect(page.locator('.toast').filter({ hasText: 'This window stays open because 1 file wasn’t attached.' }).first()).toBeVisible()
    await page.unroute('**/v1/blobs')
    await page.locator('.toast').getByRole('button', { name: 'Try again' }).click()
    await expect.poll(() => names(nonlinear, id)).toEqual(['a.txt 1'])
    await expect.poll(state).toBe('done')
  })
})

test.describe('a page that is loaded again', () => {
  const lost = '“a.txt” wasn’t attached.'

  test('says which file didn’t get there, only in its own window, and until that is closed', async ({ nonlinear, openWindow }, testInfo) => {
    const id = await file(nonlinear, 'Dye the wool')
    const { id: number } = await attach(nonlinear, id, 'a.txt', 'one')
    const page = await openWindow({ path: at(id, number), mayComplain: true })
    // It is loaded again below, which cuts off what it was just asking.
    const other = await openWindow({ path: at(id, number), causes: [/^failed: \/v1\/(changes|call)$/] })
    await expect(text(other)).toContainText('one')
    const go = await hold(page)
    await choose(page, 'Add a new version', { name: 'a.txt', content: 'two' })
    await expect(going(page)).toHaveAttribute('data-state', 'going')
    await page.reload()
    await expect(toast(page, lost)).toContainText('This page was loaded again before it was there. Choose it again.')
    // Whoever is on its page needs no way there.
    await expect(toast(page, lost).getByRole('button')).toHaveCount(1)
    await expectNothingCutOff(page)
    await picture(page, testInfo.outputPath('lost.png'))
    // Nobody has read it yet.
    await page.reload()
    await toast(page, lost).getByRole('button', { name: 'Close' }).click()
    await other.reload()
    await page.reload()
    for (const window of [page, other]) await expect(text(window)).toContainText('one')
    for (const window of [page, other]) await expect(window.locator('.toast')).toHaveCount(0)
    go()
    expect(await names(nonlinear, id)).toEqual(['a.txt 1'])
  })

  test('leads to the page of a file that was refused, and is quiet about those that got there', async ({ nonlinear, openWindow }) => {
    const id = await file(nonlinear, 'Dye the wool')
    const page = await openWindow({ path: `/issue/${id}`, mayComplain: true })
    await page.route('**/v1/call', async (route) => {
      if (!(route.request().postData() ?? '').includes('"a.txt"')) return route.fallback()
      return route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ stand_down: null, message: 'That name is odd.', detail: null, notice: null }) })
    })
    await choose(page, 'Attach', { name: 'a.txt', content: 'a' }, { name: 'b.txt', content: 'b' })
    await expect(going(page)).toHaveText([/That name is odd\./, /Attached/])
    await page.getByRole('link', { name: 'Usage and stats' }).click()
    await expect(heading(page, 'Usage and stats')).toBeVisible()
    await page.reload()
    await expect(page.locator('.toast')).toHaveCount(1)
    await toast(page, lost).getByRole('button', { name: 'Go to its page' }).click()
    await expect(page.getByRole('heading', { name: 'Dye the wool' })).toBeVisible()
    // It is read now.
    await page.reload()
    await expect(page.locator('.files-there li')).toHaveText([/b\.txt/])
    await expect(page.locator('.toast')).toHaveCount(0)
  })

  test('a file that was attached in the very moment of the reload is no news', async ({ nonlinear, openWindow }) => {
    const id = await file(nonlinear, 'Dye the wool')
    const { id: number } = await attach(nonlinear, id, 'a.txt', 'one')
    const page = await openWindow({ path: at(id, number), mayComplain: true })
    // The server has it, and its answer never comes.
    await page.route('**/v1/call', async (route) => {
      if (!(route.request().postData() ?? '').includes('"attach"')) return route.fallback()
      await route.fetch()
    })
    await choose(page, 'Add a new version', { name: 'a.txt', content: 'two' })
    await expect.poll(() => names(nonlinear, id)).toEqual(['a.txt 2'])
    expect(await page.evaluate(() => sessionStorage.getItem('nonlinear.files'))).toContain('a.txt')
    await page.reload()
    // It has looked, and says nothing.
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem('nonlinear.files'))).toBeNull()
    await expect(page.locator('.toast')).toHaveCount(0)
  })

  test('a window that a browser opens twice doesn’t speak for the first one', async ({ nonlinear, openWindow }) => {
    const id = await file(nonlinear, 'Dye the wool')
    const { id: number } = await attach(nonlinear, id, 'a.txt', 'one')
    const page = await openWindow({ path: at(id, number), mayComplain: true })
    const go = await hold(page)
    await choose(page, 'Add a new version', { name: 'a.txt', content: 'two' })
    await expect(going(page)).toHaveAttribute('data-state', 'going')
    const opens = page.waitForEvent('popup')
    await page.evaluate(() => { window.open(window.location.href) })
    const second = await opens
    const notes = () => second.evaluate(() => sessionStorage.getItem('nonlinear.files'))
    expect(await notes()).toContain('a.txt')
    await expect(text(second)).toContainText('one')
    // It sees that the first one is still there, and forgets them.
    await expect.poll(notes).toBeNull()
    await expect(second.locator('.toast')).toHaveCount(0)
    go()
    await expect.poll(() => names(nonlinear, id)).toEqual(['a.txt 2'])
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
    await expect(other.getByRole('heading', { name: 'This file is in Trash' })).toBeVisible()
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
      await expect(tokens(page).getByRole('table', { name: 'Tokens, by agent' })).toBeVisible()
      await expect(tokens(page)).not.toContainText('still being read')
      await expectWellMade(page)
      await picture(page, testInfo.outputPath('plans.png'))
      await page.getByRole('link', { name: 'Work', exact: true }).click()
      await expect(page.getByRole('table', { name: 'Work by agent' })).toBeVisible()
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
