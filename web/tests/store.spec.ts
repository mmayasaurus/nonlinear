import type { Page, Route } from '@playwright/test'
import type { Store } from '../src/store/store.ts'
import { expect, test, wears, type Asks } from './nonlinear.ts'

const title = (id: string) => ({ name: `The title of ${id}`, exact: true })

async function twoIssues(call: Asks['call']) {
  for (const name of ['The first', 'The second']) {
    await call({
      create: {
        issue: {
          team: 'TST', title: name, description: '', kind: 'feature', area: null, priority: 0, project: null,
          parent: null, labels: [], done_means: [], touches: [], outside: false,
          status: null, owners: [], due_on: null, files: [],
        },
        anyway: true,
      },
    })
  }
}

test('the page takes its key as the app gives it, and keeps it nowhere', async ({ openWindow }) => {
  const page = await openWindow({ region: 'AT' })
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible()
  await expect(page.locator('main')).not.toHaveAttribute('aria-busy')
  const found = await page.evaluate(() => {
    // WebKit complains about whoever reads this one.
    const names = Object.getOwnPropertyNames(window).filter((name) => name !== 'styleMedia')
    const all = names.map((name) => {
      try {
        return `${name}: ${String((window as unknown as Record<string, unknown>)[name])}`
      } catch {
        return name
      }
    })
    const kept = [localStorage, sessionStorage, history.state, performance.getEntries()].map((one) => JSON.stringify(one))
    kept.push(document.cookie, document.documentElement.outerHTML, document.URL)
    return [...all, ...kept].filter((text) => text.includes('nlw_'))
  })
  expect(found).toEqual([])
  // Whoever comes later finds that nothing is there.
  expect(await page.evaluate(() => 'givenKey' in window || 'givenRegion' in window)).toBe(false)
  expect(await page.evaluate(() => window.isSecureContext && typeof crypto.randomUUID)).toBe('function')
})

// Only for tests: a browser keeps the address that it opened in `performance`, and no page can
// change that. In the app the key is in no address at all.
test('in a browser the key goes out of the address at once, and the page works', async ({ nonlinear, browser }) => {
  const context = await browser.newContext()
  const page = await context.newPage()
  await page.goto(nonlinear.withKey('/issues?x=1'))
  await expect(page.locator('main')).not.toHaveAttribute('aria-busy')
  await expect(page.getByText('Open the Nonlinear app')).toHaveCount(0)
  expect(page.url()).toBe(`${nonlinear.address}/issues?x=1`)
  await page.reload()
  await expect(page.getByText('Open the Nonlinear app to see your issues. This page only works in the app.')).toBeVisible()
  await context.close()
})

test('two windows and an agent: each sees what the others do', async ({ nonlinear, openWindow }) => {
  await twoIssues(nonlinear.call)
  const [one, other] = [await openWindow({ shows: 'dev' }), await openWindow({ shows: 'dev' })]
  await expect(one.getByRole('row', { name: 'TST-2' })).toContainText('The second')
  const field = one.getByRole('textbox', title('TST-1'))
  await field.fill('By the owner')
  await field.press('Enter')
  await expect(other.getByRole('row', { name: 'TST-1' })).toContainText('By the owner')
  const agent = await nonlinear.asAgent('agent-a')
  await agent.call({ claim: { id: 'TST-2', anyway: false, with: [] } })
  await agent.call({ edit: [{ what: { issue: 'TST-2' }, changes: [{ field: 'title', from: 'The second', to: 'By an agent' }] }] })
  for (const page of [one, other]) {
    await expect(page.getByRole('row', { name: 'TST-2' })).toContainText('By an agent')
    await expect(page.getByRole('list', { name: 'Not saved' }).getByRole('listitem')).toHaveCount(0)
  }
})

