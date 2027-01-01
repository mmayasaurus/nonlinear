import type { Page } from '@playwright/test'
import { paper } from '../src/gallery/samples.ts'
import { expectNoBarriers, heldIn, paste, pointAt, press, until } from './gallery.ts'
import { expect, test } from './nonlinear.ts'
import { attach, file } from './real-parts.ts'
import { AWAY, button, called, goOn, openScreen as open, pressAll, said } from './usage-and-files.ts'

// The files of an issue, with the made-up ones of the gallery. The picture, the sound and the
// film are real, and WebKit shows and plays them.

const about = (page: Page) => page.locator('.file-about')

const states = [
  'Files', 'FilesNone', 'FilesOff', 'FilesSending', 'FileTrashed', 'FileRemoved', 'FilePicture', 'FileText', 'FileHtml', 'FileLong', 'FileSound', 'FileFilm',
  'FilmOdd', 'FilmBig', 'FileOther', 'FilePdf', 'FileFetching', 'FileRefused',
]
for (const [theme, mode, size] of [
  ['fleece', 'light', { width: 1440, height: 900 }], ['black-sheep', 'dark', { width: 960, height: 640 }],
] as const) {
  test(`${theme}, ${mode}, ${String(size.width)} wide: every state can be read`, async ({ page }) => {
    test.setTimeout(240_000) // axe looks at eighteen pages
    await page.setViewportSize(size)
    for (const show of states) {
      const complaints = await open(page, show, { theme, mode })
      if (show === 'FilePdf') await expect(page.getByText('What a claim is', { exact: true })).toBeVisible()
      // The controls of a film or a sound are WebKit's own.
      await expectNoBarriers(page)
      expect(complaints, show).toEqual([])
    }
  })
}

/** Lets files go over the page, or only holds them there: at the ground if it shows, else at
    `at`. A name that ends in a slash is a folder. Gives back which events were taken, which is
    what keeps the web view from leaving the page and showing the file. */
async function drag(page: Page, names: string[], events: string[], at = '.gallery-issue') {
  return page.evaluate(({ names, events, at }) => {
    const data = new DataTransfer()
    for (const name of names) data.items.add(new File(['x'], name))
    return events.map((event) => {
      const where = document.querySelector('.drop-over') ?? document.querySelector(at)
      return where?.dispatchEvent(new DragEvent(event, { bubbles: true, cancelable: true, dataTransfer: data })) === false
    })
  }, { names, events, at })
}

/** The web view tells a folder from a file. Nothing made by hand is one, so here a folder is
    what is called so. */
const withFolders = (page: Page) => page.addInitScript(() => {
  const real = Object.getOwnPropertyDescriptor(DataTransferItem.prototype, 'webkitGetAsEntry')?.value as (this: DataTransferItem) => FileSystemEntry | null
  DataTransferItem.prototype.webkitGetAsEntry = function (this: DataTransferItem) {
    return this.getAsFile()?.name === 'A folder' ? ({ isDirectory: true } as FileSystemEntry) : real.call(this)
  }
})

test('files are dropped anywhere on the page, several at once, and a folder is told apart', async ({ page }) => {
  await withFolders(page)
  await open(page, 'Files')
  const over = page.locator('.drop-over')
  await drag(page, ['a.png', 'b.png', 'c.png', 'd.png'], ['dragenter'])
  await expect(over).toContainText('Let go, and 4 files go on TST-14')
  await drag(page, ['a.png'], ['dragleave'])
  await expect(over).toHaveCount(0)
  await drag(page, ['a.png'], ['dragenter'])
  await expect(over).toContainText('Let go, and 1 file goes on TST-14')
  await drag(page, ['a.png', 'b.csv'], ['dragover', 'drop'])
  await expect(over).toHaveCount(0)
  expect(await called(page)).toEqual(['onAttach a.png, b.csv'])
  // A folder isn't attached. The file beside it is.
  await drag(page, ['A folder', 'c.txt'], ['dragenter', 'drop'])
  await expect(said(page).getByText('Can’t attach a folder')).toHaveCount(1)
  // One that is pasted is told apart too, and says so.
  await paste(page, ['A folder'])
  await expect(said(page).getByText('Can’t attach a folder')).toHaveCount(2)
  expect(await called(page)).toEqual(['onAttach a.png, b.csv', 'onAttach c.txt'])
})

