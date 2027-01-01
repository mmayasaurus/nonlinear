import type { Page } from '@playwright/test'
import { crewPages, crewSearch } from '../src/screens/crew/settings-search.ts'
import { preferencesPages, preferencesSearch } from '../src/screens/preferences/settings-search.ts'
import { palettes, twoPalettes } from './gallery.ts'
import { expect, expectBigEnough, expectNoBarriers, expectNothingCutOff, expectWellMade, test } from './nonlinear.ts'
import { isOnlySlow } from './said.ts'

// The settings left list: visual/split/scroll gallery checks (`gallery.html?only=settings`) and
// real-frame checks against `shell.tsx` (`openWindow({ shows: 'shell' })`) with the real pages.

const shell = { shows: 'shell' } as const

async function openGallery(page: Page, params: Record<string, string> = {}): Promise<string[]> {
  const said: string[] = []
  page.on('console', (message) => { if (!isOnlySlow(message)) said.push(`${message.type()}: ${message.text()}`) })
  page.on('pageerror', (error) => said.push(`error: ${error.message}`))
  const query = new URLSearchParams({ only: 'settings', mode: 'light', ...params })
  await page.goto(`http://127.0.0.1:${process.env['GALLERY_PORT'] ?? ''}/gallery.html?${query.toString()}`)
  await expect(page.getByRole('main')).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  return said
}

const path = (page: Page) => new URL(page.url()).pathname + new URL(page.url()).search
const nav = (page: Page, name = 'Settings') => page.getByRole('navigation', { name })
const mainNav = (page: Page) => page.getByRole('navigation', { name: 'Main' })
const heading = (page: Page, name: string) => page.getByRole('heading', { name, level: 1, exact: true })
const findBox = (page: Page) => page.getByRole('searchbox', { name: 'Find a setting' })
const resultsGroup = (page: Page) => page.getByRole('group', { name: 'Search results' })

const looked = process.env['PALETTES'] === 'all' ? palettes : twoPalettes

// ---- Gallery: visual layouts, split areas, small-window scroll, and Tab with foot + edge ----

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
        const said = await openGallery(page, { theme, mode, ...params })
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
  const said = await openGallery(page)
  const side = nav(page, 'Settings')
  await expect(side).toBeVisible()
  await expect(side.getByRole('button', { name: 'Back to app' })).toBeVisible()
  await expect(findBox(page)).toBeVisible()

  // Two groups with the current pages.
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
  for (const pageName of ['Appearance', 'Backups', 'Finding', 'Crew', 'AI accounts', 'Hooks', 'Tools and skills'] as const) {
    await side.getByRole('link', { name: pageName, exact: true }).click()
    await expect(heading(page, pageName)).toBeVisible()
    await expect(side.getByRole('link', { name: pageName, exact: true })).toHaveAttribute('aria-current', 'page')
    await expect(page.getByRole('main').getByRole('navigation')).toHaveCount(0)
  }
  expect(said).toEqual([])
})

test('split areas render three groups and the cross-area link from data', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await openGallery(page, { view: 'prefs' })
  const prefs = nav(page, 'Preferences')
  await expect(prefs.getByRole('heading', { level: 2 })).toHaveText(['You', 'This Mac', 'Phones and people', /^On shift now/])
  const toCrew = prefs.getByRole('link', { name: 'Crew and accounts', exact: true })
  await expect(toCrew).toBeVisible()
  await toCrew.click()

  const crew = nav(page, 'Crew and accounts')
  await expect(crew.getByRole('heading', { level: 2 })).toHaveText(['Crew', 'Accounts', 'Tools', /^On shift now/])
  await expect(crew.getByRole('link', { name: 'Preferences', exact: true })).toBeVisible()
})

