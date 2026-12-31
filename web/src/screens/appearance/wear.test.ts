import { expect, test } from 'vitest'
import type { SavedLook, WholeLook } from '../yours/made-of.ts'
import { chooseSaved, colorsOf, lostBy, nameOfLook, noteOfLook, saidLost, takeBack, themeAlone, usualWhole, wearing, withBothSides } from './wear.ts'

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
  expect(nameOfLook(look(), saved, null)).toEqual({ name: 'Fleece', id: null, isAsSaved: false })
  expect(nameOfLook(mine, saved, null)).toEqual({ name: 'Rainy Sunday', id: 1, isAsSaved: true })
  expect(nameOfLook({ ...mine, rows: 'compact' }, saved, 1)).toEqual({ name: 'Rainy Sunday, changed', id: 1, isAsSaved: false })
  expect(nameOfLook(look({ fonts: { head: { built: 'inter' } } }), saved, null)).toEqual({ name: 'Fleece, changed', id: null, isAsSaved: false })
  // Light or dark is no part of a look, and neither are the colors of another theme.
  expect(nameOfLook({ ...mine, mode: 'dark', own: { ...mine.own, madder: { light: { acc: violet }, dark: {} } } }, saved, null)).toEqual({ name: 'Rainy Sunday', id: 1, isAsSaved: true })
  // Another theme isn't the saved look with a change.
  expect(nameOfLook(look({ theme: 'madder' }), saved, 1)).toEqual({ name: 'Madder', id: null, isAsSaved: false })
})