test('the ground for files never stays: the pointer or Esc takes it away', async ({ page }) => {
  await open(page, 'Files')
  const over = page.locator('.drop-over')
  // The files left, and nobody heard it: no `dragleave` came.
  await drag(page, ['a.png'], ['dragenter'])
  await expect(over).toBeVisible()
  // While files are held, a pointer doesn't move. So one that does says that they are gone.
  await page.mouse.move(300, 300)
  await page.mouse.move(320, 310)
  await expect(over).toHaveCount(0)
  await drag(page, ['a.png'], ['dragenter'])
  await expect(over).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(over).toHaveCount(0)
})

test('a text that is dragged isn’t taken for a file', async ({ page }) => {
  await open(page, 'Files')
  await page.evaluate(() => {
    const data = new DataTransfer()
    data.setData('text/plain', 'a card')
    document.querySelector('.gallery-issue')?.dispatchEvent(new DragEvent('dragenter', { bubbles: true, dataTransfer: data }))
  })
  await expect(page.locator('.drop-over')).toHaveCount(0)
})

test('pasted pictures get names of their own, and a small window or a field keeps what is meant for it', async ({ page }) => {
  // Two in the same second.
  await page.clock.setFixedTime(new Date(2026, 11, 26, 14, 46, 5))
  await open(page, 'Files')
  await paste(page, ['image.png', 'image.png'])
  await paste(page, ['image.png'])
  const named = ['onAttach Pasted 2026-12-26 at 14.46.05.png, Pasted 2026-12-26 at 14.46.05 (2).png', 'onAttach Pasted 2026-12-26 at 14.46.05 (3).png']
  expect(await called(page)).toEqual(named)

  // A small window that hangs on the page, and a field with words in it.
  await page.evaluate(() => {
    document.querySelector('.gallery-issue')?.insertAdjacentHTML('beforeend', '<div role="dialog" id="small" aria-label="Small"><input id="inside" aria-label="Inside"></div><input id="field" aria-label="Field">')
  })
  await paste(page, ['image.png'], '#inside')
  // Cells of a spreadsheet come as words and as a picture of them. The words are meant.
  await paste(page, ['image.png'], '#field', 'a\tb')
  // Files that are held over the small window aren't for the issue behind it: its ground
  // doesn't show, here seen while it shows a moment later for the page itself.
  const held = await drag(page, ['a.png'], ['dragenter', 'dragover'], '#small')
  await drag(page, ['a.png'], ['dragenter'], '#field')
  await expect(page.locator('.drop-over')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('.drop-over')).toHaveCount(0)
  await drag(page, ['a.png'], ['dragenter', 'dragover'], '#small')
  await page.evaluate(() => new Promise((drawn) => { requestAnimationFrame(() => { requestAnimationFrame(drawn) }) }))
  await expect(page.locator('.drop-over')).toHaveCount(0)
  // And let go there, they aren't attached to it.
  const dropped = await drag(page, ['a.png'], ['drop'], '#small')
  expect(await called(page)).toEqual(named)
  // The web view doesn't leave the page for the file either.
  expect([...held, ...dropped]).toEqual([true, true, true])
})

test('files are chosen, several at once', async ({ page }) => {
  await open(page, 'Files')
  const chooser = page.waitForEvent('filechooser')
  await button(page, 'Attach').focus()
  await page.keyboard.press('Enter')
  const asks = await chooser
  expect(asks.isMultiple()).toBe(true)
  await asks.setFiles([{ name: 'one.txt', mimeType: 'text/plain', buffer: Buffer.from('1') }, { name: 'two.txt', mimeType: 'text/plain', buffer: Buffer.from('2') }])
  await expect(said(page)).toContainText('onAttach one.txt, two.txt')
  // The next time the field is empty. Else the same file again would be no change to the web
  // view, and nothing would happen: that is the only way back after "Stop".
  const again = page.waitForEvent('filechooser')
  await page.keyboard.press('Enter')
  await again
  expect(await page.locator('.files input[type=file]').evaluate((field: HTMLInputElement) => field.value)).toBe('')
})

