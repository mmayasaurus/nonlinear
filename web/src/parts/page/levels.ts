/** The name of a page is an `<h2>`. */
export const PAGE_NAME = 2

/** The level that each heading of a page has in the window, from those in its text. The name of the page
    stands above all of them, so the largest one comes right below that, and none leaves a level out. */
export function pageLevels(written: readonly number[]): number[] {
  /** The headings that the next one stands in. */
  const above: number[] = []
  return written.map((level) => {
    while ((above.at(-1) ?? 0) >= level) above.pop()
    above.push(level)
    return Math.min(PAGE_NAME + above.length, 6)
  })
}
