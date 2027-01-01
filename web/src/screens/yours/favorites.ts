import type { Favorite, FavoriteFolder, FavoriteMove } from './made-of.ts'

// The favorites as one flat list, with the folders as lines in it. So one that goes to another
// folder stays the same line, and keeps the focus.

export type FavoriteLine =
  | { key: string; is: 'folder'; folder: FavoriteFolder; isOpen: boolean; /** How many are in it. */ holds: number }
  | { key: string; is: 'favorite'; favorite: Favorite; /** Its folder, if that is there. */ inside: number | null }

type What = FavoriteMove['what']

export const keyOf = (what: What): string => ('folder' in what ? `folder ${String(what.folder)}` : `favorite ${String(what.favorite)}`)
export function whatOf(key: string): What {
  const [kind, id] = key.split(' ')
  return kind === 'folder' ? { folder: Number(id) } : { favorite: Number(id) }
}

export const inOrder = <T extends { position: number; id: number }>(all: readonly T[]) => [...all].sort((a, b) => a.position - b.position || a.id - b.id)

/** What stands by itself, and in which order: folders and favorites together. */
function top(favorites: readonly Favorite[], folders: readonly FavoriteFolder[]) {
  const alone = favorites.filter(({ folder }) => !folders.some(({ id }) => id === folder))
  // One whose folder went away comes last: its place was one among others.
  const at = (one: Favorite) => (one.folder === null ? one.position : Infinity)
  const all: { what: What; position: number }[] = [
    ...folders.map((folder) => ({ what: { folder: folder.id }, position: folder.position })),
    ...inOrder(alone).map((one) => ({ what: { favorite: one.id }, position: at(one) })),
  ]
  return all.sort((a, b) => (a.position === b.position ? 0 : a.position - b.position))
}

export function linesOf(favorites: readonly Favorite[], folders: readonly FavoriteFolder[], closed: ReadonlySet<number>): FavoriteLine[] {
  return top(favorites, folders).flatMap(({ what }): FavoriteLine[] => {
    if ('favorite' in what) {
      const favorite = favorites.find(({ id }) => id === what.favorite)
      return favorite ? [{ key: keyOf(what), is: 'favorite', favorite, inside: null }] : []
    }
    const folder = folders.find(({ id }) => id === what.folder)
    if (!folder) return []
    const its = inOrder(favorites.filter((one) => one.folder === folder.id))
    const isOpen = !closed.has(folder.id)
    return [
      { key: keyOf(what), is: 'folder', folder, isOpen, holds: its.length },
      ...(isOpen ? its.map((favorite): FavoriteLine => ({ key: keyOf({ favorite: favorite.id }), is: 'favorite', favorite, inside: folder.id })) : []),
    ]
  })
}

export interface DropTarget {
  key: string
  dropPosition: 'on' | 'before' | 'after'
}

/** Whether the list has an end of its own below its last line: behind an open folder nothing else
    says "out of it, and behind everything". */
export function hasEnd(lines: readonly FavoriteLine[]): boolean {
  const last = lines.at(-1)
  return last?.is === 'favorite' && last.inside !== null
}

/** A folder’s upper edge is outside it. Its lower edge is inside only
    when it leads straight into the first visible link. */
export function destination(line: FavoriteLine, side: DropTarget['dropPosition']) {
  if (line.is === 'favorite') return line.inside
  return side === 'on' || (side === 'after' && line.isOpen && line.holds > 0) ? line.folder.id : null
}

/** Where something goes that is let go there. `end`: below everything, in no folder. Nothing if it
    can't, or if it stands there already. */
export function placeOf(
  lines: readonly FavoriteLine[],
  favorites: readonly Favorite[],
  folders: readonly FavoriteFolder[],
  key: string,
  to: DropTarget | 'end',
): FavoriteMove | null {
  const it = lines.find((one) => one.key === key)
  if (!it) return null
  const what = whatOf(key)
  if (to === 'end') return unlessThere(favorites, folders, { what, into: null, before: null })
  const { key: target, dropPosition } = to
  const line = lines.find((one) => one.key === target)
  if (!line || key === target) return null
  const isFolder = it.is === 'folder'
  const into = destination(line, dropPosition)
  let before: What | null = null
  if (dropPosition === 'on') {
    if (line.is !== 'folder' || isFolder) return null
  } else {
    // Behind the line of an open folder is before the first one in it.
    const isHead = line.is === 'folder' && into !== null
    if (isFolder && into !== null) return null
    const its = siblings(favorites, folders, into)
    const at = isHead ? -1 : its.indexOf(target)
    before = dropPosition === 'before' ? whatOf(target) : nextOf(its[at + 1])
  }
  const its = siblings(favorites, folders, into)
  // Before itself is before the one that comes next.
  if (before && keyOf(before) === key) before = nextOf(its[its.indexOf(key) + 1])
  return unlessThere(favorites, folders, { what, into, before })
}

/** The move, if it changes anything. */
function unlessThere(favorites: readonly Favorite[], folders: readonly FavoriteFolder[], { what, into, before }: FavoriteMove): FavoriteMove | null {
  const key = keyOf(what)
  const its = siblings(favorites, folders, into)
  const now = inFront(its, key, before)
  return now.length === its.length && now.every((one, i) => one === its[i]) ? null : { what, into, before }
}

/** `key` in front of another one. That one can have gone meanwhile: then it goes to the end, as without one. */
function inFront(all: readonly string[], key: string, before: What | null): string[] {
  const others = all.filter((one) => one !== key)
  const at = before === null ? -1 : others.indexOf(keyOf(before))
  return at < 0 ? [...others, key] : [...others.slice(0, at), key, ...others.slice(at)]
}

const nextOf = (key: string | undefined) => (key === undefined ? null : whatOf(key))

/** The keys of all that stand in one place. */
export function siblings(favorites: readonly Favorite[], folders: readonly FavoriteFolder[], into: number | null): string[] {
  if (into === null) return top(favorites, folders).map(({ what }) => keyOf(what))
  return inOrder(favorites.filter(({ folder }) => folder === into)).map(({ id }) => keyOf({ favorite: id }))
}

/** The favorites and folders as they are after a move: for whoever shows it before the server has
    it. All places are given anew. */
export function afterMove(favorites: readonly Favorite[], folders: readonly FavoriteFolder[], { what, into, before }: FavoriteMove) {
  const key = keyOf(what)
  const now = inFront(siblings(favorites, folders, into), key, before)
  const placed = <T extends { id: number; position: number }>(one: T, its: string): T => (now.includes(its) ? { ...one, position: now.indexOf(its) + 1 } : one)
  return {
    favorites: favorites.map((one) => {
      const its = keyOf({ favorite: one.id })
      return placed(its === key ? { ...one, folder: into } : one, its)
    }),
    folders: folders.map((one) => (into === null ? placed(one, keyOf({ folder: one.id })) : one)),
  }
}
