import { Fragment } from 'react'

// WebKit takes very long to lay out a word that doesn't fit into its line, if its letters come
// from several scripts, or if there are signs in it that pick a form and show nothing. One such
// line can take a hundredth of a second, and a text has many. So a long word gets places where
// it may break, and nobody has to format a text in which the script changes all the time.

/** Shows nothing, unless a word breaks there. WebKit takes seconds for many of them together
    with others that show nothing, or in a table with places to break. So none is shown. */
export const hiddenHyphen = /\u00ad/g

/** Where in Unicode a script begins whose letters cost something, or a few signs of one kind. The
    numbers are from `Blocks.txt`, version 18.0.0, © Unicode, Inc., under the
    Unicode License v3. Its text is in `web/unicode/LICENSE.txt`. */
const beginnings = [
  0x530, 0x590, 0x600, 0x700, 0x750, 0x780, 0x7c0, 0x800, 0x840, 0x860, 0x870, 0x8a0, 0x900, 0x980, 0xa00, 0xa80, 0xb00, 0xb80, 0xc00,
  0xc80, 0xd00, 0xd80, 0xe00, 0xe80, 0xf00, 0x1000, 0x10a0, 0x1100, 0x1200, 0x13a0, 0x1400, 0x1680, 0x16a0, 0x1700, 0x1720, 0x1740,
  0x1760, 0x1780, 0x1800, 0x18b0, 0x1900, 0x1950, 0x1980, 0x19e0, 0x1a00, 0x1a20, 0x1ab0, 0x1b00, 0x1b80, 0x1bc0, 0x1c00,
  0x1c50, 0x1c80, 0x1c90, 0x1cc0, 0x1cd0, 0x1d00, 0x1dc0, 0x2c00, 0x2c60, 0x2c80, 0x2d00, 0x2d30, 0x2d80, 0x2de0, 0x2e00,
  0xa4d0, 0xa500, 0xa640, 0xa6a0, 0xa700, 0xa720, 0xa800, 0xa830, 0xa840, 0xa880, 0xa8e0, 0xa900, 0xa930, 0xa960, 0xa980,
  0xa9e0, 0xaa00, 0xaa60, 0xaa80, 0xaae0, 0xab00, 0xab30, 0xab70, 0xabc0, 0xd7b0, 0xe000, 0xfb00, 0xfb50, 0xfe00, 0xfe70, 0xfff0,
]
/** For each sixteen signs the number of their script. */
const scripts = new Uint8Array(0x1000)
beginnings.forEach((from, i) => scripts.fill(i + 1, from >> 4))
const scriptOf = (code: number) => scripts[code >> 4] ?? 0

/** What the letter or sign at this place is to WebKit: 0 if it costs nothing in words of any
    length, as Latin, Greek, Cyrillic, Chinese, Japanese, Korean and most emoji. Otherwise a
    number for its script. Nothing for a space, or for a part of the letter before it. */
function kindOf(text: string, at: number): number | undefined {
  const code = text.charCodeAt(at)
  const isIn = (from: number, to: number) => code >= from && code <= to
  if (code <= SPACE || isAccent(code) || isSecondHalf(code)) return undefined
  // These turn the direction, or are put on the sign before them.
  if (isIn(0x200e, 0x200f) || isIn(0x20d0, 0x20ff)) return SIGN
  if (code === 0xd83c && isPart(text.charCodeAt(at + 1))) return SIGN
  const isCheap =
    code < 0x530 || isIn(0x1e00, 0x2bff) || isIn(0x2e80, 0xa4cf) || isIn(0xac00, 0xd7af) ||
    isIn(0xf900, 0xfaff) || isIn(0xfe10, 0xfe6f) || isIn(0xff00, 0xffef) ||
    // The first halves of emoji, and of rare Chinese.
    isIn(0xd83c, 0xd83e) || isIn(0xd840, 0xd8bf)
  if (isCheap) return 0
  // Rare scripts have two halves for each letter, and few letters.
  if (isIn(0xd800, 0xdbff)) return code * 0x20 + ((text.charCodeAt(at + 1) & 0x3ff) >> 5)
  return scriptOf(code)
}

