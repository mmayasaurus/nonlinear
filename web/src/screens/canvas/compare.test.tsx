import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import type { CanvasRow } from '../../wire/CanvasRow.ts'
import type { CanvasThing } from '../../wire/CanvasThing.ts'
import type { CanvasView } from '../../wire/CanvasView.ts'
import { Compare, notForever, Panel, PATIENCE, type Comparing, type ScreenSide } from './compare.tsx'
import { designSaid, isAsPicked, pictureOfPick, whyNoPick } from './picked.ts'
import { afterRestoring, canRestore, keepName, newestList, pickedSaid, shownChange } from './versions.ts'

const row: CanvasRow = {
  id: 7, of: { issue: 'TST-1' }, title: 'Sign in', change: 4, at: 0, who: [], things: 1, picked_issue: null, project: 1, links: [],
  picked: { thing: 1, name: 'Big', why: 'Hard to get wrong.', kept: { change: 2, version: 1, size: [390, 800], dark: false } },
  picked_now: { changed: true, gone: false, version: 2 },
}
const thing: CanvasThing = { id: 'a', n: 1, name: 'Big', body: { type: 'frame' }, whole: true, by: 'agent-a', change: 4, gone: false, screen: { html: 2, version: 2, by: 'agent-a', waits_for: null } }
const never = () => new Promise<never>(() => undefined)
const nothing = () => undefined
const show = (comparing: Comparing) => renderToStaticMarkup(
  <Compare {...{ comparing, canvas: row, things: [thing] }} parent={undefined} changes={[]} change={4} screens={new Map()} customOf={nothing} look={null}
    drafting={{ drafts: {}, write: nothing, putAway: nothing, throwAway: nothing }} getScreen={never} getCanvas={never} getPicture={never}
    onCompare={nothing} onPick={nothing} onKeep={nothing} acknowledged={false} onRestore={never} onBringBack={never} onMark={never} onClose={nothing} returnTo={() => null} off={undefined} readOnly={undefined} />)

test('a pick never goes along with a newer version, and an old one doesn’t guess its version', () => {
  expect(pickedSaid(true, row)).toBe(', version 1 picked')
  expect(pickedSaid(true, { ...row, picked_now: { changed: false, gone: false, version: 1 } })).toBe(', picked')
  expect(pickedSaid(true, { ...row, picked: { thing: 1, name: 'Big', why: '' } })).toBe(', picked, version unknown')
  expect(pickedSaid(false, row)).toBe('')
  expect(pickedSaid(true, { ...row, picked_now: { changed: true, gone: false, version: 1 } })).toBe(', changed since you picked it')
  // Today’s styles on the picked version are another design, and can be picked as such.
  const as = { version: 1, size: [390, 800] as [number, number], dark: false }
  const look = { colors: [{ name: 'accent', light: '#111111', dark: '#eeeeee' }], fonts: [], sizes: [], corners: [] }
  expect([as, { ...as, version: 2 }, { ...as, size: [400, 800] as [number, number] }, { ...as, dark: true }, { ...as, look }].map((one) => isAsPicked(row.picked, 1, one))).toEqual([true, false, false, false, false])
  const both = show({ what: 'screens', from: { thing: 1, version: 1, asPicked: true }, to: { thing: 1, version: 2 } })
  expect(both).toContain('Changed since you picked it')
  expect(both).toContain('You picked version 1: Hard to get wrong.')
  expect(show({ what: 'canvas', from: 3, to: null, said: { who: 'agent-a', text: 'Both are taller.' } })).toContain('Both are taller.')
})

test('a design can be picked only while the version that is saved is the one in sight', () => {
  expect(whyNoPick(thing, { html: 2 }, false, false)).toBeUndefined()
  expect(whyNoPick(thing, { html: 1 }, false, false)).toBe('This version is still loading.')
  expect(whyNoPick(thing, undefined, false, false)).toBe('This version is still loading.')
  expect(whyNoPick(thing, undefined, true, false)).toBe('This version didn’t load. Try again first.')
  expect(whyNoPick(thing, { html: 2 }, false, true)).toBe('Save or undo your edits to this screen first.')
})

test('a name stays in its draft until it is saved', async () => {
  const putAway = vi.fn()
  await expect(keepName(() => Promise.reject(new Error('It is gone.')), 'Calm ', putAway)).rejects.toThrow('It is gone.')
  expect(putAway).not.toHaveBeenCalled()
  const save = vi.fn(() => Promise.resolve())
  await keepName(save, 'Calm ', putAway)
  expect([save.mock.calls, putAway.mock.calls]).toEqual([[['Calm']], [['Calm ']]])
})

const view = (change: number, words: string, version?: number): CanvasView => ({
  canvas: { ...row, change }, changes: [],
  things: [{ ...thing, change, body: { type: 'rectangle', label: words }, screen: version ? { html: version, version, by: 'agent-a', waits_for: null } : undefined }],
})

