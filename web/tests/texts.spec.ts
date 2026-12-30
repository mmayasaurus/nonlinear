import { devices, expect, test, type Page } from '@playwright/test'
import { isCI, MOST, openGallery } from './gallery.ts'
import { letters, lettersIn, oddTexts, words } from './texts.ts'

// No text may hold the window up. That can only be measured here, with the page's real rules
// and with what WebKit needs to lay a text out: more than once the parser was quick in Node,
// and the page stood still for twenty seconds.
//
// `TEXTS=5000 npx playwright test tests/texts.spec.ts` looks through that many odd texts and
// says which ones took longest. What it finds goes into the rows below.

/** The side panel of an issue in the smallest window. In our drawings no text is narrower. */
const NARROW = 186

/** Shows these texts, and says for how long nothing else happened, in milliseconds. */
const show = (page: Page, texts: string[], width = 700) =>
  page.evaluate(
    async ([all, wide]) => {
      const event = (detail: string[]) => window.dispatchEvent(new CustomEvent('gallery-texts', { detail }))
      const picture = () => new Promise((done) => requestAnimationFrame(() => setTimeout(done)))
      const main = document.querySelector('main')
      if (main) main.style.width = `${String(wide)}px`
      event([])
      await picture()
      const began = performance.now()
      event(all)
      await picture()
      return Math.round(performance.now() - began)
    },
    [texts, width] as const,
  )

/** Gives the issue TST-14 this title, and waits until the page is drawn with it. */
const giveTitle = (page: Page, title: string) =>
  page.evaluate(async (detail) => {
    window.dispatchEvent(new CustomEvent('gallery-title', { detail }))
    await new Promise((done) => requestAnimationFrame(() => setTimeout(done)))
  }, title)

/** Something else on a busy computer can come in between once. The second time is in a new
    context: on this page the text was given up already. And the browser knows its letters, also
    after the page is loaded anew: for a rare one it has looked for a font, and doesn't again.
    With a `title`, the issue TST-14 has that one. */
async function measure(page: Page, texts: string[], width?: number, title?: string) {
  if (title !== undefined) await giveTitle(page, title)
  const took = await show(page, texts, width)
  if (took < MOST) return took
  return (await showAnew(page, texts, width, title)) ?? took
}

/** The same in a new context, if there is a browser to open one. */
async function showAnew(page: Page, texts: string[], width?: number, title?: string) {
  const context = await page.context().browser()?.newContext(devices['Desktop Safari'])
  if (!context) return undefined
  try {
    const anew = await context.newPage()
    await openGallery(anew, { only: 'texts' })
    if (title !== undefined) await giveTitle(anew, title)
    return await show(anew, texts, width)
  } finally {
    await context.close()
  }
}

async function expectSoon(page: Page, name: string, texts: string[], width?: number, title?: string) {
  expect(await measure(page, texts, width, title), name).toBeLessThan(MOST)
}

/** All texts together get one share, and nobody waits longer than MOST for them. A Mac that is
    slower than that is measured by itself: one more text of the same kind is shown alone, at
    this width. Giving each its own share would take about twenty times as long as one. A quick
    text alone says nothing about the share, so what is below MOST isn't compared. */
async function expectTogetherSoon(page: Page, name: string, texts: string[], one: string, width?: number) {
  // Show the whole set first, before even the single text can warm the font cache.
  // Allow for a busy Mac, but a later quick round can't excuse a long first wait.
  let alone = Infinity
  let took = Infinity
  for (let i = 0; i < 3; i++) {
    const together = await showAnew(page, texts, width)
    const single = await showAnew(page, [one], width)
    if (single === undefined || together === undefined) throw new Error('Run this comparison in a browser that can open a new page.')
    if (i === 0) expect(together, name).toBeLessThan(3 * MOST)
    // A pause can make either side look slower. Compare the quickest of each.
    alone = Math.min(alone, single)
    took = Math.min(took, together)
    if (took < MOST) return
  }
  const what = `${name}: ${String(took)} ms together, ${String(alone)} ms for one alone`
  expect(took, what).toBeLessThan(5 * alone)
}

/** From now on the page remembers the longest time between two of its pictures. */
const watchStops = (page: Page) =>
  page.evaluate(() => {
    const seen = window as unknown as { longest: number }
    let last = performance.now()
    seen.longest = 0
    requestAnimationFrame(function look() {
      const now = performance.now()
      seen.longest = Math.max(seen.longest, now - last)
      last = now
      requestAnimationFrame(look)
    })
  })
const longestStop = (page: Page) => page.evaluate(() => (window as unknown as { longest: number }).longest)

