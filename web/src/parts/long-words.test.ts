import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { breakLongWords, placesToBreak, slowIn } from './long-words.tsx'

/** The text with a bar at each place. */
const cut = (text: string) => {
  let last = 0
  const pieces = placesToBreak(text).map((at) => text.slice(last, (last = at)))
  return [...pieces, text.slice(last)].join('|')
}

test('a word that people write gets no places to break', () => {
  for (const text of [
    'Something that people write.',
    'crates/core/src/migrations/0001_init.sql and web/src/parts/long-words.test.ts',
    'https://example.com/a/page/with/a/long/name/that/still/fits/into/one/line/of/a/wide/window?a=1',
    'Donaudampfschifffahrtsgesellschaftskapitänsmütze',
    'فسيكفيكهم الله وهو السميع العليم',
    'שלום לכולם, ומה שלומכם היום?',
    'निर्देशांक और प्रौद्योगिकी',
  ]) {
    expect(placesToBreak(text), text).toEqual([])
  }
})

test('a sentence without spaces breaks between its words, as it does by itself', () => {
  const thai = 'การทำงานของตัวแทนอัตโนมัติที่ไม่ต้องรอคำตอบจากเจ้าของนั้นต้องมีการตรวจสอบทุกครั้งก่อนที่จะถือว่าเสร็จสิ้นสมบูรณ์แล้ว'
  const between = new Set(Array.from(new Intl.Segmenter('th', { granularity: 'word' }).segment(thai), ({ index }) => index))
  const places = placesToBreak(thai)
  expect(places.length).toBeGreaterThan(4)
  for (const place of places) expect(between.has(place), String(place)).toBe(true)
})

test('a very long word gets a place after each fifty letters', () => {
  expect(cut(`a ${'x'.repeat(120)} b`)).toBe(`a ${'x'.repeat(50)}|${'x'.repeat(50)}|${'x'.repeat(20)} b`)
  expect(placesToBreak('x'.repeat(99))).toEqual([])
  expect(placesToBreak('x'.repeat(100))).toEqual([50])
})

test('letters that cost WebKit much get them sooner', () => {
  expect(placesToBreak('אa'.repeat(10))).toEqual([])
  expect(placesToBreak('אa'.repeat(11))).toEqual([16])
  expect(placesToBreak('a\ufe0f'.repeat(11))).toEqual([16])
  // Signs between the letters of a word, and letters of a second script.
  expect(placesToBreak('ب.'.repeat(11))).toEqual([16])
  expect(placesToBreak('தமிழ்abc'.repeat(3))).toEqual([16])
  expect(placesToBreak('தமிழ்-'.repeat(4))).toEqual([15])
  // Two scripts, one behind the other.
  expect(placesToBreak('ש'.repeat(20) + 'ب'.repeat(20))).toEqual([16, 32])
  expect(placesToBreak(`“${'ש'.repeat(12)}${'ب'.repeat(12)}”`)).toEqual([16])
})

test('a word in one script only may have forty letters, as some languages have them', () => {
  for (const word of [
    'பயன்பாட்டிற்குரியவர்களுக்கெல்லாம்', 'ஒருங்கிணைப்பாளர்களிடமிருந்து', 'തിരഞ്ഞെടുക്കപ്പെട്ടവരുടെ', 'ഉപയോഗിക്കുന്നതിനുവേണ്ടി',
    'ურთიერთდამოკიდებულებებისათვის', 'պատասխանատվությունների', 'désinstitutionnalisés'.normalize('NFD'),
    'électroencéphalographistes'.normalize('NFD'), 'intercommunautairement-dégradés.'.normalize('NFD'),
    // With what stands around a word, and with the signs that join two letters or keep them apart.
    '“ഉത്തരവാദിത്തപ്പെട്ടവരോട്”.', '(ആവശ്യപ്പെടാവുന്നതാണ്),', 'പ്രവര്\u200dത്തനങ്ങളെക്കുറിച്ചുള്ള', 'نمی\u200cتوانیم\u200cبارگذاری\u200cشده',
  ]) {
    expect(word.length, word).toBeGreaterThan(20)
    expect(placesToBreak(word), word).toEqual([])
  }
  expect(placesToBreak('ب'.repeat(40))).toEqual([])
  expect(placesToBreak('ب'.repeat(41))).toEqual([16, 32])
  // With an accent on every letter it is no such word.
  expect(cut('e\u0301'.repeat(12))).toBe(`${'e\u0301'.repeat(8)}|${'e\u0301'.repeat(4)}`)
})

