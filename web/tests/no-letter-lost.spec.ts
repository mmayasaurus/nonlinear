import type { Locator, Page } from '@playwright/test'
import { openGallery } from './gallery.ts'
import { expect, test, type Nonlinear } from './nonlinear.ts'

// What somebody types is never lost, from the first letter. The browser tells the page of a letter
// in two halves, and lets promises that wait go on in between. An answer of the server that comes
// just there is drawn before React has compared the field: see src/parts/letters.ts. Nobody can
// wait for that moment, so here the answer waits for the letter.

declare global {
  interface Window {
    /** How many answers lie ready in the page. */
    ready: number
  }
}

/** From now on the answers to these calls lie ready in the page, and are given in the middle of
    the next letter. */
const holdForLetter = (page: Page, ...names: string[]) =>
  page.evaluate((wanted) => {
    window.ready = 0
    let give = () => {}
    const middle = new Promise<void>((resolve) => { give = resolve })
    const ask = window.fetch.bind(window)
    window.fetch = async (to, how) => {
      const answer = await ask(to, how)
      if (!(how?.body instanceof Uint8Array)) return answer
      const { op } = JSON.parse(new TextDecoder().decode(how.body)) as { op: string | Record<string, unknown> }
      const inside = typeof op === 'object' && 'window' in op ? op['window'] : op
      const name = typeof inside === 'string' ? inside : Object.keys(inside as object)[0]
      if (name === undefined || !wanted.includes(name)) return answer
      // All of it is here. What is left to do takes no more than promises.
      const text = await answer.text()
      answer.text = () => Promise.resolve(text)
      window.ready += 1
      await middle
      return answer
    }
    // In a letter, and not when a field is emptied before.
    document.addEventListener('input', (event) => { if (event instanceof InputEvent && event.inputType === 'insertText') give() }, { capture: true })
  }, names)
/** So many answers lie ready. */
const ready = (page: Page, count: number) => expect.poll(() => page.evaluate(() => window.ready)).toBeGreaterThanOrEqual(count)

/** Types with real keys, and nothing of it is lost: not the first letter either. */
async function type(page: Page, into: Locator, text: string) {
  await into.focus()
  await page.keyboard.type(text)
  await expect(into).toHaveValue(text)
}
const field = (page: Page, name: string) => page.getByRole('textbox', { name, exact: true })
/** As the app leads the window somewhere: `go` in crates/app/src/app.rs. A window that has just been
    drawn doesn't listen yet, and one that has taken it says so. */
const lead = (page: Page, address: string) =>
  expect.poll(() => page.evaluate((detail) => window.dispatchEvent(new CustomEvent('nonlinear:go', { cancelable: true, detail })), address)).toBe(false)
/** Every text that the server keeps as a draft. */
const drafts = (nonlinear: Nonlinear) =>
  expect.poll(async () => (await nonlinear.call({ window: 'drafts' })).map(({ key, value }) => [key, (value as { text: string }).text]).sort())
const file = (nonlinear: Nonlinear, title: string) =>
  nonlinear.call({
    create: {
      issue: {
        team: 'TST', title, description: '', kind: 'feature', area: null, priority: 0, project: null, parent: null, labels: [],
        done_means: [], touches: [], outside: false, status: null, owners: [], due_on: null, files: [],
      },
      anyway: true,
    },
  })
const ownersName = (nonlinear: Nonlinear, name: string) => nonlinear.call({ owner: { call_owner: { name } } })

test.describe('a letter while a page is opening', () => {
  test('your name, in General', async ({ nonlinear, openWindow }) => {
    const page = await openWindow({ path: '/history' })
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await holdForLetter(page, 'at_login')
    await lead(page, '/settings')
    await ready(page, 1)
    await type(page, field(page, 'Your name'), 'agent-c')
    await drafts(nonlinear).toEqual([['draft.owner.name', 'agent-c']])
    await page.keyboard.press('Enter')
    await expect.poll(async () => (await nonlinear.call({ window: 'basics' })).owner_name).toBe('agent-c')
  })

  // What the page asks for while it opens: whether Nonlinear starts at login, and what the Mac shows.
  for (const [path, asks] of [['/settings', 'at_login'], ['/settings/notifications', 'mac_shows']] as const) {
    test(`the search for a setting, over ${path}`, async ({ openWindow }) => {
      const page = await openWindow({ path: '/history' })
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await holdForLetter(page, asks)
      await lead(page, path)
      await ready(page, 1)
      await type(page, page.getByRole('searchbox', { name: 'Find a setting' }), 'name')
    })
  }

  test('the name of the first agent', async ({ nonlinear, openWindow }) => {
    await nonlinear.call({ window: { set_pref: { key: 'welcome.step', value: 'agent' } } })
    const page = await openWindow({ path: '/history' })
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await holdForLetter(page, 'accounts')
    await lead(page, '/welcome')
    await ready(page, 1)
    await type(page, field(page, 'Agent name'), 'agent-c')
    await drafts(nonlinear).toEqual([['draft.welcome.agent', 'agent-c']])
  })

  test('a comment on an issue', async ({ nonlinear, openWindow }) => {
    const id = await file(nonlinear, 'An issue')
    const page = await openWindow({ shows: 'shell', path: '/waiting' })
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await holdForLetter(page, 'view')
    await lead(page, `/issue/${id}`)
    await ready(page, 1)
    await type(page, field(page, 'A comment'), 'Seen')
    await drafts(nonlinear).toEqual([[`draft.${id}.comment`, 'Seen']])
  })
})