test('the server is stopped hard and comes back: what was typed meanwhile is saved, once', async ({ nonlinear, openWindow }) => {
  await twoIssues(nonlinear.call)
  const page = await openWindow({ shows: 'dev', mayComplain: true })
  await expect(page.getByRole('status').first()).toHaveText('here')
  // This is the last event the window saw. It is absent from the history after a restart.
  await page.getByRole('textbox', { name: 'A comment' }).fill('Half')
  await expect(page.getByLabel('The draft')).toHaveText('saved')
  await nonlinear.kill()
  await expect(page.getByRole('status').first()).toHaveText('away')
  await expect(page.getByRole('row', { name: 'TST-2' })).toContainText('The second')
  await page.getByRole('textbox', { name: 'A comment' }).fill('Half a sentence')
  await expect(page.getByLabel('The draft')).toHaveText('Only in this window until Nonlinear responds.')
  const field = page.getByRole('textbox', title('TST-1'))
  await field.fill('Typed while it was gone')
  await field.press('Enter')
  await expect(page.getByRole('row', { name: 'TST-1' })).toContainText('Typed while it was gone')
  await nonlinear.startAgain()
  await expect(page.getByRole('status').first()).toHaveText('here')
  await expect(page.getByLabel('The draft')).toHaveText('saved')
  await expect(page.getByRole('list', { name: 'Not saved' }).getByRole('listitem')).toHaveCount(0)
  const history = await nonlinear.call({ window: { history: { by: 'everyone', issue: 'TST-1', before: null, limit: 50 } } })
  expect(history.filter(({ what }) => what === 'issue.title').map(({ after }) => after)).toEqual(['Typed while it was gone'])
  // What was written into the title is no draft any more, now that it is the title.
  await expect
    .poll(async () => (await nonlinear.call({ window: 'drafts' })).map(({ key, value }) => ({ key, value })))
    .toEqual([{ key: 'draft.TST-1.comment', value: { from: '', text: 'Half a sentence' } }])
})

test('two windows begin a comment in the same field while Nonlinear is away: both texts are in the draft afterwards', async ({ nonlinear, openWindow }) => {
  await twoIssues(nonlinear.call)
  const [one, other] = [await openWindow({ shows: 'dev', mayComplain: true }), await openWindow({ shows: 'dev', mayComplain: true })]
  const status = (page: Page) => page.getByRole('status').first()
  const field = (page: Page) => page.getByRole('textbox', { name: 'A comment' })
  await expect(status(one)).toHaveText('here')
  await expect(status(other)).toHaveText('here')
  await nonlinear.kill()
  await expect(status(one)).toHaveText('away')
  await expect(status(other)).toHaveText('away')
  await field(one).fill('What I began in the first window')
  await field(other).fill('What I began in the second window')
  await nonlinear.startAgain()
  await expect(status(one)).toHaveText('here')
  await expect(status(other)).toHaveText('here')
  // Whichever got there first: the other one comes below it, and both windows show that. The
  // field of this page has one line, so the lines between them don't show in it.
  await expect(field(one)).toHaveValue(/^What I began in the (first|second) windowWhat I began in the (first|second) window$/)
  await expect(field(other)).toHaveValue(await field(one).inputValue())
  for (const page of [one, other]) {
    await expect(page.getByLabel('The draft')).toHaveText('saved')
    await expect(page.locator('.not-saved-bar')).toHaveCount(0)
  }
  const [draft] = await nonlinear.call({ window: 'drafts' })
  const text = (draft?.value as { text?: string } | undefined)?.text ?? ''
  expect(text.split('\n\n').sort()).toEqual(['What I began in the first window', 'What I began in the second window'])
})

