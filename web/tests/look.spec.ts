import { readdirSync, statSync } from 'node:fs'
import { basename, join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { contrast } from '../src/theme/contrast.ts'
import { enter, expectNoBarriers, inLooks, openGallery, palettes, twoPalettes, wear } from './gallery.ts'
import { expectBigEnough, expectNothingCutOff } from './well-made.ts'

/** A color as the browser gives it back, as `#rrggbb`. */
const hex = (rgb: string) =>
  `#${(rgb.match(/[\d.]+/g) ?? []).slice(0, 3).map((part) => Number(part).toString(16).padStart(2, '0')).join('')}`

type Palettes = typeof palettes

/** One test for the light side of every theme and one for the dark, so that two computers can share
    them on GitHub. */
function inEveryTheme(what: string, look: (page: Page, all: Palettes) => Promise<void>) {
  for (const side of inLooks(['light', 'dark'] as const)) {
    test(`every theme, ${side}: ${what}`, async ({ page }) => {
      test.slow() // axe looks at each of six
      await look(page, palettes.filter(({ mode }) => mode === side))
    })
  }
}

/** Puts them on in place, without opening the gallery again. The first one is asked everything that
    axe knows, and the others only what goes by the colors. */
async function expectAll(page: Page, all: Palettes, inside?: string) {
  for (const [index, { theme, mode }] of all.entries()) {
    await wear(page, theme, mode)
    await expectNoBarriers(page, inside, { onlyColors: index > 0 })
  }
}

inEveryTheme('every part can be read, and the page has nothing to complain about', async (page, all) => {
  const said = await openGallery(page, all[0])
  await expectAll(page, all)
  expect(said).toEqual([])
})

inEveryTheme('menus, pickers and questions can be read', async (page, all) => {
  const said = await openGallery(page, all[0])

  await enter(page, 'Filter')
  await expect(page.getByRole('searchbox', { name: 'Filter by' })).toHaveAttribute('aria-activedescendant')
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('menuitemcheckbox', { name: 'Overdue' })).toBeVisible()
  await expectAll(page, all, '.pop')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('searchbox', { name: 'Filter by' })).toBeFocused()
  await page.keyboard.press('Escape')

  await page.getByRole('button', { name: 'Labels' }).click()
  await page.getByRole('option', { name: 'Small' }).click()
  await expectAll(page, all, '.pop')
  await page.keyboard.press('Escape')

  await page.getByRole('button', { name: 'Move the card' }).click()
  await expectAll(page, all, '.pop')
  await page.keyboard.press('Escape')

  // What the server found, and why something is off.
  await page.getByRole('button', { name: 'Add another' }).click()
  await page.keyboard.type('claim')
  await expect(page.locator('.pop mark')).toHaveCount(4)
  await expectAll(page, all, '.pop')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'End claim', exact: true }).hover()
  await expect(page.getByRole('tooltip')).toBeVisible()
  // It goes as soon as what the pointer is at can't be seen. So that stays in sight too.
  await expectAll(page, all, '.off-why, [data-off]:hover')
  await expect(page.getByRole('tooltip')).toBeVisible()
  expect(said).toEqual([])
})

inEveryTheme('the pickers of a day can be read', async (page, all) => {
  const said = await openGallery(page, all[0])

  // A day: one is looked at in the month, then something is typed that is none.
  await enter(page, '2026-12-28')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('.month-day[data-looked]')).toHaveText('29')
  await expectAll(page, all, '.pop')
  await page.getByRole('textbox', { name: 'Enter a date' }).fill('soonish')
  await expect(page.locator('.day-odd')).toBeVisible()
  await expectAll(page, all, '.pop')
  await page.keyboard.press('Escape')
  await enter(page, '2026-12-01 to 2027-01-08')
  await expect(page.locator('.month-day[data-band]')).toHaveCount(39)
  await expectAll(page, all, '.pop')
  await page.keyboard.press('Escape')
  expect(said).toEqual([])
})

inEveryTheme('dialogs and toasts can be read', async (page, all) => {
  const said = await openGallery(page, all[0])
  const press = (name: string) => page.getByRole('button', { name, exact: true }).click()

  for (const name of ['With buttons', 'With a long text', 'Both values, long', 'Both values, short', 'All that isn’t saved', 'The command menu']) {
    await press(name)
    await expectAll(page, all, '.dialog-frame')
    await page.keyboard.press('Escape')
    await expect(page.locator('.veil')).toHaveCount(0)
  }

  await press('With a second line')
  await press('Seven that stay')
  await press('Something was refused')
  await expectAll(page, all, '.toasts')
  expect(said).toEqual([])
})

