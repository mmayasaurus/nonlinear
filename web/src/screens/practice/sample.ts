// Recent finishes can be in both lists. Pick without replacement from the whole copy.
export function sample(ids: string[], random = Math.random): string[] {
  const left = [...new Set(ids)]
  const picked: string[] = []
  while (left.length && picked.length < 20) {
    const i = Math.floor(random() * left.length)
    picked.push(...left.splice(i, 1))
  }
  return picked
}