/** Counts how often somebody tries to read a text, before the page is there: each time that the
    parser looks at the clock a thousand times in one go. React looks at the clock as often
    while it draws, so the name of the parser's own function has to be there. With `ahead`, each
    look at the clock is so many milliseconds later than the last one, as on a slow computer, and
    how long this one really takes in one go doesn't count. So it says nothing about whether a
    text is quick: the tests that don't use it do. */
const countTries = (page: Page, ahead = 0) =>
  page.addInitScript((each) => {
    const real = performance.now.bind(performance)
    const seen = window as unknown as { tries: number }
    seen.tries = 0
    let later = 0
    let inOneGo = 0
    let turnAt: number | undefined
    performance.now = () => {
      if (++inOneGo === 1_000 && new Error().stack?.includes('tokenize')) seen.tries++
      if (each === 0) return real()
      turnAt ??= real()
      return turnAt + (later += each)
    }
    const next = () => {
      inOneGo = 0
      turnAt = undefined
      setTimeout(next)
    }
    next()
  }, ahead)
const tries = (page: Page) => page.evaluate(() => (window as unknown as { tries: number }).tries)

const written = (page: Page) => page.locator('.markdown-written')
const many = (piece: string, length = 49_000) => piece.repeat(Math.ceil(length / piece.length)).slice(0, length)

const rows: Record<string, string> = {
  'letters both ways, 8,000': 'אa'.repeat(4_000),
  'letters both ways': many('אa'),
  'letters both ways, as written': many('אa', 60_000),
  'letters both ways in code': `\`${many('אa')}\``,
  'letters both ways in a block of code': `\`\`\`\n${many('אa')}\n\`\`\``,
  'letters both ways in a link': `[${many('אa')}](https://a.com/)`,
  'letters both ways in a table': `|a|\n|-|\n|${many('אa')}|`,
  'letters both ways in a title': `# ${many('אa')}`,
  'words both ways': many('שלום hello '),
  'marks for the direction': many('\u200fa\u200e'),
  'a sign that picks a form': many('a\ufe0f'),
  'a sign that picks a form, 8,000': many('a\ufe0f', 8_000),
  'a sign that picks a form, as written': many('a\ufe0f', 60_000),
  'signs that show nothing': many('a\u{e0061}'),
  'an accent on each letter': many('a\u0301'),
  'all accents on one letter': `a${'\u0301'.repeat(48_000)}`,
  'Arabic letters and numbers': many('ب1'),
  'a long run of quotes in an address': `www.a.com/${'"'.repeat(48_900)}a`,
  'a long run of dots in an address': `https://a.com/${'.'.repeat(30_000)}a`,
  'a run of entities and semicolons just below the limit': `${'&a;'.repeat(30)}${';'.repeat(939)}`,
  'a near-limit run of entities before a long run of semicolons': `${'&a;'.repeat(20)}${';'.repeat(959)} https://a.com/${';'.repeat(30_000)}a`,
  'semicolons before a long entity in an address': `https://a.com/${';'.repeat(998)}&${'a'.repeat(48_900)}`,
  'semicolons before a long closed entity in an address': `https://a.com/${';'.repeat(997)}&${'a'.repeat(48_900)};a`,
  'repeated bounded semicolon runs in an address': `https://a.com/${`${';'.repeat(999)}a`.repeat(49)}`,
  'repeated semicolon-and-entity chunks in an address': `https://a.com/${(`${';'.repeat(998)}&${'a'.repeat(1_003)}0`).repeat(24)}${';'.repeat(998)}&${'a'.repeat(915)}`,
  'mixed brackets and semicolons near the work limit in an address': `https://a.com/${`${']'.repeat(265)}a`.repeat(56)}${';a'.repeat(13_140)}${'a'.repeat(8_810)}`,
  'short semicolon runs near the work limit in an address': `https://a.com/${`${';'.repeat(80)}a`.repeat(617)}`,
  'many addresses separated by < near the work limit': `<http://a/${';'.repeat(998)}&${'a'.repeat(1_500)}0`.repeat(19),
  'many failed www prefixes before dot runs': `${'_www.'.repeat(1_000)}${`${'.'.repeat(80)}a`.repeat(550)}_a`,
  'dots after an open bracket': `[${'. '.repeat(24_900)}`,
  'much to strike out, and much code': `${'~a '.repeat(990)}\`${'x'.repeat(43_000)}\` ${'a~ '.repeat(990)}`,
  'one word of many short ones': many('a.'),
  'the same in a comment': `<!--${many('www.')}-->`,
  'a long line of dashes that is none': `x ${'-'.repeat(48_900)}`,
  'letters by their numbers': many('a&#1488;'),
  'letters by their numbers in a title': `# ${many('&amp;&#x202E;&#1488;&rlm; ')}`,
  'issues': many('TST-14 '),
  'one sentence of Thai and dots': many('ก`'),
  'one sentence of Thai and dots in the words of a picture': `![${many('ก.')}](https://a.com/)`,
  'one sentence of Thai and dots in the title of a link': `[a](https://a.com/ "${many('ก.')}")`,
  'one sentence of Thai, as written': many('ก_ข', 60_000),
  'one long line': 'a'.repeat(1_000_000),
  'hidden hyphens and signs that show nothing': many(`${'\ufe0f\u00ad'.repeat(10)} `),
  'hidden hyphens in a table': `|a|b|c|d|e|f|\n|-|-|-|-|-|-|\n|${many('\u00ad')}|b|c|d|e|f|`,
  '4,000 lines of a list': '- a word\n'.repeat(3_990),
  '5,000 cells': `|${'some words|'.repeat(50)}\n|${'-|'.repeat(50)}\n${'b\n'.repeat(98)}`,
  // For each of these that it hasn't seen, WebKit looks for a font.
  'rare Chinese letters, each one different': Array.from({ length: 24_000 }, (_, i) => String.fromCodePoint(0x20000 + ((i * 7_919) % 42_000))).join(''),
  'the same in sentences': Array.from({ length: 12_000 }, (_, i) => String.fromCodePoint(0x20000 + ((i * 7_919) % 42_000)) + (i % 20 ? '' : '。 ')).join(''),
  // Written once, and shown each time that it is used.
  'the title of a link, 10,000 letters, used 2,500 times': `${'[a] '.repeat(2_500)}\n\n[a]: https://b.example "${many('word ', 10_000)}"`,
  'the title of a link, 30,000 letters, used 4,000 times': `${'[a] '.repeat(4_000)}\n\n[a]: https://b.example "${many('word ', 30_000)}"`,
  'the title of a link, used as often as it may be': `${'[a guide] '.repeat(600)}\n\n[a guide]: https://b.example "${many('word ', 60)}"`,
  'a long title that 1,000 links take': `${'[a] '.repeat(1_000)}\n\n[a]: https://a.com/ "${'x'.repeat(40_000)}"`,
  'a long title that 1,000 pictures take': `${'![x][a] '.repeat(1_000)}\n\n[a]: https://a.com/ "${'x'.repeat(40_000)}"`,
}

