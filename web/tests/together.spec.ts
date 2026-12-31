import { join } from 'node:path'
import type { Page } from '@playwright/test'
import { expect, expectBigEnough, expectNoBarriers, expectWellMade, looks, picture, test } from './nonlinear.ts'

// The real page of an issue, two real lists, the crew and the trash inside the window: what the screens and the frame
// around them do to each other. They are in src/screens/shell/made-up/real.tsx.

test.use({ issues: 60 })

const path = (page: Page) => new URL(page.url()).pathname
/** As the app leads the window somewhere. */
const lead = (page: Page, address: string) =>
  page.evaluate((detail) => window.dispatchEvent(new CustomEvent('nonlinear:go', { cancelable: true, detail })), address)
const fact = (page: Page, name: string) => page.locator(`[data-fact=${name}] .picker-button`)
/** Keys can rest for 0.4 seconds after something moved. By the clock of the page, and a few
    pictures later, however slowly the computer draws them. */
const rested = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((done) => {
        const began = performance.now()
        let left = 5
        const next = () => {
          left -= 1
          if (left > 0 || performance.now() - began < 450) requestAnimationFrame(next)
          else done()
        }
        next()
      }),
  )
/** "New issue" is open, and nothing was written into it. Only once its field has the focus does
    Esc close it. */
async function closesNew(page: Page, what?: string) {
  await expect(page.getByRole('dialog', { name: 'New issue' }), what).toBeVisible()
  const title = page.getByRole('textbox', { name: 'Title' })
  await expect(title, what).toBeFocused()
  await expect(title, what).toHaveValue('')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog'), what).toHaveCount(0)
}

/** The keys that got past everything in the page, where the shortcut for Esc listens. */
const hears = (page: Page) =>
  page.evaluate(() => {
    const heard: string[] = []
    Object.assign(window, { heard })
    window.addEventListener('keydown', ({ key, defaultPrevented }) => {
      if (!defaultPrevented) heard.push(key)
    })
  })
const heard = (page: Page) => page.evaluate(() => (window as unknown as { heard: string[] }).heard)

test('at a value of an issue a letter opens its list, and is no shortcut and no change', async ({ openWindow }) => {
  const page = await openWindow({ shows: 'shell', path: '/real/issue' })
  const [status, priority] = [fact(page, 'status'), fact(page, 'priority')]
  await expect(status).toHaveText('In progress')
  // "Canceled", "High" and "Low" begin with these. An agent has this issue, and nobody is asked
  // whether to end its claim. C alone would be a new issue.
  for (const [value, stands, key, choice] of [
    [status, 'In progress', 'c', 'Canceled'], [status, 'In progress', 'Shift+C', 'Canceled'],
    [priority, 'Urgent', 'h', 'High'], [priority, 'Urgent', 'Shift+L', 'Low'],
  ] as const) {
    await value.focus()
    await page.keyboard.press(key)
    await expect(page.getByRole('option', { name: choice }), key).toBeFocused()
    await expect(page.locator('.veil'), key).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(page.locator('.pop'), key).toHaveCount(0)
    await expect(value, key).toBeFocused()
    await expect(value, key).toHaveText(stands)
    await rested(page)
  }
  expect(path(page)).toBe('/real/issue')
  // Beside it G and I are the window's again.
  await page.locator('main').focus()
  await page.keyboard.press('g')
  await page.keyboard.press('i')
  await expect.poll(() => path(page)).toBe('/inbox')
})

test('on a line of the real lists C and G are the window’s', async ({ openWindow }) => {
  const page = await openWindow({ shows: 'shell', path: '/real/list' })
  for (const [address, role] of [['/real/list', 'row'], ['/real/panes', 'option']] as const) {
    await lead(page, address)
    const line = page.locator(`[role=${role}]:not([aria-disabled=true])`).nth(1)
    await line.focus()
    await rested(page)
    await page.keyboard.press('c')
    await closesNew(page, address)
    expect(path(page)).toBe(address)
    // Its own keys have A for the owner of an issue. After G it leads to all issues.
    await line.focus()
    await rested(page)
    await page.keyboard.press('g')
    await page.keyboard.press('a')
    await expect.poll(() => path(page), address).toBe('/team/TST/issues')
    await expect(page.locator('.pop')).toHaveCount(0)
  }
})