test('while Nonlinear doesn’t answer nothing can be attached, and it says why', async ({ page }) => {
  await open(page, 'FilesOff')
  await drag(page, ['a.png'], ['dragenter'])
  await expect(page.locator('.drop-over')).toContainText('Nothing can go on TST-14 now')
  await drag(page, ['a.png'], ['drop'])
  await expect(page.locator('.drop-over')).toHaveCount(0)
  // What is attached stands here in the same moment.
  await expect(page.locator('.files-going')).toHaveCount(0)
  await expect(said(page).getByText('The file wasn’t added')).toHaveCount(1)
  await paste(page, ['image.png'])
  await expect(said(page).getByText('The file wasn’t added')).toHaveCount(2)
  await button(page, 'Attach').hover()
  await expect(page.getByRole('tooltip')).toHaveText(AWAY)
  let choosers = 0
  page.on('filechooser', () => { choosers++ })
  expect(await pressAll(page, ['Attach', 'Restore the file with proof for “A claim is saved even if the app closes mid-way”'])).toEqual([])
  expect(choosers).toBe(0)
  // A file from outside says so in the list too.
  await expect(page.getByRole('link', { name: /old-board\.zip/ })).toContainText('from outside')
  // Sending again needs the server. Stopping doesn't.
  await open(page, 'FilesSending', { off: '1' })
  expect(await pressAll(page, ['Try again: notes.txt', 'Stop two-agents.mov'])).toEqual(['onStop 2'])
})

test('files on their way: how far, a way to stop, and what wasn’t attached stays to be read', async ({ page }) => {
  await open(page, 'FilesSending')
  const lines = page.locator('.files-going > li')
  const count = page.locator('.files-head').getByRole('status')
  // A file that was refused isn't one that is attached, and it is no reason to offer "Stop".
  await expect(count).toHaveText('1 of 5 attached, 2 weren’t')
  await expect(page.getByRole('progressbar', { name: 'two-agents.mov' })).toHaveAttribute('aria-valuenow', /^25/)
  await expect(lines.nth(3)).toContainText('620 MB exceeds the 500 MB limit. The file wasn’t sent.')
  await expect(lines.nth(4)).toContainText('Nonlinear stopped answering, so this file wasn’t sent.')

  // Enter twice, which no guard holds back: only this file stops, and its line stays.
  await button(page, 'Stop two-agents.mov').focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await expect(lines.nth(1)).toContainText('Stopped, so it isn’t attached')
  await expect(lines.nth(1)).toBeFocused()
  await expect(lines).toHaveCount(5)
  await expect(count).toHaveText('1 of 5 attached, 3 weren’t')
  expect(await called(page)).toEqual(['onStop 2'])
  // The same with the pointer: the second half of a double press lands on nothing else.
  await pointAt(page, button(page, 'Stop who-has-it.png'))
  await press(page)
  await press(page, 2)
  await expect(lines.nth(2)).toContainText('Stopped, so it isn’t attached')
  expect(await called(page)).toEqual(['onStop 2', 'onStop 3'])
  // Nothing is on its way now, so the one button at the top attaches again.
  await expect(button(page, 'Stop all')).toHaveCount(0)

  // What was refused can be tried again, and the line has the focus, not the button after it.
  await button(page, 'Try again: notes.txt').focus()
  await page.keyboard.press('Enter')
  await expect(lines.nth(4)).toContainText('Queued')
  await expect(lines.nth(4)).toBeFocused()
  await expect(count).toHaveText('1 of 5 attached, 3 weren’t')
  // A line that is taken away gives the focus to the next one.
  await button(page, 'Dismiss whole-afternoon.mov').focus()
  await page.keyboard.press('Enter')
  await expect(lines).toHaveCount(4)
  await expect(lines.nth(3)).toBeFocused()
  await expect(lines.nth(3)).toContainText('notes.txt')
  // The button at the top stays the same one, so it keeps the focus. It is given no event.
  await button(page, 'Stop all').focus()
  await page.keyboard.press('Enter')
  await expect(button(page, 'Attach')).toBeFocused()
  await expect(lines.nth(3)).toContainText('Stopped, so it isn’t attached')
  expect(await called(page)).toEqual(['onStop 2', 'onStop 3', 'onAgain 5', 'onTakeAway 4', 'onStopAll 0'])
})