test('SettingsFind in split mode finds settings across areas and updates aria-activedescendant', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await openGallery(page, { view: 'prefs' })
  const search = findBox(page)
  await search.click()
  await search.fill('night')
  const results = resultsGroup(page)
  await expect(results).toContainText('3 found')
  const links = results.getByRole('link')
  await expect(links).toHaveCount(3)

  const id0 = await links.nth(0).getAttribute('id')
  const id1 = await links.nth(1).getAttribute('id')
  const id2 = await links.nth(2).getAttribute('id')
  expect(id0).toBeTruthy()
  await expect(search).toHaveAttribute('aria-activedescendant', id0 ?? '')
  await expect(links.nth(0)).toHaveAttribute('aria-current', 'true')

  await search.press('ArrowDown')
  await expect(search).toHaveAttribute('aria-activedescendant', id1 ?? '')
  await expect(links.nth(1)).toHaveAttribute('aria-current', 'true')

  await search.press('ArrowDown')
  await expect(search).toHaveAttribute('aria-activedescendant', id2 ?? '')
  await expect(links.nth(2)).toHaveAttribute('aria-current', 'true')

  await search.press('Enter')
  await expect(heading(page, 'AI accounts')).toBeVisible()
})

test('in the smallest window (960 by 640) the list scrolls by itself and the foot stays', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 640 })
  const said = await openGallery(page, { view: 'prefs', font: 'lexend' })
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
  expect(metrics.listScrollable).toBeGreaterThan(0)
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

test('with foot and edge: arrows walk list and agents, Tab takes five stops to the page, and VoiceOver hears one landmark', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await openGallery(page)
  const side = nav(page, 'Settings')

  // One landmark "Settings", persistent status, page groups, foot strip, and resize edge.
  await expect(side).toMatchAriaSnapshot(`
    - navigation "Settings":
      - button "Back to app"
      - searchbox "Find a setting"
      - status
      - group "Preferences":
        - heading "Preferences" [level=2]
        - list:
          - listitem:
            - link "General"
          - listitem:
            - link "Appearance"
          - listitem:
            - link "Backups"
          - listitem:
            - link "Finding"
      - group "Crew and accounts":
        - heading "Crew and accounts" [level=2]
        - list:
          - listitem:
            - link "Crew"
          - listitem:
            - link "AI accounts"
          - listitem:
            - link "Hooks"
          - listitem:
            - link "Tools and skills"
      - group "Waiting on you and agents on shift":
        - link "Waiting on you 4"
        - heading "On shift now" [level=2]:
          - button "On shift now" [expanded]
        - list "Agents on shift":
          - listitem:
            - link /agent-a/
          - listitem:
            - link /agent-c/
          - listitem:
            - link /agent-d/
          - listitem:
            - link /agent-b/
      - separator "Sidebar width"
  `)

  const general = side.getByRole('link', { name: 'General', exact: true })
  const appearance = side.getByRole('link', { name: 'Appearance', exact: true })
  const backups = side.getByRole('link', { name: 'Backups', exact: true })
  const crew = side.getByRole('link', { name: 'Crew', exact: true })
  const tools = side.getByRole('link', { name: 'Tools and skills', exact: true })

  // Arrows move across both groups in the list.
  await general.focus()
  await page.keyboard.press('ArrowDown')
  await expect(appearance).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(backups).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(side.getByRole('link', { name: 'Finding', exact: true })).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(crew).toBeFocused()
  await page.keyboard.press('End')
  await expect(tools).toBeFocused()
  await page.keyboard.press('Home')
  await expect(general).toBeFocused()

  // Tab from the list stops at the heading and once among the agents.
  await page.keyboard.press('Tab')
  await expect(side.getByRole('link', { name: 'Waiting on you 4', exact: true })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(side.getByRole('button', { name: 'On shift now' })).toBeFocused()

  await page.keyboard.press('Tab')
  await expect(side.getByRole('link', { name: /agent-a/ })).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(side.getByRole('link', { name: /agent-c/ })).toBeFocused()
  await page.keyboard.press('End')
  await expect(side.getByRole('link', { name: /agent-b/ })).toBeFocused()
  await page.keyboard.press('Home')
  await expect(side.getByRole('link', { name: /agent-a/ })).toBeFocused()

  await page.keyboard.press('Tab')
  await expect(side.getByRole('separator', { name: 'Sidebar width' })).toBeFocused()

  await page.keyboard.press('Tab')
  const insideMain = await page.evaluate(() => document.getElementById('content')?.contains(document.activeElement) ?? false)
  expect(insideMain).toBe(true)
})

