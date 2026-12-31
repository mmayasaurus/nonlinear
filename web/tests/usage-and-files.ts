import { expect, type Page } from '@playwright/test'
import { HELD, sayHeld } from './gallery.ts'
import { isOnlySlow } from './said.ts'

// What the tests of "Usage and stats" and of the files of an issue share.

const listening = new WeakSet<Page>()

/** Opens one screen of the gallery as big as the window, and gives back what the page complains
    about. A press that the page held back is printed, so that nobody looks for long why a
    click did nothing. */
export async function openScreen(page: Page, show: string, look: Record<string, string> = {}): Promise<string[]> {
  const said: string[] = []
  if (!listening.has(page)) {
    listening.add(page)
    await sayHeld(page)
    page.on('console', (message) => {
      if (message.text().startsWith(HELD)) console.log(`    ${message.text()}`)
    })
  }
  const hear = (line: string) => said.push(line)
  page.on('console', (message) => { if (!isOnlySlow(message)) hear(`${message.type()}: ${message.text()}`) })
  page.on('pageerror', (error) => hear(`error: ${error.message}`))
  const query = new URLSearchParams({ only: 'usage', show, ...look })
  await page.goto(`http://127.0.0.1:${process.env['GALLERY_PORT'] ?? ''}/gallery.html?${query.toString()}`)
  await expect(page.getByRole('main')).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  return said
}

export const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

/** The words of the messages. */
export const said = (page: Page) => page.locator('.toasts')

/** Which functions the screen has called so far, as the gallery writes them: `onStop 2`. */
export const called = (page: Page) => page.evaluate(() => (window as unknown as { called?: string[] }).called ?? [])

/** The server says something new, as the gallery makes it up: the next file begins to go, the
    numbers of another span come. */
export const goOn = (page: Page) => page.evaluate(() => { window.dispatchEvent(new Event('gallery-next')) })

export const AWAY = 'Unavailable while Nonlinear isn’t responding'

/** Presses each of these by keyboard, which no guard holds back, and says what they called. */
export async function pressAll(page: Page, names: readonly string[]): Promise<string[]> {
  for (const name of names) {
    await button(page, name).focus()
    await page.keyboard.press('Enter')
  }
  return called(page)
}
