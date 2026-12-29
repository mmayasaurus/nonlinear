/** Letters as they are compared: big and small ones are the same, and accents don't count, as
    the server finds them. An apostrophe is the straight one: the keyboard types that, and a
    text can have the curly one. What comes out can be longer or shorter than the text, so it
    says nothing about places in it: for that there is `pieces` in `found.tsx`. */
export function plain(text: string): string {
  return text.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').replace(/[\u2018\u2019\u02bc]/g, '\'')
}

/** Every word that was typed is in it somewhere, in any order. */
export function hasWords(text: string, typed: string): boolean {
  const all = plain(text)
  return plain(typed).split(/\s+/).every((word) => all.includes(word))
}
