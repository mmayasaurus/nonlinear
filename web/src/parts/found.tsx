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

/** A text in pieces: each second one is what was searched for. Every word counts by itself,
    and big and small letters are the same. */
export function pieces(text: string, typed: string): string[] {
  const words = typed.split(/\s+/).filter((word) => word !== '')
  if (words.length === 0) return [text]
  // The longest first, or "claims" would be found as "claim".
  const any = words
    .sort((one, other) => other.length - one.length)
    .map((word) => word.replace(/[\\^$.*+?()[\]{}|/]/g, String.raw`\$&`))
    .join('|')
  return text.split(new RegExp(`(${any})`, 'giu'))
}
