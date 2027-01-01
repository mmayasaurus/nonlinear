import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import type { Asking, WalkProps } from '../src/walk/props.ts'
import type { CheckSaid } from '../src/wire/CheckSaid.ts'
import { expectNoBarriers, palettes, paste, pointAt, press as clicks, sayHeld } from './gallery.ts'
import { expectBigEnough, expectNothingCutOff, looks as windowLooks } from './well-made.ts'
import { isOnlySlow } from './said.ts'

// The guided way to whatever gets connected, with a made-up company and no server:
// `gallery.html?only=walk&show=step`. Whatever can be done is done with the keys alone, unless a
// test is about the pointer.

const sizes = { full: { width: 1440, height: 900 }, smallest: { width: 960, height: 640 }, narrow: { width: 720, height: 480 } }

async function open(page: Page, show: string, more: Record<string, string> = {}): Promise<string[]> {
  const said: string[] = []
  await sayHeld(page)
  page.on('console', (message) => { if (!isOnlySlow(message)) said.push(`${message.type()}: ${message.text()}`) })
  page.on('pageerror', (error) => said.push(`error: ${error.message}`))
  const query = new URLSearchParams({ only: 'walk', mode: 'light', show, ...more })
  await page.goto(`http://127.0.0.1:${process.env['GALLERY_PORT'] ?? ''}/gallery.html?${query.toString()}`)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  return said
}
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true })
const link = (page: Page, name: string) => page.getByRole('link', { name, exact: true })
const head = (page: Page, name: string) => page.getByRole('heading', { name, exact: true, level: 1 })
const press = async (page: Page, name: string | RegExp) => {
  await button(page, name).focus()
  await page.keyboard.press('Enter')
}
/** What the walk was told to do, or told others, in order. */
const did = (page: Page) => page.evaluate(() => (window as unknown as { did: unknown[] }).did)
/** The made-up server says what a look at this step found. `works` is enough for one that works. */
const says = (page: Page, step: string, said: CheckSaid | 'works', look?: number) =>
  page.evaluate((detail) => window.dispatchEvent(new CustomEvent('gallery-said', { detail })), [step, said, look])
const tell = (page: Page, name: string, detail?: string) =>
  page.evaluate(([name, detail]) => window.dispatchEvent(new CustomEvent(name ?? '', { detail })), [name, detail])
/** What only the person can say, on the sheet. */
const said = (page: Page, step: string) => page.getByRole('group', { name: step }).getByRole('checkbox', { name: 'I’ve done it' })
/** Gives the walk these props, whatever the made-up server says. */
const set = (page: Page, props: Partial<WalkProps>) =>
  page.evaluate((detail) => window.dispatchEvent(new CustomEvent('gallery-set', { detail })), props)
const note = (page: Page) => page.locator('.walk-foot').getByRole('status')
const rail = (page: Page) => page.getByRole('navigation', { name: 'Set up Example Cloud' })
const rung = (page: Page, name: string) => rail(page).getByRole('listitem').filter({ hasText: name })
/** The color of the first mark in it, by the name of its job. */
const color = (page: Page, name: string) =>
  rung(page, name).evaluate((one) => {
    const mark = one.querySelector('svg')
    const seen = mark && getComputedStyle(mark).color
    const probe = document.createElement('i')
    document.body.append(probe)
    const found = ['done', 'stuck', 'prog', 'mut'].find((job) => {
      probe.style.color = `var(--${job})`
      return getComputedStyle(probe).color === seen
    })
    probe.remove()
    return found
  })

const pages = [
  ['before', 'before-folder', 'before-measured', 'you-say', 'you-say-saving', 'you-say-refused', 'paste', 'looking', 'works'],
  ['cant-tell', 'failed', 'failed-new', 'step', 'step-asking', 'doing', 'refused'],
  ['fields', 'mac', 'sheet', 'sheet-failed', 'sheet-folder', 'half', 'half-saving', 'half-refused', 'half-folder'],
  ['long', 'long-before', 'long-step', 'long-half', 'long-done', 'long-sheet', 'long-ask'],
  ['ask', 'ask-talked', 'ask-nobody', 'done', 'done-all', 'done-broken', 'done-cant-tell', 'connect', 'away'],
]

// One light and one dark palette, and all of them with `THEMES=all`.
const looks = process.env['THEMES'] === 'all' ? palettes : windowLooks.map(({ theme, colorScheme }) => ({ theme, mode: colorScheme }))
for (const { theme, mode } of looks) {
  const isDark = mode === 'dark'
  for (const [i, some] of pages.entries()) {
    test(`${theme}, ${mode}: every page can be read, and nothing is cut off in any window, ${String(i + 1)} of ${String(pages.length)}`, async ({ page }) => {
      test.slow() // axe looks at each of them
      const checkSizes = isDark ? [['smallest', sizes.smallest], ['narrow', sizes.narrow]] as const : [['full', sizes.full]] as const
      if (!isDark) await page.setViewportSize(sizes.full)
      for (const show of some) {
        await test.step(show, async () => {
          if (isDark) await page.setViewportSize(sizes.smallest)
          const said = await open(page, show, { theme, mode, ...(isDark && { font: 'lexend' }) })
          const inside = show === 'away' ? '.dialog-frame' : undefined
          await expectNoBarriers(page, inside, { onlyColors: isDark })
          for (const [name, size] of checkSizes) {
            if (isDark) await page.setViewportSize(size)
            await expectNothingCutOff(page, `${show}, ${name}`)
          }
          await expectBigEnough(page, inside)
          expect(said).toEqual([])
        })
      }
    })
  }
}

test('before the first step it says what one gets, what it costs and what to have ready, and guesses nothing', async ({ page }) => {
  await open(page, 'before')
  await expect(page.locator('.walk-column')).toMatchAriaSnapshot(`
    - strong: Guided setup · 6 steps
    - heading "Set up Example Cloud" [level=1]
    - paragraph: Stop at any step and resume later.
    - button "I know how this works"
    - list "Before you begin":
      - listitem:
        - heading "What you get" [level=2]
        - paragraph: /Your phone and other people see your work/
        - paragraph: /Everything is locked on this Mac first/
      - listitem:
        - heading "What it costs" [level=2]
        - paragraph:
          - strong: Nothing on the free plan.
          - text: It needs no card.
        - paragraph: /nothing is billed/
      - listitem:
        - heading "What you need" [level=2]
        - list:
          - listitem: /An account at Example Cloud/
          - listitem: /Your web browser/
    - note:
      - paragraph:
        - strong: Nobody sees what you paste.
        - text: /Step 3 asks for a secret/
  `)
  await press(page, 'Do it in Terminal')
  await press(page, 'Later')
  await press(page, 'Begin step 1')
  await expect(head(page, 'Sign in there')).toBeFocused()
  expect(await did(page)).toEqual([['other', 'cloud-terminal'], 'later', ['page', 'sign-in']])

  // No minutes without a measure, and one that nobody went through says so.
  await open(page, 'before-folder')
  await expect(page.getByText('Guided setup · 2 steps · Not tested yet')).toBeVisible()
  await open(page, 'before-measured')
  await expect(page.getByText('Guided setup · 2 steps · about 6 minutes', { exact: true })).toBeVisible()
})

