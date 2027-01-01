import { expect, test, type Locator, type Page } from '@playwright/test'
import { expectNoBarriers, inLooks, paste, pointAt, twoPalettes, typeBehind } from './gallery.ts'
import { selectAll } from './keys.ts'
import { isOnlySlow } from './said.ts'

// The page of an issue, with made-up issues and without a server. What it asks for stands in
// a list that nobody sees: `calls`.

type Show = 'page' | 'stuck' | 'check' | 'free' | 'outside'
async function open(page: Page, show: Show = 'page', more: Record<string, string> = {}): Promise<string[]> {
  const said: string[] = []
  // A press on what has just come up is held back, as a hand's would be. Each one is printed,
  // so that nobody looks for long why a click did nothing.
  await page.addInitScript(() => {
    window.addEventListener('nonlinear-press-held', (event) => {
      const { why, on } = (event as CustomEvent<{ why: string; on: string }>).detail
      console.info(`A press was held back (${why}): ${on}`)
    })
  })
  page.on('console', (message) => {
    if (message.text().startsWith('A press was held back')) console.log(`    ${message.text()}`)
    else if (!isOnlySlow(message)) said.push(`${message.type()}: ${message.text()}`)
  })
  page.on('pageerror', (error) => said.push(`error: ${error.message}`))
  const query = new URLSearchParams({ only: 'issue', show, mode: 'light', ...more })
  await page.goto(`http://127.0.0.1:${process.env['GALLERY_PORT'] ?? ''}/gallery.html?${query.toString()}`)
  await expect(page.getByRole('complementary', { name: 'About it' })).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  return said
}
const calls = async (page: Page) => JSON.parse((await page.getByTestId('calls').textContent()) ?? '[]') as unknown[][]
/** How soon to look again. A press gets to the page within a few milliseconds, and the usual
    first wait of a tenth of a second for each look adds up over the whole file. */
const SOON = { intervals: [15, 30, 60, 120, 250, 500] }
const expectCalls = (page: Page, ...wanted: unknown[][]) => expect.poll(() => calls(page), SOON).toEqual(wanted)
/** The newest call, once the page has noted it: a press takes a moment to get there. */
const lastCall = (page: Page, wanted: unknown[]) => expect.poll(async () => (await calls(page)).at(-1), SOON).toEqual(wanted)
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
const field = (page: Page, name: string) => page.getByRole('textbox', { name, exact: true })
const part = (page: Page, name: string) => page.getByRole('region', { name, exact: true })
const line = (page: Page, name: string, i: number) => part(page, name).locator('.issue-line').nth(i)
const confirmEnd = (page: Page) => page.getByRole('dialog', { name: /End agent-a’s claim/ }).getByRole('button', { name: 'End claim', exact: true })
const old = 'Two agents can’t claim the same issue'
const AWAY = 'Unavailable while Nonlinear isn’t responding'

/** What the gallery gives to do things as somebody else would: see src/gallery/issue.tsx. */
interface MadeUp {
  look: (theme: string, mode: 'light' | 'dark') => void
  change: (by: (now: Issue) => Partial<Issue>) => void
  answers: (how: 'yes' | 'saving' | 'only_here' | 'refused') => void
  lands: () => void
  refuse: () => void
  quiet: () => void
  off: (why: string | null) => void
  show: (sample: string | null) => void
  drafts: () => Record<string, { from: string; text: string }>
}
type Gone = { id: number; removed: boolean }
/** As much of an issue as the tests change. */
interface Issue {
  title: string
  description: string
  status: string
  status_kind: string
  touches: string[]
  done_means: { id: number; text: string; met_at: number | null; proof: string | null; by: string | null; attachment: null; gone_file?: Gone | null }[]
  priority: number
  comments: { id: number; author: string; author_is_person: boolean; check_mark: string | null; kind: string; body: string; outside: boolean; at: number; attachment: null; gone_file?: Gone | null }[]
  links: { kind: string; issue: string }[]
  claim: { crew: string; kind: string; since: number; last_heard: number; running_quiet: boolean } | null
}
declare global {
  interface Window {
    madeUp: MadeUp
  }
}
const drafts = (page: Page) => page.evaluate(() => window.madeUp.drafts())
/** The server goes away, or with `null` it is back. */
const away = (page: Page, why: string | null = AWAY) =>
  page.evaluate((now) => {
    window.madeUp.off(now)
  }, why)
/** What the server says to every change from now on. */
const answers = (page: Page, how: 'yes' | 'saving' | 'only_here' | 'refused') =>
  page.evaluate((now) => {
    window.madeUp.answers(now)
  }, how)
/** Whatever is on its way arrives. */
const lands = (page: Page) =>
  page.evaluate(() => {
    window.madeUp.lands()
  })
/** Whatever is on its way arrives, and the server says no. */
const refuse = (page: Page) =>
  page.evaluate(() => {
    window.madeUp.refuse()
  })
/** "Saved" goes, as it does after a moment. */
const quiet = (page: Page) =>
  page.evaluate(() => {
    window.madeUp.quiet()
  })
/** One press as a hand does it: it takes a moment, and the page can move meanwhile. */
const handPress = async (page: Page, one: Locator) => {
  await pointAt(page, one)
  await page.mouse.down()
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
  await page.mouse.up()
}
/** Another issue shows, or with `null` another page. */
const shows = (page: Page, sample: Show | null) =>
  page.evaluate((now) => {
    window.madeUp.show(now)
  }, sample)

// Else a test writes into the page that is just going, if the next one has a field of the same
// name, or it presses Enter while the page still thinks that Nonlinear answers.
test('another issue, or that Nonlinear doesn’t answer, is on the page before a test goes on', async ({ page }) => {
  await open(page, 'stuck')
  const seen = await page.evaluate((why) => {
    const accept = () => [...document.querySelectorAll('.verdict button')].find((one) => one.textContent.includes('Accept'))
    const before = accept() !== undefined
    window.madeUp.show('check')
    const shown = accept() !== undefined
    window.madeUp.off(why)
    return { before, shown, off: accept()?.matches('[data-off]') ?? false }
  }, AWAY)
  expect(seen).toEqual({ before: false, shown: true, off: true })
})

test.describe('to look at', () => {
  test('no barriers on the stuck issue, in every theme, light and dark', async ({ page }) => {
    const said = await open(page, 'stuck')
    for (const [index, { theme, mode }] of twoPalettes.entries()) {
      await page.evaluate(([theme, mode]) => {
        window.madeUp.look(theme, mode)
      }, [theme, mode] as const)
      await expect(page.locator('html')).toHaveAttribute('data-theme', `${theme}-${mode}`)
      await test.step(`${theme}, ${mode}`, () => expectNoBarriers(page, undefined, { onlyColors: index > 0 }))
    }
    expect(said).toEqual([])
  })

  test('no barriers on the other issues, and nothing sticks out in the smallest window', async ({ page }) => {
    await page.setViewportSize({ width: 960, height: 640 })
    const said = await open(page)
    for (const show of ['page', 'check', 'free', 'outside'] as const) {
      await shows(page, show)
      await expect(page.locator('.gallery-one-issue-side [aria-current]')).toHaveAttribute('href', new RegExp(`show=${show}&`))
      await test.step(show, async () => {
        await expectNoBarriers(page)
        for (const box of ['.issue', '.issue-page', '.issue-aside']) {
          expect(await page.locator(box).evaluate((it) => it.scrollWidth - it.clientWidth), box).toBeLessThanOrEqual(0)
        }
      })
    }
    expect(said).toEqual([])
  })

  test('everything that can be pressed is big enough, and Tab reaches it', async ({ page }) => {
    await open(page, 'stuck')
    // "Send" and "Answer" wait for words, so Tab passes them by until there are some.
    const all = page.locator('.issue :is(button, a, [role=link], input, textarea):not(:disabled):visible')
    const small = await all.evaluateAll((them) =>
      them.flatMap((it) => {
        const { width, height } = it.getBoundingClientRect()
        // A field is as big as its box, and a link in a line of text is as high as the text.
        if (it.matches('input, textarea') || it.closest('small, .pop-foot')) return []
        const around = getComputedStyle(it, '::before')
        const more = around.content === 'none' ? 0 : -2 * parseFloat(around.top)
        return Math.min(width + more, height + more) < 24 && !it.matches('.issue-title-words, .issue-line-text') ? [it.outerHTML.slice(0, 120)] : []
      }),
    )
    expect(small).toEqual([])

    const count = await all.count()
    const reached = new Set<string>()
    await page.locator('.gallery-one-issue-side a').last().focus()
    for (let i = 0; i < count + 5; i++) {
      await page.keyboard.press('Tab')
      const name = await page.evaluate(() => {
        const has = document.activeElement
        return has?.closest('.issue') ? (has.getAttribute('aria-label') ?? has.textContent) : null
      })
      if (name) reached.add(name)
    }
    // A line's "…" opens with ⇧F10 on the line too, so Tab passes it by.
    const wanted = await all.evaluateAll((them) => them.filter((it) => !it.matches('[data-action-button]')).map((it) => it.getAttribute('aria-label') ?? it.textContent))
    expect(wanted.filter((name) => name && !reached.has(name))).toEqual([])
  })

  test('the head says the title once the page is scrolled down', async ({ page }) => {
    await open(page)
    const head = page.locator('.issue-head')
    await expect(head).not.toContainText(old)
    await page.getByPlaceholder('Add comment').scrollIntoViewIfNeeded()
    await expect(head).toContainText(old)
    // A long title is cut off, and not the name of the project beside it.
    await page.evaluate(() => {
      window.madeUp.change(({ title }) => ({ title: `${title}, `.repeat(12) }))
    })
    await expect(head).toContainText(`${old}, ${old}`)
    expect(await head.locator('.issue-crumb').evaluate((it) => it.scrollWidth - it.clientWidth)).toBeLessThanOrEqual(0)
  })
})