test('an issue goes to another team: a screen with its old ID keeps its draft, and a field saved from there lets go of its own', async ({ nonlinear, openWindow }) => {
  await twoIssues(nonlinear.call)
  await nonlinear.call({ owner: { add_team: { prefix: 'NEW', name: 'New' } } })
  const page = await openWindow({ shows: 'dev', mayComplain: true })
  await expect(page.getByRole('status').first()).toHaveText('here')
  const keys = async () => (await nonlinear.call({ window: 'drafts' })).map(({ key, value }) => `${key}: ${(value as { text?: string }).text ?? ''}`)
  const shown = (name: string) =>
    page.evaluate((field) => (window as unknown as { store: Store }).store.drafts('TST-2').drafts[field]?.text ?? null, name)
  // The page of TST-2 is open, with half a comment in it.
  await page.evaluate(() => {
    const { store } = window as unknown as { store: Store }
    store.watch({ view: { id: 'TST-2' } }, { issues: ['TST-2'] })
    store.write('TST-2', 'comment', 'Half a comment')
  })
  await expect.poll(keys).toEqual(['draft.TST-2.comment: Half a comment'])
  // The owner moves it from there. That page still says TST-2.
  const { issues: [moved] } = await page.evaluate(() => (window as unknown as { store: Store }).store.call({ owner: { move_to_team: { ids: ['TST-2'], team: 'NEW', had: {} } } }))
  const now = moved?.to ?? ''
  expect(now).toMatch(/^NEW-/)
  await expect.poll(keys).toEqual([`draft.${now}.comment: Half a comment`])
  await expect.poll(() => shown('comment')).toBe('Half a comment')
  // Something happens to the issue: an agent comments on it, under the ID that it has now.
  const agent = await nonlinear.asAgent('agent-a')
  await agent.call({ comment: { id: now, body: 'By an agent, after the move' } })
  await expect.poll(() => page.evaluate((id) => (window as unknown as { store: Store }).store.row(id)?.comments, now)).toBe(1)
  await expect.poll(() => shown('comment')).toBe('Half a comment')
  // What is written on goes to the same draft, and not to a second one under the old ID.
  await page.evaluate(() => {
    ;(window as unknown as { store: Store }).store.write('TST-2', 'comment', 'Half a comment, and more')
  })
  await expect.poll(keys).toEqual([`draft.${now}.comment: Half a comment, and more`])
  await expect.poll(() => shown('comment')).toBe('Half a comment, and more')

  // The owner changes the title on that page, and leaves the field.
  const { title } = await nonlinear.call({ view: { id: now } })
  await page.evaluate((was) => {
    const { store } = window as unknown as { store: Store }
    store.write('TST-2', 'title', 'A title from the old page', was)
    store.saveField({ issue: 'TST-2' }, 'title', 'typed')?.catch(() => undefined)
  }, title)
  await expect.poll(async () => (await nonlinear.call({ view: { id: now } })).title).toBe('A title from the old page')
  // The server has it, so the field's draft has done its work, here and there.
  await expect.poll(() => shown('title')).toBeNull()
  await expect.poll(keys).toEqual([`draft.${now}.comment: Half a comment, and more`])
  await expect.poll(() => page.evaluate(() => (window as unknown as { store: Store }).store.unsaved().length)).toBe(0)
  // Leaving the field once more, or Enter in it, sends nothing.
  const sent = await page.evaluate(() => {
    const { store } = window as unknown as { store: Store }
    return [store.saveField({ issue: 'TST-2' }, 'title', 'typed'), store.saveField({ issue: 'TST-2' }, 'title', 'shown')].map((one) => one !== undefined)
  })
  expect(sent).toEqual([false, false])
  const history = await nonlinear.call({ window: { history: { by: 'everyone', issue: now, before: null, limit: 50 } } })
  expect(history.filter(({ what }) => what === 'issue.title')).toHaveLength(1)
})

test('the page of an issue that was asked for before a move and comes after it takes no draft out of its field', async ({ nonlinear, openWindow }) => {
  await twoIssues(nonlinear.call)
  await nonlinear.call({ owner: { add_team: { prefix: 'NEW', name: 'New' } } })
  const page = await openWindow({ shows: 'dev', mayComplain: true })
  await expect(page.getByRole('status').first()).toHaveText('here')
  const keys = async () => (await nonlinear.call({ window: 'drafts' })).map(({ key, value }) => `${key}: ${(value as { text?: string }).text ?? ''}`)
  const shown = () => page.evaluate(() => (window as unknown as { store: Store }).store.drafts('TST-2').drafts['comment']?.text ?? null)
  // Every answer about the page of TST-2 is taken from the server at once, as it is at that
  // moment, and reaches the window only when the test lets it.
  const late: (() => Promise<void>)[] = []
  let holds = true
  await page.route('**/v1/call', async (route) => {
    const { op } = route.request().postDataJSON() as { op: { view?: { id: string } } }
    if (!holds || typeof op !== 'object' || op.view?.id !== 'TST-2') return route.continue()
    const response = await route.fetch()
    late.push(() => route.fulfill({ response }))
  })
  await page.evaluate(() => {
    const { store } = window as unknown as { store: Store }
    store.watch({ view: { id: 'TST-2' } }, { issues: ['TST-2'] })
    store.write('TST-2', 'comment', 'Half a comment')
  })
  await expect.poll(() => late.length).toBe(1)
  await expect.poll(keys).toEqual(['draft.TST-2.comment: Half a comment'])
  // The owner moves the issue. The window hears its new ID from the answer to that.
  const { issues: [moved] } = await page.evaluate(() => (window as unknown as { store: Store }).store.call({ owner: { move_to_team: { ids: ['TST-2'], team: 'NEW', had: {} } } }))
  const now = moved?.to ?? ''
  expect(now).toMatch(/^NEW-/)
  await expect.poll(keys).toEqual([`draft.${now}.comment: Half a comment`])
  await expect.poll(shown).toBe('Half a comment')
  // Now the page from before the move arrives: it still says TST-2. The window can't tell from
  // it which of the two is the newer one, so it asks once more, and changes nothing meanwhile.
  const asked = late.length
  await late[0]?.()
  await expect.poll(() => late.length).toBeGreaterThan(asked)
  expect(await shown()).toBe('Half a comment')
  await page.evaluate(() => {
    ;(window as unknown as { store: Store }).store.write('TST-2', 'comment', 'Half a comment, and more')
  })
  await expect.poll(keys).toEqual([`draft.${now}.comment: Half a comment, and more`])
  // The later answers come, and say what the window knew.
  holds = false
  for (const arrives of late.slice(1)) await arrives()
  await expect.poll(() => page.evaluate(() => (window as unknown as { store: Store }).store.hasUnsaved())).toBe(false)
  expect(await shown()).toBe('Half a comment, and more')
  expect(await keys()).toEqual([`draft.${now}.comment: Half a comment, and more`])
})