test('what happens by itself to files on their way never changes what a key or a press means', async ({ page }) => {
  await page.clock.install()
  await open(page, 'FilesSending')
  await page.clock.pauseAt(Date.now() + 60_000)
  const lines = page.locator('.files-going > li')
  const stop = button(page, 'Stop who-has-it.png')
  const hasBegun = () => until(page, () => expect(lines.nth(2)).toHaveAttribute('data-state', 'going', { timeout: 100 }))
  // The file begins to go while the focus is on its "Stop". That is the same button still.
  await stop.focus()
  await goOn(page)
  await hasBegun()
  await expect(stop).toBeFocused()
  await page.keyboard.press('Enter')
  await until(page, () => expect(lines.nth(2)).toContainText('Stopped', { timeout: 100 }))
  expect(await called(page)).toEqual(['onStop 3'])

  // The same with the pointer: right before a press, and in the middle of one.
  for (const isInPress of [false, true]) {
    const complaints = await open(page, 'FilesSending')
    await pointAt(page, stop)
    await page.clock.runFor(2_000)
    if (isInPress) await page.mouse.down()
    await goOn(page)
    await hasBegun()
    if (isInPress) await page.mouse.up()
    else await press(page)
    expect(heldIn(complaints)).toEqual([])
    expect(await called(page)).toEqual(['onStop 3'])
  }

  // Files begin to go by a paste, in the moment in which somebody presses "Attach".
  let choosers = 0
  page.on('filechooser', () => { choosers++ })
  await open(page, 'FilesSending', { hold: '1' })
  await paste(page, ['a.png'])
  // Only what is over has gone. A pasted picture that was refused is nowhere else.
  await until(page, () => expect(lines).toHaveCount(4, { timeout: 100 }))
  await expect(lines.locator('strong')).toHaveText(['two-agents.mov', 'who-has-it.png', 'notes.txt', 'a.png'])
  await expect(button(page, 'Try again: notes.txt')).toBeVisible()
  await open(page, 'Files', { hold: '1' })
  await button(page, 'Attach').focus()
  await paste(page, ['a.png'])
  await until(page, () => expect(button(page, 'Stop all')).toBeFocused({ timeout: 100 }))
  await page.keyboard.press('Enter')
  expect(await called(page)).toEqual(['onAttach a.png'])
  // VoiceOver presses with a click alone, without a pointer or a key. That one counts.
  await page.clock.runFor(500)
  await button(page, 'Stop all').evaluate((one: HTMLElement) => { one.click() })
  expect(await called(page)).toEqual(['onAttach a.png', 'onStopAll 0'])
  await open(page, 'Files', { hold: '1' })
  await button(page, 'Attach').focus()
  await paste(page, ['a.png'])
  await until(page, () => expect(button(page, 'Stop all')).toBeFocused({ timeout: 100 }))
  // The other way round: all of them are there, in the middle of a press of "Stop all".
  await goOn(page)
  await until(page, () => expect(lines).toHaveAttribute('data-state', 'going', { timeout: 100 }))
  await page.clock.runFor(500)
  await page.keyboard.down('Enter')
  await goOn(page)
  await until(page, () => expect(button(page, 'Attach')).toBeFocused({ timeout: 100 }))
  await page.keyboard.up('Enter')
  await page.keyboard.press('Enter')
  expect(await called(page)).toEqual(['onAttach a.png'])
  expect(choosers).toBe(0)
  // After a pause the keys mean what stands there.
  await page.clock.runFor(500)
  const chooser = page.waitForEvent('filechooser')
  await page.keyboard.press('Enter')
  await chooser
})

test('a picture fits its place, or has its real size', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 640 })
  await open(page, 'FilePicture')
  const picture = page.getByRole('img', { name: 'who-has-it.png' })
  await expect(about(page)).toContainText('1120 × 700')
  const place = await page.locator('.file-view').boundingBox()
  const fits = await picture.boundingBox()
  expect(fits?.width).toBeLessThanOrEqual(place?.width ?? 0)
  expect((fits?.width ?? 0) / (fits?.height ?? 1)).toBeCloseTo(1.6, 1)
  await page.getByRole('radio', { name: 'Actual size' }).click()
  await expect.poll(async () => (await picture.boundingBox())?.width).toBe(1122)
  // All of it can be reached.
  const view = page.locator('.picture')
  expect(await view.evaluate((box) => box.scrollWidth)).toBeGreaterThanOrEqual(1122)
})