const SPACE = 0x20
/** So many letters fit into a very narrow line, in every script. */
const FITS = 10
const SIGN = 0x100
const ACCENT = 0x101
/** The second half of a letter of a flag, or of a color of skin. They cost nothing where they
    belong, but much next to anything else. */
const isPart = (code: number) => (code >= 0xdde6 && code <= 0xddff) || (code >= 0xdffb && code <= 0xdfff)
const isAccent = (code: number) => code >= 0x300 && code < 0x370
/** Joins two letters, or keeps them apart, as Malayalam and Persian need it. */
const isJoiner = (code: number) => code === 0x200c || code === 0x200d
/** Of a sign that has two, such as most emoji. */
const isSecondHalf = (code: number) => code >= 0xdc00 && code < 0xe000
/** The first half of a rare Chinese letter. In a word such a letter costs nothing. But for each
    one that it hasn't seen yet, WebKit looks for a font, and that takes as long as so many
    changes of script. */
const isRare = (code: number) => code >= 0xd840 && code <= 0xd8bf
const RARE = 16

/** The letters and signs in which people write long words, of the scripts that cost something:
    Armenian, Hebrew, Arabic, Syriac, Dhivehi, N'Ko, the scripts of India and Sri Lanka, Tibetan,
    Georgian, the single letters of Korean, Ethiopic, Cherokee, the Canadian syllabics, Tifinagh,
    and the two signs that pick the form of the one before them. For these WebKit has a font.
    The rest of a script is often missing in every font, and then a word takes several times as
    long. So what isn't here is taken for the worst. Mongolian isn't here because it is slow as
    a whole: 48,000 of its letters in whole words took 0.7 to 1.2 seconds. */
const common = [
  [0x531, 0x587], [0x589, 0x58a], [0x5b0, 0x5ea], [0x5f0, 0x5f4], [0x60c, 0x60c], [0x61b, 0x61b], [0x61f, 0x6d5], [0x6f0, 0x6f9],
  [0x700, 0x74f], [0x780, 0x7b1], [0x7c0, 0x7fa], [0x901, 0x96f], [0x981, 0x9f1],
  [0xa01, 0xa75], [0xa81, 0xaef], [0xb01, 0xb43], [0xb47, 0xb4d], [0xb5c, 0xb6f], [0xb82, 0xbef], [0xc01, 0xc03], [0xc05, 0xc39],
  [0xc3e, 0xc4d], [0xc66, 0xc6f], [0xc82, 0xcef], [0xd02, 0xd3a], [0xd3e, 0xd4d], [0xd57, 0xd57], [0xd66, 0xd6f], [0xd7a, 0xd7f],
  [0xd82, 0xdf3], [0xf00, 0xfd4], [0x10d0, 0x10f0], [0x1100, 0x11ff], [0x1200, 0x139f], [0x13a0, 0x13fd], [0x1400, 0x167f],
  [0x2d30, 0x2d7f], [0xfe0e, 0xfe0f],
] as const
const isCommon = (code: number) => common.some(([from, to]) => code >= from && code <= to)

/** What each costly letter counts in a word that has one which isn't common, in letters of a
    script as `Slow` has them: the most that was measured for the letters of any block of
    Unicode, in words of 8 to 99 letters by chance and in columns down to 20 pixels. That was 36
    microseconds a letter, for Arabic Extended-A in words of twenty in a column of 100 pixels. */
const WORST = 24

/** Thai, Lao, Burmese and Khmer: there are no spaces between the words. */
const unspaced = new Set([0xe00, 0xe80, 0x1000, 0x1780].map(scriptOf))