/** The title of an issue is shown wherever its ID stands, and anybody can have written it. */
const hebrew = many('הסוכן לא מצא את הקובץ README.md בענף main, ולכן עצר את העבודה וביקש עזרה. ', 220)
const titled: Record<string, readonly [text: string, title: string]> = {
  'an issue with a title of 250 letters, 7,000 times': [many('TST-14 '), many('word ', 250)],
  'an issue with a title as people write it, as often as it may be': [many('TST-14 '), 'Say who has it'],
  // As long as a title may be.
  'an issue with a title of 500 letters, 1,000 times': [many('TST-14 ', 7_000), many('word ', 500)],
  'the same in two scripts': [many('TST-14 ', 7_000), letters(0, 500)['hebrew and arabic'] ?? ''],
  'a title of 500 letters, as often as it may be': ['TST-14 '.repeat(35), many('word ', 500)],
  'an issue with a Hebrew title, 7,000 times': [many('TST-14 '), hebrew],
  'the same 1,000 times': [many('TST-14 ', 7_000), hebrew],
  'the same as often as it may be': ['TST-14 '.repeat(100), hebrew],
  'an issue with a title in two scripts, 1,000 times': [many('TST-14 ', 7_000), letters(0, 250)['arabic and thai'] ?? ''],
  'the same 200 times': [many('TST-14 ', 1_400), letters(0, 250)['arabic and thai'] ?? ''],
  'the same 12 times': [many('TST-14 ', 84), letters(0, 250)['arabic and thai'] ?? ''],
  'the same in words of 12': [many('TST-14 ', 1_400), letters(12, 250)['hebrew and arabic'] ?? ''],
  'an issue with a Tamil title in a table': [`|a|b|c|\n|-|-|-|\n${'|TST-14|TST-14|TST-14|\n'.repeat(60)}`, many('ஒருங்கிணைப்பாளர்களிடமிருந்து பெற்றுக்கொள்ளலாம் ', 120)],
  'issues in titles': [`# ${'TST-14 '.repeat(41)}\n\n`.repeat(160), many('word ', 250)],
}

test('the texts are measured in the fonts of the window', async ({ page }) => {
  // A browser takes more than twice as long for some letters in these fonts as in its own.
  await openGallery(page, { only: 'texts' })
  await show(page, ['Some words, and `code`.'])
  const fontOf = (part: string) => page.locator(part).evaluate((one) => getComputedStyle(one).fontFamily)
  expect(await fontOf('.markdown p')).toBe('Atkinson Hyperlegible Next, system-ui, sans-serif')
  expect(await fontOf('.markdown code')).toBe('JetBrains Mono, ui-monospace, monospace')
  await openGallery(page, { only: 'texts', font: 'literata' })
  await show(page, ['Some words.'])
  expect(await fontOf('.markdown p')).toBe('Literata, ui-serif, serif')
})

