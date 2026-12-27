// Texts that nobody writes to be read. They look for whatever holds the window up.

const range = (from: number, many: number) => Array.from({ length: many }, (_, i) => String.fromCodePoint(from + i))

/** Letters and signs of all kinds. */
const kinds: Record<string, readonly string[]> = {
  latin: range(97, 26), capitals: range(65, 26), digits: range(48, 10), greek: range(0x3b1, 24), cyrillic: range(0x430, 32),
  accented: Array.from('áéíóúñçüöäßøåæ'), hebrew: range(0x5d0, 27), 'hebrew points': range(0x5b0, 10), arabic: range(0x628, 20),
  persian: Array.from('پچژگیک'), 'arabic points': range(0x64b, 8), syriac: range(0x712, 25), thaana: range(0x780, 30), nko: range(0x7ca, 30),
  devanagari: range(0x915, 35), virama: ['\u094d'], 'vowel signs': range(0x93e, 10), bengali: range(0x995, 20), tamil: Array.from('கஙசஞடணதநபமயரலவ'), telugu: range(0xc15, 20),
  malayalam: range(0xd15, 20), sinhala: range(0xd9a, 20), thai: range(0xe01, 40), tibetan: range(0xf40, 30), burmese: range(0x1000, 33),
  georgian: range(0x10d0, 30), armenian: range(0x561, 30), jamo: range(0x1100, 18), ethiopic: range(0x1200, 60), khmer: range(0x1780, 33), mongolian: range(0x1820, 35),
  chinese: range(0x4e00, 300), kana: range(0x3041, 80), korean: range(0xac00, 300), emoji: Array.from('👩👍🎉🐑🚀❤✈☎'), skin: range(0x1f3fb, 5),
  flags: range(0x1f1e6, 26), 'joins emoji': ['\u200d'], 'joins nothing': ['\u200c', '\u2060'], 'no width': ['\u200b', '\ufeff'],
  'picks a form': ['\ufe0f', '\ufe0e', '\ufe00', '\u{e0100}'], tags: range(0xe0061, 26), accents: range(0x300, 60), keycap: ['\u20e3'],
  marks: ['\u200f', '\u200e', '\u061c'], 'soft hyphen': ['\u00ad'], 'stays together': ['\u00a0'], 'the same, narrow': ['\u202f'], mathematical: Array.from('𝐚𝐛𝕔𝖉𝒆'),
  'of nobody': range(0xe000, 60), 'not yet known': ['\u0378', '\u{1fffe}'], cuneiform: range(0x12000, 60), adlam: range(0x1e922, 30),
  lao: Array.from('ກຂຄງຈຊຍດຕຖທນບປ'), spaces: [' ', '\t', '\u2003', '\u3000'], lines: ['\n'], hyphens: Array.from('-‐–\u2014'), dots: Array.from('.,:;!?\'"'),
  'line separators': ['\u2028', '\u2029'],
  brackets: Array.from('()[]{}<>'), signs: Array.from('*_~`|\\#=+&@/%^$'), stars: ['*'], backticks: ['`'], pipes: ['|'], ands: ['&'],
  'by number': ['&amp;', '&#x202E;', '&#1488;', '&rlm;'], quotes: ['> '], 'list lines': ['- ', '1. '], 'line ends': ['  \n', '\\\n'],
  addresses: ['www.', 'https://a.b/'], mails: ['a@b.c'], footnotes: ['[^a]'], definitions: ['\n[a]: b\n'], pictures: ['![', ']('], issues: ['TST-14 '],
}

/** Too long to get a format, so it is shown as it was written. */
const LONGER = ' '
/** Shown more often than written. The signs are the title of an issue, and the text names that
    issue again and again. Or they are the title that a link takes from elsewhere. */
const TITLE = 'the title of an issue'
const TAKEN = 'the title of a link'
/** Where they stand. */
const places: readonly (readonly [string, string])[] = [
  ['', ''], ['`', '`'], ['```\n', '\n```'], ['[', '](https://a.com/)'], ['[a](https://a.com/', ')'], ['[a](https://a.com/ "', '")'],
  ['![', '](https://a.com/)'], ['# ', ''], ['- ', ''], ['> > > - - ', ''], ['|a|b|c|d|e|f|\n|-|-|-|-|-|-|\n|', '|b|c|d|e|f|'],
  ['|', '|\n|-|\n|a|'], ['**', '**'], ['~~', '~~'], ['https://a.com/', ' '], ['www.a.com/', 'a'], ['a[^1]\n\n[^1]: ', ''], ['[^1]: ', ''],
  ['[//]: # (', ')'], ['```js ', '\na\n```'], ['a@b.', 'c'], ['<!--', '-->'], ['[a][', ']\n\n[b]: c'], [LONGER, ''],
  [TITLE, ''], [TAKEN, ''],
]