test.describe('a letter while something else changes', () => {
  test('your name, while another window gives another one: what is being typed stays, as a draft', async ({ nonlinear, openWindow }) => {
    const page = await openWindow({ path: '/settings' })
    await expect(field(page, 'Your name')).toBeVisible()
    await holdForLetter(page, 'basics')
    await ownersName(nonlinear, 'Skipper')
    await ready(page, 1)
    await type(page, field(page, 'Your name'), 'agent-c')
    await drafts(nonlinear).toEqual([['draft.owner.name', 'agent-c']])
    // The other name was never written over.
    expect((await nonlinear.call({ window: 'basics' })).owner_name).toBe('Skipper')
  })

  for (const [step, name] of [['you', 'What should your agents call you?'], ['team', 'Team name'], ['team', 'Issue ID prefix'], ['accounts', 'Account name'], ['agent', 'Agent name']] as const) {
    test(`the first start: ${name}`, async ({ nonlinear, openWindow }) => {
      await nonlinear.call({ window: { set_pref: { key: 'welcome.step', value: step } } })
      if (step === 'accounts') nonlinear.program('claude', 'exit 1')
      const page = await openWindow({ path: '/welcome' })
      if (step === 'accounts') {
        await expect(page.getByText(/Other options ·/)).toBeVisible()
        await page.getByRole('button', { name: 'Add another account…' }).press('Enter')
        await page.getByRole('dialog').getByRole('button', { name: 'Next' }).press('Enter')
      }
      await expect(field(page, name)).toBeVisible()
      await holdForLetter(page, 'basics')
      await ownersName(nonlinear, 'Skipper')
      await ready(page, 1)
      const into = field(page, name)
      await into.fill('')
      await type(page, into, 'ABC')
    })
  }

  test('the word that empties the trash', async ({ nonlinear, openWindow }) => {
    const [one, other] = [await file(nonlinear, 'One'), await file(nonlinear, 'Another')]
    await nonlinear.call({ owner: { trash: [{ kind: 'issue', id: one }] } })
    const page = await openWindow({ path: '/trash' })
    await page.getByRole('button', { name: 'Empty Trash' }).press('Enter')
    const word = field(page, 'Type remove to go on')
    await expect(word).toBeVisible()
    await holdForLetter(page, 'trash')
    await nonlinear.call({ owner: { trash: [{ kind: 'issue', id: other }] } })
    await ready(page, 1)
    await type(page, word, 'remove')
  })

  for (const name of ['title', 'area'] as const) {
    test(`the ${name} of an issue, and the edit still asks about what somebody else wrote`, async ({ nonlinear, openWindow }) => {
      const id = await file(nonlinear, 'An issue')
      const page = await openWindow({ shows: 'dev', mayComplain: true })
      const into = page.getByRole('textbox', { name: `The ${name} of ${id}` })
      const from = name === 'title' ? 'An issue' : ''
      await expect(into).toHaveValue(from)
      await holdForLetter(page, 'rows')
      await nonlinear.call({ edit: [{ what: { issue: id }, changes: [{ field: name, from, to: 'From elsewhere' }] }] })
      await ready(page, 1)
      await into.focus()
      await into.selectText()
      await page.keyboard.type('Mine')
      await expect(into).toHaveValue('Mine')
      await page.keyboard.press('Enter')
      // What the owner began to write over is what the field showed then.
      await expect(page.getByLabel(`What isn’t saved of ${id}`)).toContainText('changed')
      expect((await nonlinear.call({ window: { rows: { these: [id] } } })).rows[0]?.[name]).toBe('From elsewhere')
    })
  }

  test('the title of a new issue', async ({ nonlinear, openWindow }) => {
    const page = await openWindow({ shows: 'shell', path: '/new' })
    await expect(field(page, 'Title')).toBeVisible()
    await holdForLetter(page, 'basics')
    await ownersName(nonlinear, 'Skipper')
    await ready(page, 1)
    await type(page, field(page, 'Title'), 'New')
    await drafts(nonlinear).toEqual([['draft.new.title', 'New']])
  })
})

