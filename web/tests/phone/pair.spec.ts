import { expect, test, type Page } from '@playwright/test'
import { asked, expectInSight, expectMadeForAPhone, expectOnPage, looks, open, press, tap } from './phone.ts'
import { isOnlySlow } from '../said.ts'

// Getting the phone's app, and pairing it with the Mac.

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

for (const { name, ...look } of looks) {
  test(`every step of pairing, ${name}: it can be read, pressed and reached`, async ({ page }) => {
    const said: string[] = []
    for (const show of ['PhoneAdd', 'PhoneScan', 'PhoneScanRefused', 'PhonePaste', 'PhonePasteOld', 'PhoneDigits', 'PhoneNotPaired', 'PhoneTell']) {
      await test.step(show, async () => {
        said.push(...(await open(page, show, look)))
        await expectMadeForAPhone(page, look)
      })
    }
    expect(said).toEqual([])
  })
}

test('the phone’s own page stands by itself, and says how it gets onto the Home Screen', async ({ page }) => {
  const said: string[] = []
  page.on('console', (message) => { if (!isOnlySlow(message)) said.push(message.text()) })
  page.on('pageerror', (error) => said.push(error.message))
  await page.goto(`http://127.0.0.1:${process.env['GALLERY_PORT'] ?? ''}/phone.html`)
  await expect(page.getByRole('heading', { name: 'Put Nonlinear on your Home Screen' })).toBeVisible()
  await expect(page.locator('meta[name=viewport]')).toHaveAttribute('content', /viewport-fit=cover/)
  // Without one, the iPhone takes a picture of the page as the icon.
  const icon = await page.locator('link[rel=apple-touch-icon]').evaluate(async (link: HTMLLinkElement) => {
    const picture = new Image()
    picture.src = link.href
    await picture.decode()
    const canvas = document.createElement('canvas')
    canvas.width = picture.width
    canvas.height = picture.height
    const pen = canvas.getContext('2d')
    pen?.drawImage(picture, 0, 0)
    // The iPhone rounds the corners itself, and makes black of what one can see through.
    const last = picture.width - 1
    return { width: picture.width, height: picture.height, corners: [[0, 0], [last, 0], [0, last], [last, last]].map(([x = 0, y = 0]) => pen?.getImageData(x, y, 1, 1).data[3]) }
  })
  expect(icon).toEqual({ width: 180, height: 180, corners: [255, 255, 255, 255] })
  // In Safari it never scans anything.
  await expect(page.getByRole('button')).toHaveCount(0)
  expect(said).toEqual([])
})

test('in Safari: four steps, in the words of Apple’s guide', async ({ page }) => {
  await open(page, 'PhoneAdd')
  await expect(page.getByText('It works from there only. Here in Safari it can’t keep anything, so it shows nothing.')).toBeVisible()
  await expect(page.getByRole('listitem')).toHaveText([/Press\s+left of the address, then Share\./, /Scroll down, and choose Add to Home Screen\./, /Turn on Open as Web App, and press Add\./, /Open Nonlinear from your Home Screen\./])
  await expect(page.getByRole('img', { name: 'the page menu', exact: true })).toBeVisible()
  await expect(page.getByRole('img', { name: 'Safari’s own bar: the page menu is left of the address' })).toBeVisible()
})

test('scanning: a photo of the picture does it too, and so does the code', async ({ page }) => {
  await open(page, 'PhoneScan')
  await expect(page.getByText('If the camera stays black, try one of these.')).toBeVisible()
  const picks = page.waitForEvent('filechooser')
  await tap(page, button(page, 'Use a photo'))
  await (await picks).setFiles({ name: 'picture.png', mimeType: 'image/png', buffer: Buffer.from('x') })
  await expect.poll(() => asked(page)).toEqual(['photo picture.png'])
  await tap(page, page.getByRole('link', { name: 'Paste the code' }))
  await expect(page.getByRole('heading', { name: 'Paste the code' })).toBeVisible()
})

test('a camera that isn’t allowed says what to do', async ({ page }) => {
  await open(page, 'PhoneScanRefused')
  await expect(page.getByRole('status')).toHaveText('Your iPhone doesn’t let Nonlinear use the camera. Open Nonlinear again and allow it, or try one of these.')
})