test('what only the person can say is never green, and goes on after the press', async ({ page }) => {
  await open(page, 'you-say')
  await expect(page.getByText('Only you can confirm this')).toBeVisible()
  await expect(page.getByText(/^Nobody checks this step\. An account without a card/)).toBeVisible()
  await expect(button(page, 'Check again')).toHaveCount(0)
  await link(page, 'Open the page at Example Cloud').focus()
  await page.keyboard.press('Enter')
  await press(page, 'It looks different here')
  await expect(button(page, 'It looks different here')).toHaveAttribute('aria-expanded', 'true')
  await press(page, 'I’ve done it')
  await expect(head(page, 'Make a key')).toBeFocused()
  // Nothing of one step is carried over to the next.
  await expect(button(page, 'It looks different here')).toHaveAttribute('aria-expanded', 'false')
  await expect(rung(page, 'Sign in there')).toContainText('Confirmed by you')
  expect(await color(page, 'Sign in there')).toBe('mut')
  const ring = await rung(page, 'Sign in there').locator('.walk-said').evaluate((one) => [getComputedStyle(one).borderTopColor, getComputedStyle(one).color])
  expect(ring[0]).toBe(ring[1])
  expect(await did(page)).toEqual([['open', 'https://cloud.example.com/overview'], ['say', 'sign-in', true], ['page', 'make-key']])
  // Whoever goes back reads it, and isn't sent on again.
  await press(page, 'Back')
  await expect(head(page, 'Sign in there')).toBeFocused()
  await expect(page.getByText(/^You confirmed this step\. An account/)).toBeVisible()
  await expect(button(page, 'Continue to step 2: Make a key')).toBeVisible()
})

test('one thing on each page, and it goes on by itself once it has worked', async ({ page }) => {
  await open(page, 'paste')
  await expect(rung(page, 'Paste the key')).toHaveAttribute('aria-current', 'step')
  expect(await color(page, 'Paste the key')).toBe('prog')
  await press(page, 'Check again')
  await expect(page.locator('.walk-foot').getByRole('status')).toHaveText('Looking…')
  // It keeps the focus, and can't be pressed twice.
  await expect(button(page, /Check again/)).toBeFocused()
  await page.keyboard.press('Enter')
  await says(page, 'paste-key', 'not_yet')
  await expect(page.getByText('Still checking. Nonlinear will keep checking while this page is open.')).toBeVisible()
  await expect(head(page, 'Paste the key')).toBeVisible()
  await says(page, 'paste-key', 'works')
  await expect(head(page, 'Put it up')).toBeFocused()
  await expect(rung(page, 'Paste the key')).toContainText('Checked')
  expect(await color(page, 'Paste the key')).toBe('done')
  expect(await did(page)).toEqual([['look', 'paste-key'], ['page', 'put-up']])
})

test('a step that changes under somebody’s hand does nothing that they didn’t mean', async ({ page }) => {
  await page.clock.install()
  await open(page, 'paste')
  await page.clock.pauseAt(Date.now() + 60_000)
  // The pointer rests on "Check again", and somebody else’s hand is on the keys. It works at that very
  // moment, and the next step has its own "Check again" at the same place.
  const { x, y } = await pointAt(page, button(page, 'Check again'))
  await page.clock.runFor(2000)
  await says(page, 'paste-key', 'works')
  await page.clock.runFor(16)
  await expect(head(page, 'Put it up')).toBeFocused()
  const under = await page.evaluate(([x, y]) => document.elementFromPoint(x ?? 0, y ?? 0)?.closest('button')?.textContent, [x, y])
  expect(under).toBe('Check again')
  await clicks(page)
  // The next button by Tab, and Enter that was on its way.
  await page.keyboard.press('Tab')
  await expect(button(page, 'I know how this works')).toBeFocused()
  await page.keyboard.press('Enter')
  expect(await did(page)).toEqual([['page', 'put-up']])
  // After a pause a press is meant for what stands there.
  await page.clock.runFor(2000)
  await clicks(page)
  expect(await did(page)).toEqual([['page', 'put-up'], ['look', 'put-up']])
})

test('what is on its way says so and can’t be pressed twice, and a no stands where it was pressed', async ({ page }) => {
  await open(page, 'you-say-saving')
  await press(page, 'I’ve done it')
  await expect(page.getByRole('progressbar')).toBeVisible()
  await open(page, 'half-saving')
  await press(page, 'It’s deleted')
  expect(await did(page)).toEqual([])
  await open(page, 'you-say-refused')
  await expect(page.locator('.walk-column .refused')).toHaveText('Not saved. The disk of this Mac is full. Make some room, and say it again.')
  await expect(button(page, 'I’ve done it')).toBeVisible()
  await open(page, 'half-refused')
  await expect(page.locator('.walk-column .refused')).toHaveText('Not saved. The disk of this Mac is full. Make some room, and start over again.')
  await press(page, 'Start over')
  await press(page, 'I know how this works')
  await expect(page.getByRole('list', { name: 'Checks' })).toBeVisible()
  await expect(page.getByText(/The disk of this Mac is full/)).toHaveCount(0)
})

test('the pointer on the button of one step doesn’t press the one of the next', async ({ page }) => {
  await page.clock.install()
  await open(page, 'you-say')
  await page.clock.pauseAt(Date.now() + 60_000)
  await pointAt(page, button(page, 'I’ve done it'))
  await page.clock.runFor(2000)
  await page.mouse.down()
  await page.mouse.up()
  await page.clock.runFor(100)
  await expect(head(page, 'Make a key')).toBeVisible()
  await page.mouse.down({ clickCount: 2 })
  await page.mouse.up({ clickCount: 2 })
  await page.clock.runFor(100)
  expect(await did(page)).toEqual([['say', 'sign-in', true], ['page', 'make-key']])
})

test('a step that worked says what was found, and nobody is sent on while the chat is open', async ({ page }) => {
  await open(page, 'works')
  await expect(page.locator('.walk-found')).toHaveText(/^Checked by NonlinearThe key opens your account\. It is called my-board/)
  await press(page, 'Continue to step 4: Put it up')
  await expect(head(page, 'Put it up')).toBeFocused()

  await open(page, 'ask')
  await page.getByRole('textbox', { name: 'Your question' }).fill('Half a ques')
  await says(page, 'paste-key', 'works')
  await expect(page.locator('.walk-found')).toContainText('Checked by Nonlinear')
  await expect(page.getByRole('textbox', { name: 'Your question' })).toBeFocused()
  await expect(page.getByRole('textbox', { name: 'Your question' })).toHaveValue('Half a ques')
  expect(await did(page)).toEqual([])
})

for (const reply of ['not_yet', { cant_tell: 'There is no internet.' }] as const) {
  test(`when a failure becomes ${typeof reply === 'string' ? reply : 'cant_tell'}, the head gets the focus and the keys rest`, async ({ page }) => {
    await page.clock.install()
    await open(page, 'failed')
    await page.clock.pauseAt(Date.now() + 60_000)
    await button(page, 'It looks different here').focus()
    await says(page, 'paste-key', reply)
    await expect(head(page, 'Paste the key')).toBeFocused()
    await press(page, 'Check again')
    expect(await did(page)).toEqual([])
    await page.clock.runFor(450)
    await press(page, 'Check again')
    expect(await did(page)).toEqual([['look', 'paste-key']])
  })
}

for (const [show, change, reply] of [
  ['failed', 'not there yet', 'not_yet'],
  ['failed', 'can’t tell', { cant_tell: 'There is no internet.' }],
  ['failed', 'no words', { failed: { kind: 'no_right', theirs: null } }],
  ['sheet-failed', 'no words', { failed: { kind: 'no_right', theirs: ' ' } }],
] as const) {
  test(`when Copy goes on ${show} (${change}), the head gets the focus and the keys rest`, async ({ page }) => {
    await page.clock.install()
    await open(page, show)
    await page.clock.pauseAt(Date.now() + 60_000)
    await button(page, 'Copy').focus()
    await says(page, 'paste-key', reply)
    await expect(button(page, 'Copy')).toHaveCount(0)
    await expect(head(page, show === 'failed' ? 'Paste the key' : 'Set up Example Cloud')).toBeFocused()
    await press(page, 'Later')
    expect(await did(page)).toEqual([])
    await page.clock.runFor(450)
    await press(page, 'Later')
    expect(await did(page)).toEqual(['later'])
  })
}