// These have no way to the server yet, so there is no answer to hold. Something else on the page
// changes in the middle of the letter instead.
test.describe('a letter in a screen of the gallery', () => {
  /** In the middle of the next letter, this button is pressed by the page itself. */
  const pressInLetter = (button: Locator) =>
    button.evaluate((it: HTMLElement) => {
      document.addEventListener('input', () => { queueMicrotask(() => { it.click() }) }, { capture: true, once: true })
    })
  /** In the middle of the next letter, something else is written into this field. */
  const writeInLetter = (into: Locator) =>
    into.evaluate((it: HTMLInputElement | HTMLTextAreaElement) => {
      const write = () => {
        const kind = it instanceof HTMLInputElement ? HTMLInputElement : HTMLTextAreaElement
        Object.getOwnPropertyDescriptor(kind.prototype, 'value')?.set?.call(it, 'Something else')
        it.dispatchEvent(new Event('input', { bubbles: true }))
      }
      document.addEventListener('input', () => { queueMicrotask(write) }, { capture: true, once: true })
    })
  /** Only this part of the gallery. */
  const open = async (page: Page, only: string) => {
    await page.goto(`http://127.0.0.1:${process.env['GALLERY_PORT'] ?? ''}/gallery.html?${new URLSearchParams({ only, mode: 'light' }).toString()}`)
  }
  const press = async (page: Page, name: string) => {
    await page.getByRole('button', { name, exact: true }).focus()
    await page.keyboard.press('Enter')
  }

  for (const name of ['Title', 'Description']) {
    test(`a new issue: ${name}`, async ({ page }) => {
      await openGallery(page)
      const other = page.locator('button', { hasText: 'Let shortcuts count' })
      await expect(other).toBeVisible()
      await press(page, 'Write a new issue')
      const into = page.getByRole('dialog', { name: 'New issue' }).getByRole('textbox', { name, exact: true })
      await into.fill('')
      await pressInLetter(other)
      await type(page, into, 'New')
    })
  }

  test('the search', async ({ page }) => {
    await openGallery(page)
    const other = page.locator('button', { hasText: 'Let shortcuts count' })
    await press(page, 'Go to the search page')
    const into = page.getByRole('searchbox', { name: 'Search everything' })
    await into.fill('')
    await pressInLetter(other)
    await type(page, into, 'claim')
  })

  test('a letter in the search is no shortcut, also while something that was found is marked', async ({ page }) => {
    await openGallery(page)
    await press(page, 'Let shortcuts count')
    await press(page, 'Go to the search page')
    const into = page.getByRole('searchbox', { name: 'Search everything' })
    await into.fill('')
    await type(page, into, 'claims')
    await expect(page.locator('#last-shortcut')).toHaveText('')
  })

  test('the name of an agent', async ({ page }) => {
    await open(page, 'crew')
    await press(page, 'Add an agent')
    const form = page.locator('.dialog-frame').getByRole('dialog')
    await writeInLetter(form.getByRole('textbox', { name: 'Strengths' }))
    await type(page, form.getByRole('textbox', { name: 'Name' }), 'agent-k')
  })

  for (const [name, other] of [['Name', 'Description'], ['Description', 'Name']] as const) {
    test(`the settings of a project: ${name}`, async ({ page }) => {
      await open(page, 'ProjectSettings')
      const into = field(page, name)
      await into.fill('')
      await writeInLetter(field(page, other))
      await type(page, into, 'New')
    })
  }

  test('the description of an issue, and a comment', async ({ page }) => {
    await open(page, 'issue')
    const change = () =>
      page.evaluate(() => {
        const { madeUp } = window as unknown as { madeUp: { change: (by: () => object) => void } }
        document.addEventListener('input', () => { queueMicrotask(() => { madeUp.change(() => ({ touches: ['one', 'two'] })) }) }, { capture: true, once: true })
      })
    await page.getByRole('button', { name: 'Change the description' }).focus()
    await page.keyboard.press('Enter')
    const description = field(page, 'Description')
    await description.fill('')
    await change()
    await type(page, description, 'New')
    await page.keyboard.press('Escape')
    await change()
    await type(page, field(page, 'Comment'), 'Seen')
  })
})