test('the code is pasted by the button, or typed', async ({ page }) => {
  await open(page, 'PhonePaste')
  await tap(page, button(page, 'Paste'))
  await page.getByRole('textbox', { name: 'The code' }).fill('nl1.abc')
  await tap(page, button(page, 'Use this code'))
  await expect.poll(() => asked(page)).toEqual(['paste', 'use nl1.abc'])
  await expect(page.getByRole('heading', { name: 'Does your Mac show the same number?' })).toBeVisible()
})

test('a code that is too old says so, and what comes next', async ({ page }) => {
  await open(page, 'PhonePasteOld')
  await expect(page.getByRole('alert')).toHaveText('This code is too old. It works once, and for five minutes. Press Copy the code on your Mac again, then paste the new one.')
  await expect(button(page, 'Paste the new one')).toBeVisible()
})

test('the keyboard covers neither the code nor its button', async ({ page }) => {
  for (const size of ['usual', 'least'] as const) {
    await open(page, 'PhonePaste', { size }, { keyboard: '1' })
    await page.getByRole('textbox').click()
    await expectInSight(page, { size }, size === 'usual' ? 292 : 260)
  }
})

test('the six digits are read one by one, and “different” ends it', async ({ page }) => {
  await open(page, 'PhoneDigits')
  await expect(page.getByRole('img', { name: '4 1 7 0 8 2' })).toBeVisible()
  await expect(page.getByText('Until then this phone gets nothing.')).toBeVisible()
  await tap(page, button(page, 'The numbers are different'))
  await expect(page.getByRole('heading', { name: 'This phone isn’t paired' })).toBeVisible()
  await expect(page.getByText(/Then nobody is let in/)).toBeVisible()
  await expect.poll(() => asked(page)).toEqual(['different'])
})

test('paired: the iPhone is asked only after a press', async ({ page }) => {
  await open(page, 'PhoneTell')
  await expect(page.getByText('Your 42 open issues are here')).toBeVisible()
  await expect(page.getByText('What is in your issues never stands on the locked screen.')).toBeVisible()
  expect(await asked(page)).toEqual([])
  await tap(page, button(page, 'Yes, let my iPhone ask'))
  await expect.poll(() => asked(page)).toEqual(['askIPhone'])
  await tap(page, page.getByRole('link', { name: 'Not now' }))
  await expect(page.getByRole('heading', { name: 'Waiting on you' })).toBeVisible()
})

test('a real keyboard makes the page lower, and it is as high as before once that is gone', async ({ page }) => {
  await open(page, 'PhonePaste', {}, { real: '1' })
  const high = () => page.locator('.phone').evaluate((one) => one.getBoundingClientRect().height)
  /** The iPhone says it by this number alone: the page itself stays as high as it is. */
  const covers = (much: number) => page.evaluate((much) => {
    const seen = window.visualViewport
    if (!seen) return
    Object.defineProperty(seen, 'height', { configurable: true, get: () => window.innerHeight - much })
    seen.dispatchEvent(new Event('resize'))
  }, much)
  await expect.poll(high).toBe(844)
  // A number alone is no keyboard: nobody writes.
  await covers(300)
  expect(await high()).toBe(844)
  await page.getByRole('textbox').focus()
  await covers(336)
  await expect.poll(high).toBe(508)
  await expect.poll(async () => {
    const box = await button(page, 'Paste').boundingBox()
    return box ? box.y + box.height : Infinity
  }).toBeLessThanOrEqual(508)
  // On iOS 26 some 24 pixels can stay after it.
  await covers(24)
  await expect.poll(high).toBe(844)
})

test('the focus goes along from step to step', async ({ page }) => {
  await open(page, 'PhoneScan')
  await press(page, page.getByRole('link', { name: 'Paste the code' }))
  await expect(page.getByRole('heading', { name: 'Paste the code' })).toBeVisible()
  await expectOnPage(page)
  await press(page, page.getByRole('link', { name: 'Camera' }))
  await expect(page.getByRole('heading', { name: 'Scan the picture on your Mac' })).toBeVisible()
  await expectOnPage(page)
})
