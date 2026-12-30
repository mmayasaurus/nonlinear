import { expect, test } from 'vitest'
import { afterMove, hasEnd, keyOf, linesOf, placeOf } from './favorites.ts'
import type { Favorite, FavoriteFolder } from './made-of.ts'

const folders: FavoriteFolder[] = [{ id: 1, name: 'Every morning', position: 1 }, { id: 2, name: 'Ideas for later', position: 3 }]
const one = (id: number, folder: number | null, position: number): Favorite => ({ id, kind: 'doc', name: `Doc ${String(id)}`, href: '', folder, position })
/** Every morning: 11, 12. Then 20 by itself. Ideas for later: 21. */
const favorites = [one(12, 1, 2), one(11, 1, 1), one(20, null, 2), one(21, 2, 1)]
const lines = (closed: number[] = []) => linesOf(favorites, folders, new Set(closed))
const keys = (closed: number[] = []) => lines(closed).map(({ key }) => key)
const place = (key: string, target: string, at: 'on' | 'before' | 'after', closed: number[] = []) => placeOf(lines(closed), favorites, folders, key, { key: target, dropPosition: at })

test('the folders with what is in them, and what stands by itself, in their order', () => {
  expect(keys()).toEqual(['folder 1', 'favorite 11', 'favorite 12', 'favorite 20', 'folder 2', 'favorite 21'])
  expect(keys([1, 2])).toEqual(['folder 1', 'favorite 20', 'folder 2'])
  expect(lines([1])[0]).toMatchObject({ isOpen: false, holds: 2 })
})

test('one whose folder is gone stands by itself, at the end', () => {
  expect(linesOf([one(5, 9, 1)], folders, new Set()).map(({ key }) => key)).toEqual(['folder 1', 'folder 2', 'favorite 5'])
})

test('on a folder it goes into it, to the end', () => {
  expect(place('favorite 11', 'folder 2', 'on', [2])).toEqual({ what: { favorite: 11 }, into: 2, before: null })
  expect(place('favorite 20', 'folder 1', 'on')).toEqual({ what: { favorite: 20 }, into: 1, before: null })
})

test('between two it goes where those are', () => {
  expect(place('favorite 21', 'favorite 12', 'before')).toEqual({ what: { favorite: 21 }, into: 1, before: { favorite: 12 } })
  expect(place('favorite 21', 'favorite 12', 'after')).toEqual({ what: { favorite: 21 }, into: 1, before: null })
  expect(place('favorite 11', 'favorite 20', 'before')).toEqual({ what: { favorite: 11 }, into: null, before: { favorite: 20 } })
  expect(place('favorite 11', 'folder 2', 'before')).toEqual({ what: { favorite: 11 }, into: null, before: { folder: 2 } })
  // Right behind the line of an open folder is before the first one in it.
  expect(place('favorite 20', 'folder 1', 'after')).toEqual({ what: { favorite: 20 }, into: 1, before: { favorite: 11 } })
  expect(place('favorite 20', 'folder 2', 'after', [2])).toEqual({ what: { favorite: 20 }, into: null, before: null })
})

test('the empty end of the list is out of all folders, behind everything', () => {
  const toEnd = (key: string) => placeOf(lines(), favorites, folders, key, 'end')
  expect(toEnd('favorite 11')).toEqual({ what: { favorite: 11 }, into: null, before: null })
  expect(toEnd('favorite 21')).toEqual({ what: { favorite: 21 }, into: null, before: null })
  expect(toEnd('folder 1')).toEqual({ what: { folder: 1 }, into: null, before: null })
  expect(toEnd('folder 2')).toBeNull()
  expect(toEnd('folder 9')).toBeNull()
  // It is a place of its own only while a favorite in a folder is the last line.
  expect([lines(), lines([2]), linesOf([one(5, null, 9)], folders, new Set()), []].map(hasEnd)).toEqual([true, false, false, false])
})

test('a folder goes before another one, and never into one', () => {
  expect(place('folder 2', 'folder 1', 'before')).toEqual({ what: { folder: 2 }, into: null, before: { folder: 1 } })
  expect(place('folder 2', 'folder 1', 'on')).toBeNull()
  expect(place('folder 2', 'favorite 12', 'before')).toBeNull()
  expect(place('folder 1', 'favorite 20', 'after')).toEqual({ what: { folder: 1 }, into: null, before: { folder: 2 } })
})

test('where it stands already is no move', () => {
  expect(place('favorite 11', 'favorite 11', 'on')).toBeNull()
  expect(place('favorite 11', 'favorite 12', 'before')).toBeNull()
  expect(place('favorite 12', 'favorite 11', 'after')).toBeNull()
  expect(place('favorite 12', 'folder 1', 'on')).toBeNull()
  expect(place('folder 2', 'favorite 20', 'after')).toBeNull()
})

test('nothing goes onto something that is no folder', () => {
  expect(place('favorite 11', 'favorite 20', 'on')).toBeNull()
  expect(keyOf({ folder: 3 })).toBe('folder 3')
})

test('in front of one that has gone meanwhile is at the end, and not in front of the last one', () => {
  const now = afterMove(favorites, folders, { what: { favorite: 21 }, into: 1, before: { favorite: 99 } })
  expect(linesOf(now.favorites, now.folders, new Set()).map(({ key }) => key)).toEqual(['folder 1', 'favorite 11', 'favorite 12', 'favorite 21', 'favorite 20', 'folder 2'])
})