test('a file goes there and says how far it is, and only the beginning of it comes back', async ({ openWindow }) => {
  // WebKit calls a request failed that the page itself has ended. That the connection ends is
  // in src/store/carrier.test.ts.
  const page = await openWindow({ shows: 'dev', mayComplain: true })
  await expect(page.getByRole('status').first()).toHaveText('here')
  const found = await page.evaluate(async () => {
    const { store } = window as unknown as { store: import('../src/store/store.ts').Store }
    const MB = 1024 * 1024
    const [there, back]: [number[], number[]] = [[], []]
    const { sha, size } = await store.sendFile(new Blob([new Uint8Array(3 * MB)]), { onProgress: (part) => there.push(part) })
    const got = await store.fetchFile(sha, { first: MB, onProgress: (part) => back.push(part) })
    return { size: size / MB, got: got.blob.size / MB, of: got.size / MB, isWhole: got.isWhole, there: there.at(-1), back: back.at(-1) }
  })
  expect(found).toEqual({ size: 3, got: 1, of: 3, isWhole: false, there: 1, back: 1 })
})

test('the page has the owner’s colors before anything of it runs, and no others after that', async ({ nonlinear, openWindow }) => {
  const paint = { light: { side: '#fff0f0' }, dark: { side: '#300000' } }
  await wears(nonlinear.call, { theme: 'indigo', fonts: { app: { built: 'lexend' } }, own: { indigo: paint }, paint })
  for (const [mode, colorScheme, theme] of [
    ['mac', 'dark', 'indigo-dark'],
    ['mac', 'light', 'indigo-light'],
    ['dark', 'light', 'indigo-dark'],
    ['light', 'dark', 'indigo-light'],
  ] as const) {
    await wears(nonlinear.call, { mode })
    // It is loaded twice, and the second time breaks off what was on its way.
    const page = await openWindow({ colorScheme, mayComplain: true })
    const held: Route[] = []
    await page.route(/\/assets\/index-[^/]*\.js$/, (route) => held.push(route))
    await page.reload({ waitUntil: 'commit' })
    await expect.poll(() => held.length).toBe(1)
    const html = page.locator('html')
    await expect(html).toHaveAttribute('data-theme', theme)
    await expect(html).toHaveAttribute('data-font', 'lexend')
    // One's own colors are there too, before the page can work anything out.
    const ground = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--side').trim())
    const own = theme.endsWith('dark') ? paint.dark.side : paint.light.side
    expect(await ground()).toBe(own)
    // What the browser paints before our colors are there goes by the choice too.
    await expect(page.locator('meta[name="color-scheme"]')).toHaveAttribute('content', mode === 'mac' ? 'light dark' : mode)
    await page.evaluate(() => {
      const seen: (string | undefined)[] = []
      const { dataset } = document.documentElement
      new MutationObserver(() => seen.push(`${String(dataset['theme'])} ${String(dataset['font'])}`)).observe(document.documentElement, { attributes: true })
      Object.assign(window, { seen })
    })
    await held[0]?.continue()
    await expect(page.locator('main')).not.toHaveAttribute('aria-busy')
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible()
    const seen = await page.evaluate(() => (window as unknown as { seen: string[] }).seen)
    expect(new Set([`${theme} lexend`, ...seen])).toEqual(new Set([`${theme} lexend`]))
    expect(await ground()).toBe(own)
  }
})