test('only the letters in which people write keep a long word together', () => {
  // Thirty letters of a script, and the same with one sign of that script that few fonts have.
  const word = (from: number, with_ = '') => `${String.fromCharCode(...Array.from({ length: 15 }, (_, i) => from + (i % 8)))}${with_}`.repeat(2)
  for (const [name, from, rare] of [
    ['Hebrew', 0x5d0, '\u0591'], ['Arabic', 0x628, '\u06d6'], ['Hindi', 0x915, '\u0978'], ['Bengali', 0x995, '\u09fc'],
    ['Gurmukhi', 0xa15, '\u0a76'], ['Gujarati', 0xa95, '\u0af9'], ['Oriya', 0xb15, '\u0b71'], ['Telugu', 0xc15, '\u0c5a'],
    ['Kannada', 0xc95, '\u0cf1'], ['Malayalam', 0xd15, '\u0d5f'], ['Sinhala', 0xd9a, '\u0df4'], ['Georgian', 0x10d0, '\u10fa'],
    ['Armenian', 0x561, '\u058d'],
  ] as const) {
    expect(placesToBreak(word(from)), name).toEqual([])
    expect(placesToBreak(word(from, rare)), `${name} with a rare sign`).toEqual([16])
  }
  // Scripts whose letters WebKit has a font for as a whole, and that are cheap for it.
  for (const [name, from] of [
    ['Syriac', 0x712], ['Dhivehi', 0x780], ['N’Ko', 0x7ca], ['Tibetan', 0xf40], ['Korean in single letters', 0x1100],
    ['Ethiopic', 0x1200], ['Cherokee', 0x13a0], ['Canadian syllabics', 0x1401], ['Tifinagh', 0x2d30],
  ] as const) {
    expect(placesToBreak(word(from)), name).toEqual([])
  }
  // A script that isn't on the list keeps the twenty letters.
  for (const [name, from] of [['Mongolian', 0x1820], ['Samaritan', 0x800], ['Balinese', 0x1b05], ['Javanese', 0xa984], ['Glagolitic', 0x2c00]] as const) {
    expect(placesToBreak(word(from).slice(0, 20)), name).toEqual([])
    expect(placesToBreak(word(from)), name).toEqual([16])
  }
  // What ends a sentence stands at its last word, and belongs to the letters.
  for (const end of ['؟', '،', '؛', '۔']) expect(placesToBreak(`نمی\u200cتوانیم\u200cبارگذاری\u200cشده${end}`), end).toEqual([])
  // The sign of a Hebrew acronym, and a letter that Uyghur and Kurdish have in most words.
  expect(placesToBreak(`${'ש'.repeat(12)}״${'ש'.repeat(12)}`)).toEqual([])
  expect(placesToBreak('ئە'.repeat(12))).toEqual([])
  expect(placesToBreak('պատասխանատվությունների։')).toEqual([])
  expect(placesToBreak(`${word(0x915)}।`)).toEqual([])
  // A sign that picks the form of the one before it.
  expect(placesToBreak(`${'x'.repeat(30)}❤\ufe0f`)).toEqual([])
  expect(placesToBreak(`${'x'.repeat(30)}❤\ufe00`)).toEqual([16])
})

test('no letter is cut from its accents, and no sign in two', () => {
  expect(cut('a\u0301\u0302'.repeat(12))).toBe(`${'a\u0301\u0302'.repeat(5)}|${'a\u0301\u0302'.repeat(5)}|${'a\u0301\u0302'.repeat(2)}`)
  const family = '👩‍👩‍👧'
  expect(cut(family.repeat(20)).split('|').join('')).toBe(family.repeat(20))
  for (const piece of cut(family.repeat(20)).split('|')) expect(piece.length % family.length).toBe(0)
  // One letter with a thousand accents is no letter. But a sign of two halves stays whole.
  const pieces = cut(`a${'\u{e0061}'.repeat(1_000)}`).split('|')
  expect(Math.max(...pieces.map((piece) => piece.length))).toBeLessThanOrEqual(16)
  for (const piece of pieces) expect(piece).not.toMatch(/^[\udc00-\udfff]|[\ud800-\udbff]$/)
})