test.describe('its texts', () => {
  test('the title is changed where it stands, by the keys alone, and can’t be empty', async ({ page }) => {
    await open(page)
    await button(page, old).click()
    await field(page, 'Title').fill('')
    await page.keyboard.press('Enter')
    await expect(page.getByText('Enter a title or choose “Restore previous title.”')).toBeVisible()
    await button(page, 'Restore previous title').click()
    await expect(button(page, old)).toBeVisible()
    await expectCalls(page)
    await button(page, old).focus()
    await page.keyboard.press('Enter')
    await expect(field(page, 'Title')).toBeFocused()
    await page.keyboard.type(' twice')
    await expectCalls(page)
    await page.keyboard.press('Enter')
    await expectCalls(page, ['edit', { field: 'title', from: old, to: `${old} twice` }])
    await expect(button(page, `${old} twice`)).toBeFocused()
    await expect(page.getByRole('status').filter({ hasText: 'Saved' })).toBeVisible()

    // A title is one line, whatever is pasted. Going to another program isn't leaving the field.
    await page.keyboard.press('Enter')
    await field(page, 'Title').fill('One\ntwo')
    // "Saved" was about the words before these.
    await expect(page.getByRole('status').filter({ hasText: 'Saved' })).toHaveCount(0)
    await expect(field(page, 'Title')).toHaveValue('One two')
    await field(page, 'Title').evaluate((at) => at.dispatchEvent(new FocusEvent('focusout', { bubbles: true })))
    await expect(field(page, 'Title')).toBeFocused()
    // An agent gives it another title meanwhile. The change says what the owner saw.
    await page.evaluate(() => {
      window.madeUp.change(() => ({ title: 'Somebody else’s title' }))
    })
    await page.keyboard.type('!')
    await page.keyboard.press('Enter')
    await lastCall(page, ['edit', { field: 'title', from: `${old} twice`, to: 'One two!' }])
  })

  test('the page editor writes into the comment draft and sends the Markdown once', async ({ page }) => {
    await open(page)
    await field(page, 'Comment').press('/')
    const editor = page.locator('.issue-say .page-write')
    await expect(editor).toBeFocused()
    await page.getByRole('option', { name: 'Heading', exact: true }).click()
    await page.keyboard.type('Review')
    await page.keyboard.press('Shift+Home')
    await expect(page.getByRole('toolbar', { name: 'Format' })).toBeVisible()
    await page.keyboard.press('ArrowRight')
    await editor.press('Meta+Enter')
    await expect.poll(async () => (await calls(page)).filter(([what]) => what === 'comment')).toEqual([['comment', '## Review']])
    await expect(editor).toHaveText('')
  })

  test('Turn into keeps a description open until the editor is left', async ({ page }) => {
    await open(page)
    await button(page, 'Change the description').click()
    await page.locator('.issue-text-field').getByRole('button', { name: 'Format text' }).click()
    const editor = page.locator('.issue-text-field .page-write')
    await expect(editor).toBeFocused()
    const count = page.locator('.issue-text .page-foot').getByRole('button', { name: /^[\d,]+ words$/ })
    await count.click()
    await expect(page.getByRole('dialog', { name: 'Word count' })).toContainText('tokens')
    await page.keyboard.press('Escape')
    const paragraph = editor.getByText('Today an agent checks who owns an issue')
    await paragraph.click()
    await paragraph.selectText()
    await page.getByRole('button', { name: /^Turn into, currently/ }).click()
    await page.getByRole('menu', { name: 'Turn into' }).getByText('Heading', { exact: true }).click()
    await expect(editor).toBeFocused()
    await expect(editor.getByRole('heading').filter({ hasText: 'Today an agent checks' })).toBeVisible()
    await expectCalls(page)
  })

  test('the description is saved when its field is left, with what stood there before', async ({ page }) => {
    await open(page)
    // Leaving a field in which nothing changed saves nothing.
    await button(page, 'Change the description').focus()
    await page.keyboard.press('Enter')
    await expect(field(page, 'Description')).toBeFocused()
    await page.keyboard.type('x')
    await page.keyboard.press('Backspace')
    await page.keyboard.press('Escape')
    await expect(button(page, 'Change the description')).toBeFocused()
    await expect(page.locator('.issue-page > .issue-text').getByRole('status')).toBeEmpty()
    await expectCalls(page)
    await page.getByText('Today an agent checks who owns an issue').click()
    await expect(field(page, 'Description')).toBeFocused()
    await page.keyboard.type(' One step.')
    await button(page, 'Preview').click()
    await expect(page.locator('.issue-text-preview')).toContainText('One step.')
    await expectCalls(page)
    // The same button leads back, and what is typed then goes on where the text ended.
    await button(page, 'Write').click()
    await expect(field(page, 'Description')).toBeFocused()
    await page.keyboard.type(' Yet more.')
    await button(page, 'Urgent Priority').click()
    await expect.poll(() => calls(page), SOON).toHaveLength(1)
    const [[, change]] = (await calls(page)) as [[string, { field: string; from: string; to: string }]]
    expect(change.field).toBe('description')
    expect(change.to).toBe(`${change.from} One step. Yet more.`)
  })

  test('the first press after a title or a description is left counts', async ({ page }) => {
    await open(page)
    // Leaving the title brings a note below it, and the page moves in the middle of the press.
    await button(page, old).click()
    await page.keyboard.type(' twice')
    await handPress(page, button(page, 'Change the description'))
    await expect(field(page, 'Description')).toBeFocused()
    await expectCalls(page, ['edit', { field: 'title', from: old, to: `${old} twice` }])
    // The field of the description is higher than its text.
    await page.keyboard.type(' One step.')
    await handPress(page, button(page, 'Requirement 3 isn’t marked as met. Mark as met'))
    await expect(page.getByRole('dialog', { name: 'What shows that you met this requirement?' })).toBeVisible()
    await expect(field(page, 'Description')).toHaveCount(0)
    await expect.poll(() => calls(page), SOON).toHaveLength(2)
    await page.keyboard.press('Escape')
    // A press that ends beside everything, or that the Mac takes away, saves too.
    await button(page, 'Change the description').click()
    await page.keyboard.type(' Two.')
    await pointAt(page, part(page, 'Activity').getByRole('heading', { name: 'Activity' }))
    await page.mouse.down()
    await page.evaluate(() => window.dispatchEvent(new PointerEvent('pointercancel')))
    await expect.poll(() => calls(page), SOON).toHaveLength(3)
    await page.mouse.up()
    // The other button of the mouse may never say that it was let go. The next field that is
    // left by the keys is saved all the same.
    await page.evaluate(() => document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 2 })))
    await button(page, `${old} twice`).press('Enter')
    await page.keyboard.type(' over')
    await page.keyboard.press('Tab')
    await expect.poll(() => calls(page), SOON).toHaveLength(4)
  })

  test('what isn’t saved says so, and stays: on its way, kept on this Mac, and refused', async ({ page }) => {
    await open(page, 'page', { save: 'saving' })
    const title = page.locator('.issue-title-place')
    await button(page, old).click()
    await page.keyboard.type(' at once')
    await page.keyboard.press('Enter')
    await expect(title.getByRole('status')).toContainText('Saving…')
    await expect(button(page, `${old} at once`)).toBeVisible()

    await answers(page, 'only_here')
    const kept = 'Not saved yet. It is kept on this Mac'
    await button(page, 'Urgent Priority').click()
    await page.getByRole('option', { name: 'Low' }).click()
    await expect(page.locator('[data-fact=priority]').getByRole('status')).toContainText(kept)
    await page.getByPlaceholder('Add comment').fill('Halfway')
    await button(page, 'Send').click()
    await expect(page.locator('.issue-say').getByRole('status')).toContainText(kept)
    await expect(field(page, 'Comment')).toHaveValue('Halfway')
    // The same words are not a second comment while the first one waits.
    await field(page, 'Comment').press('Meta+Enter')
    await expect.poll(async () => (await calls(page)).filter(([what]) => what === 'comment')).toHaveLength(1)

    // Everything arrives. After that the server says no.
    await lands(page)
    await expect(field(page, 'Comment')).toHaveValue('')
    await answers(page, 'refused')
    const no = 'Not saved. agent-a changed the priority just before you.'
    await button(page, `${old} at once`).click()
    await page.keyboard.type(', please')
    await page.keyboard.press('Enter')
    await expect(title.getByRole('status')).toContainText(no)
    await field(page, 'Comment').fill('Again')
    await page.keyboard.press('Meta+Enter')
    await expect(page.locator('.issue-say').getByRole('status')).toContainText(no)
    await expect(field(page, 'Comment')).toHaveValue('Again')
    // After a no, the key tries the same words again, and sends no second comment.
    await page.keyboard.press('Meta+Enter')
    await lastCall(page, ['again', 'comment'])
    await title.getByRole('button', { name: 'Try again' }).click()
    await lastCall(page, ['again', 'title'])
    // One press throws the words away. The message has the way back, and the focus stays near.
    await title.getByRole('button', { name: 'Discard my draft' }).press('Enter')
    await expect(button(page, `${old} at once`)).toBeFocused()
    await button(page, 'Undo').click()
    await expect(button(page, `${old} at once, please`)).toBeVisible()
    await expect.poll(() => drafts(page), SOON).toMatchObject({ title: { from: `${old} at once`, text: `${old} at once, please` } })

    // Undo never writes over newer words: both stay, the older ones first.
    const say = page.locator('.issue-say')
    await say.getByRole('button', { name: 'Discard my draft' }).press('Enter')
    await expect(field(page, 'Comment')).toBeFocused()
    await page.keyboard.type('Something newer')
    await page.mouse.move(5, 5)
    await button(page, 'Undo').click()
    await expect(field(page, 'Comment')).toHaveValue('Again\n\nSomething newer')
    // A title is one line, and stays one.
    await title.getByRole('button', { name: 'Discard my draft' }).press('Enter')
    await button(page, `${old} at once`).click()
    await field(page, 'Title').fill('Newer')
    await page.mouse.move(5, 5)
    await button(page, 'Undo').click()
    await expect.poll(async () => (await drafts(page))['title']?.text, SOON).toBe(`${old} at once, please Newer`)
  })

  test('“Try again” sends what stands there now', async ({ page }) => {
    await open(page, 'page', { save: 'refused' })
    const say = page.locator('.issue-say')
    // A new comment, by its note and by the key.
    await field(page, 'Comment').fill('OLD')
    await page.keyboard.press('Meta+Enter')
    await field(page, 'Comment').fill('NEW')
    await say.getByRole('button', { name: 'Try again' }).click()
    await expectCalls(page, ['comment', 'OLD'], ['comment', 'NEW'])
    // The page was away meanwhile, and has to know what was sent.
    await shows(page, null)
    await shows(page, 'page')
    await field(page, 'Comment').press('Meta+Enter')
    await lastCall(page, ['again', 'comment'])
    await field(page, 'Comment').fill('NEWER')
    await page.keyboard.press('Meta+Enter')
    await lastCall(page, ['comment', 'NEWER'])
    // An empty field has nothing to try again.
    await field(page, 'Comment').fill('')
    await expect(say.getByRole('status')).toBeEmpty()

    // What was seen, for a tick.
    const third = line(page, 'Done means', 2)
    await button(page, 'Requirement 3 isn’t marked as met. Mark as met').click()
    await page.keyboard.type('OLD')
    await button(page, 'Mark as met').click()
    await button(page, 'Requirement 3 isn’t marked as met. Mark as met').press('Enter')
    await field(page, 'What you saw').fill('NEW')
    await button(page, 'Cancel').click()
    await third.getByRole('button', { name: 'Try again' }).click()
    await lastCall(page, ['means', { do: 'show', id: 3, line: 3, text: 'NEW', file: null }])
    // The paths that it changes.
    const value = button(page, /^Affected files: /)
    const paths = page.locator('[data-fact=touches]')
    const before = ['crates/core/src/claims.rs', 'crates/core/src/store.rs']
    for (const [add, press] of [['old.ts', 'Save'], ['new.ts', 'Cancel']] as const) {
      await value.press('Enter')
      await field(page, 'One path on each line').fill([...before, add].join('\n'))
      await button(page, press).click()
      await expect(page.getByRole('dialog')).toHaveCount(0)
    }
    await paths.getByRole('button', { name: 'Try again' }).click()
    await lastCall(page, ['edit', { field: 'touches', from: before, to: [...before, 'new.ts'] }])
    // A title, while its field is open: one press, one change.
    await button(page, old).click()
    await page.keyboard.type(' OLD')
    await page.keyboard.press('Enter')
    await button(page, `${old} OLD`).click()
    await field(page, 'Title').fill('NEW')
    const count = (await calls(page)).length
    await handPress(page, page.locator('.issue-title-place').getByRole('button', { name: 'Try again' }))
    await lastCall(page, ['edit', { field: 'title', from: old, to: 'NEW' }])
    await expect(field(page, 'Title')).toHaveCount(0)
    expect(await calls(page)).toHaveLength(count + 1)
  })

  test('“Try again” never sends words that were kept back, and giving up a no throws none of them away', async ({ page }) => {
    await open(page, 'page', { save: 'refused' })
    const third = line(page, 'Done means', 2)
    /** With the pointer, from somewhere else: the keys rest when something goes by itself. */
    const hit = async (one: Locator) => {
      await page.mouse.move(5, 5)
      await one.click()
    }
    const ring = button(page, 'Requirement 3 isn’t marked as met. Mark as met')
    await hit(ring)
    await page.getByRole('dialog').locator('.field-box input[type=file]').setInputFiles({ name: 'one-each.csv', mimeType: 'text/csv', buffer: Buffer.from('1,1') })
    await field(page, 'What you saw').fill('half a thought')
    await hit(button(page, 'Mark as met without proof'))
    // The tick without proof is tried again. The words and the file aren't proof of anything.
    const all: unknown[][] = [['means', { do: 'tick', id: 3 }], ['again', 'tick 3']]
    await hit(third.getByRole('button', { name: 'Try again' }))
    await expectCalls(page, ...all)
    // The same after the page was away.
    await shows(page, null)
    await shows(page, 'page')
    await hit(third.getByRole('button', { name: 'Try again' }))
    all.push(['again', 'tick 3'])
    await expectCalls(page, ...all)
    // The no was about the tick. Whoever gives that up keeps the words, and can throw them
    // away by themselves.
    await expect(third.getByRole('button', { name: 'Discard my draft' })).toHaveCount(0)
    await hit(third.getByRole('button', { name: 'Leave it as it was' }))
    await expect(third.getByRole('status').filter({ hasText: 'Unsaved changes are only in this window.' })).toBeVisible()
    await expect(third.getByRole('button', { name: 'Discard my draft' })).toBeVisible()
    await expect.poll(() => drafts(page), SOON).toMatchObject({ 'tick 3': { text: 'half a thought' } })

    // A line that is shown, with words left over that were never sent. It has to be shown
    // again, and the server says no.
    await answers(page, 'yes')
    await hit(ring)
    await hit(button(page, 'Mark as met without proof'))
    all.push(['means', { do: 'tick', id: 3 }])
    await expect(part(page, 'Unsent draft')).toContainText('half a thought')
    await answers(page, 'refused')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await hit(button(page, 'More about requirement 3'))
    await hit(page.getByRole('menuitem', { name: 'Mark as unmet' }))
    all.push(['means', { do: 'untick', id: 3 }])
    await expect(third.getByRole('status').filter({ hasText: 'Not saved.' })).toBeVisible()
    await hit(third.getByRole('button', { name: 'Leave it as it was' }))
    await expect(third.getByRole('status').filter({ hasText: 'Not saved' })).toHaveCount(0)
    await expect(part(page, 'Unsent draft')).toContainText('half a thought')
    // Words that were refused as proof, and then an agent shows the line: nothing is left to
    // tick, and "Try again" would write over what the agent showed. So nobody is offered that.
    // The words are there too.
    await page.evaluate(() => {
      window.madeUp.change(({ done_means: lines }) => ({ done_means: lines.map((one) => (one.id === 3 ? { ...one, met_at: null, by: null } : one)) }))
    })
    await hit(ring)
    await hit(button(page, 'Mark as met'))
    all.push(['means', { do: 'show', id: 3, line: 3, text: 'half a thought', file: null }])
    await expect(third.getByRole('button', { name: 'Discard my draft' })).toBeVisible()
    await page.evaluate(() => {
      window.madeUp.change(({ done_means: lines }) => ({ done_means: lines.map((one) => (one.id === 3 ? { ...one, met_at: Date.now(), by: 'agent-a' } : one)) }))
    })
    await expect(part(page, 'Unsent draft')).toContainText('half a thought')
    await expect(third).toContainText('by agent-a')
    await expect(third.getByRole('button', { name: 'Try again' })).toHaveCount(0)
    await expect(third.getByRole('status').filter({ hasText: /./ })).toHaveCount(0)
    await expectCalls(page, ...all)

    // Your comment has new words that aren't sent, and doesn't get into the trash.
    await hit(button(page, 'More about your comment'))
    await hit(page.getByRole('menuitem', { name: 'Edit' }))
    await expect(field(page, 'Edit comment')).toBeFocused()
    await page.keyboard.type(' Not yet')
    await away(page)
    await hit(part(page, 'Activity').getByRole('heading', { name: 'Activity' }))
    await expect(field(page, 'Edit comment')).toHaveCount(0)
    await away(page, null)
    await expect(page.getByRole('menu')).toHaveCount(0)
    await hit(button(page, 'More about your comment'))
    await hit(page.getByRole('menuitem', { name: 'Move to Trash' }))
    all.push(['trash comment', 2])
    await expect(page.getByRole('menu')).toHaveCount(0)
    const mine = page.locator('.issue-said', { has: button(page, 'More about your comment') })
    await hit(mine.getByRole('button', { name: 'Try again' }))
    all.push(['again', 'comment 2'])
    await expectCalls(page, ...all)
    await hit(mine.getByRole('button', { name: 'Leave it as it was' }))
    await expect(mine).toContainText('Not yet')
    await expect(mine.getByRole('button', { name: 'Save' })).toBeVisible()
  })

  /** New lines of "Done means", for the tests of Undo. */
  const newLines = (page: Page) => {
    const means = part(page, 'Done means')
    const fields = field(page, 'New requirement')
    const values = () => fields.evaluateAll((all) => all.map((one) => (one as HTMLInputElement).value))
    return {
      means,
      values,
      /** Writes one, until the page says this about it, and closes the field for the next. */
      write: async (text: string, says = 'Not saved.') => {
        await page.mouse.move(5, 5)
        await button(page, 'Add requirement').click()
        await page.keyboard.type(text)
        // The keys rest for a moment after the line before it went away.
        await expect(async () => {
          await page.keyboard.press('Enter')
          await expect(means.getByRole('status').filter({ hasText: says })).toHaveCount(1, { timeout: 200 })
        }).toPass(SOON)
        await page.keyboard.press('Escape')
        await expect.poll(values, SOON).toEqual(says === 'Not saved.' ? [text] : [])
      },
      throwAway: async () => {
        await means.getByRole('button', { name: 'Discard my draft' }).press('Enter')
        await expect(fields).toHaveCount(0)
      },
    }
  }

  test('Undo brings each new line back as a line of its own', async ({ page }) => {
    await open(page, 'page', { save: 'refused' })
    const { values, write, throwAway } = newLines(page)
    // Two are thrown away, one after the other from the same place, and a third one is written
    // there. Nobody has sent that one yet.
    await write('It works offline')
    await throwAway()
    await write('It works on a plane')
    await throwAway()
    await page.mouse.move(5, 5)
    await button(page, 'Add requirement').click()
    await page.keyboard.type('It works on a train')
    await page.keyboard.press('Escape')
    await expect.poll(values, SOON).toEqual(['It works on a train'])
    await button(page, 'Undo').click()
    await expect.poll(values, SOON).toEqual(['It works on a train', 'It works offline', 'It works on a plane'])
    await expect.poll(() => drafts(page), SOON).toMatchObject({ 'new line': { text: 'It works on a train' }, 'new line 2': { text: 'It works offline' }, 'new line 3': { text: 'It works on a plane' } })
  })

  test('Undo brings a new line back also while an empty one is open', async ({ page }) => {
    await open(page, 'page', { save: 'refused' })
    const { values, write, throwAway } = newLines(page)
    await write('It works offline')
    await throwAway()
    await page.mouse.move(5, 5)
    await button(page, 'Add requirement').click()
    await expect.poll(values, SOON).toEqual([''])
    await button(page, 'Undo').click()
    await expect.poll(values, SOON).toEqual(['It works offline'])
    await expect.poll(() => drafts(page), SOON).toMatchObject({ 'new line': { text: 'It works offline' } })
  })

  test('what Undo brings back into an open field isn’t saved by leaving it: a new line', async ({ page }) => {
    await open(page, 'page', { save: 'refused' })
    const { means, values, write, throwAway } = newLines(page)
    const elsewhere = part(page, 'Activity').getByRole('heading', { name: 'Activity' })
    const add = (text: string, place = 'new line') => ['means', { do: 'add', text, place }]
    await write('THROWN')
    await throwAway()
    // A letter, and it is taken away again. Then the thrown words come into this field.
    await page.mouse.move(5, 5)
    await button(page, 'Add requirement').click()
    await page.keyboard.type('x')
    await page.keyboard.press('Backspace')
    await button(page, 'Undo').click()
    await expect.poll(values, SOON).toEqual(['THROWN'])
    await elsewhere.click()
    await expect(means.getByRole('button', { name: 'Save', exact: true })).toBeVisible()
    await expectCalls(page, add('THROWN'))
    // Whoever writes on in it means it, and leaving it saves it as always.
    await field(page, 'New requirement').click()
    await page.keyboard.press('End')
    await page.keyboard.type(' twice')
    await elsewhere.click()
    await expectCalls(page, add('THROWN'), add('THROWN twice'))
  })

  test('what Undo brings back into an open field isn’t saved by leaving it: a title', async ({ page }) => {
    await open(page, 'page', { save: 'refused' })
    const title = page.locator('.issue-title-place')
    const elsewhere = part(page, 'Activity').getByRole('heading', { name: 'Activity' })
    await button(page, old).click()
    await field(page, 'Title').fill('THROWN')
    await page.keyboard.press('Enter')
    const all: unknown[][] = [['edit', { field: 'title', from: old, to: 'THROWN' }]]
    const throwAway = async () => {
      await title.getByRole('button', { name: 'Discard my draft' }).press('Enter')
      await expect(button(page, old)).toBeVisible()
      await page.mouse.move(5, 5)
      await button(page, old).click()
      await expect(field(page, 'Title')).toBeFocused()
      await page.keyboard.press('End')
    }
    const text = async () => (await drafts(page))['title']?.text
    // A letter, and it is taken away again: the title that stands there is nothing newer.
    await throwAway()
    await page.keyboard.type('x')
    await page.keyboard.press('Backspace')
    await expect.poll(text, SOON).toBe(old)
    await button(page, 'Undo').click()
    await expect.poll(text, SOON).toBe('THROWN')
    await elsewhere.click()
    await expect(field(page, 'Title')).toHaveCount(0)
    await expect(title.getByRole('button', { name: 'Save' })).toBeVisible()
    await expectCalls(page, ...all)
    // Newer words are there: both stay as a draft, and nobody asked to save them as one.
    await throwAway()
    await page.keyboard.type(' at once')
    await button(page, 'Undo').click()
    await expect.poll(text, SOON).toBe(`THROWN ${old} at once`)
    await elsewhere.click()
    await expect(field(page, 'Title')).toHaveCount(0)
    await expectCalls(page, ...all)
    await title.getByRole('button', { name: 'Save' }).click()
    await expectCalls(page, ...all, ['edit', { field: 'title', from: old, to: `THROWN ${old} at once` }])
    // The title that stood there before is newer once another one is on its way: it takes that
    // one back.
    await throwAway()
    await answers(page, 'saving')
    await page.keyboard.type(' or not')
    await page.keyboard.press('Enter')
    await button(page, `${old} or not`).click()
    await field(page, 'Title').fill(old)
    await button(page, 'Undo').click()
    await expect.poll(text, SOON).toBe(`${old} THROWN ${old} at once`)
  })

  test('what Undo brings back is no part of a new line that is on its way', async ({ page }) => {
    await open(page, 'page', { save: 'refused' })
    const { means, values, write, throwAway } = newLines(page)
    await write('OLD')
    await throwAway()
    await answers(page, 'saving')
    await write('NEW', 'Saving…')
    await button(page, 'Undo').click()
    await expect.poll(values, SOON).toEqual(['OLD'])
    await lands(page)
    await expect(means).toContainText('of 4 marked as met')
    await expect.poll(async () => Object.values(await drafts(page)).map(({ text }) => text), SOON).toEqual(['OLD'])
  })

  test('what Undo brings back is no part of a comment that is on its way', async ({ page }) => {
    await open(page, 'page', { save: 'refused' })
    const say = page.locator('.issue-say')
    await field(page, 'Comment').fill('OLD')
    await page.keyboard.press('Meta+Enter')
    await say.getByRole('button', { name: 'Discard my draft' }).press('Enter')
    await expect(field(page, 'Comment')).toBeFocused()
    await answers(page, 'saving')
    await page.keyboard.type('NEW')
    await page.keyboard.press('Meta+Enter')
    await expect(say.getByRole('status')).toContainText('Saving…')
    await button(page, 'Undo').click()
    await expect(field(page, 'Comment')).toHaveValue('NEW\n\nOLD')
    // Once it is saved, only what was brought back is there, and is sent alone.
    await lands(page)
    await expect(field(page, 'Comment')).toHaveValue('OLD')
    await field(page, 'Comment').press('Meta+Enter')
    await expectCalls(page, ['comment', 'OLD'], ['comment', 'NEW'], ['comment', 'OLD'])
  })

  test('words that were refused as proof never go over what an agent showed since, and those on their way say so', async ({ page }) => {
    await open(page, 'page', { save: 'refused' })
    const third = line(page, 'Done means', 2)
    const ring = button(page, 'Requirement 3 isn’t marked as met. Mark as met')
    const shown = (isShown: boolean) =>
      page.evaluate((is) => {
        window.madeUp.change(({ done_means: lines }) => ({ done_means: lines.map((one) => (one.id === 3 ? { ...one, met_at: is ? Date.now() : null, by: is ? 'agent-a' : null } : one)) }))
      }, isShown)
    const old = ['means', { do: 'show', id: 3, line: 3, text: 'OLD', file: null }]
    await ring.click()
    await field(page, 'What you saw').fill('OLD')
    await button(page, 'Mark as met').click()
    // Other words stand there by now, so "Try again" would send neither of the two rightly.
    await ring.press('Enter')
    await field(page, 'What you saw').fill('NEW')
    await button(page, 'Cancel').click()
    await expect(third.getByRole('button', { name: 'Try again' })).toBeVisible()
    await shown(true)
    await expect(part(page, 'Unsent draft')).toContainText('NEW')
    await expect(third.getByRole('button', { name: 'Try again' })).toHaveCount(0)
    await expect(third.getByRole('status').filter({ hasText: /./ })).toHaveCount(0)
    await expectCalls(page, old)
    // Words that are still on their way can get there. That is said until they have.
    await shown(false)
    await answers(page, 'saving')
    await page.mouse.move(5, 5)
    await ring.click()
    await button(page, 'Mark as met').click()
    await shown(true)
    await expect(third).toContainText('by agent-a')
    await expect(third.getByRole('status').filter({ hasText: 'Saving…' })).toBeVisible()
    // The server says no: nothing is offered, and the words are still there.
    await refuse(page)
    await expect(third.getByRole('status').filter({ hasText: /./ })).toHaveCount(0)
    await expect(part(page, 'Unsent draft')).toContainText('NEW')
  })

  test('what is written while the last change is on its way stays, and says what was sent before it', async ({ page }) => {
    await open(page, 'stuck', { save: 'saving' })
    const title = 'Bring issues over from the old tracker'
    await button(page, title).click()
    await page.keyboard.type(' one')
    await page.keyboard.press('Enter')
    await expect(page.locator('.issue-title-place').getByRole('status')).toContainText('Saving…')
    await button(page, `${title} one`).click()
    await page.keyboard.type(' two')
    await lands(page)
    // The first change is saved. The field is still open, with what was typed since.
    await expect(field(page, 'Title')).toBeFocused()
    await expect(field(page, 'Title')).toHaveValue(`${title} one two`)
    await answers(page, 'yes')
    await page.keyboard.press('Enter')
    await expectCalls(page, ['edit', { field: 'title', from: title, to: `${title} one` }], ['edit', { field: 'title', from: `${title} one`, to: `${title} one two` }])
    await expect(page.getByRole('heading', { name: `${title} one two` })).toBeVisible()
    await expect.poll(() => drafts(page), SOON).toEqual({})

    // A comment: only what was sent goes out of the field. Whoever writes on keeps that.
    await answers(page, 'saving')
    await field(page, 'Comment').fill('First')
    await page.keyboard.press('Meta+Enter')
    await page.keyboard.type(' and more')
    // While it is on its way it isn't sent a second time.
    await page.keyboard.press('Meta+Enter')
    await lands(page)
    await expect(field(page, 'Comment')).toHaveValue(' and more')
    // The caret is still where somebody writes.
    await page.keyboard.type(' yet')
    await expect(field(page, 'Comment')).toHaveValue(' and more yet')
    await expect.poll(async () => (await calls(page)).slice(2)).toEqual([['comment', 'First']])
    // "Saved" was about the first one.
    await expect(page.locator('.issue-say').getByRole('status')).toBeEmpty()
    // If the text doesn't begin with what was sent any more, all of it stays.
    await page.keyboard.press('Meta+Enter')
    await field(page, 'Comment').fill('Now and more')
    await lands(page)
    await expect.poll(() => drafts(page), SOON).toMatchObject({ comment: { text: 'Now and more' } })
    await expect(field(page, 'Comment')).toHaveValue('Now and more')
    await expect.poll(async () => (await calls(page)).slice(3)).toEqual([['comment', 'and more yet']])
    await field(page, 'Comment').fill('')

    // An answer: a choice sends only the choice, and words beside it are not lost. While it
    // is on its way, nothing more is sent. Kept on this Mac counts as on its way too.
    await answers(page, 'only_here')
    await field(page, 'Or write your own answer').fill('Ask by date')
    await button(page, /^Keep trying/).click()
    await field(page, 'Or write your own answer').press('Meta+Enter')
    await lands(page)
    await expect(part(page, 'Unsent draft')).toContainText('Ask by date')
    await expect.poll(async () => (await calls(page)).slice(4)).toEqual([['answer', 2, 'Keep trying']])
  })

  test('a second change that is sent before the first is saved begins where the first one ends', async ({ page }) => {
    await open(page, 'page', { save: 'saving' })
    const title = (from: string, to: string) => ['edit', { field: 'title', from, to }]
    await button(page, old).click()
    await page.keyboard.type(' one ')
    await page.keyboard.press('Enter')
    // Only looked at, by Esc and by Enter: nothing is sent once more.
    for (const key of ['Escape', 'Enter']) {
      await button(page, `${old} one`).click()
      await expect(field(page, 'Title')).toBeFocused()
      await page.keyboard.press(key)
      await expect(field(page, 'Title')).toHaveCount(0)
      await page.mouse.move(5, 5)
    }
    await expectCalls(page, title(old, `${old} one`))
    // The paths that it changes, and the words of a line.
    const before = ['crates/core/src/claims.rs', 'crates/core/src/store.rs']
    const value = button(page, /^Affected files: /)
    for (const add of ['one.ts', 'two.ts']) {
      await value.press('Enter')
      await expect(field(page, 'One path on each line')).toBeFocused()
      await page.keyboard.type(`\n${add}`)
      await button(page, 'Save').press('Enter')
      // The window has closed once it is gone and its button has the focus again.
      await expect(page.getByRole('dialog')).toHaveCount(0)
      await expect(value).toBeFocused()
    }
    await lastCall(page, ['edit', { field: 'touches', from: [...before, 'one.ts'], to: [...before, 'one.ts', 'two.ts'] }])
    const words = 'A claim is saved even if the app closes mid-way'
    for (const [i, now] of [words, `${words} one`].entries()) {
      await button(page, now).press('Enter')
      await expect(field(page, 'Requirement')).toBeFocused()
      await page.keyboard.type(i === 0 ? ' one' : ' two')
      await page.keyboard.press('Enter')
      await button(page, 'Yes, it still counts').click()
      await page.mouse.move(5, 5)
    }
    await lastCall(page, ['means', { do: 'reword', id: 2, from: `${words} one`, text: `${words} one two`, stillMet: true }])

    // Also if the page was away meanwhile.
    await shows(page, null)
    await shows(page, 'page')
    await button(page, `${old} one`).click()
    await page.keyboard.type('two')
    await page.keyboard.press('Enter')
    await lastCall(page, title(`${old} one`, `${old} one two`))
    // Back to how it was: that is a change too, because the others are on their way.
    await page.mouse.move(5, 5)
    await button(page, `${old} one two`).click()
    await field(page, 'Title').fill(old)
    await page.keyboard.press('Enter')
    await lastCall(page, title(`${old} one two`, old))
  })

  test('while Nonlinear doesn’t answer, nothing is sent by a key or by leaving a field, and the words stay', async ({ page }) => {
    await open(page, 'stuck')
    await field(page, 'Comment').fill('Halfway')
    await field(page, 'Or write your own answer').fill('Ask by date')
    await button(page, 'Bring issues over from the old tracker').click()
    await page.keyboard.type(' soon')
    await away(page)
    // The title's field is left, and ⌘ Enter is pressed in the two others.
    await field(page, 'Or write your own answer').focus()
    await page.keyboard.press('Meta+Enter')
    await field(page, 'Comment').focus()
    await page.keyboard.press('Meta+Enter')
    const data = await page.evaluateHandle(() => {
      const all = new DataTransfer()
      all.items.add(new File(['1,2'], 'numbers.csv'))
      return all
    })
    await page.locator('.issue-page').dispatchEvent('drop', { dataTransfer: data })
    await expect(page.getByText('The file wasn’t added')).toBeVisible()
    await expectCalls(page)
    await expect.poll(() => drafts(page), SOON).toMatchObject({ comment: { text: 'Halfway' }, 'answer 2': { text: 'Ask by date' }, title: { text: 'Bring issues over from the old tracker soon' } })
    // It answers again: what waits can be saved.
    await away(page, null)
    await page.locator('.issue-title-place').getByRole('button', { name: 'Save' }).click()
    await expectCalls(page, ['edit', { field: 'title', from: 'Bring issues over from the old tracker', to: 'Bring issues over from the old tracker soon' }])
  })

  test('Enter and Esc that an input method takes save nothing and close nothing', async ({ page }) => {
    await open(page)
    // As WebKit sends the Enter that takes a Japanese word: after the word is done, with the
    // key code of a key that was taken.
    const taken = (name: string, key: string, more = { keyCode: 229 }) =>
      field(page, name).evaluate((at, [key, more]) => at.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...more })), [key, more] as const)
    await button(page, 'Add requirement').click()
    await page.keyboard.type('はんぶん')
    await taken('New requirement', 'Enter')
    await expect(field(page, 'New requirement')).toHaveValue('はんぶん')
    await page.keyboard.press('Escape')
    await button(page, old).click()
    await page.keyboard.type(' にほん')
    await taken('Title', 'Enter')
    await taken('Title', 'Escape')
    await expect(field(page, 'Title')).toBeFocused()
    await expectCalls(page)
    // The same key from the keyboard is heard.
    await taken('Title', 'Enter', { keyCode: 13 })
    await expectCalls(page, ['edit', { field: 'title', from: old, to: `${old} にほん` }])
  })

  test('a no from the server keeps the words in every place, and they are there when the page comes back', async ({ page }) => {
    await open(page, 'stuck', { save: 'refused' })
    const no = 'agent-a changed the priority just before you.'
    // An answer in words of one's own.
    await field(page, 'Or write your own answer').fill('Ask by date')
    await page.keyboard.press('Meta+Enter')
    await expect(part(page, 'agent-c is asking')).toContainText(`Not sent. ${no}`)
    // The words of a line.
    await button(page, 'Running it twice adds nothing twice').click()
    await page.keyboard.type(', ever')
    await page.keyboard.press('Enter')
    await expect(line(page, 'Done means', 1).getByRole('status').filter({ hasText: `Not saved. ${no}` })).toBeVisible()
    // What was seen, for a tick.
    await button(page, 'Requirement 1 isn’t marked as met. Mark as met').click()
    await page.keyboard.type('All 412 are here')
    await button(page, 'Mark as met').click()
    await expect(line(page, 'Done means', 0).getByRole('status').filter({ hasText: `Not saved. ${no}` })).toBeVisible()
    // The description.
    await button(page, 'Change the description').click()
    await page.keyboard.type(' Soon.')
    await page.keyboard.press('Escape')
    await expect(page.locator('.issue-page > .issue-text').getByRole('status')).toContainText(`Not saved. ${no}`)

    await shows(page, null)
    await shows(page, 'stuck')
    await expect(field(page, 'Or write your own answer')).toHaveValue('Ask by date')
    await expect(line(page, 'Done means', 1)).toContainText('Running it twice adds nothing twice, ever')
    await expect(page.locator('.issue-page > .issue-text')).toContainText('Nothing over there is changed. Soon.')
    await button(page, 'Requirement 1 isn’t marked as met. Mark as met').click()
    await expect(field(page, 'What you saw')).toHaveValue('All 412 are here')
    await page.keyboard.press('Escape')

    // What is said about finished work: what was seen, and what is missing.
    await shows(page, 'check')
    await field(page, 'What you saw').fill('Looks right')
    await button(page, 'Accept').click()
    await expect(page.locator('.verdict')).toContainText(`Not sent. ${no}`)
    await expect(page.locator('.verdict')).toContainText('What you wrote is still here.')
    await button(page, 'Send back…').click()
    await page.keyboard.type('The card still shows it')
    await button(page, 'Send back').click()
    await expect(page.locator('.verdict')).toContainText('What you wrote is still here.')
    await shows(page, null)
    await shows(page, 'check')
    await expect(field(page, 'What you saw')).toHaveValue('Looks right')
    // The button says that there are words already.
    await expect(button(page, 'Resume feedback')).toHaveText('Resume draft')
    await button(page, 'Resume feedback').click()
    await expect(field(page, 'What is missing?')).toHaveValue('The card still shows it')
    // The no was about that check. When the work is finished anew, it doesn't stand at the next.
    await page.evaluate(() => {
      window.madeUp.change(({ comments }) => ({ comments: [...comments, { id: 50, author: 'agent-a', author_is_person: false, check_mark: null, kind: 'resolution', body: 'Once more.', outside: false, at: Date.now(), attachment: null }] }))
    })
    await expect(button(page, 'Send back…')).toBeVisible()
    await expect(page.locator('.verdict')).not.toContainText('Not sent.')

    // A comment that is changed.
    await shows(page, 'page')
    await button(page, 'More about your comment').click()
    await page.getByRole('menuitem', { name: 'Edit' }).click()
    await expect(field(page, 'Edit comment')).toBeFocused()
    await page.keyboard.type(' Thanks.')
    await page.keyboard.press('Escape')
    const mine = page.locator('.issue-said').filter({ hasText: 'before you finish' })
    await expect(mine.getByRole('status')).toContainText(`Not saved. ${no}`)
    // And a new one that isn't sent yet.
    await field(page, 'Comment').fill('Half a thought')
    await shows(page, null)
    await shows(page, 'page')
    await expect(mine).toContainText('before you finish. Thanks.')
    await expect(field(page, 'Comment')).toHaveValue('Half a thought')
    await expect.poll(async () => (await calls(page)).map(([what]) => what)).toEqual(['answer', 'means', 'means', 'edit', 'accept', 'send back', 'edit comment'])
  })
})