/** What a text costs to lay out: how many letters it has, how many of them are of a script for
    which WebKit takes long, how many accents stand by themselves behind their letter, and how
    often the script changes, which in most lines is never. What costs six times as much counts
    six times: a change between two scripts that take long, and a letter of one of them in a
    word that may not fit into a narrow line. In a word with a letter of such a script that isn't
    common, each costly letter counts as the worst one. A rare Chinese letter counts as changes
    too, once:
    `rare` holds those that were counted, for a text that comes in several pieces. */
export interface Slow {
  letters: number
  costly: number
  accents: number
  changes: number
}

export function slowIn(text: string, rare = new Set<number>()): Slow {
  let changes = 0
  let costly = 0
  let accents = 0
  let last = 0
  let inWord = 0
  /** Whether a letter of this word isn't common. Then WebKit changes the font inside of it. */
  let isOdd = false
  const endWord = () => {
    // Eight times in a word that is still longer and gets no place to break: see `ONE_SCRIPT`.
    const isWhole = inWord > COSTLY.most && inWord <= ONE_SCRIPT.most
    const each = isOdd ? WORST : inWord > FITS ? (isWhole ? 8 : 6) : 1
    costly += inWord * each
    inWord = 0
    isOdd = false
  }
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i)
    if (code <= SPACE) endWord()
    if (isAccent(code)) accents++
    const letter = isRare(code) ? text.codePointAt(i) : undefined
    if (letter !== undefined && !rare.has(letter)) {
      rare.add(letter)
      changes += RARE
    }
    // Nobody puts one of our accents on a letter of a costly script.
    const kind = last > 0 && isAccent(code) ? ACCENT : kindOf(text, i)
    if (kind === undefined) continue
    if (unspaced.has(kind)) costly++
    else if (kind > 0) inWord++
    if (kind > 0 && kind !== SIGN && kind !== ACCENT && !unspaced.has(kind) && !isCommon(code)) isOdd = true
    if (kind === last) continue
    changes += last > 0 && kind > 0 ? 6 : 1
    last = kind
  }
  endWord()
  return { letters: text.length, costly, accents, changes }
}

const letters = new Intl.Segmenter('en', { granularity: 'grapheme' })
const words = new Intl.Segmenter('en', { granularity: 'word' })

/** Nobody sees the places in a word that wouldn't fit into one line anyway. Of the costly
    letters fewer are enough, if the script changes inside of the word. */
const CHEAP = { most: 99, piece: 50, between: letters }
const COSTLY = { most: 20, piece: 16, between: letters }
/** A word as people write it: its costly letters stand together, all in one script and all
    common, and it has a few accents at most. In Tamil, Malayalam or Georgian such a word often
    has more than 20 letters, and in French if its accents are written apart. A browser puts it
    on the next line as a whole, so it gets no place to break either. For 49,000 letters in such
    words WebKit takes a third of a second in a narrow column. With an accent on every letter it
    would be most of a second, and with letters that the fonts don't have, several seconds. */
const ONE_SCRIPT = { most: 40, piece: 16, between: letters }
/** Without spaces a whole sentence is one word. It may break between its real words, as it
    does by itself. */
const UNSPACED = { most: 20, piece: 16, between: words }

/** How long a word may get, and where it may break. */
function limitsOf(word: string) {
  /** The script of its costly letters. */
  let script = 0
  let accents = 0
  let changes = 0
  let last = 0
  for (let i = 0; i < word.length; i++) {
    const code = word.charCodeAt(i)
    // Both belong to the letter before them.
    if (isAccent(code)) accents++
    if (isAccent(code) || isJoiner(code)) continue
    const kind = kindOf(word, i)
    if (kind === undefined) continue
    if (unspaced.has(kind)) return UNSPACED
    // A second script is as many changes as nobody may have, and so is a letter that isn't common.
    if (kind > 0 && ((script > 0 && kind !== script) || (kind !== SIGN && !isCommon(code)))) changes = Infinity
    if (kind > 0) script = kind
    if (kind !== last) changes++
    last = kind
  }
  if (script === 0 && accents === 0) return CHEAP
  // To its letters and back: something may stand around the word, as in “word”.
  return changes <= 2 && accents * 4 <= word.length ? ONE_SCRIPT : COSTLY
}