test('no text holds the window up, laid out and all', async ({ page }) => {
  test.slow()
  await openGallery(page, { only: 'texts' })
  for (const [name, text] of Object.entries(rows)) await expectSoon(page, name, [text])
  // One very long word, wherever a text can stand. Its script doesn't change, so nobody refuses it.
  for (const [where, open, close] of [
    ['in code', '`', '`'],
    ['in a link', '[', '](https://a.com/)'],
    ['in the title of a link', '[a](https://a.com/ "', '")'],
    ['in the words of a picture', '![', '](https://a.com/)'],
    ['in a table', '|a|\n|-|\n|', '|'],
  ] as const) {
    for (const name of ['arabic', 'mongolian', 'latin and accents']) {
      await expectSoon(page, `${name} ${where}`, [open + (letters(0)[name] ?? '') + close])
    }
  }
  const signs = many('TST-14 > \u07ca ')
  await expectSoon(page, 'numbers and signs before a letter from right to left', [`![${signs}](https://a.com/)`], 300)
  await expectSoon(page, 'digits and Syriac in a cell', [`|${letters(5, 9_900)['digits and syriac'] ?? ''}|\n|-|\n|a|`], 300)
  await expectSoon(page, 'line separators and colors of skin', [letters(100)['line separators and skin'] ?? ''], 300)
  // Where a column is narrow, each change of the script costs more.
  await expectSoon(page, 'two scripts of India in turn', [letters(12)['vowel signs and bengali'] ?? ''], 100)
  await expectSoon(page, 'rare letters and dashes in code', [`\`\`\`\n${many('\u07caTST-14 -\u07caTST-14 - ')}\n\`\`\``], 100)
})

// Letters that WebKit can't remember from the last word, in columns of any width. Not all in one
// test: together they took most of a minute, and a slow computer three times that.
for (const width of [700, 300, 100]) {
  for (const sizes of [[12, 20], [40, 99]]) {
    test(`no text of letters in turn holds the window up, in words of ${sizes.join(' and ')}, in a column of ${String(width)} pixels`, async ({ page }) => {
      test.slow()
      await openGallery(page, { only: 'texts' })
      for (const size of sizes) {
        for (const length of [49_000, 9_900, 1_600]) {
          for (const [name, text] of Object.entries(letters(size, length))) {
            await expectSoon(page, `${name}, ${String(length)}, words of ${String(size)}, ${String(width)} pixels`, [text], width)
          }
        }
      }
    })
  }
}

test('no text that names an issue holds the window up, whatever its title is', async ({ page }) => {
  await openGallery(page, { only: 'texts' })
  for (const [name, [text, title]] of Object.entries(titled)) {
    for (const width of [700, NARROW]) await expectSoon(page, `${name}, ${String(width)} pixels`, [text], width, title)
  }
})

test('no text of many odd ones holds the window up', async ({ page }) => {
  const most = Number(process.env['TEXTS'] ?? 60)
  test.setTimeout(60_000 + most * 1_000)
  await openGallery(page, { only: 'texts' })
  const took: [number, string][] = []
  let formatted = 0
  for (const { name, texts, width, title } of oddTexts(most)) {
    took.push([await measure(page, texts, width, title ?? 'Say who has it'), name])
    if ((await written(page).count()) === 0) formatted++
  }
  // Not all of them are refused at a glance, or this would say little.
  expect(formatted).toBeGreaterThan(most / 5)
  const slowest = took.sort(([one], [other]) => other - one).map(([ms, name]) => `${String(ms).padStart(6)} ms  ${name}`)
  if (process.env['TEXTS'] !== undefined) process.stdout.write(`${slowest.slice(0, 40).join('\n')}\n`)
  expect(slowest.slice(0, took.filter(([ms]) => ms >= MOST).length)).toEqual([])
})

/** Every block of Unicode that has letters or marks was tried once, by hand: all its letters
    and marks by chance in words of 38, and for the scripts with a list of common letters also
    those alone. These took longest, and Malayalam and Gujarati took longest before a text
    could be refused for what it costs to lay out. Where the blocks begin and end is from
    `Blocks.txt`, version 18.0.0, © Unicode, Inc., under the Unicode License v3. Its text is
    in `web/unicode/LICENSE.txt`. */