test.describe('Done means', () => {
  test('lines are added one after the other, moved, and taken away', async ({ page }) => {
    await open(page, 'free')
    await expect(part(page, 'Done means')).toContainText('No requirements yet.')
    await button(page, 'Add requirement').click()
    await page.keyboard.type('It ends after 30 minutes')
    await page.keyboard.press('Enter')
    await page.keyboard.type('Its notes stay')
    await page.keyboard.press('Enter')
    // Esc sends nothing and throws nothing away: the words stay in their field.
    await page.keyboard.type('Half a li')
    await page.keyboard.press('Escape')
    // The button that opened the field has the focus.
    await expect(button(page, 'Add requirement')).toBeFocused()
    await expect(part(page, 'Done means')).toContainText('0 of 2 marked as met')
    await expect(field(page, 'New requirement')).toHaveValue('Half a li')
    // Leaving the field with the pointer adds what is in it.
    await field(page, 'New requirement').fill('Left by the pointer')
    await part(page, 'Activity').getByRole('heading', { name: 'Activity' }).click()
    await expect(part(page, 'Done means')).toContainText('0 of 3 marked as met')
    await button(page, 'More about requirement 3').focus()
    await page.keyboard.press('Enter')
    await page.getByRole('menuitem', { name: 'Remove requirement' }).click()
    await expect(page.getByRole('menu')).toHaveCount(0)
    await button(page, 'More about requirement 2').focus()
    await page.keyboard.press('Enter')
    await page.getByRole('menuitem', { name: 'Move up' }).click()
    await expect(line(page, 'Done means', 0)).toContainText('Its notes stay')
    // That menu is still closing. With the next one open there would be two of each line.
    await expect(page.getByRole('menu')).toHaveCount(0)
    await button(page, 'More about requirement 2').focus()
    await page.keyboard.press('Enter')
    await page.getByRole('menuitem', { name: 'Remove requirement' }).click()
    await expect(part(page, 'Done means')).toContainText('0 of 1 marked as met')
    await expect.poll(async () => (await calls(page)).map(([, change]) => (change as { do: string }).do)).toEqual(['add', 'add', 'add', 'take_away', 'move', 'take_away'])
  })

  test('a new line that isn’t saved keeps its words, and the next one is written at once', async ({ page }) => {
    await open(page, 'page', { save: 'saving' })
    const means = part(page, 'Done means')
    await button(page, 'Add requirement').click()
    await page.keyboard.type('It holds for 300')
    await page.keyboard.press('Enter')
    // On its way: it stands in the list as it will be, and the field is free for the next one.
    await expect(means.locator('.issue-line').nth(3)).toContainText('It holds for 300')
    await expect(means.locator('.issue-line').nth(3).getByRole('status')).toContainText('Saving…')
    await expect(field(page, 'New requirement')).toBeFocused()
    await expect(field(page, 'New requirement')).toHaveValue('')
    await page.keyboard.type('And for 400')

    // While the server is away, neither Enter nor leaving the field sends anything. The page
    // knows it once it says so. Before that, Enter rightly sends.
    await away(page)
    await expect(button(page, 'End claim')).toBeDisabled()
    await page.keyboard.press('Enter')
    await part(page, 'Activity').getByRole('heading', { name: 'Activity' }).click()
    await expect.poll(() => calls(page), SOON).toHaveLength(1)
    await expect.poll(() => drafts(page), SOON).toMatchObject({ 'new line': { text: 'It holds for 300' }, 'new line 2': { text: 'And for 400' } })
    await away(page, null)

    // The page goes away and comes back: both are there, one on its way, one in its field.
    await shows(page, null)
    await shows(page, 'page')
    await expect(means.locator('.issue-line').nth(3)).toContainText('It holds for 300')
    const second = field(page, 'New requirement')
    await expect(second).toHaveValue('And for 400')
    await expect(means.getByRole('status').filter({ hasText: 'Unsaved changes are only in this window.' })).toBeVisible()

    // The server says no: the words are in their field, and can be sent again.
    await answers(page, 'refused')
    await second.focus()
    await page.keyboard.press('Enter')
    await expect(means.getByRole('status').filter({ hasText: 'Not saved. agent-a changed the priority' })).toBeVisible()
    await expect(field(page, 'New requirement').first()).toHaveValue('And for 400')
    await answers(page, 'yes')
    await means.getByRole('button', { name: 'Try again' }).click()
    await expect(means).toContainText('2 of 4 marked as met')
    await lands(page)
    await expect(means).toContainText('2 of 5 marked as met')
    await expect.poll(() => drafts(page), SOON).toEqual({})
    const add = (text: string, place: string) => ['means', { do: 'add', text, place }]
    await expectCalls(page, add('It holds for 300', 'new line'), add('And for 400', 'new line 2'), ['again', 'new line 2'])
  })

  test('a new line that was refused is mended in its field, and a kept one can always be changed and saved', async ({ page }) => {
    await open(page, 'page', { save: 'saving' })
    const means = part(page, 'Done means')
    const fields = field(page, 'New requirement')
    const elsewhere = part(page, 'Activity').getByRole('heading', { name: 'Activity' })
    const add = (text: string) => ['means', { do: 'add', text, place: 'new line' }]
    await button(page, 'Add requirement').click()
    await page.keyboard.type('BAD')
    await page.keyboard.press('Enter')
    await elsewhere.click()
    await expect(fields).toHaveCount(0)
    await refuse(page)
    // Who only looks at it sends nothing.
    await fields.click()
    await elsewhere.click()
    await expectCalls(page, add('BAD'))
    // The field stays while it is empty and has the focus, also after a pause.
    await page.mouse.move(5, 5)
    await fields.click()
    for (let i = 0; i < 3; i++) await page.keyboard.press('Backspace')
    await expect.poll(() => drafts(page), SOON).toEqual({})
    await expect(fields).toBeFocused()
    // The no was about those words.
    await expect(means.getByRole('status').filter({ hasText: 'Not saved' })).toHaveCount(0)
    await page.keyboard.type('better words')
    await expect(fields).toHaveValue('better words')
    await page.keyboard.press('Enter')
    await expectCalls(page, add('BAD'), add('better words'))
    await lands(page)
    await quiet(page)
    await expect(means).toContainText('of 4 marked as met')

    // The same place once more, left by Esc: its words stay in a field, and can be saved.
    await button(page, 'Add requirement').click()
    await page.keyboard.type('LATER WORDS')
    await page.keyboard.press('Escape')
    await expect(fields).toHaveValue('LATER WORDS')
    await expect(means.getByRole('button', { name: 'Save', exact: true })).toBeVisible()
    // An empty one goes when it is left.
    await fields.click()
    await page.keyboard.press(selectAll)
    await page.keyboard.press('Backspace')
    await expect(fields).toBeFocused()
    await elsewhere.click()
    await expect(fields).toHaveCount(0)
    // Left while the server is away.
    await page.mouse.move(5, 5)
    await button(page, 'Add requirement').click()
    await page.keyboard.type('While it is away')
    await away(page)
    await elsewhere.click()
    await expect(fields).toHaveValue('While it is away')
    await away(page, null)
    // Refused, thrown away, and brought back.
    await page.mouse.move(5, 5)
    await means.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(fields).toHaveCount(0)
    await refuse(page)
    await means.getByRole('button', { name: 'Discard my draft' }).click()
    await expect(fields).toHaveCount(0)
    await button(page, 'Undo').click()
    await expect(fields).toHaveValue('While it is away')
    await expect(means.getByRole('button', { name: 'Save', exact: true })).toBeVisible()
  })

  test('a line that was shown to work asks whether that still counts', async ({ page }) => {
    await open(page)
    const words = 'A claim is saved even if the app closes mid-way'
    await button(page, words).click()
    await page.keyboard.type(' twice')
    await page.keyboard.press('Enter')
    const ask = page.getByRole('dialog', { name: /Does what agent-a showed still count/ })
    await expect(ask).toContainText(`It was shown for “${words}”`)
    await page.keyboard.press('Enter')
    await expectCalls(page)
    await button(page, 'No, show it again').click()
    await expectCalls(page, ['means', { do: 'reword', id: 2, from: words, text: `${words} twice`, stillMet: false }])
    await expect(line(page, 'Done means', 1)).toContainText('Not marked as met yet')
    // A line that was shown can be asked for again.
    await button(page, 'More about requirement 1').click()
    await page.getByRole('menuitem', { name: 'Mark as unmet' }).click()
    await lastCall(page, ['means', { do: 'untick', id: 1 }])
    // That menu is still closing. With the next one open there would be two of each line.
    await expect(page.getByRole('menu')).toHaveCount(0)
    // The menu of a line begins the writing too.
    await button(page, 'More about requirement 3').focus()
    await page.keyboard.press('Enter')
    await page.getByRole('menuitem', { name: 'Edit requirement' }).click()
    // Typed at once, while the menu is still closing.
    await page.keyboard.type(', each time')
    const from = '200 claims at once give exactly one owner each'
    // On a slow Mac all of that is typed before the field is there. None of it is lost.
    await expect(field(page, 'Requirement')).toBeFocused()
    await expect(field(page, 'Requirement')).toHaveValue(`${from}, each time`)
    await page.keyboard.press('Enter')
    await lastCall(page, ['means', { do: 'reword', id: 3, from, text: `${from}, each time`, stillMet: null }])
    await expect.poll(() => calls(page), SOON).toHaveLength(3)
    // Whoever goes to another field instead writes there, and not in the line.
    await expect(page.getByRole('menu')).toHaveCount(0)
    await button(page, 'More about requirement 3').press('Enter')
    await page.getByRole('menuitem', { name: 'Edit requirement' }).press('Enter')
    await field(page, 'Comment').focus()
    await page.keyboard.type('hello')
    await expect(field(page, 'Comment')).toHaveValue('hello')
    await expect.poll(() => drafts(page), SOON).toEqual({ comment: { from: '', text: 'hello' } })
    // So does whoever presses the pointer somewhere before the field is there.
    await expect(page.getByRole('menu')).toHaveCount(0)
    await button(page, 'More about requirement 3').press('Enter')
    await page.getByRole('menuitem', { name: 'Edit requirement' }).evaluate((item: HTMLElement) => {
      item.click()
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'x', bubbles: true, cancelable: true }))
      document.body.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0 }))
    })
    await expect(field(page, 'Requirement')).toHaveValue(`${from}, each time`)
    await expect.poll(() => drafts(page), SOON).toEqual({ comment: { from: '', text: 'hello' } })
    // And if that leads to another field, this one never opens later by itself.
    await page.keyboard.press('Escape')
    await button(page, 'More about requirement 3').press('Enter')
    // Right after the menu has gone, and before its button has the focus again.
    await page.getByRole('menuitem', { name: 'Edit requirement' }).evaluate(async (item: HTMLElement) => {
      const isGone = new Promise<void>((done) => {
        new MutationObserver((_, seeing) => {
          if (item.isConnected) return
          seeing.disconnect()
          done()
        }).observe(document.body, { childList: true, subtree: true })
      })
      item.click()
      await isGone
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
      document.querySelector<HTMLElement>('.issue-say textarea')?.focus()
      document.body.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0 }))
    })
    await expect(page.getByRole('menu')).toHaveCount(0)
    await expect(field(page, 'Comment')).toBeFocused()
    await button(page, 'More about requirement 3').focus()
    await expect(button(page, 'More about requirement 3')).toBeFocused()
    await expect(field(page, 'Requirement')).toHaveCount(0)
  })

  test('closing that question throws nothing away, neither by Esc nor by Cancel', async ({ page }) => {
    await open(page)
    const second = line(page, 'Done means', 1)
    await button(page, 'A claim is saved even if the app closes mid-way').click()
    await page.keyboard.type(' twice')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(second).toContainText('twice')
    await expect(second.getByRole('status').filter({ hasText: 'Unsaved changes are only in this window.' })).toBeVisible()
    // The way back into the field, and the question once more.
    await second.getByRole('button', { name: 'Resume draft' }).click()
    await expect(field(page, 'Requirement')).toBeFocused()
    await page.keyboard.type(' over')
    await page.keyboard.press('Enter')
    await button(page, 'Cancel').click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(second).toContainText('twice over')
    await expect(second.getByRole('status').filter({ hasText: 'Unsaved changes are only in this window.' })).toBeVisible()
    // Who only looks at it once more isn't asked again.
    await second.getByRole('button', { name: 'Resume draft' }).press('Enter')
    await expect(field(page, 'Requirement')).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(button(page, 'A claim is saved even if the app closes mid-way twice over')).toBeFocused()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    // While the question is open, somebody says that the line has to be shown again. Then
    // there is nothing to ask about, and "Yes" would be refused.
    await second.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.evaluate(() => {
      window.madeUp.change(({ done_means: lines }) => ({ done_means: lines.map((line) => (line.id === 2 ? { ...line, met_at: null, by: null, attachment: null } : line)) }))
    })
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(second).toContainText('twice over')
    await expectCalls(page)
  })

  test('you tick a line yourself, with words or without proof', async ({ page }) => {
    await open(page)
    const ring = button(page, 'Requirement 3 isn’t marked as met. Mark as met')
    await ring.click()
    await expect(button(page, 'Mark as met')).toBeDisabled()
    // The small window hangs below the whole line, and the file goes into the field.
    const [under, small] = await Promise.all([line(page, 'Done means', 2).boundingBox(), page.getByRole('dialog').boundingBox()])
    expect(small?.y).toBeGreaterThanOrEqual((under?.y ?? 0) + (under?.height ?? 0) - 1)
    await page.getByRole('dialog').locator('.field-box input[type=file]').setInputFiles({ name: 'one-each.csv', mimeType: 'text/csv', buffer: Buffer.from('1,1') })
    await expect(page.getByRole('dialog')).toContainText('one-each.csv')
    await field(page, 'What you saw').fill('One each')
    await button(page, 'Mark as met').click()
    await expectCalls(page, ['means', { do: 'show', id: 3, line: 3, text: 'One each', file: 'one-each.csv' }])
    await expect(line(page, 'Done means', 2)).toContainText('Demonstrated by you, under 1 min ago: “One each”')
    // It has to be shown again: nothing of the last time is there any more, and no file either.
    await button(page, 'More about requirement 3').press('Enter')
    await page.getByRole('menuitem', { name: 'Mark as unmet' }).press('Enter')
    await expect(page.getByRole('menu')).toHaveCount(0)
    await ring.press('Enter')
    await expect(field(page, 'What you saw')).toBeFocused()
    await expect(page.getByRole('dialog')).not.toContainText('one-each.csv')
    await expect(button(page, 'Mark as met')).toBeDisabled()

    await open(page)
    await ring.click()
    // What was written there isn't lost if the small window closes, and says that it isn't saved.
    await page.keyboard.type('Half a sentence')
    await button(page, 'Cancel').click()
    await expect(line(page, 'Done means', 2).getByRole('status').filter({ hasText: 'Unsaved changes are only in this window.' })).toBeVisible()
    await line(page, 'Done means', 2).getByRole('button', { name: 'Resume draft' }).click()
    await expect(field(page, 'What you saw')).toHaveValue('Half a sentence')
    await button(page, 'Mark as met without proof').click()
    await expect(line(page, 'Done means', 2)).toContainText('Marked as met by you, under 1 min ago, without proof')
    // The words that were not sent along can still be read.
    await expect(part(page, 'Unsent draft')).toContainText('Half a sentence')
  })
})

