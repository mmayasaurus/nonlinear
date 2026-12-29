import type { PageLine } from './made-of.ts'

/** A page and the pages inside it. */
export interface Branch {
  /** That of the page: a list of React Aria finds its line again by it. */
  id: number
  page: PageLine
  inside: readonly Branch[]
}

/** The pages as they lie in each other, in the order in which they came. One whose page isn't
    here stands at the top: nobody may lose a page because another one was put away. That also
    goes for pages that would lie in themselves. */
export function inTree(pages: readonly PageLine[]): readonly Branch[] {
  const here = new Set(pages.map(({ id }) => id))
  const within = new Map<number | null, PageLine[]>()
  for (const page of pages) {
    const parent = page.parent !== null && here.has(page.parent) ? page.parent : null
    const its = within.get(parent)
    if (its) its.push(page)
    else within.set(parent, [page])
  }
  const placed = new Set<number>()
  const branch = (page: PageLine): Branch => {
    placed.add(page.id)
    return { id: page.id, page, inside: (within.get(page.id) ?? []).filter(({ id }) => !placed.has(id)).map(branch) }
  }
  const top = (within.get(null) ?? []).map(branch)
  // Whatever nothing at the top leads to lies in a ring.
  for (const page of pages) if (!placed.has(page.id)) top.push(branch(page))
  return top
}

/** The pages of a list: those that others see, too, and below them the owner's own. Each part is
    a tree by itself, so a page never stands under one that somebody else can't see. That is only for
    showing them. What lies in what is asked of `inTree` of them all. */
export function inGroups(pages: readonly PageLine[]): { shared: readonly Branch[]; own: readonly Branch[] } {
  return { shared: inTree(pages.filter((page) => !page.private)), own: inTree(pages.filter((page) => page.private)) }
}

/** The pages from top to bottom, as the tree shows them. */
export function fromTop(tree: readonly Branch[]): PageLine[] {
  return tree.flatMap(({ page, inside }) => [page, ...fromTop(inside)])
}

/** All pages that lie in this one, however deep. */
export function insideOf(tree: readonly Branch[], id: number): PageLine[] {
  for (const { page, inside } of tree) {
    if (page.id === id) return fromTop(inside)
    const found = insideOf(inside, id)
    if (found.length > 0) return found
  }
  return []
}

/** The pages to look at once this one is gone, the best one first: those below in the list, and then
    those above. `inside`: what goes along with it, which can stand in the other group. */
export function nextTo(all: readonly PageLine[], id: number, inside: readonly PageLine[]): PageLine[] {
  const goes = new Set([id, ...inside.map((page) => page.id)])
  const at = all.findIndex((page) => page.id === id)
  return [...all.slice(at + 1), ...all.slice(0, Math.max(at, 0)).reverse()].filter(({ id: one }) => !goes.has(one))
}