// Nearly every ring uses `var(--acc)`, which themes.test.ts checks on every ground in all twelve palettes.
test('Tab gets everywhere, and shows where it is in light and dark themes', async ({ page }) => {
  test.slow()
  const said = await openGallery(page, twoPalettes[0])
  const places = await walk(page, twoPalettes.map(({ theme, mode }) => `${theme}-${mode}`))
  // Each part that can be used is among them.
  for (const name of [
    'Create issue', 'Search', 'What should your agents call you?', 'Description', 'Title',
    'Ticked', 'Create another', 'Comments', 'Board', 'iCloud Drive', 'In review', 'Plum', 'Keep High', 'More', 'Filter',
    'Status', 'Labels', 'Which one leads it?', 'guide (example.com)', 'TST-14, Two agents can’t claim the same issue',
    'Table',
  ]) {
    expect(places.map((place) => place.name).join('\n'), name).toContain(name)
  }
  const faint = places.flatMap(({ name, rings }) =>
    rings
      .filter(({ ring, ground }) => !ring || contrast(hex(ring), hex(ground)) < 3)
      .map((one) => ({ name, ...one })),
  )
  expect(faint).toEqual([])
  expect(said).toEqual([])
})

/** Goes through the page once with Tab. At each stop: what it is, and in each of these themes the
    color of what shows that the keyboard is there, and the color around that. */
async function walk(page: Page, themeNames: readonly string[]) {
  const places: { name: string; rings: { palette: string; ring: string | null; ground: string }[] }[] = []
  // The three plain lists at the top belong to the gallery, not to us.
  await page.locator('.gallery-top select').last().focus()
  for (let i = 0; i < 200; i++) {
    await page.keyboard.press('Tab')
    const place = await page.evaluate((allThemes) => {
      const at = document.activeElement
      if (!at || at === document.body || at.closest('.gallery-top')) return null
      const clear = 'rgba(0, 0, 0, 0)'
      const groundOf = (from: Element | null): string => {
        for (let one = from; one; one = one.parentElement) {
          const color = getComputedStyle(one).backgroundColor
          if (color !== clear) return color
        }
        return clear
      }
      const name = [
        at.getAttribute('aria-label'),
        ...(at.getAttribute('aria-labelledby')?.split(' ') ?? []).map((id) => document.getElementById(id)?.textContent),
        ...('labels' in at ? [...((at.labels ?? []) as NodeListOf<Element>)].map((label) => label.textContent) : []),
        at.textContent,
      ].join(' ')
      const ringAt = (): { ring: string | null; ground: string } => {
        // A ring around the thing itself, or around the label of a box that can't be seen.
        for (const one of [at, at.closest('label')]) {
          const style = one && getComputedStyle(one)
          if (style && style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) >= 2) {
            const inside = parseFloat(style.outlineOffset) < 0
            return { ring: style.outlineColor, ground: groundOf(inside ? one : one.parentElement) }
          }
        }
        // Where one writes it is the edge of the field, or the caret alone.
        const field = at.closest('.field-box')
        if (!field) return { ring: null, ground: clear }
        const style = getComputedStyle(field)
        const ring = field.closest('.field-bare') ? getComputedStyle(at).caretColor : style.borderTopColor
        return { ring, ground: groundOf(field.parentElement) }
      }
      const root = document.documentElement
      const original = root.dataset['theme']
      try {
        const rings = allThemes.map((palette) => {
          root.dataset['theme'] = palette
          return { palette, ...ringAt() }
        })
        return { name, rings }
      } finally {
        if (original === undefined) delete root.dataset['theme']
        else root.dataset['theme'] = original
      }
    }, themeNames)
    if (!place) return places
    places.push(place)
  }
  throw new Error('Tab never came to the end of the page.')
}

test('what can be pressed is at least 24 by 24 pixels', async ({ page }) => {
  await openGallery(page)
  await page.getByRole('button', { name: 'With something to press' }).click()
  await page.getByRole('button', { name: 'One that stays' }).click()
  expect(await expectBigEnough(page, '.gallery-part, .toasts')).toBeGreaterThan(60)
})