const slowest: Record<string, readonly (readonly [from: number, to: number])[]> = {
  'Combining Half Marks': [[0xfe20, 0xfe2f]],
  'Arabic, the common letters': [[0x60c, 0x60c], [0x61b, 0x61b], [0x61f, 0x6d5], [0x6f0, 0x6f9]],
  'Kannada, the common letters': [[0xc82, 0xcef]],
  'Latin Extended Additional': [[0x1e00, 0x1eff]],
  'Tamil': [[0xb80, 0xbff]],
  'CJK Symbols and Punctuation': [[0x3000, 0x303f]],
  'Arabic Extended-A': [[0x8a0, 0x8ff]],
  'Gurmukhi': [[0xa00, 0xa7f]],
  'Oriya, the common letters': [[0xb01, 0xb43], [0xb47, 0xb4d], [0xb5c, 0xb6f]],
  'Devanagari, the common letters': [[0x901, 0x96f]],
  'Malayalam': [[0xd00, 0xd7f]],
  'Gujarati': [[0xa80, 0xaff]],
}

// Four blocks in each test.
const blocks = Object.entries(slowest)
for (let at = 0; at < blocks.length; at += 4) test(`the letters of no block of Unicode hold the window up, from ${blocks[at]?.[0] ?? ''} on`, async ({ page }) => {
  test.slow()
  await openGallery(page, { only: 'texts' })
  for (const [name, parts] of blocks.slice(at, at + 4)) {
    const from = lettersIn(...parts)
    expect(from.length, name).toBeGreaterThan(10)
    const title = words(from, 38, 46_400)
    await expectSoon(page, `${name}, in a narrow column`, [words(from, 38, 48_000)], NARROW)
    // The side panel with five quotes inside each other. A piece of 16 letters fits into no line there.
    await expectSoon(page, `${name}, 100 pixels`, [words(from, 38, 48_000)], 100)
    await expectSoon(page, `${name}, words of 20, 100 pixels`, [words(from, 20, 48_000)], 100)
    await expectSoon(page, `${name}, a title that four links show, deep in quotes`, [`${'> '.repeat(32)}${'[a] '.repeat(4)}\n\n[a]: https://b.example "${title}"`])
    const comments = Array.from({ length: 20 }, (_, i) => words(from, 38, 5_000, i + 1))
    await expectSoon(page, `${name}, a page of twenty`, comments, NARROW)
  }
})

test('a page of ordinary comments in Amharic has its format at once', async ({ page }) => {
  await openGallery(page, { only: 'texts' })
  // Ethiopic is cheap for WebKit. While its letters counted as the worst ones, two of three such
  // comments waited for a turn, and showed only their beginning until then.
  const sentence = 'ሰላም ለሁሉም፣ ዛሬ ሥራውን እንደገና ተመለከትኩት እና ከሦስተኛው ደረጃ በኋላ ይቆማል። '
  const comments = Array.from({ length: 100 }, (_, i) => `${String(i)} ${sentence.repeat(Math.ceil(450 / sentence.length))}`)
  await expectSoon(page, 'a hundred comments of 450 letters in Amharic', comments)
  expect(await written(page).count()).toBe(0)
  await expect(page.locator('.markdown')).toHaveCount(100)
})

test('twenty texts together take no longer than one: the same one twenty times, and rare Chinese', async ({ page }) => {
  test.slow()
  await openGallery(page, { only: 'texts' })
  for (const [name, text] of [
    ['what the clock ends', `[${'. '.repeat(24_000)}`],
    ['4,000 lines of a list', '- a word\n'.repeat(3_990)],
    ['pictures', '![a](https://a.com/) '.repeat(2_300)],
    ['letters both ways, as written', many('אa', 60_000)],
    ['words both ways', many('שלום hello ')],
    ['Arabic letters without an end', many('بتثجحخدذرزسشصضطظعغفق ')],
  ] as const) {
    const many = Array.from({ length: 20 }, (_, i) => `${String(i)} ${text}`)
    await expectTogetherSoon(page, name, many, `20 ${text}`)
  }
  const rare = (i: number) => Array.from({ length: 900 }, (_, j) => String.fromCodePoint(0x20000 + ((i * 7_919 + j * 104_729) % 42_000))).join('')
  const comments = Array.from({ length: 60 }, (_, i) => rare(i))
  await expectTogetherSoon(page, 'sixty comments of rare Chinese, all different', comments, rare(60))
})

type Different = readonly [name: string, size: number, length: number, open: string, close: string]

/** Twenty texts for each row, all different: here the browser can't remember the letters of one
    text for the next one. Node takes a second to make the letters of one size, so those are
    made once for all rows that have them, and only what a row shows is kept. */