test('Esc on the page of an issue closes what is open there, and doesn’t also go back', async ({ openWindow }) => {
  const page = await openWindow({ shows: 'shell', path: '/real/issue' })
  await hears(page)
  const button = (name: string | RegExp) => page.getByRole('button', { name }).first()
  for (const [what, opens] of [
    ['the title', button(/^Two agents can/)],
    ['the description', button('Change the description')],
    ['a new line', button('Add requirement')],
    ['a tick', button(/isn’t marked as met\. Mark as met/)],
    ['the menu', button(/^More about TST/)],
    ['a value', fact(page, 'status')],
  ] as const) {
    await opens.click()
    await expect(page.locator('.pop, .issue-page input:focus, .issue-page textarea:focus').first(), what).toBeVisible()
    await rested(page)
    await page.keyboard.press('Escape')
    await expect(page.locator('.pop'), what).toHaveCount(0)
    await expect(opens, what).toBeFocused()
    expect(await heard(page), what).toEqual([])
  }
  await page.getByRole('main').focus()
  await page.keyboard.press('Escape')
  expect(await heard(page)).toEqual(['Escape'])
})

test('a menu that is open while the window goes elsewhere closes, and leaves the focus on the screen', async ({ openWindow }) => {
  const page = await openWindow({ shows: 'shell', path: '/team/TST/issues' })
  const hasFocus = () => page.evaluate(() => document.activeElement?.id === 'content' || document.activeElement?.closest('main') !== null)
  for (const opens of ['.issue-head-menu button', '[data-fact=status] .picker-button', '[data-fact=labels] button']) {
    const line = page.locator('[role=row][data-key=TST-3]')
    await line.focus()
    await lead(page, '/real/issue')
    await expect(page.getByRole('main')).toBeFocused()
    await rested(page)
    await page.locator(opens).first().focus()
    await page.keyboard.press('Enter')
    await expect(page.locator('.pop'), opens).toBeVisible()
    await page.keyboard.press('Meta+[')
    await expect.poll(() => path(page)).toBe('/team/TST/issues')
    await expect(page.locator('.pop'), opens).toHaveCount(0)
    await expect(line, opens).toBeFocused()
  }
  await lead(page, '/real/list')
  await page.locator('.issue-row').nth(1).focus()
  await rested(page)
  await page.keyboard.press('s')
  await expect(page.locator('.pop')).toBeVisible()
  await lead(page, '/inbox')
  await expect(page.locator('.pop')).toHaveCount(0)
  await expect.poll(hasFocus).toBe(true)
})

/** What the window should find again on each screen, the last of its kind: a line that can't have
    the focus itself, only the link or the buttons in it. */
const places = [
  ['/real/issue', 'a tie', '.issue-other-link'],
  ['/real/issue', 'a comment', '.issue-said button'],
  ['/real/crew', 'an agent', '.crew-line'],
  ['/real/trash', 'something thrown away', '.thrown-line button'],
] as const