test('an answer that gets lost on the way: the server has done it, and does it no second time', async ({ nonlinear, openWindow }) => {
  await twoIssues(nonlinear.call)
  // WebKit writes this line for an answer that the test cuts off below.
  const page = await openWindow({ shows: 'dev', mayComplain: true, causes: [/^info: Web Inspector blocked \S+\/v1\/call from loading$/] })
  await expect(page.getByText('here', { exact: true })).toBeVisible()
  const lost: string[] = []
  await page.route('**/v1/call', async (route) => {
    const { request_id, op } = route.request().postDataJSON() as { request_id: string; op: unknown }
    const changes = JSON.stringify(op).startsWith('{"comment"') || JSON.stringify(op).startsWith('{"edit"')
    if (!changes || lost.includes(request_id)) return route.continue()
    // It gets there and is done, and the connection breaks before the answer is back.
    expect((await route.fetch()).status()).toBe(200)
    lost.push(request_id)
    await route.abort('connectionreset')
  })
  const said = await page.evaluate(async () => {
    const { store } = window as unknown as { store: import('../src/store/store.ts').Store }
    const title = store.row('TST-1')?.title ?? ''
    await Promise.all([
      store.call({ comment: { id: 'TST-1', body: 'Only once' } }),
      store.edit([{ what: { issue: 'TST-1' }, changes: [{ field: 'title', from: title, to: 'Changed once' }] }]),
    ])
    return store.hasUnsaved()
  })
  expect(said).toBe(false)
  expect(lost).toHaveLength(2)
  const issue = await nonlinear.call({ view: { id: 'TST-1' } })
  expect(issue.title).toBe('Changed once')
  expect((await nonlinear.call({ comments: { id: 'TST-1' } })).map(({ body }) => body)).toEqual(['Only once'])
  const history = await nonlinear.call({ window: { history: { by: 'everyone', issue: 'TST-1', before: null, limit: 50 } } })
  expect(history.filter(({ what }) => what === 'issue.title')).toHaveLength(1)
})

for (const how of ['another page', 'closed'] as const) {
  test(`the last change and the last letters are saved when the window goes: ${how}`, async ({ nonlinear, openWindow }) => {
    await twoIssues(nonlinear.call)
    const page = await openWindow({ shows: 'dev', mayComplain: true })
    await expect(page.getByText('here', { exact: true })).toBeVisible()
    // All at once, so sooner than the half second after which a draft is saved.
    await page.evaluate((goes) => {
      const { store } = window as unknown as { store: import('../src/store/store.ts').Store }
      const title = store.row('TST-1')?.title ?? ''
      store.edit([{ what: { issue: 'TST-1' }, changes: [{ field: 'title', from: title, to: 'At the last moment' }] }]).catch(() => undefined)
      store.write('TST-1', 'comment', 'Half a sentence')
      if (goes) location.assign('/elsewhere')
    }, how === 'another page')
    if (how === 'closed') await page.close()
    await expect
      .poll(() => nonlinear.call({ window: 'drafts' }), { timeout: 5_000 })
      .toMatchObject([{ key: 'draft.TST-1.comment', value: { from: '', text: 'Half a sentence' } }])
    await expect.poll(async () => (await nonlinear.call({ view: { id: 'TST-1' } })).title, { timeout: 5_000 }).toBe('At the last moment')
  })
}

test('the region of the Mac decides how days and numbers are written', async ({ openWindow }) => {
  const page = await openWindow({ shows: 'dev', region: 'AT' })
  await expect(page.getByText('en-AT', { exact: true })).toBeVisible()
})

/** What somebody does before they close a window: the app's web view says nothing when it closes. */
const turnsAway: Record<string, (page: Page) => Promise<unknown>> = {
  'with the first key of ⌘W and ⌘Q': (page) => page.keyboard.down('Meta'),
  'to another field': (page) => page.keyboard.press('Tab'),
  // A test has no other window and no title bar to go to, so these two only get the event.
  'to another window': (page) => page.evaluate(() => window.dispatchEvent(new FocusEvent('blur'))),
  'to the red button': (page) => page.evaluate(() => document.documentElement.dispatchEvent(new MouseEvent('mouseleave'))),
}
for (const [how, turn] of Object.entries(turnsAway)) {
  test(`a draft is saved at once when somebody turns away from it: ${how}`, async ({ nonlinear, openWindow }) => {
    await twoIssues(nonlinear.call)
    const page = await openWindow({ shows: 'dev', mayComplain: true })
    await page.clock.install()
    await page.reload()
    await expect(page.getByText('here', { exact: true })).toBeVisible()
    // From here on the half second after the last letter never passes.
    await page.clock.pauseAt(Date.now() + 5_000)
    await page.getByRole('textbox', { name: 'A comment' }).focus()
    await page.keyboard.type('Half a sentence')
    await expect(page.getByLabel('The draft')).toHaveText('saving')
    expect(await nonlinear.call({ window: 'drafts' })).toEqual([])
    await turn(page)
    await expect.poll(() => nonlinear.call({ window: 'drafts' })).toMatchObject([{ value: { text: 'Half a sentence' } }])
  })
}