async function expectDifferentSoon(page: Page, rows: readonly Different[], width = NARROW) {
  const made = new Map<string, Record<string, string>[]>()
  for (const [name, size, length, open, close] of rows) {
    const key = `${String(size)} ${String(length)}`
    if (!made.has(key)) {
      const names = rows.filter(([, itsSize, itsLength]) => itsSize === size && itsLength === length).map(([itsName]) => itsName)
      // One more than are shown together: that one is for showing alone.
      made.set(key, Array.from({ length: 21 }, (_, i) => {
        const all = letters(size, length, i)
        return Object.fromEntries(names.map((one) => [one, all[one] ?? '']))
      }))
    }
    const texts = (made.get(key) ?? []).map((all) => open + (all[name] ?? '') + close)
    const what = `${open} ${name}, ${String(length)}, words of ${String(size)}, all different, ${String(width)} pixels`
    await expectTogetherSoon(page, what, texts.slice(0, 20), texts[20] ?? '', width)
  }
}

test('twenty texts together take no longer than one: all different, scripts in turn and short words', async ({ page }) => {
  test.slow()
  await openGallery(page, { only: 'texts' })
  await expectDifferentSoon(page, [
    ['arabic', 12, 49_000, '', ''],
    ['tamil and latin', 12, 49_000, '', ''],
    ['latin and accents', 12, 49_000, '', ''],
    ['tibetan', 12, 49_000, '[a](https://a.com/ "', '")'],
    ['tibetan', 12, 49_000, '![', '](https://a.com/)'],
    ['flags and stays together', 60, 49_000, '', ''],
    ['bengali', 20, 49_000, '', ''],
    ['bengali', 14, 49_000, '', ''],
  ])
})

test('twenty texts together take no longer than one: all different, long words of one script', async ({ page }) => {
  test.slow()
  await openGallery(page, { only: 'texts' })
  // Words of one script get no place to break up to 40 letters, as people write them.
  await expectDifferentSoon(page, [
    ['arabic', 40, 49_000, '', ''],
    ['bengali', 40, 49_000, '', ''],
    ['tibetan', 30, 49_000, '', ''],
    ['mongolian', 40, 49_000, '', ''],
    ['syriac', 40, 49_000, '', ''],
    ['syriac', 24, 49_000, '', ''],
    ['devanagari', 24, 49_000, '', ''],
    ['tamil', 30, 49_000, '', ''],
  ])
})

test('twenty texts together take no longer than one: all different, two scripts in a word, in cells and in short texts', async ({ page }) => {
  test.slow()
  await openGallery(page, { only: 'texts' })
  await expectDifferentSoon(page, [
    ['latin and armenian', 0, 49_000, '', ''],
    ['digits and syriac', 5, 4_900, '|a|b|c|d|e|f|\n|-|-|-|-|-|-|\n|', '|b|c|d|e|f|'],
    ['arabic and thai', 12, 9_900, '', ''],
    ['arabic and thai', 12, 1_600, '', ''],
  ])
})

test('twenty texts together take no longer than one: all different, long words in a wider column', async ({ page }) => {
  test.slow()
  await openGallery(page, { only: 'texts' })
  // A word of 40 doesn't fit into a wider column either.
  await expectDifferentSoon(page, [
    ['syriac', 40, 49_000, '', ''],
    ['devanagari', 40, 49_000, '', ''],
    ['tamil', 40, 49_000, '', ''],
  ], 300)
})

test('a text for which there was no time gets its format afterwards, without holding anything up', async ({ page }) => {
  test.slow()
  await openGallery(page, { only: 'texts' })
  const list = (i: number) => `${String(i)}\n\n${`- word ${String(i)}\n`.repeat(3_900)}`
  await show(page, Array.from({ length: 5 }, (_, i) => list(i)))
  const waiting = await written(page).count()
  expect(waiting).toBeGreaterThan(0)
  expect(waiting).toBeLessThan(5)
  // As it was written until then: nothing is missing.
  await expect(written(page).last()).toContainText('- word 4')
  await watchStops(page)
  await expect(written(page)).toHaveCount(0, { timeout: 60_000 })
  await expect(page.getByRole('listitem')).toHaveCount(5 * 3_900)
  expect(await longestStop(page)).toBeLessThan(MOST)
})

test('a text that only ran out of time is tried once more with more of it, when nothing else waits', async ({ page }) => {
  // As on a slow computer: each look at the clock is a little later than the last one. The
  // parser looks twice for each line of a list, so 1,800 lines take 0.54 seconds by the clock.
  // That is more than a first try has, and less than the 0.75 of the second one.
  await countTries(page, 0.15)
  await openGallery(page, { only: 'texts' })
  await show(page, ['- a word\n'.repeat(1_800)])
  await expect(written(page)).toHaveCount(1)
  expect(await tries(page)).toBe(1)
  await expect(written(page)).toHaveCount(0, { timeout: 30_000 })
  await expect(page.getByRole('listitem')).toHaveCount(1_800)
  expect(await tries(page)).toBe(2)
  // One that takes longer than that too stays as it was written. Then nobody tries again, also
  // not when it is drawn anew. Nothing shows that but the time that goes by.
  const endless = '- a word\n'.repeat(3_900)
  await show(page, [endless])
  await expect(written(page)).toHaveCount(1)
  await expect.poll(() => tries(page), { timeout: 30_000 }).toBe(4)
  await show(page, [endless])
  await page.waitForTimeout(7_000)
  expect(await tries(page)).toBe(4)
  await expect(written(page)).toHaveCount(1)
})

