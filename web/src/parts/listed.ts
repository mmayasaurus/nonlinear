/** Words as one writes them in a sentence: "one", "one and two", "one, two and three". */
export function listed(words: readonly string[], and = 'and'): string {
  if (words.length < 2) return words[0] ?? ''
  return `${words.slice(0, -1).join(', ')} ${and} ${words.at(-1) ?? ''}`
}

/** The same, but of many only the first three: "TST-1, TST-2, TST-3 and 77 more". */
export function few(words: readonly string[]): string {
  return words.length > 3 ? `${words.slice(0, 3).join(', ')} and ${String(words.length - 3)} more` : listed(words)
}