test.describe('what it needs from you', () => {
  test('a question is answered right there, with a choice', async ({ page }) => {
    await open(page, 'stuck')
    // Its choices stand side by side, and in the small window below each other.
    const tops = async () => {
      const [one, other] = await Promise.all([/^Keep trying/, /^Hand it over/].map((name) => button(page, name).boundingBox()))
      return (other?.y ?? 0) - (one?.y ?? 0)
    }
    await page.setViewportSize({ width: 1440, height: 900 })
    await expect.poll(tops, SOON).toBe(0)
    await page.setViewportSize({ width: 960, height: 640 })
    await expect.poll(tops, SOON).toBeGreaterThan(40)
    // Somebody else has the issue by now. The one who asked hears the answer.
    await page.evaluate(() => {
      window.madeUp.change(({ claim }) => ({ claim: claim && { ...claim, crew: 'agent-b' } }))
    })
    await button(page, /^Keep trying/).click()
    // Only the first line of a choice is the answer.
    await expectCalls(page, ['answer', 2, 'Keep trying'])
    await expect(part(page, 'agent-c is asking')).toHaveCount(0)
    await expect(part(page, 'Why it needs a look')).toContainText('You answered. agent-c hears it at its next step.')
    // The agent hears it, and it is still stuck until the agent or you say otherwise.
    await page.evaluate(() => window.dispatchEvent(new Event('gallery-agent-hears')))
    await expect(part(page, 'Why it needs a look')).not.toContainText('You answered')
    await expect(button(page, 'Clear stuck flag')).toBeVisible()
  })

  test('or in words of your own, and then why it is stuck goes too', async ({ page }) => {
    await open(page, 'stuck')
    await field(page, 'Or write your own answer').fill('Ask by date')
    await page.keyboard.press('Meta+Enter')
    // The question went because it was answered here, so the next key counts at once.
    await button(page, 'Clear stuck flag').press('Enter')
    await expectCalls(page, ['answer', 2, 'Ask by date'], ['not stuck'])
    await expect(part(page, 'Why it needs a look')).toContainText('Overdue by 2 days')
    await button(page, 'Remove flag').click()
    await lastCall(page, ['edit', { field: 'flagged', from: true, to: false }])

    // Whoever writes on after sending keeps only what came after it.
    await open(page, 'stuck', { save: 'saving' })
    await field(page, 'Or write your own answer').fill('Ask by date')
    await page.keyboard.press('Meta+Enter')
    await page.keyboard.type(', or by name')
    await lands(page)
    await expect(part(page, 'agent-c is asking')).toHaveCount(0)
    await expect(part(page, 'Unsent draft')).toContainText(', or by name')
    await expect(part(page, 'Unsent draft')).not.toContainText('Ask by date')
  })

  test('a question that is answered elsewhere takes no words along', async ({ page }) => {
    await page.clock.install()
    await open(page, 'stuck')
    await field(page, 'Or write your own answer').fill('Ask by da')
    await noteKeys(page)
    const passedOn = () => page.evaluate(() => window.dispatchEvent(new Event('gallery-answer-passed-on')))
    await typeBehind(page, passedOn, () => expect(part(page, 'agent-c is asking')).toHaveCount(0, { timeout: 100 }), 'te')
    await expect(page.getByRole('main')).toBeFocused()
    expect(await reached(page)).toEqual([])
    const lost = part(page, 'Unsent draft')
    await expect(lost).toContainText('an answer to a question that is answered now')
    await expect(lost).toContainText('Ask by da')
    await lost.getByRole('button', { name: 'Discard my draft' }).click()
    await expect(lost).toHaveCount(0)
    await expectCalls(page)
  })

  test('finished work is accepted, also without words', async ({ page }) => {
    await open(page, 'check')
    await expect(part(page, 'agent-a did this')).toContainText('Needs your review')
    // Accept counts every line as shown, so the page says it where some were not.
    await expect(page.locator('.verdict')).toContainText('Accepting moves the issue to Done. Feedback is optional.')
    await expect(page.locator('.verdict')).not.toContainText('Accepting marks')
    await page.evaluate(() => {
      window.madeUp.change(({ done_means: lines }) => ({ done_means: lines.map((line) => (line.id === 3 ? { ...line, met_at: null, by: null, attachment: null } : line)) }))
    })
    await expect(page.locator('.verdict')).toContainText('2 of 3 requirements are marked as met. Accepting marks the remaining one as met too.')
    await button(page, 'Accept').click()
    await expectCalls(page, ['accept', 'Accepted.'])
    await expect(button(page, 'Accept')).toHaveCount(0)
    // While an agent checks it, it isn't the owner's turn.
    await page.evaluate(() => {
      window.madeUp.change(() => ({ status: 'Needs a check', status_kind: 'needs_check', claim: { crew: 'agent-b', kind: 'check', since: Date.now(), last_heard: Date.now(), running_quiet: false } }))
    })
    await expect(part(page, 'agent-b is checking this')).toBeVisible()
    await expect(button(page, 'Accept')).toHaveCount(0)
  })

  test('sending it back needs words', async ({ page }) => {
    await open(page, 'check')
    await button(page, 'Send back…').click()
    await expect(field(page, 'What is missing?')).toBeFocused()
    await expect(button(page, 'Send back')).toBeDisabled()
    await page.keyboard.type('The card still shows it')
    await button(page, 'Send back').click()
    await expectCalls(page, ['send back', 'The card still shows it'])
    await expect(button(page, 'Send back')).toHaveCount(0)
    // It is finished anew: the reason of the last time isn't there again.
    await page.evaluate(() => {
      window.madeUp.change(({ comments }) => ({
        status: 'Needs a check',
        status_kind: 'needs_check',
        comments: [...comments, { id: 50, author: 'agent-a', author_is_person: false, check_mark: null, kind: 'resolution', body: 'The card is right now.', outside: false, at: Date.now(), attachment: null }],
      }))
    })
    await expect(button(page, 'Send back…')).toBeVisible()
    await expect(field(page, 'What you saw')).toHaveValue('')
    await expect.poll(() => drafts(page), SOON).toEqual({})
  })
})