test('editing an issue file keeps its draft and joins separate lines in a new version', async ({ nonlinear, openWindow }) => {
  const id = await file(nonlinear.call, 'Write a list')
  await attach(nonlinear, id, 'list.txt', 'one\ntwo\n')
  // A save on top of a newer version is refused with 400. The page then joins the two or asks.
  const page = await openWindow({ path: `/issue/${id}`, mayComplain: true })
  await page.locator('.file-chip').filter({ hasText: 'list.txt' }).click()
  await page.getByRole('button', { name: 'Edit file' }).click()
  const field = page.getByRole('textbox', { name: 'list.txt, as text' })
  await field.fill('one\nlast\n')
  await expect.poll(async () => JSON.stringify(await nonlinear.call({ window: 'drafts' }))).toContain('last')
  await page.reload()
  await expect(field).toHaveValue('one\nlast\n')
  await attach(nonlinear, id, 'list.txt', 'first\ntwo\n')
  await page.getByRole('button', { name: 'Save version' }).click()
  await expect(page).toHaveURL(/version=3/)
  await expect(page.locator('.file-view')).toContainText('first')
  await expect(page.locator('.file-view')).toContainText('last')

  // Choosing the draft only approves replacing the version on the right.
  await page.getByRole('button', { name: 'Edit file' }).click()
  await field.fill('first\nmine\n')
  await attach(nonlinear, id, 'list.txt', 'first\ntheirs\n')
  await page.getByRole('button', { name: 'Compare versions' }).click()
  const compare = page.getByRole('dialog', { name: 'Compare versions' })
  await expect(compare).toContainText('theirs')
  await attach(nonlinear, id, 'list.txt', 'first\nanother change\n')
  await compare.getByRole('button', { name: 'Save my draft instead' }).click()
  await expect(compare).toContainText('changed the same lines')
  await compare.getByRole('button', { name: 'Keep editing' }).click()
  await expect(field).toHaveValue('first\nmine\n')
})

test('a PDF has pages, words to copy and a link that only opens by asking the Mac', async ({ nonlinear, openWindow }) => {
  const id = await file(nonlinear.call, 'Dye the wool')
  const url = 'https://example.com/notes'
  const action = `/A << /S /URI /URI (${url}) >>`
  // The second link has no place on the paper. Tab must skip it.
  const link = `<< /Type /Annot /Subtype /Link /Rect [52 510 184 540] ${action} >> << /Type /Annot /Subtype /Link ${action} >>`
  const { id: attachment } = await attach(nonlinear, id, 'guide.pdf', paper(Array.from({ length: 1000 }, (_, i) => `Sheet ${String(i + 1)}`), link))
  await attach(nonlinear, id, 'guide.pdf', paper(['Fleece', 'Wool'], link))
  const page = await openWindow({ path: `/issue/${id}` })
  const asks: unknown[] = []
  const outside: string[] = []
  page.on('request', (request) => {
    const address = new URL(request.url())
    if (address.origin !== new URL(page.url()).origin) outside.push(address.origin)
    if (address.pathname === '/v1/call' && request.postData()?.includes('open_link')) asks.push((request.postDataJSON() as { op: unknown }).op)
  })
  await page.locator('.file-chip').filter({ hasText: 'guide.pdf' }).click()
  await expect(about(page)).toContainText('Page 1 of 2')
  const head = await page.locator('.file-top').boundingBox()
  const sign = await page.getByRole('button', { name: 'Open guide for this screen' }).boundingBox()
  expect(sign && sign.y + sign.height / 2).toBe(head && head.y + head.height / 2)
  const notes = page.getByRole('link', { name: url })
  await expect(notes).toBeVisible()
  await expect(notes).not.toHaveAttribute('href')
  const word = page.getByText('Fleece', { exact: true })
  // Catch the copy before it changes the computer's clipboard.
  await page.evaluate(() => {
    document.addEventListener('copy', (event) => {
      event.preventDefault()
      document.body.dataset['copied'] = getSelection()?.toString().trim()
    }, { once: true })
  })
  await word.selectText()
  await page.keyboard.press('ControlOrMeta+c')
  await expect(page.locator('body')).toHaveAttribute('data-copied', 'Fleece')
  expect(asks).toEqual([])
  const pages = page.locator('.pdf-pages')
  await pages.press('Tab')
  await expect(notes).toBeFocused()
  await expect(page.getByRole('tooltip')).toHaveText(url)
  await notes.press('Enter')
  await expect.poll(() => asks).toEqual([{ window: { open_link: { url } } }])
  expect(outside).toEqual([])

  const first = page.locator('.pdf-page').first()
  const width = await first.evaluate((at) => at.clientWidth)
  await button(page, 'Zoom in').click()
  await expect.poll(() => first.evaluate((at) => at.clientWidth)).toBeGreaterThan(width)
  await button(page, 'Zoom out').click()
  await expect(about(page).getByRole('status').filter({ hasText: '100%' })).toBeVisible()
  const end = () => pages.evaluate((at) => { at.scrollTop = at.scrollHeight })
  await end()
  await expect(about(page)).toContainText('Page 2 of 2')
  await expect(page.getByText('Wool', { exact: true })).toBeVisible()

  await page.getByRole('link', { name: /^Version 1/ }).click()
  await expect(page.getByText('Sheet 1', { exact: true })).toBeVisible()
  const canvas = await first.locator('canvas').elementHandle()
  await notes.focus()
  await end()
  await expect(pages).toBeFocused()
  await page.keyboard.press('PageUp')
  await expect(page.getByText('Sheet 1000', { exact: true })).toBeVisible()
  await expect.poll(() => pages.evaluate((at) => at.scrollTop + at.clientHeight < at.scrollHeight)).toBe(true)
  expect(await page.locator('.pdf-page').count()).toBeLessThan(5)
  expect(await canvas.evaluate((one) => (one as HTMLCanvasElement).width)).toBe(0)
  const found = await openWindow({ path: `/issue/${id}/file/${String(attachment)}?version=1&found=${String(attachment)}.1.145.154.422` })
  await expect(about(found)).toContainText('Page 422 of 1000')
  await expect(found.getByText('Sheet 422', { exact: true })).toBeInViewport()
})