test('a saved look says in a few words what is special about it', () => {
  expect(noteOfLook(mine, [])).toBe('Custom colors')
  expect(noteOfLook(look({ fonts: { docs: { built: 'literata' } }, rows: 'compact' }), [])).toBe('Literata for docs, compact rows')
  expect(noteOfLook(look({ theme: 'indigo', icons: 'yarn' }), [])).toBe('Yarn icons')
  expect(noteOfLook(look({ theme: 'indigo' }), [])).toBe('Indigo as it is')
  expect(noteOfLook(look({ fonts: { app: { own: 3 } } }), [{ id: 3, name: 'By hand', files: [] }])).toBe('By hand everywhere')
  // One that is gone is said, and one that only a newer version has, too.
  expect(noteOfLook(look({ fonts: { app: { own: 3 } } }), [])).toBe('A font that is gone')
  expect(noteOfLook(look({ fonts: { app: { own: 3 }, docs: { own: 4 }, list: { built: 'inter' } }, rows: 'compact' }), [])).toBe('Inter for lists, a font that is gone, compact rows')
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

/** Another choice for each thing that a look sets. Whoever adds one to `WholeLook` can't leave it out:
    the types ask for it here, and in the function that decides what is lost. */
const another: Record<Exclude<keyof WholeLook, 'v' | 'theme' | 'mode'>, { [what: string]: (its: WholeLook) => WholeLook }> = {
  rows: { 'row height': (its) => ({ ...its, rows: its.rows === 'compact' ? 'roomy' : 'compact' }) },
  icons: { icons: (its) => ({ ...its, icons: 'stamp' }) },
  fonts: Object.fromEntries((['app', 'head', 'side', 'list', 'docs', 'button', 'code'] as const).map((job) =>
    [`font for ${job}`, (its: WholeLook): WholeLook => ({ ...its, fonts: { ...its.fonts, [job]: { own: 9 } } })])),
  own: Object.fromEntries((['light', 'dark'] as const).map((side) =>
    [`${side} colors`, (its: WholeLook): WholeLook => ({ ...its, own: { ...its.own, [its.theme]: { light: {}, dark: {}, ...its.own[its.theme], [side]: { ...its.own[its.theme]?.[side], ink: '#123456' } } } })])),
}
const looks: readonly SavedLook[] = [
  { id: 1, name: 'Violet', look: mine },
  { id: 2, name: 'Paper', look: look({ theme: 'black-sheep', rows: 'compact', fonts: { docs: { built: 'literata' } } }) },
  { id: 3, name: 'Night', look: look({ theme: 'indigo', icons: 'yarn' }) },
]
const settings = (one: SavedLook, to: WholeLook) => lostBy(one.look, to, looks, one.id).map(({ setting }) => setting)

test('the settings of a look that are gone through here are all that it has', () => {
  // Its number, light or dark, and the theme itself are nothing that somebody made.
  expect(['v', 'theme', 'mode', ...Object.keys(another)].sort()).toEqual(Object.keys(usualWhole).sort())
})

for (const [setting, all] of Object.entries(another)) {
  for (const [what, change] of Object.entries(all)) {
    test(`one’s own is lost with a word, on every look, and whichever goes on: ${what}`, () => {
      for (const { id, look: its } of [...looks, { id: null, look: look() }]) {
        const now = change(its)
        for (const { look: to } of looks) {
          // Colors stay with their theme. And of the row there are only two heights: the other look can have the same one.
          const goes = setting === 'own' ? to.theme === its.theme : setting !== 'rows' || to.rows !== now.rows
          expect(lostBy(now, to, looks, id).map((one) => one.setting), `${its.theme}, then ${to.theme}`).toEqual(goes ? [setting] : [])
        }
      }
    })
  }
}

test('nothing is lost if nothing was changed', () => {
  for (const one of looks) for (const { look: to } of looks) expect(settings(one, to)).toEqual([])
  for (const { look: to } of looks) expect(lostBy(look({ theme: to.theme }), to, looks, null)).toEqual([])
})

test('only what goes counts, and only what is there', () => {
  const [violetLook, paper] = looks.map((one) => one.look) as [WholeLook, WholeLook]
  // It has the same font for docs. The one for headings goes.
  const both = { ...violetLook, fonts: { docs: { built: 'literata' }, head: { own: 9 } } }
  expect(lostBy(both, paper, looks, 1)).toEqual([{ setting: 'fonts', words: 'font', isMany: false }])
  // Somebody took the font for docs away. There is none that could come back.
  expect(lostBy({ ...paper, fonts: {} }, paper, looks, 2)).toEqual([])
  const all = { ...violetLook, rows: 'compact' as const, icons: 'yarn' as const, fonts: { docs: { own: 9 }, head: { own: 9 } }, own: { fleece: { light: { ink: '#123456' }, dark: {} } } }
  expect(saidLost(lostBy(all, violetLook, looks, 1))).toBe('Your colors for Fleece, fonts, icons and row height weren’t saved as a look.')
  expect(saidLost(lostBy({ ...violetLook, rows: 'compact' }, violetLook, looks, 1))).toBe('Your row height wasn’t saved as a look.')
})

test('colors are lost also if they were picked a while ago, before another theme was on, but not if they are saved', () => {
  const its = look({ own: { fleece: { light: { acc: '#0a7a3c' }, dark: {} } } })
  const saved = (one: WholeLook): SavedLook[] => [{ id: 1, name: 'Green', look: one }]
  const isLost = (now: WholeLook, to: WholeLook, all: SavedLook[]) => lostBy(now, to, all, null).some(({ setting }) => setting === 'own')
  expect(isLost(mine, its, [])).toBe(true)
  // The theme that is on doesn't count, but the one that is put on.
  expect(isLost({ ...mine, theme: 'indigo' }, its, [])).toBe(true)
  expect(isLost(mine, look({ theme: 'indigo' }), [])).toBe(false)
  expect(isLost(mine, its, saved(mine))).toBe(false)
  // Saved by a look on another theme, they come back with none.
  expect(isLost(mine, its, saved({ ...mine, theme: 'indigo' }))).toBe(true)
  expect(isLost(look({ own: { fleece: { light: {}, dark: {} } } }), its, [])).toBe(false)
  expect(isLost(mine, mine, [])).toBe(false)
})

test('a theme by itself has nothing of the look that was on it, and leaves the others alone', () => {
  const indigo = { light: { acc: violet }, dark: {} }
  const its = look({ mode: 'dark', rows: 'compact', fonts: { docs: { built: 'literata' } }, own: { ...mine.own, indigo } })
  expect(themeAlone(its)).toEqual(look({ mode: 'dark', own: { indigo } }))
})

const fleece = (light: object, dark: object = {}) => look({ own: { fleece: { light, dark } } })
const step = (before: WholeLook, after: WholeLook, on: [number | null, number | null] = [null, null]) => ({ before: { look: before, on: on[0] }, after: { look: after, on: on[1] } })

test('taking a step back brings back each thing that still stands as the step left it', () => {
  const [before, after] = [look({ ...fleece({ acc: violet, done: '#0a6a3c' }), fonts: { head: { built: 'nunito' }, docs: { own: 3 } }, rows: 'compact' }), look({ icons: 'yarn', fonts: { docs: { built: 'inter' } } })]
  expect(takeBack({ look: after, on: 3 }, step(before, after, [null, 3]))).toEqual({ look: before, on: null })
  // Somebody chose another color, a font, a height and light or dark since.
  const now = look({ ...fleece({ acc: '#123456' }, { ink: '#eeeeee' }), icons: 'yarn', fonts: { docs: { built: 'inter' }, code: { built: 'lexend' } }, mode: 'dark', theme: 'indigo' })
  expect(takeBack({ look: now, on: null }, step(before, after, [null, 3]))).toEqual({
    look: look({ own: { fleece: { light: { acc: '#123456', done: '#0a6a3c' }, dark: { ink: '#eeeeee' } } }, icons: 'pencil', rows: 'compact', fonts: { docs: { own: 3 }, head: { built: 'nunito' }, code: { built: 'lexend' } }, mode: 'dark', theme: 'indigo' }),
    on: null,
  })
})

test('what somebody took off since stays off', () => {
  const [before, after] = [fleece({ acc: violet }), fleece({ acc: '#0a7a3c', done: '#0a6a3c' })]
  expect(takeBack({ look: look(), on: 1 }, step(before, after, [1, 1])).look.own).toEqual({})
  expect(takeBack({ look: fleece({ acc: '#0a7a3c' }), on: 1 }, step(before, after)).look.own).toEqual({ fleece: { light: { acc: violet }, dark: {} } })
})

test('an old card doesn’t come back onto a page that has another color since', () => {
  const [before, after] = [fleece({ panel: '#fffbe6', card: '#fffdf4', acc: violet }), look()]
  expect(takeBack({ look: fleece({ panel: '#eef6ff' }), on: null }, step(before, after)).look.own['fleece']?.light).toEqual({ acc: violet, panel: '#eef6ff' })
})

test('a saved look that was put on since keeps its theme, rows, icons and fonts', () => {
  const before = look({ theme: 'indigo', rows: 'compact', icons: 'stamp', fonts: { head: { built: 'nunito' } }, own: { indigo: { light: { acc: violet }, dark: {} } } })
  const after = fleece({ acc: '#0a7a3c' })
  // Another one on the same theme.
  const now = fleece({ acc: '#123456' })
  expect(takeBack({ look: now, on: 5 }, step(before, after, [null, 1]))).toEqual({ look: look({ own: { ...now.own, indigo: { light: { acc: violet }, dark: {} } } }), on: 5 })
  // Without a saved one, each thing goes back by itself.
  expect(takeBack({ look: now, on: null }, step(before, after, [null, 1])).look).toMatchObject({ theme: 'indigo', rows: 'compact', icons: 'stamp', fonts: { head: { built: 'nunito' } } })
})
