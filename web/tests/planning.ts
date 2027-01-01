import { expect, test as plain, type Page } from '@playwright/test'
import type { PlannedProject } from '../src/screens/planning/made-of.ts'
import { expectNoBarriers, HELD, inLooks, sayHeld } from './gallery.ts'
import { isOnlySlow } from './said.ts'
import { expectBigEnough, expectNothingCutOff } from './well-made.ts'

// What the tests of a project's overview, a cycle and the roadmap share. It is always Wednesday,
// December 16, 2026 in them, a quarter to three: the day of the drawings.

/** As Playwright's own, and whatever a page writes into its console fails the test at its end, also
    after its last step. So does an error in it. A press that was held back is no fault. */
export const test = plain.extend<{ hasNoErrors: undefined }>({
  hasNoErrors: [async ({ page }, use) => {
    const said: string[] = []
    page.on('console', (message) => {
      if (!isOnlySlow(message) && !message.text().startsWith(HELD)) said.push(`${message.type()}: ${message.text()}`)
    })
    page.on('pageerror', (error) => said.push(`error: ${error.message}`))
    await use(undefined)
    expect(said, 'what the page wrote into its console').toEqual([])
  }, { auto: true }],
})

const listening = new WeakSet<Page>()

/** Opens one page of the gallery's planning, and gives back what it complains about. */
export async function open(page: Page, show: string, look: Record<string, string> = {}): Promise<string[]> {
  const said: string[] = []
  await page.clock.setFixedTime(new Date(2026, 11, 16, 14, 46))
  if (!listening.has(page)) {
    listening.add(page)
    await sayHeld(page)
    page.on('console', (message) => {
      if (message.text().startsWith(HELD)) console.log(`    ${message.text()}`)
    })
  }
  page.on('console', (message) => { if (!isOnlySlow(message)) said.push(`${message.type()}: ${message.text()}`) })
  page.on('pageerror', (error) => said.push(`error: ${error.message}`))
  // Without its style sheet a page fails in odd ways. On a Mac that is too busy that can happen.
  const missing: string[] = []
  page.on('requestfailed', (request) => missing.push(request.url()))
  const query = new URLSearchParams({ only: 'planning', show, mode: 'light', ...look })
  await page.goto(`http://127.0.0.1:${process.env['GALLERY_PORT'] ?? ''}/gallery.html?${query.toString()}`)
  await expect(page.locator('main :is(.page-head, .issue-head)').first()).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  // The list of issues only finds out how wide it is once it stands there, and changes its rows then.
  await page.evaluate(async () => {
    for (let i = 0; i < 3; i++) await new Promise((go) => { requestAnimationFrame(() => { setTimeout(go) }) })
  })
  expect(missing, 'files that never came').toEqual([])
  return said
}

/** Which functions the page has called so far, as the gallery writes them: `onState paused`. */
export const called = (page: Page) => page.evaluate(() => (window as unknown as { called?: string[] }).called ?? [])

/** The project that the overview shows now. */
export const shown = (page: Page) => page.evaluate(() => (window as unknown as { planning: PlannedProject }).planning)

/** Somebody else changes something: some of the props, as the gallery has them. */
export const others = (page: Page, more: object) =>
  page.evaluate((detail) => { window.dispatchEvent(new CustomEvent('gallery-others', { detail })) }, more)

export const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true })

/** By the keyboard, which no guard holds back. */
export async function enter(page: Page, name: string | RegExp) {
  await button(page, name).focus()
  await page.keyboard.press('Enter')
}

/** Takes a line of the list or the menu that is open, and waits until that has faded away. Until then the
    next one would stand there a second time. */
export async function take(page: Page, name: string | RegExp, role: 'option' | 'menuitem' = 'option') {
  await page.getByRole(role, { name, exact: true }).click()
  await expect(page.locator('[role=listbox], [role=menu]')).toHaveCount(0)
}

const large = { width: 1440, height: 900 }
const small = { width: 960, height: 640 }
export const looks = inLooks([
  { theme: 'fleece', mode: 'light', size: large },
  // The font that needs the most room, in the smallest window.
  { theme: 'black-sheep', mode: 'dark', font: 'lexend', size: small },
] as const)

/** Each of these can be read, fits, and has nothing to complain about. `inside`: what is looked at
    for words that are cut off. */
export async function expectGood(page: Page, { size, ...look }: (typeof looks)[number], shows: readonly string[], inside?: string) {
  await page.setViewportSize(size)
  for (const show of shows) {
    const said = await open(page, show, look)
    await expectNoBarriers(page)
    await expectNothingCutOff(page, show, inside)
    // With a dialog open, nothing behind it can be pressed.
    await expectBigEnough(page, (await page.getByRole('dialog').count()) > 0 ? '[role=dialog]' : 'main')
    expect(said, show).toEqual([])
  }
}

/** The looks for what a page opens: there is the least room for it in the smallest window. */
export const smallLooks = inLooks([
  { theme: 'fleece', mode: 'light', size: small },
  { theme: 'black-sheep', mode: 'dark', font: 'lexend', size: small },
] as const)

/** What is open on the page can be read, and fits. */
export async function expectGoodInside(page: Page, inside = '[role=dialog]') {
  await expect(page.locator(inside).first()).toBeVisible()
  await expectNoBarriers(page, inside)
  await expectNothingCutOff(page, inside, inside)
  await expectBigEnough(page, inside)
}