test('how often the script changes, and how many letters are costly', () => {
  const changesIn = (text: string) => slowIn(text).changes
  expect(changesIn('Something, 12 people – and their Größe. 漢字 👍')).toBe(0)
  expect(changesIn('שלום לכולם, 12.')).toBe(2)
  expect(changesIn('Say שלום to them')).toBe(2)
  expect(changesIn('پرویز گفت چگونه؟')).toBe(1)
  // A dot between two letters too, but not a space.
  expect(changesIn('ب.'.repeat(100))).toBe(200)
  expect(changesIn('ب '.repeat(100))).toBe(1)
  expect(changesIn('אa'.repeat(100))).toBe(200)
  expect(changesIn('a\ufe0f'.repeat(100))).toBe(199)
  expect(changesIn('أب'.repeat(100))).toBe(1)
  // Between two scripts that cost something, each change counts six times.
  expect(changesIn('ᄀ\u0301'.repeat(100))).toBe(1_195)
  expect(changesIn('ກก'.repeat(100))).toBe(1_195)
  expect(changesIn('\u{12000}\u{1e922}'.repeat(100))).toBe(1_195)
  // Scripts that stand close together in Unicode.
  for (const two of ['काক'.slice(1), '\u0c15\u0c95', '\u0780\u07ca', '\u1000\u10d0', '\u1720\u1740', '\u{10280}\u{102a0}']) {
    expect(changesIn(two.repeat(100)), two).toBe(1_195)
  }
  // And those that take up much room there.
  expect(changesIn('ሰላም ለሁሉም ገና ጀመርኩ')).toBe(1)
  expect(changesIn('\u1112\u1161\u11ab\u1100\u1173\u11af')).toBe(1)
  // The color of a skin and the letters of a flag, where they don't belong.
  expect(changesIn('\u2028\u{1f3fb}'.repeat(100))).toBe(199)
  expect(changesIn('\u{1f3fb}\u00a0'.repeat(100))).toBe(200)
  expect(changesIn('a🇦🇹'.repeat(100))).toBe(199)
  expect(slowIn('Something, 12 people – and their Größe. 漢字 👍').costly).toBe(0)
  expect(slowIn('Say שלום to them ❤\ufe0f').costly).toBe(5)
  expect(slowIn('Something ❤\ufe0f').letters).toBe(12)
  // In a word that may not fit into a narrow line each one counts six times. But a sentence of
  // Thai is no such word.
  expect(slowIn(`${'ব'.repeat(10)} ${'ব'.repeat(10)}`).costly).toBe(20)
  expect(slowIn(`${'ব'.repeat(11)} ${'ব'.repeat(10)}`).costly).toBe(76)
  expect(slowIn('ก'.repeat(100)).costly).toBe(100)
  // Eight times in a word of up to 40, which gets no place to break. A longer one does.
  expect(slowIn('ব'.repeat(20)).costly).toBe(120)
  expect(slowIn('ব'.repeat(21)).costly).toBe(168)
  expect(slowIn('ব'.repeat(40)).costly).toBe(320)
  expect(slowIn('ব'.repeat(41)).costly).toBe(246)
  // Rare Chinese costs nothing in a word. But for each of these letters that it hasn't seen,
  // WebKit looks for a font, as long as it takes for 16 changes. A name or two in a sentence is
  // next to nothing, however often they stand there.
  const rare = Array.from({ length: 100 }, (_, i) => String.fromCodePoint(0x20000 + i * 419)).join('')
  expect(changesIn(rare)).toBe(1_600)
  expect(changesIn(`a${Array.from(rare).join('a')}`)).toBe(1_600)
  expect(changesIn('𠮷'.repeat(100))).toBe(16)
  expect(changesIn('代理 𠮷野家 在主分支中找不到该文件。𣘺𥔎 说：𠮷野家。'.repeat(6))).toBe(48)
  expect(slowIn(rare).costly).toBe(0)
  // A text that comes in several pieces counts each of them once.
  const counted = new Set<number>()
  expect(slowIn('𠮷野家', counted).changes + slowIn('𠮷田', counted).changes).toBe(16)
  expect(placesToBreak(`代理𠮷野家在主分支中找不到该文件，因此停止了工作并请求帮助。问题解决后，它继续工作并准备好更改以供审查。`)).toEqual([])
  // Armenian and Georgian aren't in our font, so WebKit takes another one for them.
  expect(changesIn('aբ'.repeat(100))).toBe(199)
  expect(changesIn('გამარჯობა')).toBe(1)
  expect(slowIn('Größe').accents).toBe(0)
  expect(slowIn('Größe'.normalize('NFD')).accents).toBe(1)
})