test('a damaged, locked or empty PDF says which, with the usual ways to open a copy', async ({ nonlinear, openWindow }) => {
  const id = await file(nonlinear.call, 'Dye the wool')
  const lock = '/Encrypt << /Filter /Standard /V 1 /R 2 /O (oooooooooooooooooooooooooooooooo) /U (uuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuu) /P -4 >> /ID [(test)(test)]'
  const { id: number } = await attach(nonlinear, id, 'guide.pdf', paper([]))
  await attach(nonlinear, id, 'guide.pdf', paper(['Hidden'], '', lock))
  await attach(nonlinear, id, 'guide.pdf', '%PDF-1.7\nbroken')
  const page = await openWindow({ path: `/issue/${id}/file/${String(number)}` })
  for (const [version, message] of [[3, 'looks damaged'], [2, 'needs a password'], [1, 'has no pages']] as const) {
    if (version !== 3) await page.getByRole('link', { name: new RegExp(`^Version ${String(version)}`) }).click()
    await expect(page.getByRole('heading', { name: `This PDF ${message}` })).toBeVisible()
    await expect(button(page, 'Open it')).toBeVisible()
  }
})

test('an older version says so, and leads to the newest', async ({ page }) => {
  await open(page, 'FileText')
  await expect(page.locator('.file-note')).toContainText('This is version 1. Version 2 is newer.')
  await expect(page.locator('.file-proves')).toContainText('Version 2 is the proof for')
  await expect(page.getByRole('link', { name: /Version 1/ })).toHaveAttribute('aria-current', 'page')
  await page.getByRole('link', { name: 'Show latest version' }).click()
  await expect(page.locator('.file-note')).toHaveCount(0)
  await expect(page.getByRole('link', { name: /Version 2/ })).toHaveAttribute('aria-current', 'page')
})

test('a text has the number of each line, and only its words are copied', async ({ page }) => {
  await open(page, 'FileText')
  await expect(about(page)).toHaveText('401 lines, 9 KB')
  const parts = await page.locator('.text-part').evaluateAll((all) => all.map((part) => ({
    numbers: (part.getAttribute('data-numbers') ?? '').split('\n').map(Number),
    lines: [...part.querySelectorAll(':scope > span > span')].flatMap((piece) => piece.textContent.replace(/\n$/, '').split('\n')),
  })))
  expect(parts.flatMap(({ numbers }) => numbers)).toEqual(Array.from({ length: 401 }, (_, i) => i + 1))
  for (const { numbers, lines } of parts) expect(lines).toHaveLength(numbers.length)
  expect(parts.at(-1)?.lines.at(-1)).toBe('agent-b,200,TST-14,refused,agent-a,3')
  const copied = await page.locator('.text-view code').evaluate((code) => {
    getSelection()?.selectAllChildren(code)
    return getSelection()?.toString().split('\n').slice(0, 2)
  })
  expect(copied).toEqual(['agent,try,issue,answer,who_has_it,ms', 'agent-a,1,TST-14,has it,,5'])
})

test('a web page is shown as text, and nothing in it runs', async ({ page }) => {
  await open(page, 'FileHtml')
  await expect(page.locator('.file-note')).toContainText('This is a web page, shown as text. So nothing in it can run.')
  await expect(page.locator('.text-view')).toContainText("document.title = 'It ran'")
  await expect(page.locator('.text-view script, .text-view img, .text-view h1')).toHaveCount(0)
  expect(await page.evaluate(() => 'itRan' in window)).toBe(false)
  await expect(button(page, 'Open')).toHaveCount(0)
})

