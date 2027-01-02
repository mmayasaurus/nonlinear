import { expect, test } from './nonlinear.ts'

test.use({ issues: 5 })

test('each screen has one quiet sign at the edge, and opening the guide leaves it in place', async ({ openWindow }) => {
  test.slow()
  // The built pages of all.ts, including both kinds of history and the first start.
  const screens = [
    ['/trash', '.thrown-head'],
    ['/history', '.past-head'],
    ['/issue/TST-1/history', '.past-head'],
    ['/preferences', '.page-head'],
    ['/preferences/look', '.page-head'],
    ['/welcome', '.start-page'],
    ['/nothing-here', '.nowhere'],
  ] as const
  const page = await openWindow({ path: '/trash' })
  const sign = page.getByRole('button', { name: 'Open guide for this screen' })
  const guide = page.getByRole('complementary', { name: 'Guide' })
  for (const [path, where] of screens) {
    await page.evaluate((detail) => window.dispatchEvent(new CustomEvent('nonlinear:go', { detail })), path)
    await expect.poll(() => new URL(page.url()).pathname).toBe(path)
    await expect(page.locator(where)).toBeVisible()
    for (const [width, height, colorScheme] of [
      [1440, 900, 'light'], [1440, 900, 'dark'], [960, 640, 'light'], [960, 640, 'dark'],
    ] as const) {
      await page.setViewportSize({ width, height })
      await page.emulateMedia({ colorScheme })
      await expect(sign, path).toHaveCount(1)
      await expect(sign).toHaveAttribute('aria-expanded', 'false')
      await expect(sign).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
      const head = page.locator(where === '.nowhere' ? '.page-head' : where)
      // The head of the screen before can still be there: some have the same.
      await expect.poll(async () => {
        const edge = await head.evaluate((one) => one.getBoundingClientRect().right - one.clientLeft)
        return Math.round(edge - ((await sign.boundingBox())?.x ?? 0) - 32)
      }, path).toBe(width === 960 ? 14 : 18)
      const before = await sign.boundingBox()
      expect(before).toMatchObject({ width: 32, height: 32 })
      // While a screen reads what it shows, its head can be drawn anew.
      let original: Awaited<ReturnType<typeof head.boundingBox>> = null
      await expect.poll(async () => (original = await head.boundingBox())).not.toBeNull()
      await sign.press('Enter')
      await expect(guide).toBeVisible()
      const close = page.getByRole('main').getByRole('button', { name: 'Close guide', expanded: true })
      expect(await close.boundingBox(), path).toEqual(before)
      await expect.poll(() => head.boundingBox(), path).toEqual(original)
      await close.press('Space')
      await expect(guide).toHaveCount(0)
    }
  }
})

test('the sign stays in a broken screen and the guide leaves room for a screen’s own right side', async ({ openWindow }) => {
  const page = await openWindow({ shows: 'shell', path: '/waiting' })
  const sign = page.getByRole('button', { name: 'Open guide for this screen' })
  // The star comes with the first answer. The page menu now stands between it and the sign.
  const star = page.getByRole('button', { name: 'Pin to sidebar', exact: true })
  await expect(star).toBeVisible()
  await page.getByRole('button', { name: 'Change something' }).focus()
  await page.keyboard.press('Tab')
  await expect(star).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('main').getByRole('button', { name: 'Actions for Waiting on you', exact: true })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(sign).toBeFocused()
  await page.getByRole('button', { name: 'Break this screen' }).click()
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(sign).toBeVisible()
  // Waiting on you and Inbox share the panes. The issue has its own side.
  for (const [path, body] of [['/real/panes', '.screen'], ['/real/issue', '.issue']] as const) {
    await page.evaluate((detail) => window.dispatchEvent(new CustomEvent('nonlinear:go', { detail })), path)
    const screen = page.locator(body)
    await expect(screen).toBeVisible()
    const width = await screen.evaluate((box) => box.clientWidth)
    await sign.press('Enter')
    await expect.poll(() => screen.evaluate((box) => box.clientWidth)).toBe(width - 384)
    await expect(page.getByRole('complementary', { name: 'Guide' })).toHaveCSS('width', '384px')
    await page.keyboard.press('Escape')
    await expect(sign).toBeFocused()
  }
})
