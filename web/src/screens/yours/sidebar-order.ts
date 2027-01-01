import { afterMove, keyOf } from './favorites.ts'
import type { Favorite, FavoriteFolder, FavoriteMove } from './made-of.ts'
import type { Sidebar } from '../../wire/Sidebar.ts'
import type { SidebarLayout } from '../../wire/SidebarLayout.ts'

export const firstLayout: SidebarLayout = { places: [], sections: [], projects: [], views: [], hidden: [], folded: [], names: {} }
export type Group = 'places' | 'sections' | 'projects' | 'views'

/** Keep the slots of hidden places, including a screen that this team doesn't use. Insert
    unfamiliar addresses at their ordinary index without changing the order of the others. */
export function arrange(usual: readonly string[], kept: readonly string[]): string[] {
  if (!kept.length) return [...usual]
  const order = [...kept]
  const known = new Set(kept)
  const present = new Set(usual)
  let at = 0
  for (const key of usual) {
    // The order may include another team's links. They don't take up a slot here.
    while (at < order.length && !present.has(order[at] ?? '')) at++
    if (!known.has(key)) order.splice(at, 0, key)
    at++
  }
  return order
}

export function moveIn(order: readonly string[], key: string, target: string, side: 'before' | 'after') {
  const rest = order.filter((one) => one !== key)
  const at = rest.indexOf(target)
  if (at < 0) return [...order]
  rest.splice(side === 'before' ? at : at + 1, 0, key)
  return rest
}

export function show({ pins, layout }: Sidebar, order: readonly string[]) {
  const taken = new Set([...layout.hidden.filter((key) => key !== '/waiting'), ...pins.map(({ href }) => href)])
  return order.filter((key) => !taken.has(key))
}

export function hide(sidebar: Sidebar, key: string): Sidebar {
  const { pins, layout } = sidebar
  if (key === '/waiting' || layout.hidden.includes(key)) return sidebar
  return { pins, layout: { ...layout, hidden: [...layout.hidden, key] } }
}

/** Removing Pinned takes only the loose links. Named sections are its peers. */
export function removeSection({ pins, layout }: Sidebar, id: number | null): Sidebar {
  const members = new Set(pins.filter((one) => one.folder === id && one.href !== null).map((one) => one.href))
  const group = id === null ? 'pinned' : keyOf({ folder: id })
  return {
    pins: pins.filter((one) => one.id !== id && !members.has(one.href)),
    layout: {
      ...layout, folded: layout.folded.filter((key) => key !== (id === null ? 'pinned' : String(id))),
      hidden: layout.hidden.filter((key) => !members.has(key)),
      sections: layout.sections.filter((key) => key !== group),
    },
  }
}

export function reset({ pins }: Sidebar, projectsWereClosed = false): Sidebar {
  return { pins, layout: projectsWereClosed ? { ...firstLayout, folded: ['projects-open'] } : firstLayout }
}

export function addPin({ pins, layout }: Sidebar, href: string | null, folder: number | null, name = ''): Sidebar {
  const id = pins.reduce((next, one) => Math.max(next, one.id + 1), 1)
  const position = pins.reduce((next, one) => one.folder === folder ? Math.max(next, one.position + 1) : next, 1)
  return {
    pins: [...pins, { id, name, href, folder, position }],
    layout: href === null ? layout : {
      ...layout, hidden: layout.hidden.filter((key) => key !== href),
      folded: layout.folded.filter((key) => key !== (folder === null ? 'pinned' : String(folder))),
    },
  }
}

/** Only the positions and membership go back, never a resolved title or a temporary address. */
export function movePin({ pins, layout }: Sidebar, favorites: readonly Favorite[], folders: readonly FavoriteFolder[], move: FavoriteMove): Sidebar {
  const after = afterMove(favorites, folders, move)
  const placed = new Map(after.favorites.map((one) => [one.id, { position: one.position, folder: one.folder }]))
  for (const one of after.folders) placed.set(one.id, { position: one.position, folder: null })
  const destination = move.into === null ? 'pinned' : String(move.into)
  return {
    layout: { ...layout, folded: layout.folded.filter((key) => key !== destination) },
    pins: pins.map((one) => {
      const now = placed.get(one.id)
      return now ? { ...one, ...now } : one
    }),
  }
}