test('each number stands beside its line, also where lines are empty', async ({ page }) => {
  await open(page, 'FileGaps')
  const heights = await page.locator('.text-part').evaluateAll((all) => all.map((part) => {
    part.scrollIntoView()
    // The place itself is as high as the numbers in any case. So the text in it is measured.
    const high = [...part.querySelectorAll(':scope > span > span')].reduce((all, piece) => all + piece.getBoundingClientRect().height, 0)
    return { lines: (part.getAttribute('data-numbers') ?? '').split('\n').length, high }
  }))
  expect(heights.length).toBeGreaterThan(3)
  for (const { lines, high } of heights) expect(high).toBe(lines * 21)
})

test('a very long text shows its first part and says so', async ({ page }) => {
  await open(page, 'FileLong')
  await expect(page.locator('.file-note')).toContainText('This is only the first part. The whole file has 50 MB. To read all of it, open it or save it.')
})

for (const show of ['FileFilm', 'FileSound']) {
  test(`${show}: it plays here, never by itself, and gives its memory back`, async ({ page }) => {
    // Counts what is kept in memory, and what is given back.
    await page.addInitScript(() => {
      const [make, end] = [URL.createObjectURL.bind(URL), URL.revokeObjectURL.bind(URL)]
      const kept = new Set<string>()
      Object.assign(window, { kept })
      URL.createObjectURL = (what: Blob) => { const address = make(what); kept.add(address); return address }
      URL.revokeObjectURL = (address: string) => { kept.delete(address); end(address) }
    })
    const kept = () => page.evaluate(() => (window as unknown as { kept: Set<string> }).kept.size)
    await open(page, show)
    const plays = page.locator('.play :is(video, audio)')
    await expect(about(page)).toContainText(show === 'FileFilm' ? '14 seconds, 1280 × 800' : '1 second')
    const state = await plays.evaluate((one: HTMLMediaElement) => ({ paused: one.paused, at: one.currentTime, controls: one.controls, autoplay: one.autoplay }))
    expect(state).toEqual({ paused: true, at: 0, controls: true, autoplay: false })
    expect(await kept()).toBe(1)
    // With the keyboard: Space plays, and Space stops.
    const isPaused = () => plays.evaluate((one: HTMLMediaElement) => one.paused)
    await plays.evaluate((one: HTMLMediaElement) => { one.muted = true })
    // Stopped before it is ready. That says nothing about the film.
    await plays.evaluate((one: HTMLMediaElement) => {
      one.load()
      const space = () => one.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }))
      space()
      space()
    })
    await plays.focus()
    await page.keyboard.press('Space')
    await expect.poll(isPaused).toBe(false)
    await expect.poll(() => plays.evaluate((one: HTMLMediaElement) => one.currentTime)).toBeGreaterThan(0)
    await page.keyboard.press('Space')
    await expect.poll(isPaused).toBe(true)
    await plays.evaluate((one: HTMLMediaElement) => one.play())
    const film = await plays.elementHandle()
    await page.evaluate(() => { window.dispatchEvent(new Event('gallery-leave')) })
    await expect(page.locator('.play')).toHaveCount(0)
    expect(await kept()).toBe(0)
    expect(await film.evaluate((one) => ({ paused: (one as HTMLMediaElement).paused, src: (one as HTMLMediaElement).getAttribute('src') }))).toEqual({ paused: true, src: null })
  })
}

test('what can’t be played here says so, and offers only what works', async ({ page }) => {
  await open(page, 'FilmOdd')
  await expect(page.getByRole('heading', { name: 'This film can’t be played here' })).toBeVisible()
  await expect(button(page, 'Open it')).toBeVisible()

  await open(page, 'FilmOddWebm')
  await expect(page.getByRole('heading', { name: 'This film can’t be played here' })).toBeVisible()
  await expect(button(page, 'Open it')).toHaveCount(0)
  await expect(page.locator('.file-instead').getByRole('button')).toHaveText(['Save as…', 'Show in Finder'])

  await open(page, 'FilmBig')
  await expect(page.locator('.file-instead')).toContainText('This file is 340 MB. The playback limit here is 200 MB. The Mac’s own player can show it.')
  await button(page, 'Open it').click()
  await expect(said(page)).toContainText('onOpen')
})

