import { afterMove, inOrder, keyOf } from './favorites.ts'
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

/** Removing Pinned takes only the loose links. A named section returns its
    places to their lists and appends its other links to Pinned in order. */
export function removeSection({ pins, layout }: Sidebar, id: number | null, places: ReadonlySet<string> = new Set()): Sidebar {
  const members = inOrder(pins.filter((one) => one.folder === id && one.href !== null))
  const restored = new Set(members.flatMap(({ href }) => href && (id === null || places.has(href)) ? [href] : []))
  const links = members.filter(({ href }) => href && !restored.has(href))
  const group = id === null ? 'pinned' : keyOf({ folder: id })
  const after = pins.reduce((last, one) => one.folder === null ? Math.max(last, one.position) : last, 0)
  const unfold = new Set([id === null ? 'pinned' : String(id)])
  if (links.length) unfold.add('pinned')
  return {
    pins: [
      ...pins.filter((one) => one.id !== id && (one.folder !== id || one.href === null)),
      ...links.map((one, at) => ({ ...one, folder: null, position: after + at + 1 })),
    ],
    layout: {
      ...layout, folded: layout.folded.filter((key) => !unfold.has(key)),
      hidden: layout.hidden.filter((key) => !restored.has(key)),
      sections: layout.sections.filter((key) => key !== group),
    },
  }
}

export function reset({ pins, layout }: Sidebar, projectsWereClosed = false): Sidebar {
  return { pins, layout: { ...firstLayout, names: layout.names, folded: projectsWereClosed ? ['projects-open'] : [] } }
}

export function addPin({ pins, layout }: Sidebar, href: string | null, folder: number | null, name = '', drafts: Readonly<Record<string, unknown>> = {}): Sidebar {
  let id = pins.reduce((next, one) => Math.max(next, one.id + 1), 1)
  if (href === null) {
    // Rename drafts outlive a removed section. Use the first 48 random bits
    // of a fresh UUID so the section key fits exactly in a JavaScript number.
    do { id = Number.parseInt(crypto.randomUUID().slice(0, 13).replace('-', ''), 16) }
    while (!id || Object.hasOwn(drafts, String(id)) || pins.some((one) => one.id === id))
  }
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
