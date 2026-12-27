import { expect, test } from '@playwright/test'
import { openGallery } from './gallery.ts'

// With the real clock. The other tests of the issues let the clock of the page stand still, and
// then the page has always drawn an agent's change before React Aria asks where the focus goes
// back to. Here the two race, as they do for somebody at the keyboard: a menu is closed by
// hand, and a few milliseconds later an agent finishes or moves its card. A list of React Aria
// takes the focus that comes back, and can hand it to the next card by itself then. Whichever
// way it goes, the rest of a word may not change another issue than the one of the menu.
//
// A test like this can pass by luck on code that is wrong: before the mend about every second
// try went wrong. On code that is right, a card that was finished can only be changed if the
// Mac is so slow that the first key comes after the pause of 0.4 seconds, or two keys lie that
// far apart. Then the keys are rightly heard again. Such a try says nothing, so it is made
// again, and it never fails the test.

// `window.gallery` is what the gallery page of the issues keeps for the tests, see issues.spec.ts.

/** In milliseconds. Well below the pause, so that a try that counts is one where the keys rest. */
const SOON = 250

test.use({ viewport: { width: 1280, height: 1000 } })

for (const [what, to] of [['finishes', 7], ['moves', 5]] as const) {
  for (const how of ['Esc', 'a choice'] as const) {
    test(`a menu closed with ${how} while an agent ${what} its card: what is typed then changes no other issue`, async ({ page }) => {
      for (const wait of [0, 3, 5, 10, 20]) {
        let counts = false
        for (let again = 0; again < 4 && !counts; again++) {
          await openGallery(page, { only: 'issues', layout: 'board' })
          await page.locator('[data-issue="TST-17"]').focus()
          await page.keyboard.press('p')
          await expect(page.getByRole('menu', { name: 'Priority of TST-17' })).toBeVisible()
          await expect.poll(() => page.evaluate(() => document.activeElement?.closest('[role=menu]') !== null)).toBe(true)
          // In one go, so that only these few milliseconds lie between the two.
          await page.evaluate(async ([how, wait, to]) => {
            if (how === 'Esc') {
              const given = { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }
              document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', given))
              document.activeElement?.dispatchEvent(new KeyboardEvent('keyup', given))
            } else {
              const lines = [...document.querySelectorAll<HTMLElement>('[role=menuitemradio]')]
              lines.find((one) => one.textContent.includes('Low'))?.click()
            }
            if (wait > 0) await new Promise((done) => setTimeout(done, wait))
            const changes = [{ field: 'status', from: null, to }]
            window.dispatchEvent(new CustomEvent('gallery-edit', { detail: [{ what: { issue: 'TST-17' }, changes }] }))
            // When the agent's change came, and when each key after it.
            const times = [performance.now()]
            window.addEventListener('keydown', () => times.push(performance.now()), true)
            Object.assign(window, { times })
            // Until the focus is somewhere again, as it is before anybody can press the next key.
            await new Promise((done) => setTimeout(done, 100))
          }, [how, wait, to] as const)
          // A card that only moved has the focus where it stands now.
          const there = page.locator('section', { has: page.getByRole('heading', { name: /^In review/ }) }).locator('[data-issue="TST-17"]')
          if (what === 'moves') await expect(there, `the focus after ${String(wait)} ms`).toBeFocused()
          // "s", "canceled", Enter would cancel whatever has the focus.
          await page.keyboard.type('scanceled', { delay: 60 })
          await page.keyboard.press('Enter')
          // Nothing to wait for: it is about what does not happen.
          await page.waitForTimeout(200)
          const times = await page.evaluate(() => (window as unknown as { times: number[] }).times)
          const apart = times.slice(1).map((time, i) => time - (times[i] ?? time))
          // For a card that moved nothing rests, so every try counts.
          counts = what === 'moves' || Math.max(...apart) < SOON
          if (!counts) continue
          const sent = await page.evaluate(() => window.gallery.sent.flatMap((edits) => edits.map(({ what }) => ('issue' in what ? what.issue : '?'))))
          expect(sent.filter((issue) => issue !== 'TST-17'), `changed after ${String(wait)} ms`).toEqual([])
          expect(await page.evaluate(() => window.gallery.opened), `opened after ${String(wait)} ms`).toEqual([])
        }
        if (!counts) test.info().annotations.push({ type: 'says nothing', description: `${String(wait)} ms: the keys came too slowly four times` })
      }
    })
  }
}