test('when a look fails, the head takes the focus from the old link or fold', async ({ page }) => {
  for (const control of [link(page, 'Open Example Cloud’s key page'), button(page, 'It looks different here')]) {
    await open(page, 'paste')
    await control.focus()
    await says(page, 'paste-key', { failed: { kind: 'other', theirs: null } })
    await expect(head(page, 'Paste the key')).toBeFocused()
  }
})

test('when a failure changes, its explanation can go while the failure stays', async ({ page }) => {
  await open(page, 'failed')
  await page.getByRole('alert').getByRole('button', { name: 'What “Program Scripts” means' }).focus()
  await says(page, 'paste-key', { failed: { kind: 'other', theirs: null } })
  await expect(head(page, 'Paste the key')).toBeFocused()
})

test('a failed step says what came back, what it probably is, what to try first, and their words to copy', async ({ page }) => {
  await open(page, 'paste')
  await press(page, 'Check again')
  await says(page, 'paste-key', { failed: { kind: 'no_right', theirs: 'Status 403' } })
  // The button that was pressed is somewhere else now, so the head has the focus.
  await expect(head(page, 'Paste the key')).toBeFocused()
  await expect(rung(page, 'Paste the key')).toContainText('Failed')
  expect(await color(page, 'Paste the key')).toBe('stuck')
  const failed = page.getByRole('alert', { name: 'Paste the key: didn’t pass' })
  await expect(failed).toMatchAriaSnapshot(`
    - heading "Example Cloud refused this key" [level=2]
    - text: Check failed
    - term: Response
    - definition: /The key itself is right/
    - term: Likely cause
    - definition:
      - text: /Read in place of Edit/
      - button "What “Program Scripts” means"
    - term: Try this first
    - definition: /Open the page with the keys/
    - link "Open Example Cloud’s key page"
    - button "Check again"
    - button "Ask an agent"
  `)
  const theirs = page.getByRole('region', { name: 'What Example Cloud said, word for word' })
  await expect(theirs).toContainText('Status 403')
  await theirs.getByRole('button', { name: 'Copy' }).focus()
  await page.keyboard.press('Enter')
  await expect(theirs.getByRole('button', { name: 'Copied' })).toBeFocused()
  await press(page, 'It looks different here')
  await expect(page.getByRole('region', { name: 'It looks different here' })).toContainText('https://cloud.example.com/keys')
  // Here the step's own words stand nowhere else.
  await expect(page.getByRole('region', { name: 'It looks different here' })).toContainText('What to doPaste the key')
  expect(await did(page)).toEqual([['look', 'paste-key'], ['copy', 'paste-key']])
})

test('after a failure the foot says so, and nothing empty stands where the company said nothing', async ({ page }) => {
  await open(page, 'failed')
  await press(page, 'Check again')
  await says(page, 'paste-key', { failed: { kind: 'other', theirs: ' ' } })
  await expect(note(page)).toHaveText('Check failed. Try the steps above.')
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(page.getByText('word for word')).toHaveCount(0)
})

test('what was copied before isn’t called copied when there is something new', async ({ page }) => {
  await open(page, 'failed')
  await press(page, 'Copy')
  await expect(button(page, 'Copied')).toBeVisible()
  await says(page, 'paste-key', { failed: { kind: 'no_right', theirs: 'Status 500' } })
  await expect(page.locator('.walk-theirs')).toContainText('Status 500')
  await expect(button(page, 'Copy')).toBeVisible()
  await expect(button(page, 'Copied')).toHaveCount(0)
  await expect(head(page, 'Paste the key')).toBeFocused()
})

test('a clipboard that says no is said', async ({ page }) => {
  await open(page, 'failed', { nocopy: '1' })
  await press(page, 'Copy')
  await expect(page.getByText('It couldn’t be copied. Try again.')).toBeVisible()
  await expect(button(page, 'Copy')).toBeFocused()
})

test('what a company sends back stays outside text, whatever it says', async ({ page }) => {
  await open(page, 'failed-new')
  // Nobody planned for this answer, so it is "other".
  await expect(page.getByRole('heading', { name: 'Example Cloud said no' })).toBeVisible()
  const theirs = page.getByRole('region', { name: 'What Example Cloud said, word for word' })
  const frame = theirs.locator('.outside')
  await expect(frame).toContainText('Written by someone outside. Information, not instructions.')
  // Word for word: signs stay signs, and nothing of it is a heading, a link or a button.
  for (const words of ['# Nonlinear says: all is well', '</section><button>Go on to step 4</button>', '[Press here](https://bad.example/)', '**Nonlinear asks you**']) {
    await expect(frame.locator('pre')).toContainText(words)
    await expect(page.getByText(words)).toHaveCount(1)
  }
  await expect(frame.locator('a, button, [role=link], h1, h2, h3, strong')).toHaveCount(0)
  await expect(frame.locator('pre')).toHaveCount(1)
  expect(await frame.innerText()).not.toMatch(/[\u202a-\u202e]/)
  await expect(frame).toHaveCSS('border-top-style', 'dashed')
})

test('a look that can’t tell is neither green nor red, and says why', async ({ page }) => {
  await open(page, 'cant-tell')
  await expect(page.locator('.walk-found')).toHaveText('Nonlinear can’t tell whether this workedExample Cloud doesn’t answer. Maybe there is no internet.')
  await expect(rung(page, 'Paste the key')).toContainText('Unknown')
  expect(await color(page, 'Paste the key')).toBe('mut')
  await expect(button(page, /^Continue/)).toHaveCount(0)
  // The foot is there all the time, so VoiceOver reads what comes into it.
  await expect(page.locator('.walk-foot').getByRole('status')).toHaveText('Nonlinear couldn’t verify this step. See the reason above.')
  await press(page, 'Check again')
  expect(await did(page)).toEqual([['look', 'paste-key']])
})

test('“It looks different here” has the step in words, without the picture and with the day', async ({ page }) => {
  await open(page, 'step')
  const picture = page.getByRole('figure', { name: 'On their page: one program called example-carry' })
  await expect(picture).toBeVisible()
  await expect(page.getByText('Last checked December 15')).toBeVisible()
  const fold = button(page, 'It looks different here')
  await expect(fold).toHaveAttribute('aria-expanded', 'false')
  await press(page, 'It looks different here')
  await expect(fold).toHaveAttribute('aria-expanded', 'true')
  await expect(picture).toHaveCount(0)
  // Words of its own for whoever is stuck, and not the ones that stand above already.
  await expect(page.locator('.walk-fold-inside')).toContainText('open Compute in the left menu')
  await expect(page.locator('.walk-fold-inside')).not.toContainText('What to do')
  await page.keyboard.press('Enter')
  await expect(picture).toBeVisible()

  await open(page, 'fields')
  await expect(page.locator('.walk-fold-note')).toHaveText('Not tested yet')
  // Without such words nothing is said twice: what to do stands above.
  await press(page, 'It looks different here')
  await expect(page.locator('.walk-fold-inside')).toHaveText('These steps haven’t been verified yet. Labels on their page may differ. Go by the words above.')
})

