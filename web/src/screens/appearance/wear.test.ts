import { expect, test } from 'vitest'
import type { SavedLook, WholeLook } from '../yours/made-of.ts'
import { chooseSaved, colorsOf, losesColors, nameOfLook, noteOfLook, themeAlone, usualWhole, wearing, withBothSides } from './wear.ts'

const look = (more: Partial<WholeLook> = {}): WholeLook => ({ ...usualWhole, ...more })
const violet = '#744bbb'
const mine = look({ own: { fleece: { light: { acc: violet }, dark: {} } } })

test('a theme without own colors is worn by its name alone', () => {
  const { theme, style } = wearing(look({ theme: 'indigo' }), 'dark')
  expect(theme).toBe('indigo-dark')
  expect(style).toEqual({})
})

test('own colors and all that hangs on them go onto the page, and the other side stays', () => {
  const { style } = wearing(mine, 'light')
  expect(style).toMatchObject({ '--acc': violet, '--ask': violet })
  expect(style).not.toHaveProperty('--panel')
  expect(wearing(mine, 'dark').style).toEqual({})
  expect(colorsOf(mine, 'light').acc).toBe(violet)
})

test('with more contrast the lines are those of the theme’s own rule', () => {
  const paper = look({ own: { fleece: { light: { panel: '#fffbe6' }, dark: {} } } })
  expect(wearing(paper, 'light').style).toHaveProperty('--line')
  expect(wearing(paper, 'light', true).style).not.toHaveProperty('--line')
})

test('a page that is dark by its color says so, whatever its side is called', () => {
  const night = look({ own: { fleece: { light: { panel: '#101010', ink: '#f0f0f0' }, dark: {} } } })
  expect(wearing(night, 'light').style).toMatchObject({ colorScheme: 'dark' })
})

test('each job gets its font, and one that is gone or unknown goes with the app', () => {
  const { font, style } = wearing(look({ fonts: { app: { built: 'inter' }, docs: { built: 'literata' }, head: { own: 12 }, list: { built: 'from-later' } } }), 'light', false, [{ id: 12, name: 'By hand', files: [] }])
  expect(font).toBe('inter')
  expect(style).toMatchObject({ '--font-docs': 'var(--stack-literata)', '--font-head': '"own-12", var(--font-app)' })
  expect(style).not.toHaveProperty('--font-list')
  expect(wearing(look({ fonts: { head: { own: 12 } } }), 'light').style).toEqual({})
  expect(wearing(look({ fonts: { app: { own: 12 } } }), 'light', false, [{ id: 12, name: 'By hand', files: [] }])).toMatchObject({ font: 'atkinson', style: { '--font-app': '"own-12", var(--stack-atkinson)' } })
})

test('a theme and an icon set from a newer version are the usual ones', () => {
  const { theme, icons } = wearing({ ...look({ theme: 'from-later' }), icons: 'clay' as never }, 'light')
  expect([theme, icons]).toEqual(['fleece-light', 'pencil'])
})

const saved: SavedLook[] = [
  { id: 1, name: 'Rainy Sunday', look: mine },
  { id: 2, name: 'Night shift', look: look({ theme: 'indigo', icons: 'yarn' }) },
]

test('the look that is on has the name it was saved under, or that of its theme', () => {
  expect(nameOfLook(look(), saved, null)).toEqual({ name: 'Fleece', id: null })
  expect(nameOfLook(mine, saved, null)).toEqual({ name: 'Rainy Sunday', id: 1 })
  expect(nameOfLook({ ...mine, rows: 'compact' }, saved, 1)).toEqual({ name: 'Rainy Sunday, changed', id: 1 })
  expect(nameOfLook(look({ fonts: { head: { built: 'inter' } } }), saved, null)).toEqual({ name: 'Fleece, changed', id: null })
  // Light or dark is no part of a look, and neither are the colors of another theme.
  expect(nameOfLook({ ...mine, mode: 'dark', own: { ...mine.own, madder: { light: { acc: violet }, dark: {} } } }, saved, null)).toEqual({ name: 'Rainy Sunday', id: 1 })
  // Another theme isn't the saved look with a change.
  expect(nameOfLook(look({ theme: 'madder' }), saved, 1)).toEqual({ name: 'Madder', id: null })
})

test('a saved look says in a few words what is special about it', () => {
  expect(noteOfLook(mine, [])).toBe('Your own colors')
  expect(noteOfLook(look({ fonts: { docs: { built: 'literata' } }, rows: 'compact' }), [])).toBe('Literata for docs, tight rows')
  expect(noteOfLook(look({ theme: 'indigo', icons: 'yarn' }), [])).toBe('Yarn icons')
  expect(noteOfLook(look({ theme: 'indigo' }), [])).toBe('Indigo as it is')
  expect(noteOfLook(look({ fonts: { app: { own: 3 } } }), [{ id: 3, name: 'By hand', files: [] }])).toBe('By hand everywhere')
  // One that is gone is said, and one that only a newer version has, too.
  expect(noteOfLook(look({ fonts: { app: { own: 3 } } }), [])).toBe('A font that is gone')
  expect(noteOfLook(look({ fonts: { app: { own: 3 }, docs: { own: 4 }, list: { built: 'inter' } }, rows: 'compact' }), [])).toBe('Inter for lists, a font that is gone, tight rows')
  expect(noteOfLook(look({ fonts: { head: { built: 'from-later' } } }), [])).toBe('A font that isn’t here')
})

test('choosing a saved look keeps light or dark, and the colors of other themes', () => {
  const now = look({ mode: 'dark', own: { madder: { light: { acc: violet }, dark: {} } } })
  expect(chooseSaved(now, mine)).toEqual({ ...mine, mode: 'dark', own: { madder: now.own['madder'], fleece: mine.own['fleece'] } })
})

test('whoever colors one side and saves it gets the other one, and it can be read', () => {
  const both = withBothSides(mine)
  expect(both.own['fleece']?.light).toEqual({ acc: violet })
  expect(both.own['fleece']?.dark.acc).toMatch(/^#[0-9a-f]{6}$/)
  expect(both.own['fleece']?.dark.acc).not.toBe(violet)
  // Two sides that are both there stay as they are.
  expect(withBothSides(both)).toEqual(both)
  expect(withBothSides(look())).toEqual(look())
})

test('colors are lost only if they are for the same theme, and saved nowhere', () => {
  const its = look({ own: { fleece: { light: { acc: '#0a7a3c' }, dark: {} } } })
  const saved = (one: WholeLook): SavedLook[] => [{ id: 1, name: 'Green', look: one }]
  expect(losesColors(mine, its, [])).toBe(true)
  // The theme that is on doesn't count, but the one that is put on.
  expect(losesColors({ ...mine, theme: 'indigo' }, its, [])).toBe(true)
  expect(losesColors(mine, look({ theme: 'indigo' }), [])).toBe(false)
  expect(losesColors(mine, its, saved(mine))).toBe(false)
  // Saved by a look on another theme, they come back with none.
  expect(losesColors(mine, its, saved({ ...mine, theme: 'indigo' }))).toBe(true)
  expect(losesColors(look({ own: { fleece: { light: {}, dark: {} } } }), its, [])).toBe(false)
  expect(losesColors(mine, mine, [])).toBe(false)
})

test('a theme by itself has nothing of the look that was on it, and leaves the others alone', () => {
  const indigo = { light: { acc: violet }, dark: {} }
  const its = look({ mode: 'dark', rows: 'compact', fonts: { docs: { built: 'literata' } }, own: { ...mine.own, indigo } })
  expect(themeAlone(its)).toEqual(look({ mode: 'dark', own: { indigo } }))
})