/** Always the same numbers, so that the test finds today what it found yesterday. */
function numbers(seed: number) {
  let state = seed
  return (below: number) => {
    state = (state + 0x6d2b79f5) | 0
    let bits = Math.imul(state ^ (state >>> 15), 1 | state)
    bits = (bits + Math.imul(bits ^ (bits >>> 7), 61 | bits)) ^ bits
    return Math.floor((((bits ^ (bits >>> 14)) >>> 0) / 2 ** 32) * below)
  }
}

/** So many letters, one of each kind in turn, with a space after each word of that `size`. */
function text(any: (below: number) => number, from: readonly (readonly string[])[], size: number, length: number, isSame = false) {
  const pick = () => from.map((kind) => kind[any(kind.length)] ?? '').join('')
  const same = pick()
  let all = ''
  let since = 0
  while (all.length < length) {
    const piece = isSame ? same : pick()
    all += piece
    since += piece.length
    if (size > 0 && since >= size) {
      all += ' '
      since = 0
    }
  }
  return all
}

/** The letters and marks in these parts of Unicode, as this Node knows them. */
export function lettersIn(...parts: readonly (readonly [from: number, to: number])[]): string[] {
  return parts.flatMap(([from, to]) => range(from, to - from + 1)).filter((sign) => /[\p{L}\p{M}]/u.test(sign))
}

/** So many of these letters by chance, in words of that size. */
export function words(from: readonly string[], size: number, length: number, seed = 1): string {
  return text(numbers(seed), [from], size, length)
}

/** For each of a few pairs of scripts, words in which they change with each letter. In a long
    text most of these change too often to get a format. A short one can be just below that. */
export function letters(size: number, length = 49_000, seed = size): Record<string, string> {
  const any = numbers(seed)
  const pairs = [
    ['tamil', 'latin'], ['hebrew', 'arabic'], ['devanagari', 'latin'], ['bengali', 'tamil'], ['thai', 'latin'], ['latin', 'picks a form'],
    ['latin', 'tags'], ['jamo', 'accents'], ['arabic'], ['mongolian'], ['latin', 'accents'],
    ['vowel signs', 'bengali'], ['line separators', 'skin'], ['tibetan'], ['bengali'], ['arabic', 'thai'], ['digits', 'syriac'], ['latin', 'armenian'], ['syriac', 'burmese'],
    ['vowel signs', 'dots'], ['skin', 'stays together'], ['flags', 'stays together'], ['syriac'], ['devanagari'], ['tamil'],
  ]
  return Object.fromEntries(
    pairs.map((pair) => [pair.join(' and '), text(any, pair.map((kind) => kinds[kind] ?? []), size, length)]),
  )
}

/** So many texts of the kind "a beginning, a few signs very often, an end". Each sixth time it
    is a page with twenty of them, all different. */
export function* oddTexts(many: number) {
  const any = numbers(1)
  const one = <T,>(from: readonly T[]) => from[any(from.length)] as T
  for (let i = 0; i < many; i++) {
    const [open, close] = one(places)
    const from = Array.from({ length: 1 + any(3) }, () => one(Object.keys(kinds)))
    const size = one([0, 0, 5, 12, 20, 21, 40, 60, 99, 100, 300])
    const isSame = any(3) === 0
    const many = any(6) === 0 ? 20 : 1
    // No text in our drawings is narrower than 186. A single one shows more in 100.
    const width = one(many > 1 ? [700, 300, 186] : [700, 300, 100])
    // The longest is not always the worst: it may be refused at a glance.
    const length = open === LONGER ? 60_000 : one([49_000, 49_000, 15_000, 5_000, 1_700])
    // A short title that is shown often is worse than a long one, which nobody formats.
    const [often, much] = [one([20, 300, 3_000]), one([30, 60, 250, 1_700])]
    let title: string | undefined
    const texts = Array.from({ length: many }, (_, i) => {
      const inside = text(any, from.map((kind) => kinds[kind] ?? []), size, length, isSame)
      const nth = many > 1 ? ` ${String(i)}` : ''
      if (open === TITLE) {
        title = inside.slice(0, much)
        return 'TST-14 '.repeat(often) + nth
      }
      if (open === TAKEN) return `${'[a guide] '.repeat(often)}${nth}\n\n[a guide]: https://a.com/ "${inside.slice(0, much).replaceAll('"', '')}"`
      return open + inside + nth + close
    })
    const signs = `${from.join(' and ')}${isSame ? ', always the same' : ''}`
    const shown = open === TITLE || open === TAKEN ? `, ${String(much)} of them ${String(often)} times` : ''
    const name = `${String(many)} of ${String(length)}, ${JSON.stringify(open)}${shown}, ${signs}, words of ${String(size)}, ${String(width)} pixels`
    yield { name, texts, width, title }
  }
}
