import { expect, test, type Page } from '@playwright/test'
import { openGallery } from './gallery.ts'

// What hangs on a card: menus, pickers, questions and small windows. While they are open,
// agents go on working, so the card can move or go away.

const card = (page: Page, id: string) => page.getByRole('group', { name: id, exact: true })
const keys = async (page: Page, ...pressed: string[]) => {
  for (const key of pressed) await page.keyboard.press(key)
}
/** Something happens to the cards that nobody at this window did. */
const happens = (page: Page, what: 'first-last' | 'first-goes' | 'all-back') =>
  page.evaluate((event) => window.dispatchEvent(new Event(event)), `gallery-${what}`)
const status = (page: Page) => page.getByRole('status')
/** After something has closed by itself, the keys rest for a moment. That is in
    typing.spec.ts. Here the page's clock jumps over it. */
const pause = (page: Page) => page.clock.fastForward(500)

test('a key opens a menu on a card, and the keys work from the first moment', async ({ page }) => {
  await openGallery(page)
  await card(page, 'TST-2').focus()
  await keys(page, 's')
  const menu = page.getByRole('menu', { name: 'TST-2' })
  await expect(menu.getByRole('menuitemradio', { name: 'To do' })).toBeFocused()
  await keys(page, 'ArrowDown', 'ArrowDown')
  await expect(menu.getByRole('menuitem', { name: 'Flag it' })).toBeFocused()
  await keys(page, 'Enter')
  await expect(status(page)).toHaveText('Flagged TST-2')
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect(card(page, 'TST-2')).toBeFocused()

  // A choice closes it too, and so does Esc.
  await keys(page, 's', 'ArrowDown', 'Enter')
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect(card(page, 'TST-2')).toBeFocused()
  await keys(page, 's')
  await expect(menu.getByRole('menuitemradio', { name: 'Done' })).toBeChecked()
  await keys(page, 'Escape')
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect(card(page, 'TST-2')).toBeFocused()

  // By the pointer as well.
  await keys(page, 's')
  await menu.getByRole('menuitem', { name: 'Flag it' }).click()
  await expect(page.getByRole('menu')).toHaveCount(0)
})

test('an arrow in a menu that is just going doesn\'t lose the way back to the card', async ({ page }) => {
  await openGallery(page)
  // A menu fades in. Closed before that is over, it only goes when it is. Here that takes an hour.
  await page.evaluate(() => {
    const slow = new CSSStyleSheet()
    slow.replaceSync('.pop { transition-duration: 3600s !important }')
    document.adoptedStyleSheets.push(slow)
  })
  await card(page, 'TST-2').focus()
  await keys(page, 's')
  const one = (name: string) => page.getByRole('menuitemradio', { name })
  await expect(one('To do')).toBeFocused()
  await keys(page, 'Escape')
  await expect(page.locator('.pop')).toHaveAttribute('data-exiting')
  await keys(page, 'ArrowDown')
  await expect(one('Done')).toBeFocused()

  await page.locator('.pop').evaluate((menu) => {
    for (const fading of menu.getAnimations()) fading.finish()
  })
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect(card(page, 'TST-2')).toBeFocused()
})

test('a line that goes before its menu doesn\'t lose the way back to the card', async ({ page }) => {
  await openGallery(page)
  await page.evaluate(() => {
    const slow = new CSSStyleSheet()
    slow.replaceSync('.pop { transition-duration: 3600s !important }')
    document.adoptedStyleSheets.push(slow)
  })
  await card(page, 'TST-2').focus()
  await keys(page, 's')
  const one = page.getByRole('menuitemradio', { name: 'To do' })
  await expect(one).toBeFocused()
  await keys(page, 'Escape')
  await expect(page.locator('.pop')).toHaveAttribute('data-exiting')
  await page.locator('.pop').evaluate((pop) => {
    const menu = pop.querySelector<HTMLElement>('[role=menu]')
    pop.querySelector('[role=menuitemradio]')?.remove()
    menu?.focus()
  })
  await expect(page.getByRole('menu')).toBeFocused()

  await page.locator('.pop').evaluate((menu) => {
    for (const fading of menu.getAnimations()) fading.finish()
  })
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect(card(page, 'TST-2')).toBeFocused()
})

test('a choice in a menu beside it closes both', async ({ page }) => {
  await openGallery(page)
  await card(page, 'TST-1').focus()
  await keys(page, 's', 'End')
  await expect(page.getByRole('menuitem', { name: 'Give it to' })).toBeFocused()
  await keys(page, 'ArrowRight')
  await expect(page.getByRole('menuitem', { name: 'agent-b' })).toBeFocused()
  await keys(page, 'Enter')
  await expect(status(page)).toHaveText('agent-b has TST-1')
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect(card(page, 'TST-1')).toBeFocused()
})