test('a change is shown beside what stood there right before, and a restored version by the number it got', () => {
  const change = { n: 4, event: 9, at: 0, by: 'agent-a', say: '', note: null, undoes: null, things: [1], stays: false }
  // Version 2 was undone before version 3 came.
  expect(shownChange(change, view(3, '', 1), view(4, '', 3), undefined)).toMatchObject({ what: 'screens', from: { thing: 1, version: 1 }, to: { thing: 1, version: 3 } })
  // The frame got wider in a later change. That isn't what this one did.
  const sized = (now: CanvasView, width: number): CanvasView => ({ ...now, things: now.things.map((one) => ({ ...one, body: { type: 'frame', width, height: 800, customData: { dark: true } } })) })
  expect(shownChange(change, sized(view(3, '', 1), 390), sized(view(4, '', 3), 400.4), undefined)).toMatchObject({ from: { stood: { size: [390, 800], dark: true } }, to: { stood: { size: [400, 800], dark: true } } })
  // A size that no pick can have is brought into bounds, as the core does.
  expect(shownChange(change, sized(view(3, '', 1), -390), sized(view(4, '', 3), 1e12), undefined)).toMatchObject({ from: { stood: { size: [0, 800] } }, to: { stood: { size: [4294967295, 800] } } })
  expect(shownChange(change, view(3, 'a'), view(4, 'b'), undefined)).toMatchObject({ what: 'canvas', from: 3, to: 4, only: [1] })
  // Another window made version 3 and took it back, so this one is the fourth.
  expect(afterRestoring({ thing: 1, version: 1, asPicked: true }, { version: 4 })).toEqual({ from: { thing: 1, version: 1 }, to: { thing: 1, version: 4 } })
  const list = [1, 2, 3, 4].map((version) => ({ version, by: 'owner', at: 0, change: version }))
  expect(newestList([list.slice(0, 2), undefined, list])).toBe(list)
})

test('a version that came while two others were compared isn’t replaced before somebody has seen it', () => {
  const [one, two, three] = [1, 2, 3].map((version) => ({ thing: 1, version })) as [ScreenSide, ScreenSide, ScreenSide]
  expect(canRestore(one, two, 2)).toEqual({ seen: 2 })
  expect(canRestore(one, two, 3)).toEqual({ show: 3 })
  expect(canRestore(one, three, 3)).toEqual({ seen: 3 })
  expect(canRestore(three, one, 3)).toBeUndefined()
})

test('whoever gets a pick gets that one, or hears that there is no picture of it', async () => {
  const drawn: unknown[] = []
  const draws = {
    getScreen: vi.fn(), getCanvas: (change: number) => Promise.resolve(view(change, change === 2 ? 'as picked' : 'newer')),
    drawScreen: vi.fn(), drawThings: (things: readonly CanvasThing[]) => { drawn.push(things[0]?.body); return Promise.resolve(new Blob()) },
  }
  const pick = { thing: 1, name: 'Plan', why: '', kept: { change: 2, size: [300, 200] as [number, number], dark: false } }
  expect(await pictureOfPick(pick, draws)).toHaveProperty('picture')
  expect(drawn).toEqual([{ type: 'rectangle', label: 'as picked' }])
  expect(await pictureOfPick(pick, { ...draws, getCanvas: () => Promise.reject(new Error()) })).toEqual({ why: 'The design couldn’t be drawn as it was when it was picked.' })
  expect(await pictureOfPick({ ...pick, kept: undefined }, draws)).toHaveProperty('why')
  const look = { colors: [{ name: 'accent', light: '#111111', dark: '#eeeeee' }], fonts: [], sizes: [], corners: [] }
  expect(designSaid({ ...pick, kept: { change: 2, version: 1, size: [390, 800], dark: true, look } }, { id: 7, title: 'Sign in' }))
    .toBe('The design is “Plan”, version 1, 390 × 800 in dark mode, on canvas 7, “Sign in”.\n\nIts styles:\n\n- Colors: accent #eeeeee')
  // Without its screen there is nothing to put beside it, and the canvas of that day could show another version.
  const gone = show({ what: 'screens', from: { thing: 1, version: 1, asPicked: true }, to: { thing: 1, version: 1, asPicked: true }, isAlone: true })
  expect(gone).toContain('You picked version 1')
  expect(gone).not.toContain('Right side')
})

test('a comparison that doesn’t come ends with a reason and a way to try again', () => {
  vi.useFakeTimers()
  try {
    const late = vi.fn()
    notForever(late)
    notForever(late)()
    vi.advanceTimersByTime(PATIENCE)
    expect(late.mock.calls).toEqual([['The screen didn’t load.']])
  } finally {
    vi.useRealTimers()
  }
  const panel = renderToStaticMarkup(<Panel rows={[]} isReady={false} problem="Nonlinear doesn’t answer." onAgain={nothing} chosen={null} onChoose={nothing} nothing="" said={undefined} foot={null} />)
  expect(panel).toContain('Couldn’t load the comparison.')
  expect(panel).toContain('Try again')
  expect(panel).not.toContain('Loading…')
})