test.describe('at the right', () => {
  test('each value is chosen from what there is', async ({ page }) => {
    await open(page)
    await button(page, 'Urgent Priority').click()
    await page.getByRole('option', { name: 'High' }).click()
    await button(page, 'In progress Status').click()
    await page.getByRole('option', { name: 'In review' }).click()
    await button(page, 'Bug Type').click()
    await page.getByRole('option', { name: 'None' }).click()
    await button(page, 'Database Labels').click()
    // The choices hang at the left of the value, and cover none of the lines below it.
    const [value, choices] = await Promise.all([button(page, 'Database Labels').boundingBox(), page.getByRole('listbox').boundingBox()])
    expect((choices?.x ?? 0) + (choices?.width ?? 0)).toBeLessThanOrEqual((value?.x ?? 0) + 1)
    await page.keyboard.type('nothing like it')
    await expect(page.getByText('No matches.')).toBeVisible()
    await page.keyboard.press(selectAll)
    await page.keyboard.type('small')
    await page.getByRole('option', { name: 'Small' }).click()
    // Of this group an issue has only one. The other one comes off in the same step.
    await page.keyboard.press(selectAll)
    await page.keyboard.type('big')
    // It comes up where the last one was, so the pointer moves first, as a hand does.
    await page.mouse.move(5, 5)
    await page.getByRole('option', { name: 'Big' }).click()
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')
    await expectCalls(
      page,
      ['edit', { field: 'priority', from: 1, to: 2 }],
      ['edit', { field: 'status', from: 3, to: 4 }],
      ['edit', { field: 'type', from: 'Bug', to: null }],
      // What was shown goes along, so that the server can ask if another one came meanwhile.
      ['edit', { field: 'labels', from: { add: [1], remove: [] }, to: { add: [3], remove: [] } }],
      ['edit', { field: 'labels', from: { add: [1, 3], remove: [] }, to: { add: [4], remove: [3] } }],
    )
    await expect(button(page, 'Database and 1 more Labels')).toBeVisible()

    // An agent changes a value while its choices are open. The change says what was there
    // when they opened, so that the server can ask.
    await button(page, 'High Priority').click()
    await page.evaluate(() => {
      window.madeUp.change(() => ({ priority: 4 }))
    })
    await page.getByRole('option', { name: 'Medium' }).click()
    await lastCall(page, ['edit', { field: 'priority', from: 2, to: 3 }])
    // Or it moves the issue meanwhile, and the owner wants the status that they saw.
    await button(page, 'In review Status').click()
    await page.evaluate(() => {
      window.madeUp.change(() => ({ status: 'In progress', status_kind: 'progress' }))
    })
    await page.getByRole('option', { name: 'In review' }).click()
    await lastCall(page, ['edit', { field: 'status', from: 4, to: 4 }])
    await expect(button(page, 'In review Status')).toBeVisible()
    await button(page, 'Medium Priority').click()
    await page.evaluate(() => {
      window.madeUp.change(() => ({ priority: 4 }))
    })
    await page.getByRole('option', { name: 'Medium' }).click()
    await lastCall(page, ['edit', { field: 'priority', from: 3, to: 3 }])
    // The status that they saw can end the claim of an agent who has the issue by now. That is
    // asked, as always.
    await page.evaluate(() => {
      window.madeUp.change(() => ({ status: 'To do', status_kind: 'todo', claim: null }))
    })
    await button(page, 'To do Status').click()
    await page.evaluate(() => {
      window.madeUp.change(() => ({ status: 'In progress', status_kind: 'progress', claim: { crew: 'agent-b', kind: 'work', since: Date.now(), last_heard: Date.now(), running_quiet: false } }))
    })
    const count = (await calls(page)).length
    await page.getByRole('option', { name: 'To do' }).click()
    await expect(page.getByRole('dialog', { name: /agent-b has this/ })).toBeVisible()
    expect(await calls(page)).toHaveLength(count)
    await button(page, 'Leave it').click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await page.mouse.move(5, 5)
    // Two choices never have the same name.
    await button(page, /Checked by$/).click()
    await expect(page.getByRole('option', { name: /^Team default \(Another agent\)/ })).toBeVisible()
    await expect(page.getByRole('option', { name: /^Another agent/ })).toHaveCount(1)
    await page.keyboard.press('Escape')
    await expect(page.locator('.pop')).toHaveCount(0)

    // After clicking a value, S/P/L/A open their own picker instead of searching the focused one,
    // while other letters stay with that picker.
    await button(page, 'Medium Priority').click()
    await page.getByRole('option', { name: 'High' }).click()
    await expect(page.locator('.pop')).toHaveCount(0)
    await expect(button(page, 'High Priority')).toBeFocused()
    await lastCall(page, ['edit', { field: 'priority', from: 3, to: 2 }])
    await page.keyboard.press('l')
    const findLabel = page.getByRole('searchbox', { name: 'Find a label' })
    await expect(findLabel).toBeFocused()
    await expect(findLabel).toHaveValue('')
    await expect(page.getByRole('option', { name: 'Low' })).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(page.locator('.pop')).toHaveCount(0)
    await expect(button(page, 'High Priority')).toBeFocused()
    await page.keyboard.press('u')
    await expect(page.getByRole('option', { name: 'Urgent' })).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(page.locator('.pop')).toHaveCount(0)
    await expect(button(page, 'High Priority')).toBeFocused()
  })

  test('the files that it changes are saved with what was seen, and Cancel keeps what was typed', async ({ page }) => {
    await open(page)
    const [first, second] = ['crates/core/src/claims.rs', 'crates/core/src/store.rs']
    const value = button(page, /^Affected files: /)
    await value.click()
    await field(page, 'One path on each line').fill(`${first}\n${second}\nweb/new.ts`)
    await button(page, 'Cancel').click()
    // Nothing is thrown away by Cancel. The words are a draft, and the way back says so.
    const fact = page.locator('[data-fact=touches]')
    await expect(fact.getByRole('status')).toContainText('Unsaved changes are only in this window.')
    await expectCalls(page)
    // An agent adds a path meanwhile. The change still says what the owner saw.
    await page.evaluate(() => {
      window.madeUp.change(({ touches }) => ({ touches: [...touches, 'agent/added.rs'] }))
    })
    await fact.getByRole('button', { name: 'Resume draft' }).click()
    await expect(field(page, 'One path on each line')).toHaveValue(`${first}\n${second}\nweb/new.ts`)
    await button(page, 'Save').click()
    await expectCalls(page, ['edit', { field: 'touches', from: [first, second], to: [first, second, 'web/new.ts'] }])
    // The server says no: the paths stay, and are there again when the page comes back.
    await answers(page, 'refused')
    await page.mouse.move(5, 5)
    await value.click()
    await page.keyboard.type('\nweb/more.ts')
    await button(page, 'Save').click()
    await expect(fact.getByRole('status')).toContainText('Not saved. agent-a changed the priority')
    await shows(page, null)
    await shows(page, 'page')
    await value.click()
    await expect(field(page, 'One path on each line')).toHaveValue(`${first}\n${second}\nweb/new.ts\nweb/more.ts`)
  })

  test('a day is picked, or taken away', async ({ page }) => {
    await open(page)
    await button(page, /^Due date: /).click()
    await page.keyboard.type('no date')
    await page.keyboard.press('Enter')
    await expect(button(page, 'Due date: No date')).toBeVisible()
    await expect.poll(() => calls(page), SOON).toMatchObject([['edit', { field: 'due_on', to: null }]])
  })

  test('a claim is ended after a question', async ({ page }) => {
    await open(page)
    await button(page, 'End claim').click()
    await expect(page.getByRole('dialog', { name: /End agent-a’s claim/ })).toContainText('what agent-a found out stays with it')
    await page.keyboard.press('Enter')
    await expectCalls(page)
    await confirmEnd(page).click()
    await expectCalls(page, ['end claim', 'agent-a'])
    await expect(part(page, 'Unclaimed')).toBeVisible()
  })

  test('nothing moves in the box of whoever has it while a claim ends, also in the smallest window', async ({ page }) => {
    await page.setViewportSize({ width: 960, height: 640 })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await open(page, 'page', { save: 'saving' })
    const box = part(page, 'Claimed by agent-a')
    /** Where the two buttons and the words below them are, from the top. */
    const tops = () => box.locator('.issue-holder-acts .button, .issue-holder-acts ~ p, .issue-goes ~ p').evaluateAll((all) => all.map((one) => Math.round(one.getBoundingClientRect().top)))
    const before = await tops()
    expect(before.length).toBeGreaterThan(2)
    expect(before[1]).toBe(before[0])
    // The end of a claim. Both buttons rest, and the note below them says how far it is.
    await button(page, 'End claim').click()
    await confirmEnd(page).click()
    await expect(box.getByRole('status')).toContainText('Saving…')
    await expect(box.locator('.button[data-pending]')).toHaveCount(2)
    expect(await tops()).toEqual(before)
    // It is given to somebody else.
    await refuse(page)
    await box.getByRole('button', { name: 'Leave it as it was' }).press('Enter')
    await button(page, 'Reassign…').press('Enter')
    await page.getByRole('menuitem', { name: /agent-b/ }).press('Enter')
    await button(page, 'Reassign to agent-b').press('Enter')
    await expect(box.getByRole('status')).toContainText('Saving…')
    await expect(box.locator('.button[data-pending]')).toHaveCount(2)
    expect(await tops()).toEqual(before)
  })

  test('a status that ends the claim asks first, and one that doesn’t is set at once', async ({ page }) => {
    await open(page)
    await button(page, 'In progress Status').click()
    await page.getByRole('option', { name: 'To do' }).click()
    const ask = page.getByRole('dialog', { name: /agent-a has this/ })
    await expect(ask).toContainText('In To do nobody works on it, so the claim of agent-a ends.')
    await page.keyboard.press('Enter')
    await expectCalls(page)
    await button(page, 'Leave it').click()
    await expect(ask).toHaveCount(0)
    await expectCalls(page)
    await button(page, 'In progress Status').click()
    await page.getByRole('option', { name: 'Done' }).click()
    await button(page, 'Move it, end the claim').click()
    // It says whose claim the question was about, so that nobody else's ends.
    const from = { status: 3, had: { crew: 'agent-a', since: expect.any(Number) as unknown } }
    await expectCalls(page, ['edit', { field: 'status', from, to: 6 }])
  })

  test('the question about a claim is about one agent, and never comes by itself', async ({ page }) => {
    await open(page)
    const has = (crew: string | null) =>
      page.evaluate((name) => {
        window.madeUp.change(({ claim }) => ({ claim: name === null || claim === null ? null : { ...claim, crew: name } }))
      }, crew)
    // Somebody else has it by now: the question goes, and a press can't end the other one's claim.
    await button(page, 'End claim').click()
    await expect(page.getByRole('dialog', { name: /End agent-a’s claim/ })).toBeVisible()
    await noteKeys(page)
    await has('agent-b')
    // At once: the keys only rest for a moment.
    await page.keyboard.press('Enter')
    expect(await reached(page)).toEqual([])
    await expect(page.getByRole('dialog')).toHaveCount(0)
    // To give it to the one who has it makes no sense.
    await has('agent-a')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await page.mouse.move(5, 5)
    await button(page, 'Reassign…').click()
    await page.getByRole('menuitem', { name: /agent-b/ }).click()
    await expect(page.getByRole('dialog', { name: /End agent-a’s claim and reassign it to agent-b/ })).toBeVisible()
    await has('agent-b')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    // The claim ends while the question is open, and somebody claims it later.
    await page.mouse.move(5, 5)
    await button(page, 'End claim').click()
    await expect(page.getByRole('dialog', { name: /End agent-b’s claim/ })).toBeVisible()
    await page.evaluate(() => {
      window.madeUp.change(() => ({ claim: null }))
    })
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await page.evaluate(() => {
      window.madeUp.change(() => ({ claim: { crew: 'agent-c', kind: 'work', since: Date.now(), last_heard: Date.now(), running_quiet: false } }))
    })
    await expect(part(page, 'Claimed by agent-c')).toBeVisible()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expectCalls(page)
  })

  test('the question says what is true for its status, and nothing is given where only a check is needed', async ({ page }) => {
    await open(page)
    // Work in In review stays there.
    await page.evaluate(() => {
      window.madeUp.change(() => ({ status: 'In review', status_kind: 'review' }))
    })
    await button(page, 'End claim').click()
    await expect(page.getByRole('dialog')).toContainText('The issue stays in In review, and what agent-a found out stays with it.')
    await page.keyboard.press('Escape')
    // A check that ends leaves the issue where it is, and nobody can be given it there.
    await page.evaluate(() => {
      window.madeUp.change(({ claim }) => ({ status: 'Needs a check', status_kind: 'needs_check', claim: claim && { ...claim, kind: 'check' } }))
    })
    await expect(button(page, 'Reassign…')).toHaveCount(0)
    await expect(part(page, 'agent-a is checking this')).toContainText('Work is finished. Only a check remains, so you can’t assign a work claim.')
    await page.mouse.move(5, 5)
    await button(page, 'End claim').click()
    await expect(page.getByRole('dialog')).toContainText('The issue stays in Needs a check. agent-a is told at its next step.')
    await page.keyboard.press('Escape')
    await page.evaluate(() => {
      window.madeUp.change(() => ({ claim: null }))
    })
    await expect(part(page, 'Unclaimed')).toContainText('Work is finished. Only a check remains, so you can’t assign a work claim.')
    await expect(button(page, 'Assign…')).toHaveCount(0)
  })

  test('it is given to somebody on shift, and whoever has it isn’t passed over', async ({ page }) => {
    await open(page, 'free')
    await button(page, 'Assign…').click()
    await expect(page.getByRole('menuitem', { name: /agent-d/ })).toBeDisabled()
    await page.getByRole('menuitem', { name: /agent-b/ }).click()
    await expectCalls(page, ['give', 'agent-b', null])

    // Without a crew there is nobody to give it to, and no empty menu.
    await open(page, 'free', { crew: '0' })
    await expect(button(page, 'Assign…')).toHaveCount(0)
    await expect(part(page, 'Unclaimed')).toContainText('No agents can take this claim yet.')

    await open(page)
    await button(page, 'Reassign…').click()
    await page.getByRole('menuitem', { name: /agent-b/ }).click()
    await expect(page.getByRole('dialog', { name: /End agent-a’s claim and reassign it to agent-b/ })).toBeVisible()
    await expectCalls(page)
    await button(page, 'Reassign to agent-b').click()
    await expectCalls(page, ['give', 'agent-b', 'agent-a'])
  })
})