test('a choice in a menu beside one that is still fading in finds the way back to the card', async ({ page }) => {
  await openGallery(page)
  // Closed before it has faded in, a menu only goes when that is over. Here it takes the first one an hour.
  await page.evaluate(() => {
    const slow = new CSSStyleSheet()
    slow.replaceSync('.pop[data-pop] { transition-duration: 3600s !important }')
    document.adoptedStyleSheets.push(slow)
  })
  await card(page, 'TST-1').focus()
  await keys(page, 's', 'End', 'ArrowRight')
  await expect(page.getByRole('menuitem', { name: 'agent-b' })).toBeFocused()
  await keys(page, 'Enter')
  await expect(page.getByText('agent-b has TST-1')).toBeVisible()
  await expect(page.locator('.pop')).toHaveCount(1)
  await expect(page.locator('.pop')).toHaveAttribute('data-exiting')
  // The one beside gives the focus back with the next picture, if it does.
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
  await page.locator('.pop').evaluate((menu) => {
    for (const fading of menu.getAnimations()) fading.finish()
  })
  await expect(page.locator('.pop')).toHaveCount(0)
  await expect(card(page, 'TST-1')).toBeFocused()
})

test('a menu beside another one takes nobody back who has gone on after both have closed', async ({ page }) => {
  await openGallery(page)
  await card(page, 'TST-1').focus()
  await keys(page, 's', 'End', 'ArrowRight')
  await expect(page.getByRole('menuitem', { name: 'agent-b' })).toBeFocused()
  // Before the next picture somebody goes on to something, and that is gone by then.
  await page.evaluate(() => {
    const watch = new MutationObserver(() => {
      if (document.querySelector('.pop')) return
      watch.disconnect()
      const other = document.body.appendChild(document.createElement('button'))
      other.focus()
      document.body.dataset['went'] = String(document.activeElement === other)
      other.remove()
      requestAnimationFrame(() => requestAnimationFrame(() => {
        document.body.dataset['then'] = document.activeElement?.getAttribute('aria-label') ?? 'nothing'
      }))
    })
    watch.observe(document.body, { childList: true, subtree: true })
  })
  await keys(page, 'Enter')
  await expect(page.locator('body')).toHaveAttribute('data-went', 'true')
  await expect(page.locator('body')).toHaveAttribute('data-then', 'nothing')
})

test('a menu on a card with a line to search with', async ({ page }) => {
  await openGallery(page)
  await card(page, 'TST-1').focus()
  await keys(page, 'f')
  await expect(page.getByRole('searchbox', { name: 'Find a label' })).toBeFocused()
  await page.keyboard.type('scr')
  await expect(page.getByRole('menuitem')).toHaveText(['Screens'])
  await keys(page, 'Enter')
  await expect(status(page)).toHaveText('Screens is on it')
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect(card(page, 'TST-1')).toBeFocused()
})

test('what hangs on a card goes along when the card moves', async ({ page }) => {
  // With room below, so that nothing has to open upwards.
  await page.setViewportSize({ width: 1280, height: 1400 })
  await openGallery(page)
  await page.getByRole('region', { name: 'On a card' }).evaluate((part) => {
    part.scrollIntoView({ block: 'start' })
  })
  const open = {
    'a menu': 's',
    'a question beside the cards': 'a',
    'a question in its card': 'q',
    'a popup': ['Tab', 'Enter'],
    'a picker': ['Tab', 'Tab', 'Enter'],
  }
  for (const [what, pressed] of Object.entries(open)) {
    await card(page, 'TST-1').focus()
    await keys(page, ...[pressed].flat())
    const pop = page.locator('.pop')
    await expect(pop, what).toBeVisible()
    // Where it is, seen from its card.
    const distance = async () => {
      const [one, other] = [await pop.boundingBox(), await card(page, 'TST-1').boundingBox()]
      return (one?.y ?? NaN) - (other?.y ?? NaN)
    }
    const before = { at: (await card(page, 'TST-1').boundingBox())?.y ?? NaN, distance: await distance() }
    await happens(page, 'first-last')
    await expect(card(page, 'TST-1')).toHaveJSProperty('nextElementSibling', null)
    expect((await card(page, 'TST-1').boundingBox())?.y, what).toBeGreaterThan(before.at + 50)
    // Both are placed on whole pixels, each by itself.
    await expect.poll(async () => Math.abs((await distance()) - before.distance), what).toBeLessThanOrEqual(1)
    await keys(page, 'Escape')
    await expect(pop, what).toHaveCount(0)
    await expect(page.locator(':focus'), what).not.toHaveCount(0)
    await happens(page, 'all-back')
  }
})

