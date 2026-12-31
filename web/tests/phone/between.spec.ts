import { expect, test, type Page } from '@playwright/test'
import { heldIn, middle, pointAt, press as pressHere } from '../gallery.ts'
import { asked, expectMadeForAPhone, looks, meanwhile, open, press, readSheet, tap } from './phone.ts'

// What stands between the phone and the Mac: asleep, no internet, used up, both values, gone.

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true })
const band = (page: Page) => page.locator('.band')

for (const { name, ...look } of looks) {
  test(`${name}: the bars, what comes up from them, both values and the end`, async ({ page }) => {
    const said: string[] = []
    for (const show of ['PhoneAsleep', 'PhoneOffline', 'PhoneUsedUp', 'PhoneRefused']) {
      await test.step(show, async () => {
        said.push(...(await open(page, show, look)))
        await expectMadeForAPhone(page, look)
        await tap(page, band(page))
        await expect(page.getByRole('dialog')).toBeVisible()
        await expectMadeForAPhone(page, look, '.sheet-frame')
      })
    }
    said.push(...(await open(page, 'PhoneBoth', look)))
    await expect(page.getByRole('alertdialog')).toBeVisible()
    await expectMadeForAPhone(page, look, '.sheet-frame')
    said.push(...(await open(page, 'PhoneGone', look)))
    await expectMadeForAPhone(page, look)
    expect(said).toEqual([])
  })
}

test('the Mac sleeps: since when, what works, what comes later, and what waits', async ({ page }) => {
  await open(page, 'PhoneAsleep')
  await expect(band(page)).toContainText(/Last connected to your Mac (yesterday )?at \d+:\d\d [AP]M/)
  await expect(band(page)).toContainText('2 things are waiting for your Mac')
  await tap(page, band(page))
  const sheet = page.getByRole('dialog', { name: 'Your Mac is asleep or offline' })
  await expect(sheet).toContainText('Your agents don’t work while your Mac sleeps.')
  await expect(sheet).toMatchAriaSnapshot(`
    - dialog "Your Mac is asleep or offline":
      - heading "Your Mac is asleep or offline" [level=2]
      - paragraph
      - heading "Available now" [level=3]
      - list:
        - listitem: Read, answer, accept, send back
        - listitem: Write, edit and create issues
      - heading "Available later" [level=3]
      - list:
        - listitem: News from your agents
        - listitem: Pictures you haven’t opened here yet
      - heading "2 things are waiting for your Mac" [level=3]
      - list:
        - listitem:
          - strong: Your answer to agent-d
        - listitem:
          - strong: Your comment
      - paragraph: Your Mac picks them up automatically when it reconnects. You can close the app.
      - button "Close"
  `)
  // It was sent, so nobody knows whether it arrived.
  await expect(sheet.getByText(/^Sent (yesterday )?at/)).toHaveCount(2)
  await expect(sheet.getByRole('button', { name: /Undo/ })).toHaveCount(0)
  await tap(page, button(page, 'Close'))
  await expect(sheet).toHaveCount(0)
})

test('no internet: what waits can be taken back, because no send was tried', async ({ page }) => {
  await open(page, 'PhoneOffline')
  await expect(band(page)).toContainText('No internet')
  await expect(band(page)).toContainText(/As of .*\. 2 things wait to be sent/)
  await tap(page, band(page))
  await press(page, button(page, 'Undo: A new issue'))
  await expect(page.locator('.all-waits > li')).toBeFocused()
  await expect(page.getByRole('heading', { name: '1 thing waits to be sent' })).toBeVisible()
  await expect(page.getByRole('dialog')).toContainText('It goes out when the internet is back and Nonlinear is open. Nothing is sent twice.')
  await expect.poll(() => asked(page)).toEqual(['takeBack w3'])
  await press(page, button(page, 'Undo: Your comment'))
  await expect(page.getByRole('dialog')).toBeFocused()
  // The words of the new issue are a draft again, and those of the comment stand in their field.
  await page.evaluate(() => { window.location.hash = 'new' })
  await expect(page.getByRole('textbox', { name: 'Title' })).toHaveValue('Show the time of the last backup in the menu bar')
})

test('the allowance is used up: until when, and that nothing is lost', async ({ page }) => {
  await open(page, 'PhoneUsedUp')
  await expect(band(page)).toContainText(/Nothing new until \d+(:\d\d)? [AP]M/)
  await expect(band(page)).toContainText('Today’s free allowance is used up')
  await tap(page, band(page))
  await expect(page.getByRole('dialog')).toContainText('It costs nothing, and nothing is lost.')
})

test('while the Mac is there no bar says anything', async ({ page }) => {
  await open(page, 'PhoneWaits')
  await expect(band(page)).toHaveCount(0)
})