test('Tools and skills: a long list goes on while it scrolls, and a list that can’t be read says so above it', async ({ page }) => {
  const said = await openGallery(page, { view: 'crew', more: '250' })
  await nav(page, 'Crew and accounts').getByRole('link', { name: 'Tools and skills', exact: true }).click()
  await page.getByRole('radio', { name: 'Skills', exact: true }).press('Space')
  const list = page.getByRole('list', { name: 'Skills', exact: true })
  await expect(page.getByText('251 skills in')).toBeVisible()
  await expect(list.locator(':scope > li').first()).toContainText('Some skills may be missing')
  await expect(list).not.toContainText('Guide 0250')
  for (const guide of ['Guide 0099', 'Guide 0199', 'Guide 0250']) await list.getByRole('heading', { name: new RegExp(guide) }).scrollIntoViewIfNeeded()
  await expect(list.getByRole('heading', { name: /Guide/ })).toHaveCount(250)
  expect(said).toEqual([])
})

// ---- Real Shell (`shell.tsx`) with real stage 1 pages ----

test('in the real Shell: Tab + Enter (80 ms), pointer click, everyday words, dimmed list Enter, and first-page titles', async ({ openWindow }) => {
  const page = await openWindow({ ...shell, path: '/inbox' })
  await expect(heading(page, 'Inbox')).toBeVisible()
  await mainNav(page).getByRole('link', { name: 'Preferences' }).click()

  // First page of each area carries its page name in the title and main landmark.
  await expect(heading(page, 'General')).toBeVisible()
  await expect(page).toHaveTitle('Preferences: General')
  await expect(page.getByRole('main')).toHaveAccessibleName('Preferences: General')
  await expectWellMade(page)

  const side = nav(page, 'Settings')
  await side.getByRole('link', { name: 'Crew', exact: true }).click()
  await expect(heading(page, 'Crew')).toBeVisible()
  await expect(page).toHaveTitle('Crew and accounts: Crew')
  await expect(page.getByRole('main')).toHaveAccessibleName('Crew and accounts: Crew')

  // Tab from "Find a setting" to a hit on another page, then press Enter with 80 ms hold.
  await side.getByRole('link', { name: 'Hooks', exact: true }).click()
  await expect(heading(page, 'Hooks')).toBeVisible()
  const search = findBox(page)
  const results = resultsGroup(page)
  await search.click()
  await search.fill('font')
  await expect(results).toContainText('1 found')
  const fontHit = results.getByRole('link', { name: /Font/ })
  await expect(search).toHaveAttribute('aria-activedescendant', (await fontHit.getAttribute('id')) ?? '')
  await page.keyboard.press('Tab')
  await expect(fontHit).toBeFocused()
  await page.keyboard.press('Enter', { delay: 80 })
  await expect(heading(page, 'Appearance')).toBeVisible()
  expect(path(page)).toBe('/preferences/look?part=fonts')
  await expect(search).toHaveValue('')
  await expect(page.getByRole('button', { name: /^Font for the whole app/ })).toBeFocused()

  // Pointer click on a hit ("colour" finds "Theme") empties search and focuses the setting.
  await search.click()
  await search.fill('colour')
  await results.getByRole('link', { name: /Theme/ }).click()
  await expect(search).toHaveValue('')
  await expect(page.getByRole('radiogroup', { name: 'Theme' }).getByRole('radio', { checked: true })).toBeFocused()

  // Slash and switch words find settings and move focus there.
  await search.click()
  await search.fill('Light/dark')
  await search.press('Enter')
  await expect(page.getByRole('radiogroup', { name: 'Light or dark' }).getByRole('radio', { checked: true })).toBeFocused()

  await search.click()
  await search.fill('an agent is stuck')
  await search.press('Enter')
  await expect(heading(page, 'General')).toBeVisible()
  await expect(page.getByRole('group', { name: 'Mac notifications' }).getByRole('switch').first()).toBeFocused()

  // Enter on a dimmed list entry while searching opens the page, empties search, and marks it open.
  await search.click()
  await search.fill('backups')
  await expect(page.locator('.set-side-groups')).toHaveAttribute('data-dimmed', 'true')
  const hooksLink = side.getByRole('link', { name: 'Hooks', exact: true })
  await hooksLink.focus()
  await page.keyboard.press('Enter', { delay: 80 })
  await expect(heading(page, 'Hooks')).toBeVisible()
  await expect(search).toHaveValue('')
  await expect(hooksLink).toHaveAttribute('aria-current', 'page')

  // Nothing found says so, Clear search empties and keeps focus, Esc empties first then leaves.
  await search.click()
  await search.fill('xyznothing')
  await expect(results).toContainText('Nothing found')
  await page.getByRole('button', { name: 'Clear search' }).click()
  await expect(search).toHaveValue('')
  await expect(search).toBeFocused()

  await search.fill('backups')
  await expect(results).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(search).toHaveValue('')
  await expect(side).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(heading(page, 'Inbox')).toBeVisible()
  expect(path(page)).toBe('/inbox')
})

