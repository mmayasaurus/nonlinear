import { plain } from './plain.ts'

/** A whole issue ID in a window address. */
export const anId = /^[A-Za-z][A-Za-z0-9]{0,6}-[1-9]\d{0,15}$/

/** An issue's ID as a word of its own: not in a branch's name, a path or an address. */
export const issueId = /(?<![\w/.#-])[A-Z][A-Z0-9]{0,6}-[1-9]\d{0,8}(?![\w/-])/g

/** A piece of what somebody wrote. All of them together are the text, letter by letter. */
export type Piece = { is: 'text'; text: string } | { is: 'issue'; text: string } | { is: 'name'; text: string; name: string }

/** One occurrence of a name in a text, by its UTF-16 slice `[at, end)`. */
export interface MentionHit {
  at: number
  end: number
  name: string
}

/** What can't stand right before an @ that begins a name: then it is an address, as in `me@agent-a`. */
const inWord = /[\p{L}\p{N}\p{M}\p{Cf}\p{Pd}_@/.:#&=+]$/u
/** What goes on with a word: `@agent-a` isn't in `@agent-ab`, `@agent-a-2` or `@agent-a.example`,
    and neither in front of a letter that nobody sees. */
const goesOn = /^(?:[\p{L}\p{N}\p{M}\p{Cf}_@/]|[\p{Pd}.:](?=[\p{L}\p{N}_@/]))/u
const combining = /\p{M}/u

const fold = (text: string): string => text.normalize('NFD').toLowerCase().normalize('NFC')

/** Whether two spellings are the same name: big and small letters, and composed or decomposed
    accents, count as one. */
export const sameName = (a: string, b: string): boolean => fold(a) === fold(b)

/** Splits a name into base characters with their combining marks, each canonically folded. */
function foldParts(text: string): string[] {
  const parts: string[] = []
  for (const sign of text.normalize('NFC')) {
    const last = parts.at(-1)
    if (last !== undefined && combining.test(sign)) parts[parts.length - 1] = last + sign
    else parts.push(sign)
  }
  return parts.map(fold)
}

/** Where `parts` ends in `text` from `start`, or -1 if it doesn't stand there. */
function endsAt(text: string, start: number, parts: readonly string[]): number {
  let pos = start
  for (const want of parts) {
    if (pos >= text.length) return -1
    const code = text.charCodeAt(pos)
    // Plain ASCII not followed by a non-ASCII character (such as a combining mark).
    if (code < 128 && (pos + 1 >= text.length || text.charCodeAt(pos + 1) < 128)) {
      const ch = code >= 65 && code <= 90 ? String.fromCharCode(code + 32) : text[pos]
      if (ch !== want) return -1
      pos++
      continue
    }
    const first = text.codePointAt(pos)
    if (first === undefined) return -1
    let end = pos + (first > 0xffff ? 2 : 1)
    while (end < text.length) {
      const next = text.codePointAt(end)
      if (next === undefined) break
      const step = next > 0xffff ? 2 : 1
      if (!combining.test(text.slice(end, end + step))) break
      end += step
    }
    if (fold(text.slice(pos, end)) !== want) return -1
    pos = end
  }
  return pos
}

/** Every occurrence of one of `names` in `text`, with an @ before it, in the order of the text. Of
    two that fit the longer one counts, because a name can have spaces in it. Big and small letters,
    and composed or decomposed accents, are the same, as they are for the server. */
export function mentionsIn(text: string, names: readonly string[]): MentionHit[] {
  const longest = names
    .filter((name) => name.trim() !== '')
    .map((name) => ({ name, parts: foldParts(name) }))
    .toSorted((a, b) => b.parts.length - a.parts.length)
  const hits: MentionHit[] = []
  let from = 0
  for (let at = text.indexOf('@'); at >= 0 && longest.length > 0; at = text.indexOf('@', at + 1)) {
    // Two letters are enough: one can take two places.
    if (at < from || inWord.test(text.slice(Math.max(0, at - 2), at))) continue
    for (const one of longest) {
      const end = endsAt(text, at + 1, one.parts)
      if (end < 0 || goesOn.test(text.slice(end, end + 3))) continue
      hits.push({ at, end, name: one.name })
      from = end
      break
    }
  }
  return hits
}

/** What in a text is a name, what an issue, and what only text. Agents and strangers write these
    texts, so nothing is guessed: a name is one of those that it is handed, with an @ before it,
    and nothing else ever is. Whether there is such an issue only the window knows. */
export function piecesOf(text: string, names: readonly string[]): Piece[] {
  const pieces: Piece[] = []
  let from = 0
  const between = (to: number) => {
    if (to > from) pieces.push(...issuesIn(text.slice(from, to)))
  }
  for (const { at, end, name } of mentionsIn(text, names)) {
    between(at)
    pieces.push({ is: 'name', text: text.slice(at, end), name })
    from = end
  }
  between(text.length)
  return pieces
}

function issuesIn(text: string): Piece[] {
  const pieces: Piece[] = []
  let from = 0
  for (const { 0: id, index } of text.matchAll(issueId)) {
    if (index > from) pieces.push({ is: 'text', text: text.slice(from, index) })
    pieces.push({ is: 'issue', text: id })
    from = index + id.length
  }
  if (from < text.length) pieces.push({ is: 'text', text: text.slice(from) })
  return pieces
}

/** Those of the names that stand in the text, each once, in its order. */
export function namesIn(text: string, names: readonly string[]): string[] {
  return [...new Set(mentionsIn(text, names).map(({ name }) => name))]
}

/** No name is longer, see `nameTrouble` in `screens/crew/words.ts`. */
const LONGEST = 100

/** What somebody is writing right before the caret, if it begins with an @ that could begin a
    name: where the @ stands, and what is behind it so far. */
export function asksFor(text: string, caret: number): { at: number; typed: string } | null {
  const before = text.slice(0, caret)
  const at = before.lastIndexOf('@')
  const typed = before.slice(at + 1)
  const tooLong = typed.length > 2 * LONGEST || Array.from(typed).length > LONGEST
  if (at < 0 || tooLong || /[\r\n]/.test(typed) || inWord.test(before.slice(Math.max(0, at - 2), at))) return null
  // In the middle of a word nobody asks for another one.
  return goesOn.test(text.slice(caret, caret + 3)) ? null : { at, typed }
}

/** Whether a name fits what was typed so far: it begins with that, or one of its words does. */
export function fits(name: string, typed: string): boolean {
  const [all, some] = [plain(name), plain(typed)]
  return some === '' || all.startsWith(some) || all.split(/[\s_.-]+/).some((word) => word.startsWith(some))
}