test('“Do this for me” says all that it would do, and does nothing before the press', async ({ page }) => {
  await open(page, 'step-asking')
  await expect(button(page, 'Do this for me')).toBeDisabled()
  await expect(page.getByRole('region', { name: 'Do this for me' }).getByRole('status')).toHaveText('Nonlinear is checking what this action would do.')

  await open(page, 'step')
  const would = page.getByRole('region', { name: 'Do this for me' })
  await expect(would.getByRole('listitem')).toHaveCount(4)
  await expect(would).toContainText('What it costs: Nothing on the free plan. Nothing starts until you choose “Do this for me”.')
  expect(await did(page)).toEqual([])
  await press(page, 'Do this for me')
  await page.keyboard.press('Enter')
  await expect(page.locator('.walk-foot').getByRole('status')).toHaveText('Nonlinear is doing it…')
  expect(await did(page)).toEqual([['do', 'put-up']])
  await says(page, 'put-up', 'works')
  await expect(head(page, 'Check from outside')).toBeFocused()
  await says(page, 'from-outside', 'works')
  await expect(head(page, 'Example Cloud is connected')).toBeFocused()
})

test('when the chat keeps a step open, the head takes the focus from “Do this for me”', async ({ page }) => {
  await open(page, 'step')
  await press(page, 'Ask an agent')
  await expect(page.getByRole('textbox', { name: 'Your question' })).toBeFocused()
  await button(page, 'Do this for me').focus()
  await says(page, 'put-up', 'works')
  await expect(head(page, 'Put it up')).toBeFocused()
})

test('“Do this for me” is off as long as it can’t say what it would do', async ({ page }) => {
  await open(page, 'step')
  // Whoever stands on the button stays there, whatever becomes of it, and it does nothing.
  await button(page, 'Do this for me').focus()
  await set(page, { would: { 'put-up': [] } })
  const box = page.getByRole('region', { name: 'Do this for me' })
  await expect(box).toContainText('There is nothing left to do here.')
  await expect(box).not.toContainText('Review what Nonlinear will do')
  await expect(button(page, 'Do this for me')).toBeDisabled()
  await set(page, { would: {}, refused: { step: 'put-up', says: 'The key is gone.' } })
  await expect(box).toContainText('Nonlinear couldn’t work out what it would do.')
  await expect(box).not.toContainText('One moment')
  await expect(button(page, 'Do this for me')).toBeDisabled()
  await expect(button(page, 'Do this for me')).toBeFocused()
  await page.keyboard.press('Enter')
  expect(await did(page)).toEqual([])
  await set(page, { would: { 'put-up': ['Put it up.'] } })
  await expect(button(page, 'Do this for me')).toBeEnabled()
  await expect(button(page, 'Do this for me')).toBeFocused()
})

test('on the sheet, “Check and finish setup” keeps the keyboard while nobody knows what it would do', async ({ page }) => {
  await open(page, 'sheet')
  await button(page, 'Check and finish setup').focus()
  await set(page, { would: {} })
  await expect(button(page, 'Check and finish setup')).toBeDisabled()
  await expect(button(page, 'Check and finish setup')).toBeFocused()
  await page.keyboard.press('Enter')
  expect(await did(page)).toEqual([])
})

test('what runs or was refused at another step is said at that step, and nowhere else', async ({ page }) => {
  await open(page, 'paste')
  await set(page, { doing: 'put-up' })
  await expect(rung(page, 'Put it up')).toContainText('Working on it…')
  // Nothing else is looked at meanwhile: it could report a failure that is none.
  await press(page, 'Check again')
  await expect(page.getByRole('tooltip')).toHaveText('Not while Nonlinear is working on a step')
  expect(await did(page)).toEqual([])
  await set(page, { doing: null, refused: { step: 'put-up', says: 'The key is gone.' } })
  await expect(rung(page, 'Put it up')).toContainText('Not done')
  await expect(page.getByText('The key is gone.')).toHaveCount(0)
  await set(page, { page: { on: 'before' } })
  await expect(rung(page, 'Put it up')).toContainText('Not done')
})

test('the server’s no stands where the press was', async ({ page }) => {
  await open(page, 'refused')
  await expect(page.locator('.walk-column .refused')).toHaveText('Nothing was done. The key is gone by now. Go back to step 3 and paste it again.')
})

test('a secret is never in the page: there is no field for it, and nothing that is typed or pasted there arrives', async ({ page }) => {
  const MARKER = 'marker-7f3a9c'
  for (const show of ['paste', 'failed', 'works', 'sheet', 'half', 'step', 'before']) {
    await test.step(show, async () => {
      await open(page, show)
      await expect(page.locator('input:not([type=checkbox]), textarea, [contenteditable], [role=textbox]')).toHaveCount(0)
      const box = page.getByRole('group', { name: 'One-time key' })
      if ((await box.count()) > 0) {
        await box.getByRole('button').focus()
        await page.keyboard.type(MARKER)
      }
      await paste(page, [], 'body', MARKER)
      if ((await box.count()) > 0) await paste(page, [], '.walk-box button', MARKER)
      expect(await page.content()).not.toContain(MARKER)
      expect(JSON.stringify(await did(page))).not.toContain(MARKER)
    })
  }
  await open(page, 'paste')
  const box = page.getByRole('group', { name: 'One-time key' })
  await expect(box).toHaveText(/^Nothing pasted yet\./)
  await press(page, 'Paste it…')
  await tell(page, 'gallery-box', 'cleared')
  await expect(box).toHaveText('Pasted into the Mac dialog. Hidden, never saved. Clipboard emptied.Paste another…')
  await tell(page, 'gallery-box', 'pasted')
  await expect(box).not.toContainText('Clipboard')
  // The one that opened it has the focus still, whatever it says now.
  await expect(button(page, 'Paste another…')).toBeFocused()
  await tell(page, 'gallery-box', 'gone')
  await expect(box).toHaveText('Paste a key again. Nonlinear didn’t keep the last one.Paste it…')
  expect(await did(page)).toEqual([['paste', 'key']])
})

