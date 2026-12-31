import { insideOf, type Branch } from './tree.ts'
import type { PageLine } from './made-of.ts'

/** Where a page goes: inside another one or beside the first ones, and above one of those there.
    `above: null`: below all of them. */
export interface PlaceOfPage {
  parent: number | null
  above: number | null
}

/** Where a page lands that is let go at a line of the list. `undefined`: nowhere. */
export function landsAt(pages: readonly PageLine[], whole: readonly Branch[], moved: number, target: { key: number; dropPosition: 'before' | 'on' | 'after' }): PlaceOfPage | undefined {
  const [page, at] = [moved, target.key].map((id) => pages.find((one) => one.id === id))
  if (!page || !at || at.id === moved || insideOf(whole, moved).some(({ id }) => id === at.id)) return undefined
  if (target.dropPosition === 'on') return at.id === page.parent ? undefined : { parent: at.id, above: null }
  // The list has a part for what only the owner sees. Beside a page there, one that others see
  // would stand in the other part.
  if (at.parent === null && at.private !== page.private) return undefined
  const beside = pages.filter((one) => one.parent === at.parent && one.id !== moved)
  const above = target.dropPosition === 'before' ? at.id : (beside[beside.findIndex(({ id }) => id === at.id) + 1]?.id ?? null)
  return { parent: at.parent, above }
}

/** One place up or down among those that it stands with in the list, where the owner’s own pages are
    a part of their own. `undefined`: it is the first or the last. */
export function oneStep(pages: readonly PageLine[], moved: number, by: -1 | 1): PlaceOfPage | undefined {
  const page = pages.find(({ id }) => id === moved)
  if (!page) return undefined
  const beside = pages.filter((one) => one.parent === page.parent && one.private === page.private)
  const at = beside.findIndex(({ id }) => id === moved)
  if (beside[at + by] === undefined) return undefined
  return { parent: page.parent, above: beside[by === -1 ? at - 1 : at + 2]?.id ?? null }
}