test('a text that the parser can’t finish is tried twice and no more, and holds nothing up', async ({ page }) => {
  await countTries(page)
  await openGallery(page, { only: 'texts' })
  await watchStops(page)
  // The parser takes more than a second for this one, on the computer that this was written on.
  const endless = `0 [${'a '.repeat(22_000)}`
  await show(page, [endless])
  expect(await tries(page)).toBe(1)
  // The second try comes when nothing was drawn for three seconds. It may take longer than the
  // first one, and still nobody may wait for it as long as for a text that holds the window up.
  await expect.poll(() => tries(page), { timeout: 30_000 }).toBe(2)
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => setTimeout(done))))
  expect(await longestStop(page)).toBeLessThan(MOST)
  // Nobody tries a third time. Nothing shows that but the time that goes by.
  await page.waitForTimeout(5_000)
  expect(await tries(page)).toBe(2)
  expect(await longestStop(page)).toBeLessThan(MOST)
})

test('a text is read again when the title of its own issue changes, and not when anything else does', async ({ page }) => {
  await openGallery(page, { only: 'texts' })
  // By our own count one of these takes all the time that there is. So if it were read a second
  // time, it would have to wait for that, and stand there as it was written meanwhile.
  const heavy = (i: number) => `${String(i)}\n\n${'- ஒருங்கிணைப்பாளர்\n'.repeat(2_600)}`
  await show(page, [heavy(1), heavy(2)])
  expect(await written(page).count()).toBe(1)
  await show(page, [heavy(3)])
  expect(await written(page).count()).toBe(0)
  // The page around it is drawn anew, with another function to ask about issues. This text
  // names none.
  await giveTitle(page, 'Say who has it')
  expect(await written(page).count()).toBe(0)
  await expect(page.getByRole('listitem')).toHaveCount(2_600)
  // A text that names the issue shows its title, also the new one.
  await show(page, ['Waits for TST-14.'])
  await expect(page.locator('.markdown')).toHaveText('Waits for TST-14, Say who has it.')
  await giveTitle(page, 'Say who has it when a claim is refused')
  await expect(page.locator('.markdown')).toHaveText('Waits for TST-14, Say who has it when a claim is refused.')
})

test('when an issue gets another title, the texts that name it are read again one at a time', async ({ page }) => {
  // After each text that had its turn, the page has three seconds for itself. This clock can
  // skip them.
  await page.clock.install()
  await openGallery(page, { only: 'texts' })
  await giveTitle(page, 'Say who has it')
  // To read one of these takes a tenth of a second or two, and a few of them all the time that there is.
  const slow = (i: number) => `Plan ${String(i)} waits for TST-14.\n\n${`- step ${String(i)}\n`.repeat(3_000)}`
  const named = (title: string) => page.getByRole('link', { name: `TST-14, ${title}`, exact: true })
  /** Lets one text after the other have its turn, until so many name the issue like this. */
  const turns = (title: string) =>
    expect(async () => {
      await page.clock.fastForward(3_000)
      await expect(named(title)).toHaveCount(20, { timeout: 200 })
    }).toPass({ intervals: [100], timeout: 90_000 })
  await show(page, Array.from({ length: 20 }, (_, i) => slow(i)))
  expect(await written(page).count()).toBeGreaterThan(10)
  await turns('Say who has it')
  expect(await written(page).count()).toBe(0)
  // By the clock of the test. With the one of the page in the hands of a test, a picture is
  // none: so this lets React have its turn, and asks for a size, for which all is laid out.
  const began = Date.now()
  await page.evaluate(async (detail) => {
    window.dispatchEvent(new CustomEvent('gallery-title', { detail }))
    for (let turn = 0; turn < 3; turn++) {
      await new Promise((done) => {
        const { port1, port2 } = new MessageChannel()
        port1.onmessage = done
        port2.postMessage(undefined)
      })
    }
    document.body.getBoundingClientRect()
  }, 'Say who has it when a claim is refused')
  const took = Date.now() - began
  expect(took).toBeLessThan(MOST)
  // Until its turn each one keeps the format that it has, with the title of before.
  expect(await written(page).count()).toBe(0)
  expect(await named('Say who has it').count()).toBeGreaterThan(10)
  await turns('Say who has it when a claim is refused')
  expect(await written(page).count()).toBe(0)
})