test.describe('other issues', () => {
  test('it is tied to another one: first how, then which', async ({ page }) => {
    await open(page)
    await button(page, 'Add another').focus()
    await page.keyboard.press('Enter')
    // It belongs to one issue only, so that is said before another one is chosen.
    await page.getByRole('menuitem', { name: /^Sub-issue of/ }).click()
    await expect(page.getByText('The current parent is TST-2. Choose another issue to replace it.')).toBeVisible()
    // The way back to how they belong together.
    await button(page, 'Back to link types').click()
    await page.getByRole('menuitem', { name: /^Related to/ }).click()
    await expect(page.getByRole('searchbox')).toBeFocused()
    await page.keyboard.type('c')
    // What is tied in this way already can't be tied so again. Tied in another way, it can.
    await expect(page.getByRole('menuitem', { name: /TST-30/ })).toBeDisabled()
    await expect(page.getByRole('menuitem', { name: /TST-30/ })).toContainText('Already linked')
    await expect(page.getByRole('menuitem', { name: /TST-7/ })).toContainText('Sub-issue of this issue')
    await expect(page.getByRole('menuitem', { name: /TST-7/ })).toBeEnabled()
    await button(page, 'Back to link types').click()
    await page.getByRole('menuitem', { name: /^Blocked by/ }).click()
    await page.keyboard.type('claim')
    await page.getByRole('menuitem', { name: /TST-17/ }).click()
    await expectCalls(page, ['tie', 'blocked_by', 'TST-17'])
    await expect(part(page, 'Linked issues')).toContainText('Blocked by')
  })

  test('a tie is taken away in its menu, and so is what it belongs to', async ({ page }) => {
    await open(page)
    for (const id of ['TST-2', 'TST-35', 'TST-5']) {
      // When a tie goes, so does the menu that hangs on it. The keys rest for a moment then.
      await button(page, `Link to ${id}`).click()
      await page.getByRole('menuitem', { name: 'Remove link' }).click()
      await expect(page.getByRole('menu')).toHaveCount(0)
    }
    await expectCalls(page, ['untie', 'parent', 'TST-2'], ['untie', 'blocks', 'TST-35'], ['untie', 'child', 'TST-5'])
    await expect(page.getByText('Sub-issue of')).toHaveCount(0)
    await button(page, 'Add a sub-issue').click()
    await lastCall(page, ['add a sub-issue'])
  })
})

test.describe('comments', () => {
  test('one is written and sent, only your own is changed, and each one can go into the trash', async ({ page }) => {
    await open(page)
    const say = field(page, 'Comment')
    await expect(button(page, 'Send')).toBeDisabled()
    await say.fill('Looks good')
    await button(page, 'Send').click()
    await expectCalls(page, ['comment', 'Looks good'])
    await expect(say).toHaveValue('')
    await expect(say).toBeFocused()
    await expect(part(page, 'Activity')).toContainText('Looks good')
    await button(page, 'More about agent-a’s comment').click()
    await expect(page.getByRole('menuitem')).toHaveText(['Move to Trash'])
    await page.keyboard.press('Escape')
    // A press on somebody else's words opens no field.
    await page.getByText('The app can close halfway now').click()
    await expect(page.getByRole('textbox', { name: /^Comment by/ })).toHaveCount(0)
    await button(page, 'More about your comment').first().click()
    await page.getByRole('menuitem', { name: 'Edit' }).click()
    // Typed at once, while the menu is still closing.
    await page.keyboard.type(' Thanks.')
    const before = 'Good. Show me the 200 at once before you finish.'
    await expect(field(page, 'Edit comment')).toBeFocused()
    await expect(field(page, 'Edit comment')).toHaveValue(`${before} Thanks.`)
    await page.keyboard.press('Escape')
    await expect.poll(async () => (await calls(page)).at(-1)).toEqual(['edit comment', 2, before, `${before} Thanks.`])
    await expect(button(page, 'More about your comment').first()).toBeFocused()
    // The field opened, and then somebody goes to another one. The letters are for that one.
    await expect(page.getByRole('menu')).toHaveCount(0)
    await page.mouse.move(5, 5)
    await page.keyboard.press('Enter')
    await page.getByRole('menuitem', { name: 'Edit' }).click()
    await expect(field(page, 'Edit comment')).toBeFocused()
    await say.click()
    await page.keyboard.type('hello')
    await expect(say).toHaveValue('hello')
    await expect.poll(() => drafts(page), SOON).toEqual({ comment: { from: '', text: 'hello' } })
    await button(page, 'More about your comment').first().press('Enter')
    await page.getByRole('menuitem', { name: 'Move to Trash' }).click()
    await lastCall(page, ['trash comment', 2])
  })
})