for (const size of ['usual', 'least'] as const) {
  test(`whoever comes back to a real screen has the focus on their line again: ${size}`, async ({ openWindow }) => {
    const page = await openWindow({ shows: 'shell', path: places[0][0], size })
    await expect(page.locator('main .issue-page')).toBeVisible()
    for (const [address, what, at] of places) {
      await lead(page, address)
      await expect.poll(() => path(page), what).toBe(address)
      const one = page.locator(`main ${at}`).last()
      await one.focus()
      const key = await one.evaluate((it) => it.closest<HTMLElement>('[data-key]')?.dataset['key'] ?? '')
      await rested(page)
      await lead(page, '/inbox')
      await expect(page.getByRole('main'), what).toBeFocused()
      await page.keyboard.press('Meta+[')
      await expect.poll(() => path(page), what).toBe(address)
      // The line and not what has the focus in it: the box of a tick is drawn, and the real one can't be seen.
      const line = page.locator(`main li[data-key="${key}"]:focus-within`)
      await expect(line, what).toHaveCount(1)
      await expect(line, what).toBeInViewport({ ratio: 0.9 })
    }
  })

  test(`whoever comes back to the page of an issue finds it as far down as it was: ${size}`, async ({ openWindow }) => {
    const page = await openWindow({ shows: 'shell', path: '/real/issue', size })
    // What stands at the right only scrolls in a small window.
    const all = [['.issue-page', 500], ...(size === 'least' ? [['.issue-aside', 40] as const] : [])] as const
    for (const [box, top] of all) {
      await page.locator(box).evaluate((one, to) => { one.scrollTop = to }, top)
      expect(await page.locator(box).evaluate((one) => one.scrollTop), box).toBe(top)
    }
    await rested(page)
    await lead(page, '/inbox')
    await expect.poll(() => path(page)).toBe('/inbox')
    await rested(page)
    await page.keyboard.press('Meta+[')
    await expect(page.locator('.issue-page')).toBeVisible()
    for (const [box, top] of all) await expect.poll(() => page.locator(box).evaluate((one) => one.scrollTop), box).toBe(top)
  })
}

test('only what scrolls has a place that the window keeps, and no two have the same name', async ({ openWindow }) => {
  const page = await openWindow({ shows: 'shell', path: '/real/issue' })
  // The address changes first, and the page from before stands there for one more picture. So this
  // waits for what only the new one has.
  for (const [address, its] of [
    ['/real/issue', '.issue-page'], ['/real/list', '[aria-label="Real issues"]'], ['/real/panes', '[aria-label="Lines"]'], ['/team/TST/issues', '[aria-label="Issues"]'],
  ] as const) {
    await lead(page, address)
    await expect.poll(() => path(page)).toBe(address)
    await expect(page.locator(`main ${its}`)).toBeVisible()
    // In one step: `evaluateAll` finds them first and asks them later, and one that has gone by
    // then says that it doesn't scroll.
    const places = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('main [data-place]')].map((one) => (
      { name: one.dataset['place'], scrolls: /auto|scroll/.test(getComputedStyle(one).overflowY) })))
    expect(places.filter(({ scrolls }) => !scrolls), address).toEqual([])
    expect(new Set(places.map(({ name }) => name)).size, address).toBe(places.length)
  }
})

const shots = process.env['SHOTS']
for (const { name, ...look } of looks) {
  for (const [what, address] of [['issue', '/real/issue'], ['list', '/real/list'], ['panes', '/real/panes']] as const) {
    test(`${what} inside the window: ${name}`, async ({ openWindow }) => {
      const page = await openWindow({ shows: 'shell', path: address, ...look })
      await expect(page.locator('main [role=row], main [role=option], main .issue-page').first()).toBeVisible()
      if (shots !== undefined) {
        // Before the checks, which scroll in it.
        await picture(page, join(shots, `${what}-${name.replaceAll(/\W+/g, '-')}.png`))
        if (look.size === 'usual') {
          await page.setViewportSize({ width: 1000, height: 700 })
          await rested(page)
          await picture(page, join(shots, `${what}-${name.replaceAll(/\W+/g, '-')}-1000.png`))
        }
      }
      if (what === 'issue') {
        // Its buttons reach over their part by a few pixels, so that their words end where the
        // others do. Nothing is cut off by that, but `expectNothingCutOff` can't tell.
        await expectNoBarriers(page)
        await expectBigEnough(page)
        expect(await page.locator('.issue-page').evaluate((one) => one.scrollWidth - one.clientWidth)).toBe(0)
      } else {
        await expectWellMade(page)
      }
    })
  }
}