test('a word with a letter that is not common counts as the worst one, whatever its length', () => {
  // Bengali as people write it, and with a sign that few fonts have. WebKit changes the font in
  // the middle of such a word, and takes long for all of it.
  expect(slowIn('ব'.repeat(10)).costly).toBe(10)
  expect(slowIn(`${'ব'.repeat(9)}\u09fc`).costly).toBe(10 * 24)
  expect(slowIn(`\u09fc${'ব'.repeat(29)}`).costly).toBe(30 * 24)
  // The words beside it are as they were.
  expect(slowIn(`${'ব'.repeat(10)} ${'ব'.repeat(9)}\u09fc ${'ব'.repeat(10)}`).costly).toBe(10 + 10 * 24 + 10)
  // A script that isn't on the list.
  expect(slowIn('ᠮᠣᠩᠭᠣᠯ').costly).toBe(6 * 24)
  expect(slowIn('ᠮ'.repeat(30)).costly).toBe(30 * 24)
  // Amharic is on it.
  expect(slowIn('ሰላም').costly).toBe(3)
  // A letter of two halves counts once.
  expect(slowIn('\u{12000}'.repeat(3)).costly).toBe(3 * 24)
  // What ends a sentence is common, and so is the sign that picks a form.
  expect(slowIn('گفت؟').costly).toBe(4)
  expect(slowIn('צה״ל').costly).toBe(4)
  expect(slowIn('مەكتەپ').costly).toBe(6)
  expect(slowIn('❤\ufe0f').costly).toBe(1)
  expect(slowIn('❤\ufe00').costly).toBe(24)
  // What costs nothing still does, and a sentence of Thai is counted as before.
  expect(slowIn('漢字 and Größe').costly).toBe(0)
  expect(slowIn('ก'.repeat(100)).costly).toBe(100)
})

test('a long text is cut into pieces, behind a space and nowhere else', () => {
  const pieces = (value: string) => {
    const tree = { type: 'root', children: [{ type: 'text', value }] }
    breakLongWords()(tree)
    expect(tree.children.map((one) => one.value).join('')).toBe(value)
    return tree.children.map((one) => one.value)
  }
  const long = pieces('some words '.repeat(500))
  expect(Math.max(...long.map((piece) => piece.length))).toBeLessThanOrEqual(1_000)
  expect(long).toHaveLength(6)
  for (const piece of long) expect(piece).toMatch(/ $/)
  expect(pieces('some words '.repeat(50))).toHaveLength(1)
  // Lines of a log, and a word that is longer itself.
  expect(pieces('line\n'.repeat(300))).toHaveLength(2)
  expect(pieces(`a ${'x '.repeat(400)}${'y'.repeat(90)}`)).toHaveLength(1)
})

test('a word can go on from bold to slanted', () => {
  const text = (value: string) => ({ type: 'text', value })
  const bold = { type: 'element', tagName: 'strong', children: [text('x'.repeat(40))] }
  const tree = { type: 'root', children: [text(`a ${'x'.repeat(40)}`), bold, text(`${'x'.repeat(40)} b`)] }
  breakLongWords()(tree)
  const drawn = (node: { type: string; tagName?: string; value?: string; children?: object[] }): string =>
    node.value ?? (node.tagName === 'wbr' ? '|' : (node.children?.map((one) => drawn(one as typeof node)).join('') ?? ''))
  expect(drawn(tree)).toBe(`a ${'x'.repeat(50)}|${'x'.repeat(50)}|${'x'.repeat(20)} b`)
  expect(bold.children).toHaveLength(3)
})

test('the license of Unicode is kept with its copyright, for the numbers from its Blocks.txt', () => {
  const license = readFileSync(new URL('../../unicode/LICENSE.txt', import.meta.url), 'utf8')
  expect(license).toContain('UNICODE LICENSE V3')
  expect(license).toContain('Copyright © 1991-2026 Unicode, Inc.')
  expect(readFileSync(new URL('./long-words.tsx', import.meta.url), 'utf8')).toMatch(/Blocks\.txt.*18\.0\.0[\s\S]{0,80}Unicode License v3/)
})
