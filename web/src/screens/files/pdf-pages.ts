// Reserve the height of the first page for pages we haven't seen. Only their places,
// never their contents, are needed to scroll to the end.
export const GAP = 16

export function pagePlaces(ratios: readonly number[], width: number) {
  let top = GAP
  const pages = ratios.map((ratio, index) => {
    const height = Math.round(width * ratio)
    const page = { number: index + 1, top, height }
    top += height + GAP
    return page
  })
  return { pages, height: top }
}

/** The page under the middle of the window, and one spare page at each end. */
export function pagesNear({ pages }: ReturnType<typeof pagePlaces>, top: number, height: number) {
  const at = (y: number) => Math.max(0, pages.findLastIndex((page) => page.top <= y + GAP / 2))
  const first = at(top)
  return { first, current: at(top + height / 2) + 1, near: pages.slice(Math.max(0, first - 1), at(top + height) + 2) }
}