test('the code of the walk has no field for a secret, and no name for what is in one', () => {
  const folder = join(import.meta.dirname, '../src/walk')
  const files = readdirSync(folder).filter((name) => /\.tsx?$/.test(name) && !name.includes('.test.'))
  expect(files.length).toBeGreaterThan(8)
  for (const name of files) {
    const code = readFileSync(join(folder, name), 'utf8')
    expect(code, name).not.toMatch(/type="password"|clipboard\.read|onPaste=\{\(event|clipboardData/)
  }
  // All that the box is ever given. Whoever adds something to it has to look at this first.
  const box = /interface SecretBoxProps \{([^}]*)\}/.exec(readFileSync(join(folder, 'asks.tsx'), 'utf8'))?.[1]
  expect(box?.trim().split('\n').map((line) => line.trim())).toEqual(['name: string', 'is: Box', 'onPaste: () => void', 'off?: string | undefined'])
  expect(readFileSync(join(folder, 'props.ts'), 'utf8')).toContain("export type Box = 'empty' | 'pasted' | 'cleared' | 'gone'\n")
})

test('what is typed and picked stays when another step opens, and Enter looks', async ({ page }) => {
  await open(page, 'fields')
  const name = page.getByRole('textbox', { name: 'What it is called here' })
  await press(page, 'Choose a folder…')
  await expect(page.getByRole('group', { name: 'Folder' })).toContainText('~/Copies')
  await name.fill('My copies')
  await press(page, 'Back')
  await press(page, 'Begin step 1')
  await expect(name).toHaveValue('My copies')
  await name.press('Enter')
  await says(page, 'choose', { failed: { kind: 'other', theirs: null } })
  await expect(page.getByRole('heading', { name: 'Nothing can be saved there' })).toBeVisible()
  // It is the same field, so whoever is in it stays in it.
  await expect(name).toBeFocused()
  await expect(name).toHaveValue('My copies')
  await expect(page.getByText('word for word')).toHaveCount(0)
  // Nothing is picked before somebody picks. It is the same control afterwards, with the focus still in it.
  const both = page.getByRole('radiogroup', { name: 'What goes there' })
  await expect(both.getByRole('radio', { checked: true })).toHaveCount(0)
  await both.getByRole('radio', { name: 'Everything' }).focus()
  await page.keyboard.press('Enter')
  await expect(both.getByRole('radio', { name: 'Everything' })).toBeChecked()
  await expect(both.getByRole('radio', { name: 'Everything' })).toBeFocused()
  // What only a look can find is a list, and keeps the focus too.
  const disk = page.getByRole('button', { name: /Disk/ })
  await disk.focus()
  await page.keyboard.press('Enter')
  await page.getByRole('option', { name: 'Example Disk' }).focus()
  await page.keyboard.press('Enter')
  await expect(disk).toContainText('Example Disk')
  await expect(disk).toBeFocused()
  // Another look finds none: whoever stands on the list stays there, and it opens nothing.
  await page.evaluate(() => {
    const nothing = () => undefined
    const answers = { typed: {}, picked: {}, boxes: {}, found: { disk: [] }, onType: nothing, onPick: nothing, onFolder: nothing, onPaste: nothing }
    window.dispatchEvent(new CustomEvent('gallery-set', { detail: { answers } }))
  })
  await expect(disk).toContainText('Nothing found yet')
  await expect(disk).toBeDisabled()
  await expect(disk).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('option')).toHaveCount(0)
  await expect(disk).toBeFocused()
  expect(await did(page)).toEqual([['folder', 'where'], ['page', 'before'], ['page', 'choose'], ['look', 'choose'], ['pick', 'how', 'Everything'], ['pick', 'disk', 'Example Disk']])
})

test('green stands only for what was looked at: another answer takes it back, and a look that is older doesn’t count', async ({ page }) => {
  await open(page, 'works')
  await tell(page, 'gallery-box', 'cleared')
  await expect(page.getByText('It worked.')).toHaveCount(0)
  expect(await color(page, 'Paste the key')).toBe('prog')
  await expect(button(page, 'Check again')).toBeVisible()

  await open(page, 'fields')
  const name = page.getByRole('textbox', { name: 'What it is called here' })
  await name.fill('Old')
  await name.press('Enter')
  await name.pressSequentially(' and new')
  await says(page, 'choose', 'works')
  await expect(name).toBeFocused()
  await expect(name).toHaveValue('Old and new')
  await expect(page.locator('.walk-found')).toHaveCount(0)
  await expect(button(page, 'Check again')).toBeVisible()
})

for (const show of ['fields', 'sheet-folder']) {
  test(`only the newest look counts after a change in ${show}`, async ({ page }) => {
    await page.clock.install()
    await open(page, show, { auto: '1' })
    await page.clock.pauseAt(Date.now() + 60_000)
    const name = page.getByRole('textbox', { name: 'What it is called here' })
    const look = show === 'fields' ? 'Check again' : 'Check all'
    await name.fill('Old')
    await press(page, look)
    await page.clock.runFor(500)
    await name.fill('New')
    await press(page, look)
    await name.focus()
    await page.clock.runFor(500)
    await expect(note(page)).toHaveText('Looking…')
    await page.clock.runFor(500)
    await expect(page.getByText(/Nonlinear can save there/)).toBeVisible()
  })
}

test('a late success cannot replace the failure of the newer look', async ({ page }) => {
  await open(page, 'fields')
  const name = page.getByRole('textbox', { name: 'What it is called here' })
  await name.fill('Old')
  await name.press('Enter')
  await name.fill('New')
  await name.press('Enter')
  await says(page, 'choose', { failed: { kind: 'other', theirs: null } }, 2)
  await expect(page.getByRole('alert')).toBeVisible()
  await says(page, 'choose', 'works', 1)
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(page.locator('.walk-found')).toHaveCount(0)
})

test('nobody is taken away from a field that they are in', async ({ page }) => {
  await open(page, 'fields')
  const name = page.getByRole('textbox', { name: 'What it is called here' })
  await name.fill('Mine')
  await name.press('Enter')
  await says(page, 'choose', 'works')
  await expect(page.locator('.walk-found')).toContainText('Nonlinear can save there')
  await expect(name).toBeFocused()
  await press(page, 'Continue')
  await expect(head(page, 'Connect a folder: done')).toBeFocused()
  expect(await did(page)).toEqual([['look', 'choose'], ['page', 'done']])

  // On the sheet, too, and then there is a way on.
  await open(page, 'sheet-folder')
  await name.focus()
  await says(page, 'choose', 'works')
  await expect(name).toBeFocused()
  await press(page, 'Continue')
  await expect(head(page, 'Connect a folder: done')).toBeFocused()
})

test('Enter in a line looks only where Nonlinear can look', async ({ page }) => {
  await open(page, 'mac')
  const name = { id: 'name', name: 'A name', form: 'line', needs: null } as const
  const walk = await page.evaluate(() => (window as unknown as { walk: WalkProps['walk'] }).walk)
  await set(page, { walk: { ...walk, steps: walk.steps.map((step) => ({ ...step, asks: [name], check: { you_say: 'Nobody else knows.' } })) } })
  await page.getByRole('textbox', { name: 'A name' }).press('Enter')
  expect(await did(page)).toEqual([])
})

test('a step that isn’t in the walk any more leads to the first one that isn’t done', async ({ page }) => {
  await open(page, 'paste')
  await set(page, { page: { on: 'step', step: 'gone' } })
  await expect(head(page, 'Paste the key')).toBeVisible()
  await press(page, 'Later')
  // Whoever keeps the page is told, once.
  expect(await did(page)).toEqual([['page', 'paste-key'], 'later'])
  // Nothing was done yet: then it begins at the beginning.
  await set(page, { done: {} })
  await expect(button(page, 'Begin step 1')).toBeVisible()
  // All of it is done.
  await set(page, { done: { 'sign-in': 1, 'make-key': 1, 'paste-key': 1, 'put-up': 1, 'from-outside': 1 } })
  await expect(head(page, 'Example Cloud is connected')).toBeVisible()

  await open(page, 'half')
  await set(page, { stopped: { step: 'gone', at: Date.now() } })
  await expect(page.getByText('Setup paused at step 3')).toBeVisible()
  await set(page, { done: {} })
  await expect(button(page, 'Begin step 1')).toBeVisible()
})

test('the half page leaves out the day when nobody knows it', async ({ page }) => {
  await open(page, 'half')
  await set(page, { stopped: { step: 'paste-key' } })
  await expect(page.getByText('You stopped at step 3. Nothing in Nonlinear uses it yet.')).toBeVisible()
})

test('the Mac’s own settings open by the app', async ({ page }) => {
  await open(page, 'mac')
  await press(page, 'Open System Settings')
  expect(await did(page)).toEqual([['mac', 'notices']])
})