/** Notes every key that gets as far as the page. Keys that rest don't. */
const noteKeys = (page: Page) =>
  page.evaluate(() => {
    const reached: string[] = []
    Object.assign(window, { reached })
    document.addEventListener('keydown', ({ key }) => reached.push(key))
  })
const reached = (page: Page) => page.evaluate(() => (window as unknown as { reached: string[] }).reached.splice(0))

test('another issue takes nothing along: not an open field, not what is typed, not a question', async ({ page }) => {
  await page.clock.install()
  await open(page)
  await button(page, old).click()
  await page.keyboard.type(' twice')
  await noteKeys(page)
  // Whoever types on changes nothing of the other issue: the field is closed, and the keys rest.
  const other = page.getByRole('heading', { name: 'Claims expire when an agent goes quiet' })
  await typeBehind(page, () => shows(page, 'free'), () => expect(other).toBeVisible({ timeout: 100 }), 'cd\n')
  await expect(field(page, 'Title')).toHaveCount(0)
  expect(await reached(page)).toEqual([])
  await expectCalls(page)
  // What was written is still a draft of the first one.
  await shows(page, 'page')
  await expect(button(page, `${old} twice`)).toBeVisible()
  await expect(page.locator('.issue-title-place').getByRole('status')).toContainText('Unsaved changes are only in this window.')

  // A question about the claim of one issue never stands at another one.
  await page.mouse.move(5, 5)
  await button(page, 'End claim').click()
  await expect(page.getByRole('dialog', { name: /End agent-a’s claim/ })).toBeVisible()
  await shows(page, 'stuck')
  await expect(page.getByRole('heading', { name: 'Bring issues over from the old tracker' })).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expectCalls(page)
})

test('after something is done by the keys, the focus stays near it', async ({ page }) => {
  await open(page, 'stuck')
  /** Chooses a line of the open menu by the keys, and waits until that menu has closed: the
      next one has lines of the same name. */
  const pick = async (name: string) => {
    await page.getByRole('menuitem', { name }).press('Enter')
    await expect(page.getByRole('menu')).toHaveCount(0)
  }
  // Your flag comes off: its button is gone, and the menu that puts it on again has the focus.
  await button(page, 'Remove flag').press('Enter')
  await expect(button(page, 'More about TST-21')).toBeFocused()
  // A line is ticked: the focus is on that line, also if the server takes a moment.
  await answers(page, 'saving')
  await button(page, 'Requirement 1 isn’t marked as met. Mark as met').press('Enter')
  await button(page, 'Mark as met without proof').press('Enter')
  await expect(button(page, 'Requirement 1 isn’t marked as met. Mark as met')).toBeFocused()
  await lands(page)
  await expect(line(page, 'Done means', 0)).toBeFocused()
  await expect(line(page, 'Done means', 0)).toContainText('Marked as met by you')
  await answers(page, 'yes')
  // A line is taken away: the next one has it. That was asked for here, so the keys go on at once.
  await button(page, 'More about requirement 2').press('Enter')
  await pick('Remove requirement')
  await expect(line(page, 'Done means', 1)).toBeFocused()
  await expect(line(page, 'Done means', 1)).toContainText('What couldn’t come over is listed')
  // First comes the grip that moves the line, then the box to tick.
  await page.keyboard.press('Tab')
  await expect(button(page, 'Reorder requirement 2')).toBeFocused()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog', { name: 'What shows that you met this requirement?' })).toBeVisible()
  await page.keyboard.press('Escape')
  // A tie is taken away: the next tie.
  await button(page, 'Link to TST-19').press('Enter')
  await pick('Remove link')
  await expect(part(page, 'Linked issues').getByRole('listitem').filter({ hasText: 'TST-34' })).toBeFocused()
  // A comment goes into the trash: the entry after it, or before it.
  await button(page, 'More about agent-c’s comment').press('Enter')
  await pick('Move to Trash')
  await expect(page.locator('.issue-happened [data-key]:focus')).toHaveCount(1)
  // The claim is ended: the box that said who has it, also if the server takes a moment.
  await answers(page, 'saving')
  await button(page, 'End claim').press('Enter')
  await page.getByRole('dialog', { name: /End agent-c’s claim/ }).getByRole('button', { name: 'End claim', exact: true }).press('Enter')
  await expect(button(page, 'End claim')).toBeFocused()
  await lands(page)
  await expect(part(page, 'Unclaimed')).toBeFocused()
  await answers(page, 'yes')
  await button(page, 'Assign…').press('Enter')
  await page.getByRole('menuitem', { name: /agent-b/ }).press('Enter')
  await expect(part(page, 'Claimed by agent-b')).toBeFocused()
})

test('what is on its way takes no second one', async ({ page }) => {
  await open(page, 'page', { save: 'saving' })
  const count = async () => (await calls(page)).length
  // A tick, with the small window open once more by its note.
  const ring = button(page, 'Requirement 3 isn’t marked as met. Mark as met')
  await ring.click()
  await page.keyboard.type('One each')
  await button(page, 'Mark as met').click()
  await expect(line(page, 'Done means', 2).getByRole('status').filter({ hasText: 'Saving…' })).toBeVisible()
  await expect(ring).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  // Taking back a tick.
  const again = page.getByRole('menuitem', { name: 'Mark as unmet' })
  await button(page, 'More about requirement 1').press('Enter')
  await again.press('Enter')
  await expect(line(page, 'Done means', 0).getByRole('status').filter({ hasText: 'Saving…' })).toBeVisible()
  await expect(page.getByRole('menu')).toHaveCount(0)
  await button(page, 'More about requirement 1').press('Enter')
  await expect(again).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('menu')).toHaveCount(0)
  // The end of a claim. Kept on this Mac counts as on its way, also after the page was away.
  await answers(page, 'only_here')
  await button(page, 'End claim').click()
  await confirmEnd(page).click()
  await expect.poll(count, SOON).toBe(3)
  await shows(page, null)
  await shows(page, 'page')
  await page.mouse.move(5, 5)
  for (const name of [/End claim/, /Reassign…/]) {
    await part(page, 'Claimed by agent-a').getByRole('button', { name }).press('Enter')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.getByRole('menu')).toHaveCount(0)
  }
  await ring.press('Enter')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(await count()).toBe(3)
})

test('after a no, what an agent does later counts as the agent’s doing, and the keys rest', async ({ page }) => {
  await page.clock.install()
  await open(page, 'page', { save: 'saving' })
  await noteKeys(page)
  /** Keys that come right after somebody else took something away. */
  const rest = async (change: () => Promise<unknown>) => {
    await reached(page)
    await change()
    await page.keyboard.type('cd')
    expect(await reached(page)).toEqual([])
    // The pause after which the keys are heard again.
    await page.clock.runFor(500)
    await page.keyboard.press('Shift')
    expect(await reached(page)).toEqual(['Shift'])
  }
  // The end of a claim.
  await button(page, 'End claim').press('Enter')
  await confirmEnd(page).press('Enter')
  await refuse(page)
  await expect(button(page, 'End claim')).toBeFocused()
  await rest(() =>
    page.evaluate(() => {
      window.madeUp.change(({ claim }) => ({ claim: claim && { ...claim, crew: 'agent-b' } }))
    }),
  )
  // A tick.
  await button(page, 'Requirement 3 isn’t marked as met. Mark as met').press('Enter')
  await button(page, 'Mark as met without proof').press('Enter')
  await refuse(page)
  await expect(button(page, 'Requirement 3 isn’t marked as met. Mark as met')).toBeFocused()
  await rest(() =>
    page.evaluate(() => {
      window.madeUp.change(({ done_means: lines }) => ({ done_means: lines.map((one) => (one.id === 3 ? { ...one, met_at: Date.now(), by: 'agent-a' } : one)) }))
    }),
  )
  // A line, and a comment.
  await button(page, 'More about requirement 2').press('Enter')
  await page.getByRole('menuitem', { name: 'Remove requirement' }).press('Enter')
  await refuse(page)
  await expect(button(page, 'More about requirement 2')).toBeFocused()
  await rest(() =>
    page.evaluate(() => {
      window.madeUp.change(({ done_means: lines }) => ({ done_means: lines.filter(({ id }) => id !== 2) }))
    }),
  )
  await button(page, 'More about your comment').press('Enter')
  await page.getByRole('menuitem', { name: 'Move to Trash' }).press('Enter')
  await refuse(page)
  await expect(button(page, 'More about your comment')).toBeFocused()
  await rest(() =>
    page.evaluate(() => {
      window.madeUp.change(({ comments }) => ({ comments: comments.filter(({ id }) => id !== 2) }))
    }),
  )
  // A tie, a sub-issue, and what it belongs to.
  for (const id of ['TST-35', 'TST-5', 'TST-2']) {
    await button(page, `Link to ${id}`).press('Enter')
    await page.getByRole('menuitem', { name: 'Remove link' }).press('Enter')
    await refuse(page)
    await expect(button(page, `Link to ${id}`)).toBeFocused()
    await rest(() =>
      page.evaluate((gone) => {
        window.madeUp.change(({ links }) => ({ links: links.filter(({ issue }) => issue !== gone) }))
      }, id),
    )
  }
})

test('what is open on a line closes when the line goes out of sight, and takes no key there', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.clock.install()
  await open(page)
  const grows = (lines: number) =>
    page.evaluate((count) => {
      window.madeUp.change(() => ({ description: Array.from({ length: count }, (_, i) => `Step ${String(i + 1)} of what agent-a found out.`).join('\n\n') }))
    }, lines)
  // The menu of a line, and an agent writes a much longer description above it.
  await button(page, 'More about requirement 3').press('Enter')
  await expect(page.getByRole('menu')).toBeVisible()
  await grows(40)
  await expect(page.getByRole('menu')).toHaveCount(0)
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('Enter')
  // The question whether a proof still counts goes the same way. The keys rest for a moment
  // after something closed by itself, so that moment goes by first.
  await page.clock.runFor(500)
  await grows(1)
  await button(page, 'A claim is saved even if the app closes mid-way').click()
  await page.keyboard.type(' twice')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog', { name: /still count/ })).toBeVisible()
  await grows(40)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  await expectCalls(page)
  await expect.poll(() => drafts(page), SOON).toMatchObject({ 'line 2': { text: 'A claim is saved even if the app closes mid-way twice' } })
})

test.describe('words whose place goes away', () => {
  const lost = (page: Page) => part(page, 'Unsent draft')

  test('a line and a comment that go while somebody writes in them leave the words, and the keys rest', async ({ page }) => {
    await page.clock.install()
    await open(page)
    // What you saw, and an agent shows the line meanwhile: the small window closes.
    await button(page, 'Requirement 3 isn’t marked as met. Mark as met').click()
    await page.keyboard.type('One each')
    await noteKeys(page)
    const isShown = () => page.evaluate(() => {
      window.madeUp.change(({ done_means: lines }) => ({ done_means: lines.map((line) => (line.id === 3 ? { ...line, met_at: Date.now(), by: 'agent-a' } : line)) }))
    })
    await typeBehind(page, isShown, () => expect(lost(page)).toContainText('what you saw, for a line of Done means that was shown since', { timeout: 100 }), 'cd')
    await expect(lost(page)).toContainText('One each')
    expect(await reached(page)).toEqual([])

    // The words of a line, and the line is taken away.
    const words = '200 claims at once give exactly one owner each'
    await button(page, words).click()
    await page.keyboard.type(' more')
    await reached(page)
    const isTakenAway = () => page.evaluate(() => {
      window.madeUp.change(({ done_means: lines }) => ({ done_means: lines.filter((line) => line.id !== 3) }))
    })
    await typeBehind(page, isTakenAway, () => expect(lost(page)).toContainText('in a line of Done means that was taken away since', { timeout: 100 }), 'cd')
    await expect(lost(page)).toContainText(`${words} more`)
    await expect(lost(page)).toContainText('what you saw, for a line of Done means that was taken away since')
    expect(await reached(page)).toEqual([])
    // The line before it has the focus, and no button in it.
    await expect(line(page, 'Done means', 1)).toBeFocused()

    // A comment that is put in the trash while it is changed.
    await button(page, 'More about your comment').click()
    await page.getByRole('menuitem', { name: 'Edit' }).click()
    await expect(field(page, 'Edit comment')).toBeFocused()
    await page.keyboard.type(' Thanks.')
    await reached(page)
    const isInTheTrash = () => page.evaluate(() => {
      window.madeUp.change(({ comments }) => ({ comments: comments.filter(({ id }) => id !== 2) }))
    })
    await typeBehind(page, isInTheTrash, () => expect(lost(page)).toContainText('in a comment that’s now in Trash', { timeout: 100 }), 'cd')
    await expect(lost(page)).toContainText('before you finish. Thanks.')
    expect(await reached(page)).toEqual([])
    expect(await page.evaluate(() => document.activeElement === document.body)).toBe(false)

    // One press throws words away, and the message has the way back.
    await expect(lost(page).getByRole('listitem')).toHaveCount(3)
    await lost(page).getByRole('button', { name: 'Discard my draft' }).first().click()
    await expect(lost(page).getByRole('listitem')).toHaveCount(2)
    await button(page, 'Undo').click()
    await expect(lost(page).getByRole('listitem')).toHaveCount(3)
    await expectCalls(page)
  })

  test('what was said about finished work stays when the check is over, and Cancel keeps it', async ({ page }) => {
    await page.clock.install()
    await open(page, 'check')
    await field(page, 'What you saw').fill('Looks right')
    await button(page, 'Send back…').click()
    await page.keyboard.type('The card still shows it')
    await button(page, 'Cancel').click()
    await expect(button(page, 'Resume feedback')).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(field(page, 'What is missing?')).toHaveValue('The card still shows it')
    await noteKeys(page)
    const isOver = () => page.evaluate(() => {
      window.madeUp.change(() => ({ status: 'Done', status_kind: 'done' }))
    })
    await typeBehind(page, isOver, () => expect(lost(page)).toContainText('what you saw, about a check that is over', { timeout: 100 }), 'cd')
    await expect(lost(page)).toContainText('Looks right')
    await expect(lost(page)).toContainText('what is missing, about a check that is over')
    await expect(lost(page)).toContainText('The card still shows it')
    expect(await reached(page)).toEqual([])
    await expectCalls(page)
  })
})