test('if its card goes, a question closes, the next card has the focus, and it doesn\'t come back', async ({ page }) => {
  await page.clock.install()
  await openGallery(page)
  for (const [key, title] of [['q', 'agent-a has this'], ['a', 'Put it in the trash?']] as const) {
    await card(page, 'TST-1').focus()
    await keys(page, key)
    await expect(page.getByRole('dialog', { name: title })).toBeFocused()
    await happens(page, 'first-goes')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(card(page, 'TST-2')).toBeFocused()
    // The screen was told that nobody answered.
    await expect(status(page)).toContainText(key === 'q' ? 'Left as it was' : 'Nothing changed')
    await happens(page, 'all-back')
    await expect(card(page, 'TST-1')).toBeVisible()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(card(page, 'TST-2')).toBeFocused()
    await pause(page)
  }
  // A menu, a popup and a picker go the same way.
  for (const pressed of [['s'], ['Tab', 'Enter'], ['Tab', 'Tab', 'Enter'], ['Tab', 'Tab', 'Tab', 'Enter']]) {
    await card(page, 'TST-1').focus()
    await keys(page, ...pressed)
    await expect(page.locator('.pop')).toBeVisible()
    await happens(page, 'first-goes')
    await expect(page.locator('.pop')).toHaveCount(0)
    await expect(card(page, 'TST-2')).toBeFocused()
    await happens(page, 'all-back')
    await pause(page)
  }
})

test('a dialog stays when its card goes, and gives the focus to the next one', async ({ page }) => {
  await openGallery(page)
  await card(page, 'TST-1').focus()
  await keys(page, 'd')
  const dialog = page.getByRole('dialog', { name: 'More about TST-1' })
  await expect(dialog).toBeVisible()
  await happens(page, 'first-goes')
  await expect(page.locator('.gallery-card')).toHaveCount(2)
  await expect(dialog).toBeVisible()
  await keys(page, 'Escape')
  await expect(dialog).toHaveCount(0)
  await expect(card(page, 'TST-2')).toBeFocused()
})

test('without another card the page itself has the focus', async ({ page }) => {
  await openGallery(page)
  await card(page, 'TST-3').focus()
  await keys(page, 'q')
  await expect(page.getByRole('dialog')).toBeFocused()
  for (let i = 0; i < 3; i++) await happens(page, 'first-goes')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('main')).toBeFocused()
})

test('an answer is one answer: nobody is told that there was none', async ({ page }) => {
  await openGallery(page)
  await card(page, 'TST-1').focus()
  // The card stays.
  await keys(page, 'q', 'Tab', 'Enter')
  await expect(status(page)).toHaveText('Moved')
  await expect(card(page, 'TST-1')).toBeFocused()
  // The answer takes the card away, in the same moment.
  await keys(page, 'a', 'Tab', 'Enter')
  await expect(card(page, 'TST-1')).toHaveCount(0)
  await expect(card(page, 'TST-2')).toBeFocused()
  await expect(status(page)).toHaveText('Moved')
})

test('a question says which issue it is about', async ({ page }) => {
  await openGallery(page)
  await card(page, 'TST-2').focus()
  await keys(page, 'q')
  const ask = page.getByRole('dialog', { name: 'agent-a has this, TST-2, Show a refused claim in the history' })
  await expect(ask).toBeVisible()
  await expect(ask.getByText('TST-2, Show a refused claim in the history')).toBeVisible()
})

test('what is typed in something that hangs on a card is not for the card', async ({ page }) => {
  await openGallery(page)
  await card(page, 'TST-1').focus()
  await keys(page, 'Tab', 'Tab', 'Tab', 'Enter')
  const find = page.getByRole('searchbox', { name: 'Find somebody' })
  await expect(find).toBeFocused()
  // Every one of these letters opens something on the card.
  await page.keyboard.type('safdq')
  await expect(find).toHaveValue('safdq')
  await expect(page.locator('.pop')).toHaveCount(1)
  await expect(page.locator('.veil')).toHaveCount(0)
  await keys(page, 'Escape', 'Escape')
  await expect(page.locator('.pop')).toHaveCount(0)
  // A letter on what is in the card is for the card.
  await card(page, 'TST-1').getByRole('button', { name: 'Flags of TST-1' }).focus()
  await keys(page, 's')
  await expect(page.getByRole('menu', { name: 'TST-1' })).toBeVisible()
  await keys(page, 'Escape')
  await expect(page.getByRole('menu')).toHaveCount(0)
  // On a value too: a letter never picks "agent-a" there while the list is closed.
  const owner = card(page, 'TST-1').getByRole('button', { name: /Owner of TST-1/ })
  await owner.focus()
  await keys(page, 'a')
  await expect(page.getByRole('dialog', { name: 'Put it in the trash?' })).toBeVisible()
  await expect(owner).toHaveText('Nobody')
})

test('Esc on a picker in a dialog closes the dialog', async ({ page }) => {
  await openGallery(page)
  // The second one is off. There the first Esc takes away the words that say why.
  for (const [name, times] of [['Its status', 1], ['Its owner', 2]] as const) {
    await card(page, 'TST-1').focus()
    await keys(page, 'd')
    const picker = page.getByRole('dialog').getByRole('button', { name })
    await picker.focus()
    await expect(picker).toBeFocused()
    if (times === 2) await expect(page.getByRole('tooltip')).toBeVisible()
    await keys(page, 'Escape')
    if (times === 2) {
      await expect(page.getByRole('tooltip')).toHaveCount(0)
      await expect(page.getByRole('dialog')).toHaveCount(1)
      await keys(page, 'Escape')
    }
    await expect(page.getByRole('dialog'), name).toHaveCount(0)
    await expect(card(page, 'TST-1')).toBeFocused()
  }
})
