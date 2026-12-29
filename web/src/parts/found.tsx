import { Words } from './long-words.tsx'
import './found.css'

interface FoundProps {
  children: string
  /** What was typed. */
  words: string
}

/** A text in which what was searched for is marked, for a line of a list. */
export function Found({ children, words }: FoundProps) {
  return pieces(children, words).map((piece, i) =>
    i % 2 === 0 ? <Words key={i}>{piece}</Words> : (
      <mark key={i} className="found">
        <Words>{piece}</Words>
      </mark>
    ),
  )
}

/** Small letters without their accents: "É" is "e", as the server finds it. Each sign stays
    as long as it was, so that a place in this is the same place in the text. */
function plain(text: string): string {
  let all = ''
  for (const sign of text) {
    const bare = sign.normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase()
    const small = sign.toLowerCase()
    all += bare.length === sign.length ? bare : small.length === sign.length ? small : sign
  }
  return all
}

/** A text in pieces: each second one is what was searched for. Every word counts by itself,
    and big and small letters are the same, with an accent or without. */
export function pieces(text: string, typed: string): string[] {
  const words = plain(typed).split(/\s+/).filter((word) => word !== '')
  if (words.length === 0) return [text]
  // The longest first, or "claims" would be found as "claim".
  const any = words
    .sort((one, other) => other.length - one.length)
    .map((word) => word.replace(/[\\^$.*+?()[\]{}|/]/g, String.raw`\$&`))
    .join('|')
  const all: string[] = []
  let at = 0
  for (const { 0: found, index } of plain(text).matchAll(new RegExp(any, 'gu'))) {
    all.push(text.slice(at, index), text.slice(index, index + found.length))
    at = index + found.length
  }
  return [...all, text.slice(at)]
}