test('a no of the Mac is said with its reason, and can be tried again or let go', async ({ page }) => {
  await open(page, 'PhoneRefused')
  await expect(band(page)).toContainText('Your Mac didn’t accept 1 thing')
  await expect(page.getByText('Your answer to agent-d wasn’t accepted')).toBeVisible()
  await tap(page, band(page))
  await expect(page.getByRole('dialog')).toContainText('agent-d is retired, so nobody reads this any more.')
  await tap(page, button(page, /^Try again/))
  await tap(page, button(page, /^Discard/))
  await expect.poll(() => asked(page)).toEqual(['again w2', 'letGo w2'])
})

test('two changed the same thing: neither goes without a word', async ({ page }) => {
  await open(page, 'PhoneBoth')
  const ask = page.getByRole('alertdialog', { name: 'agent-a changed the priority before your change came in' })
  await expect(ask).toContainText('You changed it at 3:20 PM, without internet. Which version should you keep?')
  await tap(page, ask.getByRole('button', { name: /^Keep High/ }))
  await expect.poll(() => asked(page)).toEqual(['both theirs'])
  await open(page, 'PhoneBoth')
  await tap(page, button(page, 'Later'))
  await expect.poll(() => asked(page)).toEqual(['both later'])
})

test('a phone that was canceled says so, and how it comes back', async ({ page }) => {
  await open(page, 'PhoneGone')
  await expect(page.getByRole('main')).toMatchAriaSnapshot(`
    - main:
      - heading "This phone was disconnected on your Mac" [level=1]
      - paragraph: Nonlinear cleared its data from this phone. Your Mac still has everything it received. Unsent changes are lost.
      - paragraph: "To pair this phone again, open Preferences on your Mac, choose Phones, then Add a phone."
      - link "Pair again"
  `)
})

test('a press beside a sheet that has just come up by itself doesn’t close it', async ({ page }) => {
  await page.clock.install()
  const said = await open(page, 'PhoneWaits')
  await page.clock.pauseAt(Date.now() + 60_000)
  const ask = page.getByRole('alertdialog')
  for (const gap of [50, 200, 600]) {
    // The pointer rests at the top, far from where the sheet comes up.
    await pointAt(page, page.getByRole('heading', { level: 1 }))
    await page.evaluate(() => { window.location.hash = 'both' })
    await expect(ask).toBeVisible()
    await page.clock.runFor(gap)
    await pressHere(page)
    await page.clock.runFor(100)
    await expect(ask, `pressed ${String(gap)} ms later`).toBeVisible()
    expect(await asked(page)).toEqual([])
    // Whoever has seen it and presses beside it means it.
    await page.clock.runFor(1500)
    await pressHere(page)
    await expect(ask).toHaveCount(0)
    await expect.poll(() => asked(page)).toEqual(['both later'])
    await page.evaluate(() => { (window as unknown as { called: string[] }).called = [] })
    await page.mouse.move(2, 2)
  }
  expect(heldIn(said)).toHaveLength(3)
})

test.describe('with a finger', () => {
  test.use({ hasTouch: true })

  test('a second tap where the sheet’s ground has come up doesn’t close it, a later one does', async ({ page }) => {
    await page.clock.install()
    const said = await open(page, 'PhoneIssue')
    await page.clock.pauseAt(Date.now() + 60_000)
    // Its sheet is low and leaves the button free.
    const at = await middle(button(page, 'Issue actions'))
    const sheet = page.getByRole('dialog')
    await page.touchscreen.tap(at.x, at.y)
    await expect(sheet).toBeVisible()
    // Too late for a double tap, and too early to have seen what lies there now.
    await page.clock.runFor(800)
    await page.touchscreen.tap(at.x, at.y)
    await page.clock.runFor(100)
    await expect(sheet).toBeVisible()
    expect(heldIn(said)).toHaveLength(1)
    await page.clock.runFor(1500)
    await page.touchscreen.tap(at.x, at.y)
    await expect(sheet).toHaveCount(0)
  })
})

test('what waits keeps the focus on its line when it can’t be taken back any more', async ({ page }) => {
  await page.clock.install()
  await open(page, 'PhoneOffline')
  await tap(page, band(page))
  await readSheet(page)
  await button(page, 'Undo: Your comment').focus()
  await meanwhile(page, 'goes out')
  await expect(page.getByRole('button', { name: /^Undo/ })).toHaveCount(0)
  await expect(page.locator('.all-waits > [data-key="w1"]')).toBeFocused()
})

test('the focus stays in the question when the other one changes it again', async ({ page }) => {
  await page.clock.install()
  await open(page, 'PhoneBoth')
  await readSheet(page)
  const ask = page.getByRole('alertdialog')
  await ask.getByRole('button', { name: /^Keep High/ }).focus()
  await meanwhile(page, 'changes it again')
  await expect(ask.getByRole('button', { name: /^Keep Low/ })).toBeVisible()
  await expect(ask).toBeFocused()
})
