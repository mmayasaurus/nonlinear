import { expect, test, type Page } from '@playwright/test'
import { expectNoBarriers, palettes } from './gallery.ts'
import { expectBigEnough, expectNothingCutOff } from './well-made.ts'

// The settings left list, tried against the gallery: `gallery.html?only=settings`.

async function open(page: Page, params: Record<string, string> = {}): Promise<string[]> {
  const said: string[] = []
  page.on('console', (message) => said.push(`${message.type()}: ${message.text()}`))
  page.on('pageerror', (error) => said.push(`error: ${error.message}`))
  const query = new URLSearchParams({ only: 'settings', mode: 'light', ...params })
  await page.goto(`http://127.0.0.1:${process.env['GALLERY_PORT'] ?? ''}/gallery.html?${query.toString()}`)
  await expect(page.getByRole('main')).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  return said
}

const nav = (page: Page, name = 'Settings') => page.getByRole('navigation', { name })
const heading = (page: Page, name: string) => page.getByRole('heading', { name, level: 1, exact: true })
const findBox = (page: Page) => page.getByRole('searchbox', { name: 'Find a setting' })

const looked = process.env['PALETTES'] === 'all'
  ? palettes
  : palettes.filter(({ theme, mode }) => ['fleece light', 'black-sheep dark'].includes(`${theme} ${mode}`))

for (const { theme, mode } of looked) {
  test(`${theme}, ${mode}: settings list views are readable with no barriers or cut-off text`, async ({ page }) => {
    test.slow()
    await page.setViewportSize({ width: 1440, height: 900 })
    for (const [label, params] of [
      ['today', { view: 'today' }],
      ['prefs', { view: 'prefs' }],
      ['crew', { view: 'crew' }],
      ['find', { view: 'prefs', find: 'night' }],
    ] as const) {
      await test.step(label, async () => {
        const said = await open(page, { theme, mode, ...params })
        await expectNoBarriers(page)
        await expectNothingCutOff(page, label)
        await expectBigEnough(page)
        expect(said).toEqual([])
      })
    }
  })
}

test('SettingsToday shows two groups, no top tabs, "Everything is saved", and the foot strip', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const said = await open(page)
  const side = nav(page, 'Settings')
  await expect(side).toBeVisible()
  await expect(side.getByRole('button', { name: 'Back to app' })).toBeVisible()
  await expect(findBox(page)).toBeVisible()

  // Two groups with the six stage 1 pages.
  await expect(side.getByRole('heading', { name: 'Preferences', level: 2 })).toBeVisible()
  await expect(side.getByRole('heading', { name: 'Crew and accounts', level: 2 })).toBeVisible()
  await expect(side.getByRole('link', { name: 'General', exact: true })).toHaveAttribute('aria-current', 'page')
  await expect(side.getByRole('link', { name: 'Appearance', exact: true })).not.toHaveAttribute('aria-current')

  // Page head has its own name, "Everything is saved", and no top tabs.
  await expect(heading(page, 'General')).toBeVisible()
  await expect(page.getByRole('main').getByText('Everything is saved')).toBeVisible()
  await expect(page.getByRole('main').getByRole('navigation')).toHaveCount(0)

  // Foot strip shows Waiting on you with its number and the agents on shift.
  const foot = side.getByRole('group', { name: 'Waiting on you and agents on shift' })
  await expect(foot.getByRole('link', { name: 'Waiting on you 4', exact: true })).toBeVisible()
  await expect(foot.getByRole('link', { name: /agent-a.*Working/ })).toBeVisible()
  await expect(foot.getByRole('link', { name: /agent-d.*Waiting on you/ })).toBeVisible()
  await expect(foot.getByRole('link', { name: /agent-b.*Stuck/ })).toBeVisible()

  // Switching pages updates the heading and current marker, never showing top tabs.
  for (const pageName of ['Appearance', 'Backups', 'Crew', 'AI accounts', 'Hooks'] as const) {
    await side.getByRole('link', { name: pageName, exact: true }).click()
    await expect(heading(page, pageName)).toBeVisible()
    await expect(side.getByRole('link', { name: pageName, exact: true })).toHaveAttribute('aria-current', 'page')
    await expect(page.getByRole('main').getByRole('navigation')).toHaveCount(0)
  }
  expect(said).toEqual([])
})

