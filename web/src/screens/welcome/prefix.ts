/** As the core has it: 1 to 7 letters or digits, and a letter first. */
export function isPrefix(prefix: string): boolean {
  return /^[A-Z][A-Z0-9]{0,6}$/i.test(prefix)
}

/** What the issues of a team could begin with: "Nonlinear" gives "NON", and "Recipe book"
    gives "REC". Nothing if there is no letter in the name that can be used. */
export function prefixFrom(name: string): string {
  const letters = name
    .normalize('NFD')
    .replace(/[^A-Za-z0-9]/g, '')
    .replace(/^[0-9]+/, '')
  return letters.slice(0, 3).toUpperCase()
}