test('each button of a file does its own thing, and none does anything while Nonlinear doesn’t answer', async ({ page }) => {
  let choosers = 0
  page.on('filechooser', () => { choosers++ })
  await open(page, 'FilePicture')
  expect(await pressAll(page, ['Save as…', 'Open', 'Show in Finder'])).toEqual(['onSave', 'onOpen', 'onShowInFinder'])
  const chooser = page.waitForEvent('filechooser')
  await button(page, 'Add a new version').focus()
  await page.keyboard.press('Enter')
  await (await chooser).setFiles([{ name: 'who-has-it.png', mimeType: 'image/png', buffer: Buffer.from('1') }])
  await expect.poll(() => called(page)).toEqual(['onSave', 'onOpen', 'onShowInFinder', 'onAddVersion who-has-it.png'])
  expect(choosers).toBe(1)

  // A kind that can't be shown has its buttons twice: at the top, and where the file would be.
  await open(page, 'FileOther', { off: '1' })
  await expect(page.locator('.file-does, .file-instead').getByRole('button')).toHaveText(['Save as…', 'Show in Finder', 'Save as…', 'Show in Finder'])
  for (const one of [...(await page.locator('.file-does, .file-instead').getByRole('button').all()), button(page, 'Add a new version')]) {
    await one.focus()
    await expect(page.getByRole('tooltip')).toHaveText(AWAY)
    await page.keyboard.press('Enter')
  }
  await open(page, 'FilmBig', { off: '1' })
  expect(await pressAll(page, ['Open', 'Open it'])).toEqual([])
  expect(choosers).toBe(1)
})

test('what the server said stands there, and a file from outside says so above the file', async ({ page }) => {
  await open(page, 'FileRefused')
  await expect(page.locator('.file-instead')).toContainText('Couldn’t load this file')
  await expect(page.locator('.file-instead')).toContainText('Nonlinear isn’t running. Try again later.')

  // Eight versions push everything beside the file down. The warning is in sight all the same.
  await page.setViewportSize({ width: 960, height: 640 })
  await open(page, 'FileOther')
  const warning = page.getByText('This file or its name came from outside Nonlinear. Check the file before opening it.')
  await expect(warning).toBeInViewport({ ratio: 1 })
  expect((await warning.boundingBox())?.y).toBeLessThan((await page.locator('.file-view').boundingBox())?.y ?? 0)
  await expect(page.getByRole('link', { name: /^Version/ })).toHaveCount(8)
})

test('another file in the same place begins anew', async ({ page }) => {
  await open(page, 'FileAfterFile')
  await expect(page.getByRole('heading', { name: 'This film can’t be played here' })).toBeVisible()
  await goOn(page)
  // Both are version 1. What was found out about the film says nothing about the picture.
  await expect(page.getByRole('img', { name: 'who-has-it.png' })).toBeVisible()
  await expect(about(page)).toContainText('1120 × 700')
})

test('a proof that is in the trash says so, and can be put back', async ({ page }) => {
  // Right after midnight, six minutes ago is yesterday.
  await page.clock.setFixedTime(new Date(2026, 11, 26, 14, 46, 5))
  await open(page, 'FileTrashed')
  await expect(page.locator('.proof-gone')).toContainText('Shown by agent-b, 6 min ago, with a file that is in Trash')
  await page.getByRole('button', { name: /^Restore/ }).focus()
  await page.keyboard.press('Enter')
  // It is given nothing, not even the press.
  await expect.poll(() => called(page)).toEqual(['onPutBack 0'])
  // The line with its file stands there now, and has the focus.
  await expect(page.locator('.gallery-issue li').first()).toBeFocused()
  await expect(page.locator('.gallery-issue li').first()).toHaveText('A claim is saved even if the app closes mid-way, with its file')
})

test('a proof that was removed for good says so, and nothing offers to put it back', async ({ page }) => {
  // Right after midnight, six minutes ago is yesterday.
  await page.clock.setFixedTime(new Date(2026, 11, 26, 14, 46, 5))
  await open(page, 'FileRemoved')
  await expect(page.locator('.proof-gone')).toContainText('Shown by agent-b, 6 min ago, with a file that was permanently removed')
  // The line stays met: that it was shown is still so.
  await expect(page.locator('.proof-gone').getByRole('img', { name: 'Marked as met' })).toBeVisible()
  await expect(page.locator('.proof-gone').getByRole('button')).toHaveCount(0)
})