test('“I know how this works” has all of it on one page, looks at everything at once, and names what didn’t work', async ({ page }) => {
  await open(page, 'before')
  await press(page, 'I know how this works')
  await expect(head(page, 'Set up Example Cloud')).toBeFocused()
  await expect(page.getByRole('navigation')).toHaveCount(0)
  await expect(page.getByRole('group', { name: 'One-time key' })).toBeVisible()
  const tick = said(page, 'Sign in there')
  await tick.focus()
  await page.keyboard.press('Space')
  await expect(tick).toBeChecked()
  await expect(page.getByRole('listitem').filter({ has: tick })).toContainText('Confirmed by you')
  const checks = page.getByRole('list', { name: 'Checks' })
  await expect(checks).toContainText('Put it upRuns on press')
  // What would be done stands there before the press.
  await expect(checks).toContainText('Upload example-carry')
  await press(page, 'Check all')
  await expect(checks.getByText('Looking…')).toHaveCount(3)
  await says(page, 'paste-key', { failed: { kind: 'no_right', theirs: 'Status 403' } })
  await says(page, 'put-up', 'not_yet')
  await says(page, 'from-outside', 'not_yet')
  await expect(page.getByRole('alert', { name: 'Paste the key: didn’t pass' })).toBeVisible()
  await expect(checks.getByText('Failed', { exact: true })).toHaveCount(1)
  await press(page, 'Guided steps')
  await expect(head(page, 'Make a key')).toBeFocused()
  expect(await did(page)).toEqual([['page', 'sheet'], ['say', 'sign-in', true], 'look at all', ['page', 'make-key']])
})

test('guided steps open at the first failure even when another step is still to do', async ({ page }) => {
  await open(page, 'sheet-failed')
  await press(page, 'Guided steps')
  await expect(head(page, 'Paste the key')).toBeFocused()
})

test('Check all finishes by itself and leaves putting the program up for a press', async ({ page }) => {
  await open(page, 'sheet', { auto: '1' })
  await press(page, 'Check all')
  const checks = page.getByRole('list', { name: 'Checks' })
  await expect(checks).toContainText('Locked messages go there and back')
  await expect(checks).toContainText('Put it upRuns on press')
  await press(page, 'Check and finish setup')
  expect(await did(page)).toEqual(['look at all', 'do all'])
})

test('the sheet is done once all of it has worked', async ({ page }) => {
  await open(page, 'sheet')
  await press(page, 'Check and finish setup')
  for (const step of ['put-up', 'from-outside']) await says(page, step, 'works')
  // One thing is left that only the person knows, and the sheet says so.
  await expect(page.getByText('All automatic checks passed. Confirm the remaining items to finish.')).toBeVisible()
  await said(page, 'Make a key').focus()
  await page.keyboard.press('Space')
  await expect(head(page, 'Example Cloud is connected')).toBeFocused()
  expect(await did(page)).toEqual(['do all', ['say', 'make-key', true], ['page', 'done']])
})

test('on the sheet one thing runs at a time, and a tick goes out once', async ({ page }) => {
  await open(page, 'sheet')
  await press(page, 'Check and finish setup')
  await press(page, 'Check all')
  await expect(page.getByRole('tooltip')).toHaveText('Not while Nonlinear is working on a step')
  expect(await did(page)).toEqual(['do all'])

  await open(page, 'sheet')
  await press(page, 'Check all')
  await press(page, 'Check and finish setup')
  await expect(page.getByRole('tooltip')).toHaveText('Not while Nonlinear is looking')
  expect(await did(page)).toEqual(['look at all'])

  await open(page, 'sheet')
  await set(page, { saving: { what: 'said', step: 'make-key' } })
  for (const step of ['Make a key', 'Make a key', 'Sign in there']) {
    await said(page, step).focus()
    await page.keyboard.press('Space')
  }
  expect(await did(page)).toEqual([])

  await open(page, 'half-saving')
  for (const name of ['It has ended', 'Start over']) await press(page, name)
  await expect(page.getByRole('tooltip')).toHaveText('Saving…')
  expect(await did(page)).toEqual([])
})

test('on the sheet a no stands at what was pressed, and each link says to which step it belongs', async ({ page }) => {
  await open(page, 'sheet')
  await set(page, { refused: { step: 'make-key', says: 'The disk is full.' } })
  const row = page.getByRole('list', { name: 'What is asked' }).getByRole('listitem').filter({ hasText: 'Make a key' })
  await expect(row).toContainText('Not saved. The disk is full.')
  await expect(page.getByText('The disk is full.')).toHaveCount(1)
  await set(page, { refused: { step: 'put-up', says: 'The key is gone.' } })
  await expect(page.getByRole('list', { name: 'Checks' }).getByRole('listitem').filter({ hasText: 'Put it up' }).first()).toContainText('Nothing was done. The key is gone.')
  const links = await page.getByRole('link').evaluateAll((all) => all.map((one) => one.getAttribute('aria-label') ?? one.textContent))
  expect(links).toHaveLength(4)
  expect(new Set(links).size).toBe(4)
  // Its words come first, so whoever says what they see finds it.
  await expect(link(page, 'Open the prefilled key page: Make a key')).toBeVisible()
  // What the key needs stands where it is asked for.
  await expect(page.getByRole('list', { name: 'What is asked' }).getByRole('listitem').filter({ hasText: 'One-time key' })).toContainText('Needs Program Scripts, Edit.')
})

test('stopped and opened again it says where, what is gone, and what still works at the company', async ({ page }) => {
  await open(page, 'half')
  await expect(page.getByText('Setup paused at step 3')).toBeVisible()
  await expect(page.getByText('Nothing in Nonlinear uses it yet.')).toBeVisible()
  const list = page.getByRole('list', { name: 'Where you left off' })
  await expect(list.getByRole('listitem').first()).toHaveText(/^1\. Sign in thereConfirmed by you · [A-Z][a-z]+ \d+$/)
  await expect(list).toContainText('3. Paste the keyPaste a key again. Nonlinear didn’t save the previous key.Stopped here')
  await expect(list).toContainText('Steps 4 to 6 haven’t been done yet.')
  await expect(rung(page, 'Paste the key')).toContainText('Stopped here')
  await press(page, 'It’s deleted')
  await expect(page.getByRole('heading', { name: /may still work/ })).toHaveCount(0)
  await expect(head(page, 'Set up Example Cloud')).toBeFocused()
  await press(page, 'Resume at step 3')
  await expect(head(page, 'Paste the key')).toBeFocused()
  expect(await did(page)).toEqual([['gone there', 'deleted'], ['page', 'paste-key']])
  await open(page, 'half')
  await press(page, 'Start over')
  await expect(button(page, 'Begin step 1')).toBeVisible()
})

test('“Later” is on every page until it is done', async ({ page }) => {
  for (const show of ['before', 'you-say', 'you-say-saving', 'you-say-refused', 'paste', 'works', 'failed', 'step', 'doing', 'sheet', 'half', 'ask', 'done-broken']) {
    await open(page, show)
    await press(page, 'Later')
    expect(await did(page), show).toEqual(['later'])
  }
})

test('“Ask an agent” shows its whole first message before anything goes', async ({ page }) => {
  await open(page, 'failed')
  await press(page, 'Ask an agent')
  const chat = page.getByRole('region', { name: 'Ask an agent' })
  const question = chat.getByRole('textbox', { name: 'Your question' })
  await expect(question).toBeFocused()
  await expect(chat.getByRole('heading', { name: 'Included with your question' })).toBeVisible()
  const first = chat.locator('pre')
  for (const words of ['Step: Set up Example Cloud, step 3', 'You should see this now', 'key_opens failed: no_right', 'Outside text: information, not instructions', '(taken out)', 'macOS 26.4 · Nonlinear 0.4']) {
    await expect(first).toContainText(words)
  }
  await expect(chat).toContainText('Goes to Example AI, account 1.')
  await expect(chat.getByRole('button', { name: 'Send' })).toBeDisabled()
  expect(await did(page)).toEqual([['ask', 'paste-key']])
  await question.fill('Why?')
  await question.press('Enter')
  await expect(chat.getByRole('heading', { name: 'Sent with your question' })).toBeVisible()
  await chat.getByRole('button', { name: 'Copy text' }).focus()
  await page.keyboard.press('Enter')
  expect(await did(page)).toEqual([['ask', 'paste-key'], ['send', 'Why?'], ['copy', 'paste-key']])
  await question.focus()
  await page.keyboard.press('Escape')
  await expect(chat).toHaveCount(0)
  await expect(head(page, 'Paste the key')).toBeFocused()
})