test('in the real Shell: ⌘-click on a hit asks for a second window and leaves this window untouched', async ({ openWindow }) => {
  const page = await openWindow({ ...shell, path: '/preferences' })
  await expect(heading(page, 'General')).toBeVisible()

  const asked = () =>
    page.waitForRequest((request) => request.url().endsWith('/v1/call') && (request.postData() ?? '').includes('new_window'))

  const search = findBox(page)
  const results = resultsGroup(page)
  await search.click()
  await search.fill('font')
  const fontHit = results.getByRole('link', { name: /Font/ })

  const [request] = await Promise.all([asked(), fontHit.click({ modifiers: ['Meta'] })])
  expect((request.postDataJSON() as { op: unknown }).op).toEqual({ window: { new_window: { address: '/preferences/look?part=fonts' } } })
  expect((await request.response())?.ok()).toBe(true)

  // Search stays full, still on General, focus not dropped to body.
  await expect(search).toHaveValue('font')
  await expect(heading(page, 'General')).toBeVisible()
  expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe('BODY')

  // Later pressing Appearance in the list focuses the screen as a whole, NOT the Font picker.
  await nav(page, 'Settings').getByRole('link', { name: 'Appearance', exact: true }).click()
  await expect(heading(page, 'Appearance')).toBeVisible()
  await expect(search).toHaveValue('')
  await expect(page.getByRole('main')).toBeFocused()
})

test('in the real Shell: Your name resets on Esc, keeps settings open while writing, and passes ⌘[ through', async ({ openWindow }) => {
  const page = await openWindow({ ...shell, path: '/inbox' })
  await expect(heading(page, 'Inbox')).toBeVisible()
  await mainNav(page).getByRole('link', { name: 'Preferences' }).click()
  await expect(heading(page, 'General')).toBeVisible()

  const nameField = page.getByRole('textbox', { name: 'Your name' })
  await nameField.fill('Someone else')
  await nameField.press('Escape')
  await expect(nameField).toHaveValue('Owner')
  await expect(nav(page, 'Settings')).toBeVisible()

  // Even when nothing is written, Esc in a writing field on the page does not kick out of settings.
  await nameField.press('Escape')
  await expect(nav(page, 'Settings')).toBeVisible()

  // Unused keys like ⌘[ pass through Your name to the window and navigate back.
  await nameField.press('Meta+[')
  await expect(heading(page, 'Inbox')).toBeVisible()
  expect(path(page)).toBe('/inbox')
})