test('split areas render three groups and the cross-area link from data', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await open(page, { view: 'prefs' })
  const prefs = nav(page, 'Preferences')
  await expect(prefs.getByRole('heading', { level: 2 })).toHaveText(['You', 'This Mac', 'Phones and people'])
  const toCrew = prefs.getByRole('link', { name: 'Crew and accounts', exact: true })
  await expect(toCrew).toBeVisible()
  await toCrew.click()

  const crew = nav(page, 'Crew and accounts')
  await expect(crew.getByRole('heading', { level: 2 })).toHaveText(['Crew', 'Accounts', 'Tools'])
  await expect(crew.getByRole('link', { name: 'Preferences', exact: true })).toBeVisible()
})

test('Find a setting searches pages and settings, focuses the chosen setting, says when nothing matches, and Esc empties first', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await open(page)
  const search = findBox(page)

  // Search by setting name across pages: Enter opens Appearance and focuses the Font picker.
  await search.click()
  await search.fill('font')
  const results = page.getByRole('group', { name: 'Search results' })
  await expect(results).toContainText('1 found')
  await expect(results.getByRole('link', { name: /Font/ })).toBeVisible()
  await expect(page.locator('.set-side-groups')).toHaveAttribute('data-dimmed', 'true')
  await search.press('Enter')
  await expect(heading(page, 'Appearance')).toBeVisible()
  await expect(search).toHaveValue('')
  await expect(page.getByRole('button', { name: /Font/ })).toBeFocused()

  // Search by extra words: "dark mode" finds "Light or dark" and focuses its active radio.
  await search.click()
  await search.fill('dark mode')
  await expect(results.getByRole('link', { name: /Light or dark/ })).toBeVisible()
  await search.press('Enter')
  await expect(page.getByRole('radiogroup', { name: 'Light or dark' }).getByRole('radio', { checked: true })).toBeFocused()

  // Search for a setting on another page: "your name" opens General and focuses the textbox.
  await search.click()
  await search.fill('your name')
  await search.press('Enter')
  await expect(heading(page, 'General')).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Your name' })).toBeFocused()

  // Search for a setting on the current page: "cli" focuses "The command non" button.
  await search.click()
  await search.fill('cli')
  await expect(results.getByRole('link', { name: /The command non/ })).toBeVisible()
  await search.press('Enter')
  await expect(page.getByRole('button', { name: 'Put it somewhere else…' })).toBeFocused()

  // Nothing found says so, and Clear search empties the field and keeps focus in it.
  await search.click()
  await search.fill('xyznothing')
  await expect(results).toContainText('Nothing found')
  await page.getByRole('button', { name: 'Clear search' }).click()
  await expect(search).toHaveValue('')
  await expect(search).toBeFocused()

  // Esc empties the search first without leaving settings; a second Esc leaves settings.
  await search.fill('backups')
  await expect(results).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(search).toHaveValue('')
  await expect(nav(page, 'Settings')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(heading(page, 'Waiting on you')).toBeVisible()
})

test('SettingsFind in split mode finds settings across areas and ArrowDown picks the second hit', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await open(page, { view: 'prefs' })
  const search = findBox(page)
  await search.click()
  await search.fill('night')
  const results = page.getByRole('group', { name: 'Search results' })
  await expect(results).toContainText('3 found')
  const links = results.getByRole('link')
  await expect(links).toHaveCount(3)
  await expect(links.nth(0)).toHaveAttribute('aria-current', 'true')
  await search.press('ArrowDown')
  await expect(links.nth(1)).toHaveAttribute('aria-current', 'true')
  await search.press('ArrowDown')
  await expect(links.nth(2)).toHaveAttribute('aria-current', 'true')
  await search.press('Enter')
  await expect(heading(page, 'AI accounts')).toBeVisible()
})

test('Back to app and Esc return to where one was before settings, even after browsing several pages', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await open(page, { from: 'app' })
  await expect(heading(page, 'Inbox')).toBeVisible()
  await page.getByRole('button', { name: 'Open settings' }).click()
  await expect(heading(page, 'General')).toBeVisible()

  const side = nav(page, 'Settings')
  await side.getByRole('link', { name: 'Appearance', exact: true }).click()
  await side.getByRole('link', { name: 'AI accounts', exact: true }).click()
  await side.getByRole('link', { name: 'Hooks', exact: true }).click()
  await expect(heading(page, 'Hooks')).toBeVisible()

  await side.getByRole('button', { name: 'Back to app' }).click()
  await expect(heading(page, 'Inbox')).toBeVisible()

  // Same by Esc after visiting multiple pages.
  await page.getByRole('button', { name: 'Open settings' }).click()
  await side.getByRole('link', { name: 'Backups', exact: true }).click()
  await expect(heading(page, 'Backups')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(heading(page, 'Inbox')).toBeVisible()

  // Esc inside "Your name" resets the field instead of leaving settings.
  await page.getByRole('button', { name: 'Open settings' }).click()
  const nameField = page.getByRole('textbox', { name: 'Your name' })
  await nameField.fill('Someone else')
  await nameField.press('Escape')
  await expect(nameField).toHaveValue('Owner')
  await expect(nav(page, 'Settings')).toBeVisible()
})