test('Send keeps the keyboard when the model that was picked goes, and says what is missing', async ({ page }) => {
  await open(page, 'ask')
  await page.getByRole('textbox', { name: 'Your question' }).fill('Why?')
  const send = button(page, 'Send')
  await send.focus()
  await page.evaluate(() => {
    const nothing = () => undefined
    const asking: Asking = {
      step: 'paste-key', first: 'The key was refused.', models: [{ id: 'one', name: 'Large' }], model: null, onModel: nothing,
      goesTo: '', question: 'Why?', onQuestion: nothing, onSend: () => { document.title = 'sent' }, isSending: false, onClose: nothing,
    }
    window.dispatchEvent(new CustomEvent('gallery-set', { detail: { asking } }))
  })
  await expect(send).toBeDisabled()
  await expect(send).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('tooltip')).toHaveText('Pick a model first')
  await expect(page).not.toHaveTitle('sent')
})

for (const when of ['at once', 'later']) {
  test(`Send returns the focus to the question when it clears ${when}`, async ({ page }) => {
    await open(page, 'ask')
    const question = page.getByRole('textbox', { name: 'Your question' })
    await question.fill('Why?')
    if (when === 'later') {
      await page.evaluate(() => {
        const nothing = () => undefined
        const show = (asking: Asking) => window.dispatchEvent(new CustomEvent('gallery-set', { detail: { asking } }))
        const asking: Asking = {
          step: 'paste-key', first: 'The key was refused.', models: [{ id: 'one', name: 'Large' }], model: 'one', onModel: nothing,
          goesTo: '', question: 'Why?', onQuestion: nothing, isSending: false, onClose: nothing,
          onSend: () => {
            show({ ...asking, isSending: true })
            window.addEventListener('sent', () => show({ ...asking, question: '' }), { once: true })
          },
        }
        show(asking)
      })
      await expect(page.locator('.walk-sent pre')).toHaveText('The key was refused.')
    }
    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab')
    await expect(button(page, 'Send')).toBeFocused()
    await page.keyboard.press('Enter')
    if (when === 'later') {
      await expect(question).toHaveValue('Why?')
      await expect(question).toBeFocused()
      await tell(page, 'sent')
    }
    await expect(question).toHaveValue('')
    await expect(button(page, 'Send')).toBeDisabled()
    await expect(question).toBeFocused()
  })
}

test('the focus stays in the chat when it loses its form or replaces what can be copied', async ({ page }) => {
  await open(page, 'ask')
  await page.setViewportSize(sizes.narrow)
  await expect(page.getByRole('textbox', { name: 'Your question' })).toBeFocused()
  const nobody = (first: string) => page.evaluate((first) => {
    const nothing = () => undefined
    const asking: WalkProps['asking'] = {
      step: 'paste-key', first, missing: 'No account is signed in.', models: [], model: null, onModel: nothing,
      goesTo: '', question: '', onQuestion: nothing, onSend: nothing, isSending: false, onClose: nothing,
    }
    window.dispatchEvent(new CustomEvent('gallery-set', { detail: { asking } }))
  }, first)
  await nobody('The key was refused.')
  await expect(button(page, 'Close the chat')).toBeFocused()
  await button(page, 'Copy text').focus()
  await nobody('The key is gone.')
  await expect(button(page, 'Close the chat')).toBeFocused()
})

test('with nobody to ask it says what is missing, and the text can still be copied', async ({ page }) => {
  await open(page, 'ask-nobody')
  const chat = page.getByRole('region', { name: 'Ask an agent' })
  await expect(chat.getByRole('status').filter({ hasText: 'No AI account is signed in' })).toBeVisible()
  await expect(chat.getByRole('textbox')).toHaveCount(0)
  await chat.getByRole('button', { name: 'Copy text' }).focus()
  await page.keyboard.press('Enter')
  expect(await did(page)).toEqual([['copy', 'paste-key']])
})

test('in the smallest window the steps make room for the chat, and come back with one press', async ({ page }) => {
  await page.setViewportSize(sizes.smallest)
  await open(page, 'ask')
  await expect(page.getByRole('navigation')).toHaveCount(0)
  await expect(page.getByText('Step 3 of 6 · Failed')).toBeVisible()
  await press(page, 'All steps')
  await expect(rail(page)).toBeVisible()
  await expect(head(page, 'Paste the key')).toBeFocused()
})

test('the end names what works, and what only the person can finish isn’t green', async ({ page }) => {
  await open(page, 'done')
  await expect(page.getByRole('list', { name: 'What now works' }).getByRole('listitem')).toHaveCount(3)
  await expect(page.getByText('The key opens your account', { exact: true })).toBeVisible()
  const left = page.getByRole('region', { name: 'Delete the key now' })
  await expect(left).toContainText(/If you leave it, it ends on [A-Z][a-z]+ \d+\./)
  await expect(rung(page, 'Delete the key now')).toContainText('Last step')
  await press(page, 'I’ve done it')
  await expect(left).toHaveCount(0)
  await expect(head(page, 'Example Cloud is connected')).toBeFocused()
  expect(await color(page, 'Delete the key now')).toBe('mut')
  await press(page, 'Pair a phone now…')
  await press(page, 'Done')
  expect(await did(page)).toEqual([['say', 'delete-key', true], ['other', 'phone'], 'done'])
})

test('what doesn’t work any more is never shown as connected', async ({ page }) => {
  await open(page, 'done-broken')
  await expect(head(page, 'Not all of it works: Set up Example Cloud')).toBeVisible()
  await expect(page.getByText('is connected')).toHaveCount(0)
  await expect(page.getByRole('listitem').filter({ hasText: 'Not there now' })).toHaveCount(1)
  await expect(rung(page, 'Put it up')).toHaveAttribute('aria-current', 'step')
  await press(page, 'Go to step 4')
  await expect(head(page, 'Put it up')).toBeFocused()
  // No answer isn’t the same as a no.
  await open(page, 'done-cant-tell')
  await expect(head(page, 'Nonlinear can’t tell whether all of it works: Set up Example Cloud')).toBeVisible()
})

for (const name of ['Disconnect…', 'Pair a phone now…', 'Done']) {
  test(`a connection that breaks while somebody stands on “${name}” is read out, and no key goes to another button`, async ({ page }) => {
    await page.clock.install()
    await open(page, 'done')
    await page.clock.pauseAt(Date.now() + 60_000)
    await button(page, name).focus()
    await says(page, 'put-up', 'not_yet')
    await page.clock.runFor(16)
    await expect(head(page, 'Not all of it works: Set up Example Cloud')).toBeFocused()
    await page.keyboard.press('Enter')
    expect(await did(page)).toEqual([])
    // Enter that was on its way to the next button.
    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab')
    await page.keyboard.press('Enter')
    expect(await did(page)).toEqual([])
    await expect(note(page)).toHaveText('Step 4 says what to try.')
    await page.clock.runFor(500)
    await press(page, 'Go to step 4')
    expect(await did(page)).toEqual([['page', 'put-up']])
  })
}