test('a long text that is on its way when the page is left gets there too', async ({ nonlinear, openWindow }) => {
  await twoIssues(nonlinear.call)
  const page = await openWindow({ shows: 'dev', mayComplain: true })
  await expect(page.getByText('here', { exact: true })).toBeVisible()
  // Sent twice it is more than the 64 KB that may outlive a page, all together.
  const long = 'Some words that somebody wrote. '.repeat(1_300)
  await page.evaluate((text) => {
    const { store } = window as unknown as { store: import('../src/store/store.ts').Store }
    store.edit([{ what: { issue: 'TST-1' }, changes: [{ field: 'description', from: '', to: text }] }]).catch(() => undefined)
    location.assign('/elsewhere')
  }, long)
  await expect.poll(async () => (await nonlinear.call({ view: { id: 'TST-1' } })).description.length, { timeout: 5_000 }).toBe(long.length)
})

test('a title that somebody else changed while the owner was typing isn’t written over without a question', async ({ nonlinear, openWindow }) => {
  await twoIssues(nonlinear.call)
  // The browser writes down each answer that is a no.
  const page = await openWindow({ shows: 'dev', mayComplain: true })
  await expect(page.getByRole('status').first()).toHaveText('here')
  const field = page.getByRole('textbox', title('TST-1'))
  const before = await field.inputValue()
  // From the first letter on the owner sees their own words.
  await field.fill('What the owner types')
  await nonlinear.call({ edit: [{ what: { issue: 'TST-1' }, changes: [{ field: 'title', from: before, to: 'What the agent wrote meanwhile' }] }] })
  await expect(page.getByRole('row', { name: 'TST-1' })).toContainText('What the agent wrote meanwhile')
  await expect(field).toHaveValue('What the owner types')
  await field.press('Enter')
  // The agent's words are still what is saved, and the page says that there are two values now.
  await expect(page.getByLabel('What isn’t saved of TST-1')).toContainText('changed:')
  // Once the screen that shows it by itself is gone, the window asks which of the two stays.
  await page.getByRole('button', { name: 'Go elsewhere' }).click()
  await expect(page.getByRole('button', { name: 'Keep current' })).toBeVisible()
  expect((await nonlinear.call({ view: { id: 'TST-1' } })).title).toBe('What the agent wrote meanwhile')
  await page.getByRole('button', { name: 'Use mine' }).click()
  await expect(page.getByRole('row', { name: 'TST-1' })).toContainText('What the owner types')
  await expect.poll(async () => (await nonlinear.call({ view: { id: 'TST-1' } })).title).toBe('What the owner types')
  // What was written is no draft any more.
  await expect.poll(() => nonlinear.call({ window: 'drafts' })).toEqual([])
})

test('a comment that is sent takes only its own words out of the field', async ({ nonlinear, openWindow }) => {
  await twoIssues(nonlinear.call)
  const page = await openWindow({ shows: 'dev', mayComplain: true })
  await expect(page.getByRole('status').first()).toHaveText('here')
  await nonlinear.kill()
  await expect(page.getByRole('status').first()).toHaveText('away')
  const field = page.getByRole('textbox', { name: 'A comment' })
  await field.fill('The first comment')
  await page.getByRole('button', { name: 'Send the comment' }).click()
  // It waits for Nonlinear, and the next one is written meanwhile.
  await field.fill('Half of the second')
  await nonlinear.startAgain()
  await expect(page.getByRole('status').first()).toHaveText('here')
  await expect.poll(async () => (await nonlinear.call({ comments: { id: 'TST-1' } })).map(({ body }) => body)).toEqual(['The first comment'])
  await expect(page.getByLabel('The draft')).toHaveText('saved')
  await expect(field).toHaveValue('Half of the second')
  // The second one goes, and then the field is empty.
  // A press at the same place would count as the second half of a double one.
  await page.mouse.move(5, 5)
  await page.getByRole('button', { name: 'Send the comment' }).click()
  await expect(field).toHaveValue('')
  await expect.poll(() => nonlinear.call({ window: 'drafts' })).toEqual([])
})