test('in the real Shell: Back to app and Esc survive a reload via history entry state', async ({ openWindow }) => {
  // Loading the page again cuts the line on which it hears of changes.
  const page = await openWindow({ ...shell, path: '/team/TST/issues?view=board', causes: [/^failed: \/v1\/changes$/] })
  await expect(heading(page, 'All issues of Test')).toBeVisible()

  await mainNav(page).getByRole('link', { name: 'Preferences' }).click()
  const side = nav(page, 'Settings')
  await side.getByRole('link', { name: 'Appearance', exact: true }).click()
  await side.getByRole('link', { name: 'Hooks', exact: true }).click()
  await expect(heading(page, 'Hooks')).toBeVisible()

  await page.reload()
  await expect(heading(page, 'Hooks')).toBeVisible()
  await side.getByRole('button', { name: 'Back to app' }).click()
  await expect(heading(page, 'All issues of Test')).toBeVisible()
  expect(path(page)).toBe('/team/TST/issues?view=board')

  // Same with Esc after reload.
  await mainNav(page).getByRole('link', { name: 'Preferences' }).click()
  await side.getByRole('link', { name: 'Backups', exact: true }).click()
  await expect(heading(page, 'Backups')).toBeVisible()
  await page.reload()
  await expect(heading(page, 'Backups')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(heading(page, 'All issues of Test')).toBeVisible()
  expect(path(page)).toBe('/team/TST/issues?view=board')
})

test('in the real Shell: renamed buttons keep focus via data-setting and missing settings say so', async ({ openWindow }) => {
  const page = await openWindow({ ...shell, path: '/preferences?settings=empty' })
  await expect(heading(page, 'General')).toBeVisible()
  const search = findBox(page)
  const messages = page.getByRole('region', { name: 'Messages' })

  // Backups: "Back up now" -> "Try again" gets focus; "Restore from a backup" says none yet.
  await search.click()
  await search.fill('Back up now')
  await search.press('Enter')
  await expect(heading(page, 'Backups')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Try again' })).toBeFocused()

  await search.click()
  await search.fill('Restore from a backup')
  await search.press('Enter')
  await expect(messages).toContainText('No backups to restore yet.')

  // Crew: "Add an agent" -> "Resume draft" gets focus; "Retired" says nobody retired.
  await search.click()
  await search.fill('Add an agent')
  await search.press('Enter')
  await expect(heading(page, 'Crew')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Resume adding an agent' })).toBeFocused()

  await search.click()
  await search.fill('Retired')
  await search.press('Enter')
  await expect(messages).toContainText('No retired agents.')

  // AI accounts: "Add an account" -> "Resume draft" gets focus; "Refresh" says no account yet.
  await search.click()
  await search.fill('Add an account')
  await search.press('Enter')
  await expect(heading(page, 'AI accounts')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Resume account setup' })).toBeFocused()

  await search.click()
  await search.fill('Refresh')
  await search.press('Enter')
  await expect(messages).toContainText('No accounts to refresh yet.')
})

/** The name of the page that this one stands behind, if it does. */
const crewBefore = (id: keyof typeof crewPages) => {
  const { behindPage } = crewSearch[id]
  return behindPage && crewPages[behindPage]
}

const preferencesBefore = (id: keyof typeof preferencesPages) => {
  const { behindPage } = preferencesSearch[id]
  return behindPage && preferencesPages[behindPage as keyof typeof preferencesPages]
}

test('every search entry beside Preferences and Crew finds a real control on its page', async ({ openWindow }) => {
  test.slow()
  const page = await openWindow({ ...shell, path: '/preferences' })
  await expect(heading(page, 'General')).toBeVisible()
  const side = nav(page, 'Settings')
  const search = findBox(page)
  const results = resultsGroup(page)

  const allPages = [
    ...Object.entries(preferencesPages).map(([id, name]) => ({
      name,
      before: preferencesBefore(id as keyof typeof preferencesPages),
      settings: preferencesSearch[id as keyof typeof preferencesPages].settings ?? [],
    })),
    ...Object.entries(crewPages).map(([id, name]) => ({
      name,
      before: crewBefore(id as keyof typeof crewPages),
      settings: crewSearch[id as keyof typeof crewPages].settings ?? [],
    })),
  ]

  for (const { name: pageName, before, settings } of allPages) {
    await test.step(pageName, async () => {
      const link = side.getByRole('link', { name: pageName, exact: true })
      if (before === undefined) await link.click()
      else {
        // It has no line of its own: the page before it leads there.
        await side.getByRole('link', { name: before, exact: true }).click()
        await expect(link).toHaveCount(0)
        await page.getByRole('region', { name: pageName }).getByRole('link').click()
      }
      await expect(heading(page, pageName)).toBeVisible()
      for (const setting of settings) {
        await search.click()
        await search.fill(setting.name)
        await expect(results.getByRole('link', { name: setting.name }).first()).toBeVisible()
        await search.press('Enter')
        await expect(heading(page, pageName)).toBeVisible()
        const landed = await page.evaluate(() => {
          const content = document.getElementById('content')
          const active = document.activeElement
          return content !== null && active !== null && active !== content && content.contains(active)
        })
        expect(landed, `${pageName} -> ${setting.name}`).toBe(true)
      }
    })
  }
})

test('in the real Shell: late-loading pages focus the found setting without false missing messages, give up on input, and report missing once loaded', async ({ openWindow }) => {
  const slow = await openWindow({ ...shell, path: '/preferences?delay=600' })
  await expect(slow.getByRole('textbox', { name: 'Your name' })).toBeVisible({ timeout: 5_000 })
  const slowSearch = findBox(slow)
  const slowMessages = slow.getByRole('region', { name: 'Messages' })
  await slowSearch.click()
  await slowSearch.fill('Retired')
  await slowSearch.press('Enter')
  await expect(heading(slow, 'Crew')).toBeVisible()
  await expect(slow.locator('main [aria-busy="true"]')).toBeVisible()
  await expect(slowMessages).not.toContainText('No retired agents.')
  await expect(slow.getByRole('button', { name: /^Reactivate / }).first()).toBeFocused({ timeout: 5_000 })
  await expect(slowMessages).not.toContainText('No retired agents.')

  // User starts typing in "Find a setting" before the delayed page arrives: focus is not stolen.
  await slowSearch.click()
  await slowSearch.fill('Back up now')
  await slowSearch.press('Enter')
  await expect(heading(slow, 'Backups')).toBeVisible()
  await expect(slow.locator('main [aria-busy="true"]')).toBeVisible()
  await slowSearch.click()
  await slowSearch.fill('font')
  await expect(slow.getByRole('button', { name: 'Back up now' })).toBeVisible({ timeout: 5_000 })
  await expect(slowSearch).toBeFocused()
  await expect(slowMessages).not.toContainText('isn’t on this page')

  // Truly missing: stays quiet while loading, says missing only after loaded.
  const missing = await openWindow({ ...shell, path: '/preferences?delay=600&settings=empty' })
  await expect(missing.getByRole('textbox', { name: 'Your name' })).toBeVisible({ timeout: 5_000 })
  const missingSearch = findBox(missing)
  const missingMessages = missing.getByRole('region', { name: 'Messages' })
  await missingSearch.click()
  await missingSearch.fill('Retired')
  await missingSearch.press('Enter')
  await expect(heading(missing, 'Crew')).toBeVisible()
  await expect(missing.locator('main [aria-busy="true"]')).toBeVisible()
  await expect(missingMessages).not.toContainText('No retired agents.')
  await expect(missing.locator('main [aria-busy="true"]')).toHaveCount(0, { timeout: 5_000 })
  await expect(missingMessages).toContainText('No retired agents.')
})

test('in the real Shell: Back to app forgets an overwritten forward step and opens Waiting on you', async ({ openWindow }) => {
  // Reviewer's steps: Inbox, Preferences, "Waiting on you" at the foot, ⌘[, Appearance, Hooks, "Back to app".
  const page = await openWindow({ ...shell, path: '/inbox' })
  await expect(heading(page, 'Inbox')).toBeVisible()
  await mainNav(page).getByRole('link', { name: 'Preferences' }).click()
  await expect(heading(page, 'General')).toBeVisible()

  const side = nav(page, 'Settings')
  await side.locator('.set-side-waiting').click()
  await expect(heading(page, 'Waiting on you')).toBeVisible()

  await page.keyboard.press('Meta+[')
  await expect(heading(page, 'General')).toBeVisible()
  await side.getByRole('link', { name: 'Appearance', exact: true }).click()
  await expect(heading(page, 'Appearance')).toBeVisible()
  await side.getByRole('link', { name: 'Hooks', exact: true }).click()
  await expect(heading(page, 'Hooks')).toBeVisible()

  await side.getByRole('button', { name: 'Back to app' }).click()
  await expect(heading(page, 'Waiting on you')).toBeVisible()
  expect(path(page)).toBe('/waiting')
})

test('when a focused agent at the foot goes off shift, focus moves to the agent standing there now, else Waiting on you', async ({ page }) => {
  await page.clock.install()
  await page.setViewportSize({ width: 1440, height: 900 })
  await openGallery(page)
  await page.clock.pauseAt(new Date((await page.evaluate(() => Date.now())) + 1000))
  const side = nav(page, 'Settings')

  const allAgents = [
    { id: 1, name: 'agent-a', portrait: 'sheep-white', state: 'Working', color: 'mut', loud: false, href: '/crew?agent=1' },
    { id: 2, name: 'agent-c', portrait: 'skein-red', state: 'Working', color: 'mut', loud: false, href: '/crew?agent=3' },
    { id: 3, name: 'agent-d', portrait: 'sheep-four-horns', state: 'Waiting on you', color: 'ask', loud: true, href: '/crew?agent=4' },
    { id: 4, name: 'agent-b', portrait: 'skein-yellow', state: 'Stuck', color: 'stuck', loud: true, href: '/crew?agent=2' },
  ]
  const setAgents = (ids: number[]) =>
    page.evaluate(
      (next) => window.dispatchEvent(new CustomEvent('gallery-agents', { detail: next })),
      ids.map((id) => allAgents.find((one) => one.id === id)).filter(Boolean),
    )

  // Focused middle agent (agent-c, spot 2) goes off shift -> agent-d (now spot 2) gets focus, arrows keep working.
  await side.getByRole('link', { name: /agent-c/ }).focus()
  await setAgents([1, 3, 4])
  await expect(side.getByRole('link', { name: /agent-d/ })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(heading(page, 'General')).toBeVisible()
  await page.keyboard.press('ArrowDown')
  await expect(side.getByRole('link', { name: /agent-b/ })).toBeFocused()

  // Focused last agent (agent-b) goes off shift -> new last agent (agent-d) gets focus.
  await setAgents([1, 3])
  await expect(side.getByRole('link', { name: /agent-d/ })).toBeFocused()

  // Reordering while focused keeps focus with the same agent.
  await setAgents([3, 1])
  await expect(side.getByRole('link', { name: /agent-d/ })).toBeFocused()

  // Focused first agent goes off shift -> remaining agent gets focus; then last agent goes -> Waiting on you gets focus.
  await setAgents([1])
  await expect(side.getByRole('link', { name: /agent-a/ })).toBeFocused()
  await page.clock.runFor(450)
  await setAgents([])
  await expect(side.getByRole('link', { name: 'Waiting on you 4', exact: true })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(heading(page, 'General')).toBeVisible()
  await page.clock.runFor(450)
  await page.keyboard.press('Enter')
  await expect(heading(page, 'General')).toBeHidden()
})

test('without Waiting on you, the last agent hands focus back to the open settings page', async ({ page }) => {
  await openGallery(page, { view: 'prefs', nowaiting: '1' })
  const side = nav(page, 'Preferences')
  await expect(side.getByRole('link', { name: 'Waiting on you 4', exact: true })).toHaveCount(0)
  await side.getByRole('link', { name: /agent-a/ }).focus()
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('gallery-agents', { detail: [] })))
  await expect(side.getByRole('link', { name: 'General', exact: true })).toBeFocused()
})

test('in a low window the agents are one row of faces, with a sign for who waits or is stuck, and names on hover', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 640 })
  for (const mode of ['light', 'dark']) {
    const said = await openGallery(page, { mode })
    await expectWellMade(page)
    expect(said).toEqual([])
    if (process.env['PICTURES']) await page.screenshot({ path: `${process.env['PICTURES']}/faces-${mode}.png` })
  }
  const row = nav(page).getByRole('list', { name: 'Agents on shift' })
  // VoiceOver hears what the signs say.
  const faces = ['agent-a: Working', 'agent-c: Working', 'agent-d: Waiting on you', 'agent-b: Stuck'].map((name) => row.getByRole('link', { name, exact: true }))
  await expect(row.getByRole('link')).toHaveCount(faces.length)
  const boxes = await Promise.all(faces.map(async (face) => face.boundingBox()))
  expect(new Set(boxes.map((box) => box?.y)).size, 'they stand in one row').toBe(1)
  await expect(row.locator('.side-face-sign')).toHaveCount(2)
  // From somewhere else, as a hand does.
  await page.mouse.move(500, 300)
  await page.mouse.move(400, 300)
  await faces[2]?.hover()
  await expect(page.getByRole('tooltip')).toHaveText('agent-d: Waiting on you')
  // The arrows go along the row, both ways.
  await faces[0]?.focus()
  await page.keyboard.press('ArrowRight')
  if (faces[1]) await expect(faces[1]).toBeFocused()
  await page.keyboard.press('End')
  if (faces[3]) await expect(faces[3]).toBeFocused()
  await page.keyboard.press('ArrowLeft')
  if (faces[2]) await expect(faces[2]).toBeFocused()
})

test('resizing across the small-window breakpoint keeps focus on the focused agent link in both directions', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const said = await openGallery(page)
  const side = nav(page)
  const list = side.getByRole('list', { name: 'Agents on shift' })

  // Focus agent-c in the tall list, then shrink below the small-window breakpoint.
  await list.getByRole('link', { name: /agent-c/ }).focus()
  await expect(list.getByRole('link', { name: /agent-c/ })).toBeFocused()
  await page.setViewportSize({ width: 960, height: 640 })
  await expect(list).toHaveClass(/side-faces/)
  await expect(list.getByRole('link', { name: 'agent-c: Working', exact: true })).toBeFocused()

  // ArrowRight moves along the face row; growing back keeps focus and leaves no tooltip open.
  await page.keyboard.press('ArrowRight')
  await expect(list.getByRole('link', { name: 'agent-d: Waiting on you', exact: true })).toBeFocused()
  await page.setViewportSize({ width: 1280, height: 800 })
  await expect(list).toHaveClass(/set-side-agents/)
  await expect(list.getByRole('link', { name: /agent-d/ })).toBeFocused()
  await expect(page.getByRole('tooltip')).toHaveCount(0)

  // ArrowDown and Enter continue working on the list after resizing back.
  await page.keyboard.press('ArrowDown')
  await expect(list.getByRole('link', { name: /agent-b/ })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(heading(page, 'Crew')).toBeVisible()
  expect(said).toEqual([])
})