test('in the smallest window (960 by 640) the list scrolls by itself and the foot stays', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 640 })
  const said = await open(page, { view: 'prefs', font: 'lexend' })
  await expectNoBarriers(page)
  await expectNothingCutOff(page)
  await expectBigEnough(page)

  const metrics = await page.evaluate(() => {
    const scroll = document.querySelector('.set-side-scroll')
    const foot = document.querySelector('.set-side-foot')
    const top = document.querySelector('.set-side-top')
    return {
      pageOverflow: document.documentElement.scrollHeight - window.innerHeight,
      listScrollable: scroll ? scroll.scrollHeight - scroll.clientHeight : 0,
      topBottom: top ? top.getBoundingClientRect().bottom : 0,
      footTop: foot ? foot.getBoundingClientRect().top : 0,
      footBottom: foot ? foot.getBoundingClientRect().bottom : 0,
    }
  })
  expect(metrics.pageOverflow).toBe(0)
  expect(metrics.listScrollable).toBeGreaterThan(20)
  expect(metrics.footBottom).toBeLessThanOrEqual(640)

  // Scrolling the list keeps the top bar and the foot strip fixed in place.
  const footBefore = metrics.footTop
  await page.locator('.set-side-scroll').evaluate((el) => {
    el.scrollTop = el.scrollHeight
  })
  const footAfter = await page.locator('.set-side-foot').evaluate((el) => el.getBoundingClientRect().top)
  expect(footAfter).toBe(footBefore)
  await expect(page.getByRole('link', { name: 'Crew and accounts', exact: true })).toBeInViewport({ ratio: 1 })
  await expect(page.getByRole('link', { name: 'Waiting on you 4', exact: true })).toBeInViewport({ ratio: 1 })
  expect(said).toEqual([])
})

test('keyboard arrows walk the list, Tab leaves the list to the page, focus is never lost, and VoiceOver hears Settings', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await open(page, { nofoot: '1' })
  const side = nav(page, 'Settings')

  // VoiceOver landmark and open page marker.
  await expect(side).toMatchAriaSnapshot(`
    - navigation "Settings":
      - button "Back to app"
      - searchbox "Find a setting"
      - group "Preferences":
        - heading "Preferences" [level=2]
        - list:
          - listitem:
            - link "General"
          - listitem:
            - link "Appearance"
          - listitem:
            - link "Backups"
      - group "Crew and accounts":
        - heading "Crew and accounts" [level=2]
        - list:
          - listitem:
            - link "Crew"
          - listitem:
            - link "AI accounts"
          - listitem:
            - link "Hooks"
  `)

  const general = side.getByRole('link', { name: 'General', exact: true })
  const appearance = side.getByRole('link', { name: 'Appearance', exact: true })
  const backups = side.getByRole('link', { name: 'Backups', exact: true })
  const crew = side.getByRole('link', { name: 'Crew', exact: true })
  const hooks = side.getByRole('link', { name: 'Hooks', exact: true })

  // Arrows move across both groups in the list.
  await general.focus()
  await page.keyboard.press('ArrowDown')
  await expect(appearance).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(backups).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(crew).toBeFocused()
  await page.keyboard.press('End')
  await expect(hooks).toBeFocused()
  await page.keyboard.press('Home')
  await expect(general).toBeFocused()

  // Tab leaves the list directly to the page without stepping through every list item.
  await page.keyboard.press('Tab')
  const insideMain = await page.evaluate(() => document.getElementById('content')?.contains(document.activeElement) ?? false)
  expect(insideMain).toBe(true)

  // Enter on a page in the list moves focus into the new screen and never drops it to body.
  await general.focus()
  await page.keyboard.press('ArrowDown')
  await expect(appearance).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(heading(page, 'Appearance')).toBeVisible()
  const activeTag = await page.evaluate(() => document.activeElement?.tagName)
  expect(activeTag).not.toBe('BODY')
  await expect(page.getByRole('main')).toBeFocused()
})
