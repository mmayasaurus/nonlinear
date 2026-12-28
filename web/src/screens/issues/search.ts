import type { IssueRow } from '../../wire/IssueRow.ts'

// Searching inside a view. It only looks at what the rows have: the title and the key. The
// big search, on the server, looks at the texts too.

/** Letters as they are compared: big and small ones are the same, and accents don't count. An
    apostrophe is the straight one: the keyboard types that, and a title can have the curly
    one. */
function plain(text: string): string {
  return text.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').replace(/[\u2018\u2019\u02bc]/g, '\'')
}
function wordsOf(typed: string): string[] {
  return plain(typed).split(/\s+/).filter((word) => word !== '')
}

/** The issues that have all of these words in their title or their key, wherever they stand
    there. Nothing in what is typed has a meaning of its own. */
export function search(rows: readonly IssueRow[], typed: string): readonly IssueRow[] {
  const words = wordsOf(typed)
  if (words.length === 0) return rows
  return rows.filter(({ id, title }) => {
    const text = plain(`${id} ${title}`)
    return words.every((word) => text.includes(word))
  })
}

/** What to mark in a text, for `Found`: what was typed, and how it is written there. "uber"
    also finds "Über", and that has to be marked as it is. */
export function marksIn(text: string, typed: string): string {
  const words = wordsOf(typed)
  // indexOf counts both halves of an emoji. Give each the same place in the original.
  const letters: { from: number; to: number }[] = []
  let all = ''
  let at = 0
  for (const sign of text) {
    const to = at + sign.length
    const last = letters.at(-1)
    const its = plain(sign)
    // An accent that is a sign of its own belongs to the letter before it.
    if (its === '' && last) last.to = to
    all += its
    for (let i = 0; i < its.length; i++) letters.push({ from: at, to })
    at = to
  }
  const written = new Set<string>()
  for (const word of words) {
    for (let i = all.indexOf(word); i >= 0; i = all.indexOf(word, i + word.length)) {
      written.add(text.slice(letters[i]?.from, letters[i + word.length - 1]?.to))
    }
  }
  return [...words, ...[...written].filter((one) => !words.includes(one.toLowerCase()))].join(' ')
}