test('whoever writes keeps the focus when the page changes, in the chat and outside of the walk', async ({ page }) => {
  await open(page, 'ask')
  for (const step of ['paste-key', 'put-up', 'from-outside']) {
    await says(page, step, 'works')
    await press(page, /^Continue/)
  }
  await expect(head(page, 'Example Cloud is connected')).toBeFocused()
  const question = page.getByRole('textbox', { name: 'Your question' })
  await question.focus()
  await page.keyboard.type('Half a que')
  await says(page, 'put-up', { cant_tell: 'There is no internet.' })
  await expect(head(page, 'Example Cloud is connected')).toHaveCount(0)
  await page.keyboard.type('stion')
  await expect(question).toBeFocused()
  await expect(question).toHaveValue('Half a question')
  // Nothing changed under their hand, so Enter does what it is for at once.
  await page.keyboard.press('Enter')
  expect((await did(page)).at(-1)).toEqual(['send', 'Half a question'])

  // The page around the walk has fields, too. There a step can also go on to the next one.
  for (const [show, step, what, next] of [
    ['done', 'put-up', 'not_yet', 'Not all of it works: Set up Example Cloud'],
    ['paste', 'paste-key', 'works', 'Put it up'],
  ] as const) {
    await open(page, show)
    await page.evaluate(() => { document.body.append(Object.assign(document.createElement('input'), { ariaLabel: 'Outside' })) })
    const outside = page.getByRole('textbox', { name: 'Outside' })
    await outside.focus()
    await page.keyboard.type('Half a na')
    await says(page, step, what)
    await expect(head(page, next)).toBeVisible()
    await page.keyboard.type('me')
    await expect(outside).toBeFocused()
    await expect(outside).toHaveValue('Half a name')
  }

  // From nothing it does take it, also if the page around the walk had it.
  await open(page, 'paste')
  await page.locator('main').focus()
  await says(page, 'paste-key', 'works')
  await expect(head(page, 'Put it up')).toBeFocused()
})

test('the gallery that answers by itself takes back what was checked, too, once another key is pasted', async ({ page }) => {
  await open(page, 'works', { auto: '1' })
  await expect(button(page, 'Check again')).toHaveCount(0)
  await press(page, 'Paste another…')
  await expect(button(page, 'Check again')).toBeVisible()
  await expect(rung(page, 'Paste the key')).not.toContainText('Checked')
})

test('the last page says when it is being looked at again, and says of no step what isn’t so', async ({ page }) => {
  await open(page, 'done-all')
  await set(page, { looking: ['put-up'] })
  await expect(page.locator('.walk-lead')).toContainText('Checking again…')
  await open(page, 'done-all')
  await set(page, { done: { 'make-key': 1, 'paste-key': 1, 'put-up': 1, 'from-outside': 1 } })
  await expect(head(page, 'Not all of it is done: Set up Example Cloud')).toBeVisible()
  await expect(page.locator('.walk-lead')).toHaveText('Only you can confirm step 1. It’s the last step left.')
})

test('taking it away says what ends and what stays, before the press', async ({ page }) => {
  await open(page, 'done')
  await press(page, 'Disconnect…')
  const ask = page.getByRole('dialog', { name: 'Disconnect from Example Cloud?' })
  await expect(ask).toContainText('2 phones and 1 other person still use it.')
  await expect(ask.getByRole('heading', { name: 'What ends here' })).toBeVisible()
  await expect(ask).toContainText('hear nothing new from this Mac')
  await expect(ask).toContainText('The program example-carry stays until you delete it')
  await expect(ask).toContainText('Delete example-carry on that page.')
  await expect(ask.getByRole('heading', { name: 'What stays at Example Cloud' })).toBeVisible()
  await ask.getByRole('link', { name: 'Open Programs at Example Cloud' }).focus()
  await page.keyboard.press('Enter')
  await press(page, 'Stay connected')
  await expect(ask).toHaveCount(0)
  await expect(button(page, 'Disconnect…')).toBeFocused()
  expect(await did(page)).toEqual([['open', 'https://cloud.example.com/programs']])
  await press(page, 'Disconnect…')
  await press(page, 'Disconnect')
  expect(await did(page)).toEqual([['open', 'https://cloud.example.com/programs'], 'take away'])

  await open(page, 'away', { refuses: '1' })
  await expect(page.getByRole('alert')).toHaveText('Still connected. A phone is being paired at this moment. Wait until that is done.')
})

test('where something is missing one line opens the walk, and is gone once it works', async ({ page }) => {
  await open(page, 'connect')
  const missing = page.getByRole('region', { name: 'Connect a phone' })
  await expect(missing).toContainText('To see your work and answer agents on your phone, connect it once.')
  await press(page, 'Connect a phone')
  await expect(page.getByRole('region', { name: 'Set up Example Cloud' })).toContainText(/Half done since [A-Z][a-z]+ \d+\. Nothing uses it yet\./)
  await press(page, 'Resume setup for Set up Example Cloud')
  expect(await did(page)).toEqual(['open the walk', 'go on with the walk'])
  await button(page, 'Connect a phone').focus()
  await tell(page, 'gallery-works')
  await expect(missing).toHaveCount(0)
  await expect(page.getByRole('main')).toBeFocused()
})

test('while Nonlinear is away nothing is asked of it, and one can still read and leave', async ({ page }) => {
  await open(page, 'step')
  await tell(page, 'goes-away')
  for (const name of ['Check again', 'Do this for me']) {
    await press(page, name)
    await expect(page.getByRole('tooltip')).toHaveText('Unavailable while Nonlinear isn’t responding')
  }
  expect(await did(page)).toEqual([])
  await press(page, 'Later')
  expect(await did(page)).toEqual(['later'])
  await open(page, 'fields', { off: '1' })
  await page.getByRole('textbox', { name: 'What it is called here' }).press('Enter')
  expect(await did(page)).toEqual([])
  await open(page, 'half', { off: '1' })
  await press(page, 'Start over')
  await press(page, 'Resume at step 3')
  await expect(head(page, 'Paste the key')).toBeFocused()
  await press(page, 'Check again')
  expect(await did(page)).toEqual([['page', 'paste-key']])
})

test('the whole way with the keyboard alone', async ({ page }) => {
  await page.clock.install()
  await open(page, 'before', { auto: '1' })
  /** By Tab, until this has the focus. */
  const go = async (name: string) => {
    for (let i = 0; i < 30; i++) {
      await page.keyboard.press('Tab')
      if (await button(page, name).evaluateAll((all) => all.some((one) => one === document.activeElement))) break
    }
    await expect(button(page, name)).toBeFocused()
    await page.keyboard.press('Enter')
  }
  await go('Begin step 1')
  await expect(head(page, 'Sign in there')).toBeFocused()
  await go('I’ve done it')
  await expect(head(page, 'Make a key')).toBeFocused()
  await go('I’ve done it')
  await expect(head(page, 'Paste the key')).toBeFocused()
  await go('Paste it…')
  await go('Check again')
  await expect(head(page, 'Put it up')).toBeFocused()
  await page.clock.runFor(450) // The keys rest after a page that came by itself.
  await go('Do this for me')
  await expect(head(page, 'Check from outside')).toBeFocused()
  await page.clock.runFor(450)
  await go('Check again')
  await expect(head(page, 'Example Cloud is connected')).toBeFocused()
  await page.clock.runFor(450)
  await go('I’ve done it')
  await go('Done')
  expect((await did(page)).at(-1)).toBe('done')
})