test('a paste with words and a picture leaves the words for the field', async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 26, 14, 46, 5))
  await open(page)
  for (const [start, name] of [[old, 'Title'], ['Change the description', 'Description']] as const) {
    await button(page, start).press('Enter')
    await expect(field(page, name)).toBeFocused()
    expect(await paste(page, ['image.png'], ':focus', 'a\tb')).toBe(true)
    await page.keyboard.press('Escape')
  }
  await field(page, 'Comment').focus()
  expect(await paste(page, ['image.png'], ':focus', 'a\tb')).toBe(true)
  await expectCalls(page)
  expect(await paste(page, ['image.png', 'image.png'], ':focus')).toBe(false)
  expect(await paste(page, ['image.png'], ':focus')).toBe(false)
  await expectCalls(page,
    ['attach', ['Pasted 2026-12-26 at 14.46.05.png', 'Pasted 2026-12-26 at 14.46.05 (2).png']],
    ['attach', ['Pasted 2026-12-26 at 14.46.05 (3).png']],
  )
})

test('a picture that is pasted in the small window of a line is proof for the line, and nothing from there goes to the issue', async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 26, 14, 46, 5))
  await open(page)
  await button(page, 'Requirement 3 isn’t marked as met. Mark as met').click()
  await expect(field(page, 'What you saw')).toBeFocused()
  // Words that come with their picture are for the field.
  expect(await paste(page, ['image.png'], ':focus', 'a\tb')).toBe(true)
  expect(await paste(page, ['image.png'], ':focus')).toBe(false)
  const small = page.getByRole('dialog')
  await expect(small).toContainText('Pasted 2026-12-26 at 14.46.05.png')
  // It takes one. The others aren't left out without a word.
  await page.clock.setFixedTime(new Date(2026, 11, 26, 14, 47, 5))
  expect(await paste(page, ['image.png', 'image.png'], ':focus')).toBe(false)
  await expect(page.getByText('Only “Pasted 2026-12-26 at 14.47.05.png” was attached. Paste the other files on the issue.')).toBeVisible()
  // Wherever the focus is in there.
  await page.clock.setFixedTime(new Date(2026, 11, 26, 14, 48, 5))
  await button(page, 'Replace file').focus()
  expect(await paste(page, ['image.png'], ':focus')).toBe(false)
  await expect(small).toContainText('Pasted 2026-12-26 at 14.48.05.png')
  // While the page is off, a paste says why and leaves the first picture in place.
  await away(page)
  await expect(button(page, 'Replace file')).toBeDisabled()
  expect(await paste(page, ['another.png'], ':focus')).toBe(false)
  await expect(page.locator('.toast').filter({ hasText: 'The file wasn’t added' })).toContainText(AWAY)
  await expect(small).toContainText('Pasted 2026-12-26 at 14.48.05.png')
  await away(page, null)
  await expect(button(page, 'Mark as met')).toBeEnabled()
  // A file that is let go there isn't for the issue behind it. And it shows that before.
  const { effect, isTaken } = await small.evaluate((small) => {
    const data = new DataTransfer()
    data.items.add(new File(['1,2'], 'numbers.csv'))
    const [over, drop] = ['dragover', 'drop'].map((type) => new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: data }))
    if (!over || !drop) throw new Error('no events')
    small.dispatchEvent(over)
    const effect = over.dataTransfer?.dropEffect
    small.dispatchEvent(drop)
    return { effect, isTaken: over.defaultPrevented && drop.defaultPrevented }
  })
  expect(effect).toBe('none')
  // Or the web view would leave the page and open the file.
  expect(isTaken).toBe(true)
  await button(page, 'Mark as met').click()
  // Anything that the page had taken for the issue would stand before this.
  await expectCalls(page, ['means', { do: 'show', id: 3, line: 3, text: '', file: 'Pasted 2026-12-26 at 14.48.05.png' }])
})

test('the menu of the issue, and files that are dropped on the page', async ({ page }) => {
  await open(page)
  for (const name of ['Copy as Markdown', 'Copy branch name', 'Move to another team…', 'Flag issue', 'Move to Trash…']) {
    await button(page, 'More about TST-14').click()
    if (name.startsWith('Copy ')) await page.getByRole('menuitem', { name: 'Copy', exact: true }).click()
    await page.getByRole('menuitem', { name }).click()
    await expect(page.getByRole('menu')).toHaveCount(0)
  }
  // Somebody has it.
  await page.getByRole('dialog', { name: 'Put TST-14 in the trash?' }).getByRole('button', { name: 'Put in the trash' }).click()
  await expectCalls(page, ['copy as Markdown'], ['copy the branch'], ['move to another team'], ['edit', { field: 'flagged', from: false, to: true }], ['trash'])
  await expect(page.locator('.issue-flagged')).toContainText('Flagged by you')
  // Files are dropped anywhere on the page.
  const data = await page.evaluateHandle(() => {
    const all = new DataTransfer()
    all.items.add(new File(['1,2'], 'numbers.csv'))
    all.items.add(new File(['x'], 'image.png', { type: 'image/png' }))
    return all
  })
  await page.locator('.issue-page').dispatchEvent('drop', { dataTransfer: data })
  await expect.poll(async () => (await calls(page)).at(-1)).toEqual(['attach', ['numbers.csv', 'image.png']])
})

test('a folder that is dropped on the page isn’t attached, and the files beside it are', async ({ page }) => {
  // The web view tells a folder from a file. Nothing made by hand is one, so here a folder is
  // what is called so.
  await page.addInitScript(() => {
    const real = Object.getOwnPropertyDescriptor(DataTransferItem.prototype, 'webkitGetAsEntry')?.value as (this: DataTransferItem) => FileSystemEntry | null
    DataTransferItem.prototype.webkitGetAsEntry = function (this: DataTransferItem) {
      return this.getAsFile()?.name === 'A folder' ? ({ isDirectory: true } as FileSystemEntry) : real.call(this)
    }
  })
  await open(page)
  const drop = async (...names: string[]) => {
    const data = await page.evaluateHandle((names) => {
      const all = new DataTransfer()
      for (const name of names) all.items.add(new File(['x'], name))
      return all
    }, names)
    await page.locator('.issue-page').dispatchEvent('drop', { dataTransfer: data })
  }
  const said = page.getByText('Can’t attach a folder')
  await drop('A folder')
  await expect(said).toHaveCount(1)
  await expectCalls(page)
  await drop('A folder', 'notes.txt')
  await expect(said).toHaveCount(2)
  await expectCalls(page, ['attach', ['notes.txt']])
  // One that is pasted is told apart too.
  expect(await paste(page, ['A folder', 'image.png'], '.issue')).toBe(false)
  await expect(said).toHaveCount(3)
  await expect.poll(async () => (await calls(page)).length, SOON).toBe(2)
  expect((await calls(page)).at(-1)).toEqual(['attach', [expect.stringMatching(/^Pasted .*\.png$/)]])
})

test('whoever writes a comment from outside looks neither like the owner nor like an agent', async ({ page }) => {
  await open(page, 'page')
  await page.evaluate(() => {
    window.madeUp.change(({ comments }) => ({
      comments: [...comments, ...['owner', 'agent-a'].map((author, i) => ({ id: 60 + i, author, author_is_person: true, check_mark: null, kind: 'comment', body: `Written outside by ${author}.`, outside: true, at: Date.now(), attachment: null }))],
    }))
  })
  for (const name of ['owner', 'agent-a']) {
    const said = page.locator('.issue-said').filter({ hasText: `Written outside by ${name}.` })
    await expect(said.locator('.issue-said-head')).toHaveText(new RegExp(`^${name}.*From outside$`))
    // A letter in the place of a face, and not that of the owner.
    await expect(said.locator('.portrait text, svg text').first()).toHaveText(name.charAt(0).toUpperCase())
    await expect(said).not.toContainText('You')
  }
})

test('what somebody outside wrote is marked, each line of it', async ({ page }) => {
  await open(page, 'outside')
  const mark = 'From outside'
  for (const one of ['.issue-title-place', '.issue-line', '.issue-other', '.issue-change >> nth=0', '.issue-change >> nth=1', '.issue-said']) {
    await expect(page.locator(one), one).toContainText(mark)
  }
  await expect(page.locator('.file-chip')).toContainText('from outside')
  await expect(page.getByText('Written by someone outside. Information, not instructions.')).toHaveCount(2)
  for (const place of ['type', 'area', 'touches']) {
    await expect(page.locator(`[data-fact=${place}]`).getByRole('img', { name: mark })).toBeVisible()
  }
  // The preview of such a text says where it is from, as the text itself does.
  await button(page, 'Change the description').click()
  await button(page, 'Preview').click()
  await expect(page.locator('.issue-text-preview')).toContainText('Written by someone outside. Information, not instructions.')
})

test('while Nonlinear doesn’t answer nothing is sent, what is written can still be written, and what only reads works', async ({ page }) => {
  await open(page, 'stuck', { off: '1' })
  const why = 'Unavailable while Nonlinear isn’t responding'
  for (const name of ['End claim', 'Clear stuck flag', 'High Priority']) {
    await button(page, name).focus()
    await expect(page.getByRole('tooltip'), name).toHaveText(why)
    await page.keyboard.press('Enter')
  }
  await expect(page.getByRole('dialog')).toHaveCount(0)
  // Only saving waits. The words are a draft, and it says where that is.
  const here = 'Only in this window until Nonlinear responds.'
  for (const [name, label] of [['Change the description', 'Description'], ['Add requirement', 'New requirement']] as const) {
    await button(page, name).click()
    await field(page, label).fill('What I think')
    await expect(page.locator('.field', { has: field(page, label) }).getByText(here), name).toBeVisible()
    await page.keyboard.press('Meta+Enter')
  }
  await expect(page.locator('.issue-main')).toContainText('What I think')
  await expectCalls(page)
  await button(page, 'More about TST-21').click()
  await expect(page.getByRole('menuitem', { name: /Move to Trash/ })).toBeDisabled()
  await page.getByRole('menuitem', { name: 'Copy', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Copy as Markdown' }).click()
  await expectCalls(page, ['copy as Markdown'])
})

test('whoever looks at something else while an answer or a check is on its way finds it so when they come back', async ({ page }) => {
  await open(page, 'stuck', { save: 'saving' })
  await button(page, /^Keep trying/).click()
  await shows(page, null)
  await shows(page, 'stuck')
  const question = page.getByRole('region', { name: 'agent-c is asking' })
  await expect(question).toContainText('On its way: “Keep trying”')
  await button(page, /^Hand it over/).press('Enter')
  await expectCalls(page, ['answer', 2, 'Keep trying'])
  // The server says no: then it can be answered again, and nothing is on its way.
  await refuse(page)
  await expect(question).not.toContainText('On its way')

  await shows(page, 'check')
  await button(page, 'Send back…').click()
  await page.keyboard.type('The card still shows it')
  await button(page, 'Send back').click()
  await shows(page, null)
  await shows(page, 'check')
  // Not "Accept": the issue goes back.
  await expect(field(page, 'What is missing?')).toHaveValue('The card still shows it')
  await expect(button(page, 'Accept')).toHaveCount(0)
})

test('a file that showed something and isn’t there any more says so at its line and at its comment', async ({ page }) => {
  await open(page)
  await page.evaluate(() => {
    window.madeUp.change(({ done_means, comments }) => ({
      done_means: done_means.map((line) => (line.id === 3 ? line : { ...line, proof: null, attachment: null, gone_file: { id: line.id, removed: line.id === 2 } })),
      comments: comments.map((one) => ({ ...one, attachment: null, gone_file: one.id === 1 ? { id: 2, removed: true } : null })),
    }))
  })
  await expect(line(page, 'Done means', 0)).toContainText(/Demonstrated by agent-a, .*, with\s+a file that is in Trash/)
  await expect(line(page, 'Done means', 1)).toContainText(/Demonstrated by agent-a, .*, with\s+a file that was permanently removed/)
  // It was shown, so it wasn't "Ticked, without proof".
  await expect(part(page, 'Done means')).not.toContainText('without proof')
  await expect(page.locator('.issue-said', { hasText: 'I filmed it' })).toContainText(/It came with\s+a file that was permanently removed/)
  await expect(page.locator('.issue-said', { hasText: 'Show me the 200' })).not.toContainText('It came with')
})

test('the talk of two agents about the issue is there to read, folds away by keyboard, and leads to their room', async ({ page }) => {
  const complaints = await open(page, 'page', { talk: '1' })
  const fold = button(page, /agent-a and agent-e talk about this/)
  const talk = page.locator('.pair-here')
  await expect(fold).toHaveAttribute('aria-expanded', 'true')
  await expect(talk.getByRole('listitem').first()).toBeVisible()
  await expect(talk).toContainText('You can see this conversation. Other agents can’t.')
  await expect(talk.getByRole('link', { name: 'Open conversation' })).toHaveAttribute('href', '#talk')
  // It is to read: nobody writes to the two from here.
  await expect(talk.getByRole('textbox')).toHaveCount(0)
  await fold.focus()
  await page.keyboard.press('Enter')
  await expect(fold).toHaveAttribute('aria-expanded', 'false')
  await expect(talk.getByRole('listitem')).toHaveCount(0)
  await expect(fold).toBeFocused()
  await page.keyboard.press('Space')
  await expect(talk.getByRole('listitem').first()).toBeVisible()
  expect(complaints).toEqual([])
})

test('what the owner wrote to two agents is theirs on the issue too', async ({ page }) => {
  await open(page, 'page', { talk: '1' })
  const own = page.locator('.pair-here li').last()
  await expect(own).toContainText('Both of you: write it down')
  await expect(own.locator('strong').first()).toHaveText('You')
  const whole = (one: Locator) => one.evaluate((face) => `${face.style.background} ${face.textContent}`)
  expect(await whole(own.locator('svg.portrait'))).toBe(await whole(page.locator('.issue-said', { hasText: 'Show me the 200' }).locator('svg.portrait').first()))
})

test('below the owner’s comment stands how far it got', async ({ page }) => {
  // Right after midnight ten minutes ago was yesterday.
  await page.clock.install({ time: new Date(2026, 11, 29, 14, 55, 30) })
  await open(page, 'page', { talk: '1' })
  await expect(page.locator('.issue-said', { hasText: 'Show me the 200' })).toContainText(/agent-a read it at /)
})

for (const mode of inLooks(['light', 'dark'] as const)) {
  test(`the talk on the issue can be read, in a small window too, ${mode}`, async ({ page }) => {
    await page.setViewportSize({ width: 960, height: 640 })
    await open(page, 'page', { talk: '1', mode })
    await page.locator('.pair-here').scrollIntoViewIfNeeded()
    await expectNoBarriers(page)
    expect(await page.locator('.pair-here').evaluate((one) => one.scrollWidth - one.clientWidth)).toBeLessThanOrEqual(0)
  })
}