/** Where long words may break, but not between a letter and its accents. */
export function placesToBreak(text: string): number[] {
  const places: number[] = []
  for (const { 0: word, index: start } of text.matchAll(/[^ \t\r\n]{21,}/g)) {
    const { most, piece, between } = limitsOf(word)
    if (word.length <= most) continue
    let last = 0
    const breakAt = (at: number) => {
      places.push(start + at)
      last = at
    }
    for (const { segment, index } of between.segment(word)) {
      const end = index + segment.length
      if (end - last > piece && index > last) breakAt(index)
      // One letter can have thousands of accents. And some signs have two halves.
      while (end - last > piece) breakAt(last + (isSecondHalf(word.charCodeAt(last + piece)) ? piece - 1 : piece))
    }
  }
  return places
}

/** The text in pieces, each one up to the next place. */
function cut(text: string, places: readonly number[]): string[] {
  return [...places, text.length].map((end, i) => text.slice(places[i - 1] ?? 0, end))
}

/** If letters run both ways, a piece of text that is twice as long takes WebKit four times as
    long. So none is longer than this, if there is a space. Nobody sees that. */
const LONGEST_PIECE = 1_000

function inPieces(text: string): string[] {
  const pieces: string[] = []
  let from = 0
  while (text.length - from > LONGEST_PIECE) {
    const last = from + LONGEST_PIECE - 1
    const end = Math.max(text.lastIndexOf(' ', last), text.lastIndexOf('\n', last)) + 1
    if (end <= from) break
    pieces.push(text.slice(from, end))
    from = end
  }
  return [...pieces, text.slice(from)]
}

/** A text of which no word and no piece is too long for WebKit. */
export function Words({ children }: { children: string }) {
  const text = children.replace(hiddenHyphen, '')
  return cut(text, placesToBreak(text)).map((piece, i) => (
    <Fragment key={i}>
      {i > 0 && <wbr />}
      {inPieces(piece)}
    </Fragment>
  ))
}

/** The same for what is drawn by hand, without React. */
export function wordNodes(words: string): (string | HTMLElement)[] {
  const text = words.replace(hiddenHyphen, '')
  return cut(text, placesToBreak(text)).flatMap((piece, i) => [...(i > 0 ? [document.createElement('wbr')] : []), ...inPieces(piece)])
}

interface Node {
  type: string
  tagName?: string
  properties?: object
  value?: string
  children?: Node[]
}

/** The same for a text that has its format already. A word can go on from bold to slanted, so
    all of it is looked at together. */
export function breakLongWords() {
  return (tree: Node) => {
    const parents: { of: Node; at: number }[] = []
    let all = ''
    const collect = (node: Node) => {
      node.children?.forEach((child, i) => {
        if (child.type === 'text') {
          parents.push({ of: node, at: i })
          all += child.value ?? ''
        } else {
          collect(child)
        }
      })
    }
    collect(tree)
    const places = placesToBreak(all)
    if (places.length === 0 && all.length <= LONGEST_PIECE) return
    let from = 0
    let next = 0
    const pieces = parents.map(({ of, at }) => {
      const value = of.children?.[at]?.value ?? ''
      const own: number[] = []
      for (; (places[next] ?? Infinity) < from + value.length; next++) own.push((places[next] ?? 0) - from)
      from += value.length
      return cut(value, own)
    })
    // From the end, so that what comes before stays where it is.
    for (let i = parents.length - 1; i >= 0; i--) {
      const [parent, own] = [parents[i], pieces[i]]
      if (!parent || !own) continue
      const nodes = own.flatMap((value): Node[] => [
        { type: 'element', tagName: 'wbr', properties: {}, children: [] },
        ...inPieces(value).map((piece) => ({ type: 'text', value: piece })),
      ])
      parent.of.children?.splice(parent.at, 1, ...nodes.slice(1))
    }
  }
}