test('a page as people have it gets its format at once', async ({ page }) => {
  await openGallery(page, { only: 'texts' })
  const words = {
    english: 'Some more words about what happened, and why. ',
    arabic: 'نظرت إلى المهمة مرة أخرى وهي تتوقف بعد الخطوة الثالثة. ',
    hindi: 'मैंने काम को फिर से देखा और वह तीसरे चरण के बाद रुक जाता है। ',
    tamil: 'அது மூன்றாவது படிக்குப் பிறகு நின்றுவிடுகிறது ஏனெனில் கோப்பு இன்னும் திறந்திருக்கிறது. ',
    mixed: 'הסתכלתי שוב על build והיא נעצרת אחרי step השלישי. ',
  }
  const comment = (i: number, more: string) =>
    `Looked at **TST-${String(i)}**. The \`retry\` in [the client](https://example.com/${String(i)}) waits too long.\n\n- the first point\n- the second one\n\n${more.repeat(8)}\n\n\`\`\`rust\nfn main() {}\n\`\`\`\n`
  for (const [name, more] of Object.entries(words)) {
    const comments = Array.from({ length: 100 }, (_, i) => comment(i, more))
    // Each time they are shown they have all the time anew. Something else on a busy computer can
    // take it from them once, but not three times.
    let waiting = Infinity
    for (let i = 0; i < 3 && waiting > 0; i++) {
      await show(page, comments)
      waiting = await written(page).count()
    }
    // Where there is no time for all of them, the last ones get it a moment later.
    if (isCI) await expect(written(page), name).toHaveCount(0, { timeout: 5_000 })
    else expect(waiting, name).toBe(0)
    await expect(page.getByRole('listitem'), name).toHaveCount(200)
  }
})

test('the rest of a very long text comes when it is asked for', async ({ page }) => {
  await openGallery(page, { only: 'texts' })
  const log = Array.from({ length: 12_000 }, (_, i) => `2026-12-26 10:12:33 line ${String(i)} of a log`).join('\n')
  await show(page, [log])
  await expect(written(page)).toHaveCount(1)
  await expect(written(page)).not.toContainText('line 1000 of')
  await page.getByRole('button', { name: /^Show the other [\d,]+ characters$/ }).click()
  await expect(written(page).last()).toContainText('line 11999 of a log')
  await expect(page.getByRole('button')).toHaveCount(0)
  expect((await page.locator('main').innerText()).replace(/\n+/g, '\n').trim()).toBe(log)
  // Where the browser takes long for each letter, it comes in parts.
  await show(page, [many('אa', 60_000)])
  const more = page.getByRole('button', { name: /^Show [\d,]+ of the other [\d,]+ characters$/ })
  const before = await written(page).count()
  await more.click()
  await expect(written(page)).toHaveCount(before + 1)
  await expect(more).toBeVisible()
})

test('entities and semicolons near the limit hold nothing up and cannot bypass the check', async ({ page }) => {
  await openGallery(page, { only: 'texts' })
  // In WebKit, the old regex hit its backtracking cap on each near-limit run (~0.5 s each)
  // and returned false without checking the rest of the text.
  const almost = `${'&a;'.repeat(25)}${';'.repeat(949)}`
  await expectSoon(
    page,
    'twenty texts of entities and semicolons near the limit',
    Array.from({ length: 20 }, (_, i) => `${String(i)} ${almost}`),
  )
  await expect(written(page)).toHaveCount(0)
  const bypassed = `${almost} https://a.com/${';'.repeat(1_500)}a`
  await expectSoon(page, 'near-limit entities before a long run of semicolons', [bypassed])
  await expect(written(page)).toHaveCount(1)
  // A long `&aaaa...` entity after many semicolons is stopped, while a lone one after `?&` keeps its format.
  await expectSoon(page, 'semicolons before a long entity in an address', [`https://a.com/${';'.repeat(997)}&${'a'.repeat(48_900)};a`])
  await expect(written(page)).toHaveCount(1)
  await expectSoon(page, 'repeated semicolon-and-entity chunks in an address', [
    `https://a.com/${(`${';'.repeat(998)}&${'a'.repeat(1_003)}0`).repeat(24)}${';'.repeat(998)}&${'a'.repeat(915)}`,
  ])
  await expect(written(page)).toHaveCount(1)
  await expectSoon(page, 'repeated bounded semicolon runs in an address', [`https://a.com/${`${';'.repeat(999)}a`.repeat(49)}`])
  await expect(written(page)).toHaveCount(1)
  await expectSoon(page, 'mixed brackets and semicolons near the work limit in an address', [
    `https://a.com/${`${']'.repeat(265)}a`.repeat(56)}${';a'.repeat(13_140)}${'a'.repeat(8_810)}`,
  ])
  await expect(written(page)).toHaveCount(0)
  await expectSoon(page, 'a lone long query parameter after `&`', [`https://a.com/?&${'a'.repeat(48_900)};a`])
  await expect(written(page)).toHaveCount(0)
})