test('a browser gets only the fonts that are used', async ({ page }) => {
  const asked: string[] = []
  page.on('request', (request) => {
    const name = /([A-Za-z]+)-[\w-]+\.(woff2|ttf)$/.exec(request.url())?.[1]
    if (name) asked.push(name)
  })
  await page.goto(`http://127.0.0.1:${process.env['WINDOW_PORT'] ?? ''}/`)
  await expect(page.getByRole('heading', { name: 'Nonlinear' })).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  expect(asked).toEqual(['AtkinsonHyperlegibleNext'])

  for (const [font, file] of [['lexend', ['Lexend']], ['literata', ['Literata']], ['mac', []]] as const) {
    asked.length = 0
    await openGallery(page, { font })
    // The gallery also shows code.
    expect(asked.sort()).toEqual([...file, 'JetBrainsMono'].sort())
  }
})

test('light or dark follows the Mac, also while the window is open', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await openGallery(page, { mode: 'mac', theme: 'indigo' })
  const html = page.locator('html')
  await expect(html).toHaveAttribute('data-theme', 'indigo-light')
  await page.emulateMedia({ colorScheme: 'dark' })
  await expect(html).toHaveAttribute('data-theme', 'indigo-dark')
  await expect(html).toHaveCSS('color-scheme', 'dark')
})

test('nothing moves if the Mac says so', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await openGallery(page)
  await page.getByRole('button', { name: 'One that stays' }).click()
  await page.getByRole('button', { name: 'With buttons' }).click()
  await expect(page.getByRole('dialog', { name: 'Add an account' })).toBeVisible()
  const moving = () =>
    page.evaluate(() => document.getAnimations().filter((one) => one.playState === 'running').length)
  expect(await moving()).toBe(0)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  expect(await moving()).toBeGreaterThan(0)
})

test('lines are as strong as quiet words if the Mac asks for more contrast', async ({ page }) => {
  await openGallery(page)
  const edge = () =>
    page.getByRole('button', { name: 'With buttons' }).evaluate((one) => getComputedStyle(one).borderTopColor)
  const faint = await edge()
  await page.emulateMedia({ contrast: 'more' })
  expect(contrast(hex(await edge()), '#ffffff')).toBeGreaterThan(4.5)
  expect(contrast(hex(faint), '#ffffff')).toBeLessThan(3)
})

for (const font of inLooks(['lexend', 'shantell-sans'])) {
  test(`in the smallest window no words are cut off: ${font}`, async ({ page }) => {
    await page.setViewportSize({ width: 960, height: 640 })
    await openGallery(page, { font })
    await expectNothingCutOff(page)
    for (const name of ['With buttons', 'Both values, long', 'Both values, short', 'All that isn’t saved']) {
      await page.getByRole('button', { name, exact: true }).click()
      await expectNothingCutOff(page, name)
      const box = await page.locator('.dialog-frame').boundingBox()
      expect(box?.y, name).toBeGreaterThanOrEqual(24)
      expect((box?.y ?? 0) + (box?.height ?? 0), name).toBeLessThanOrEqual(640 - 24)
      await page.keyboard.press('Escape')
      await expect(page.locator('.veil')).toHaveCount(0)
    }
    // Only the account list scrolls. With three accounts even the last line is in sight.
    const url = new URL(page.url())
    url.search = new URLSearchParams({ only: 'prefs', show: 'StartAccounts', font }).toString()
    if (font === 'shantell-sans') url.searchParams.set('many', '')
    await page.goto(url.href)
    const list = page.locator('.start-accounts')
    await expect(list).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
    await expectNothingCutOff(page)
    await expect(page.getByRole('button', { name: 'Continue' })).toBeInViewport({ ratio: 1 })
    expect(await list.evaluate((box) => box.scrollHeight > box.clientHeight)).toBe(url.searchParams.has('many'))
    expect(await page.locator('.start-scroll').evaluate((box) => box.scrollHeight > box.clientHeight)).toBe(false)
  })
}

test('the gallery and the page for development are in nothing that ships', () => {
  const folder = join(import.meta.dirname, '../dist')
  const dist = readdirSync(folder, { recursive: true, encoding: 'utf8' })
  expect(dist).toContain('index.html')
  // A tool can leave a hidden folder. Its contents still count, apart from Finder files.
  const found = dist.filter((name) => {
    if (!/gallery|dev\.html/i.test(name) || basename(name) === '.DS_Store') return false
    return !basename(name).startsWith('.') || !statSync(join(folder, name)).isDirectory()
  })
  expect(found).toEqual([])
})
