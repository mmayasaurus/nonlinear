import { Fragment } from 'react'

// WebKit takes very long to lay out a word that doesn't fit into its line, if its letters come
// from several scripts, or if there are signs in it that pick a form and show nothing. One such
// line can take a hundredth of a second, and a text has many. So a long word gets places where
// it may break, and nobody has to format a text in which the script changes all the time.

/** What a letter or a sign is to WebKit: 0 if it costs nothing in words of any length, as
    Latin, Greek, Cyrillic, Chinese, Japanese, Korean and most emoji. Otherwise a number for
    its script, or nearly so. Nothing for what goes with any script. */
function kindOf(code: number): number | undefined {
  const isIn = (from: number, to: number) => code >= from && code <= to
  if (code < 0x300) return isIn(0x30, 0x39) || isIn(0x41, 0x5a) || isIn(0x61, 0x7a) || code >= 0xc0 ? 0 : undefined
  if (isAccent(code) || isSecondHalf(code)) return undefined
  // These two turn the direction, and the others are put on the sign before them.
  if (isIn(0x200e, 0x200f) || isIn(0x20d0, 0x20ff)) return 0x20
  const isCheap =
    code < 0x590 || isIn(0x10a0, 0x10ff) || isIn(0x1e00, 0x2bff) || isIn(0x2e80, 0xa4cf) || isIn(0xac00, 0xd7af) ||
    isIn(0xf900, 0xfaff) || isIn(0xfe10, 0xfe6f) || isIn(0xff00, 0xffef) ||
    // The first halves of emoji, and of rare Chinese.
    isIn(0xd83c, 0xd83e) || isIn(0xd840, 0xd8bf)
  if (isCheap) return 0
  // Thai and Lao share these. And the first half says of a rare sign what it is.
  if (isIn(0xe80, 0xeff)) return LAO
  return isIn(0xd800, 0xdbff) ? code : code >> 8
}

const ACCENT = 0x03
const LAO = 0x0f8
const isAccent = (code: number) => code >= 0x300 && code < 0x370
/** Of a sign that has two, such as most emoji. */
const isSecondHalf = (code: number) => code >= 0xdc00 && code < 0xe000

/** Thai and Lao, Burmese, Khmer: there are no spaces between the words. */
const unspaced = new Set([0x0e, LAO, 0x10, 0x17])

/** What makes a text slow to lay out: how often its script changes, which in most lines is
    never, and how many letters are of a script for which WebKit takes long. */
export interface Slow {
  changes: number
  letters: number
}

export function slowIn(text: string): Slow {
  let changes = 0
  let slow = 0
  let last = 0
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i)
    // Nobody puts one of our accents on a letter of a costly script.
    const kind = last > 0 && isAccent(code) ? ACCENT : kindOf(code)
    if (kind === undefined) continue
    if (kind > 0) slow++
    if (kind === last) continue
    changes++
    last = kind
  }
  return { changes, letters: slow }
}

const letters = new Intl.Segmenter('en', { granularity: 'grapheme' })
const words = new Intl.Segmenter('en', { granularity: 'word' })

/** Nobody sees the places in a word that wouldn't fit into one line anyway. Of the costly
    letters fewer are enough: no word that people write has so many. */
const CHEAP = { most: 99, piece: 50, between: letters }
const COSTLY = { most: 20, piece: 16, between: letters }
/** Without spaces a whole sentence is one word. It may break between its real words, as it
    does by itself. */
const UNSPACED = { most: 20, piece: 16, between: words }

/** How long a word may get, and where it may break. */
function limitsOf(word: string) {
  let limits = CHEAP
  for (let i = 0; i < word.length; i++) {
    const code = word.charCodeAt(i)
    const kind = kindOf(code) ?? 0
    if (unspaced.has(kind)) return UNSPACED
    if (kind > 0 || isAccent(code)) limits = COSTLY
  }
  return limits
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

/** A text of which no word is too long for WebKit. */
export function Words({ children }: { children: string }) {
  return cut(children, placesToBreak(children)).map((piece, i) => (
    <Fragment key={i}>
      {i > 0 && <wbr />}
      {piece}
    </Fragment>
  ))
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
    if (places.length === 0) return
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
      if (!parent || !own || own.length === 1) continue
      const nodes = own.flatMap((value): Node[] => [
        { type: 'element', tagName: 'wbr', properties: {}, children: [] },
        { type: 'text', value },
      ])
      parent.of.children?.splice(parent.at, 1, ...nodes.slice(1))
    }
  }
}
