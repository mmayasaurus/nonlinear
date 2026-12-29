import { plain } from './plain.ts'

/** An issue's ID as a word of its own: not in a branch's name, a path or an address. */
export const issueId = /(?<![\w/.#-])[A-Z][A-Z0-9]{0,6}-[1-9]\d{0,8}(?![\w/-])/g

/** A piece of what somebody wrote. All of them together are the text, letter by letter. */
export type Piece = { is: 'text'; text: string } | { is: 'issue'; text: string } | { is: 'name'; text: string; name: string }

/** What can't stand right before an @ that begins a name: then it is an address, as in `me@agent-a`. */
const inWord = /[\p{L}\p{N}\p{M}\p{Cf}\p{Pd}_@/.:#&=+]$/u
/** What goes on with a word: `@agent-a` isn't in `@agent-ab`, `@agent-a-2` or `@agent-a.example`,
    and neither in front of a letter that nobody sees. */
const goesOn = /^(?:[\p{L}\p{N}\p{M}\p{Cf}_@/]|[\p{Pd}.:](?=[\p{L}\p{N}_@/]))/u

/** What in a text is a name, what an issue, and what only text. Agents and strangers write these
    texts, so nothing is guessed: a name is one of those that it is handed, with an @ before it,
    and nothing else ever is. Of two that fit the longer one counts, because a name can have
    spaces in it. Big and small letters are the same, as they are for the server. Whether there is
    such an issue only the window knows. */
export function piecesOf(text: string, names: readonly string[]): Piece[] {
  const longest = names.filter((name) => name.trim() !== '').toSorted((a, b) => b.length - a.length)
  const pieces: Piece[] = []
  let from = 0
  const between = (to: number) => {
    if (to > from) pieces.push(...issuesIn(text.slice(from, to)))
  }
  for (let at = text.indexOf('@'); at >= 0 && longest.length > 0; at = text.indexOf('@', at + 1)) {
    // Two letters are enough: one can take two places.
    if (at < from || inWord.test(text.slice(Math.max(0, at - 2), at))) continue
    const name = longest.find((one) => {
      const end = at + 1 + one.length
      return text.slice(at + 1, end).toLowerCase() === one.toLowerCase() && !goesOn.test(text.slice(end, end + 3))
    })
    if (name === undefined) continue
    between(at)
    from = at + 1 + name.length
    pieces.push({ is: 'name', text: text.slice(at, from), name })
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
  return [...new Set(piecesOf(text, names).flatMap((piece) => (piece.is === 'name' ? [piece.name] : [])))]
}

/** No name is longer, see `nameTrouble` in `screens/crew/words.ts`. */
const LONGEST = 100

/** What somebody is writing right before the caret, if it begins with an @ that could begin a
    name: where the @ stands, and what is behind it so far. */
export function asksFor(text: string, caret: number): { at: number; typed: string } | null {
  const before = text.slice(0, caret)
  const at = before.lastIndexOf('@')
  const typed = before.slice(at + 1)
  if (at < 0 || typed.length > LONGEST || /[\r\n]/.test(typed) || inWord.test(before.slice(Math.max(0, at - 2), at))) return null
  // In the middle of a word nobody asks for another one.
  return goesOn.test(text.slice(caret, caret + 3)) ? null : { at, typed }
}

/** Whether a name fits what was typed so far: it begins with that, or one of its words does. */
export function fits(name: string, typed: string): boolean {
  const [all, some] = [plain(name), plain(typed)]
  return some === '' || all.startsWith(some) || all.split(/[\s_.-]+/).some((word) => word.startsWith(some))
}
