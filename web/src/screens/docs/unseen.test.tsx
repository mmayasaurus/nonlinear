import { afterEach, expect, test, vi } from 'vitest'
import { renderHooks, renderWithHooks, resetHooks, runEffects } from '../../../scripts/hooks.tsx'
import type { Draft } from '../../parts/drafts.ts'
import type { PageSince } from '../../wire/PageSince.ts'
import type { PageView } from '../../wire/PageView.ts'

// Nothing is taken back, marked as read or sent that the owner didn't have in front of them.

const calls: unknown[] = []
const asks: ({ version: number } | null)[] = []
let answer: unknown
let since: PageSince | undefined
let drafts: Record<string, Draft> = {}
const nothing = () => undefined
const store = {
  pageSuggestion: 'suggest-a', whichData: () => 1, write: nothing, askAgain: () => Promise.resolve(),
  call: (op: unknown) => { calls.push(op); return Promise.resolve(answer) },
  // As in the real one: what a no leaves behind can be sent again later, and `then` happens then.
  send: (op: unknown, then?: (said: unknown) => void) => {
    calls.push(op)
    again = () => then?.(answer)
    if (answer instanceof Error) return { answer: Promise.reject(answer) }
    then?.(answer)
    return { answer: Promise.resolve(answer) }
  },
  putAway: (_: string, name: string, sent: string) => {
    if (drafts[name]?.text === sent) drafts = Object.fromEntries(Object.entries(drafts).filter(([one]) => one !== name))
  },
}
let again: (() => void) | undefined
vi.mock('../../store/hooks.tsx', () => ({
  useStore: () => store, useWhichData: () => 1, useNotNow: () => undefined,
  useAnswer: (ask: { window: { page_since: { read: { version: number } | null } } }) => { asks.push(ask.window.page_since.read); return { answer: since } }, useLast: (now: unknown) => now,
  useDrafts: () => ({ drafts, states: {}, write: nothing }),
}))
const said: { text: string; note?: string }[] = []
vi.mock('../../parts/toast.tsx', () => ({ toast: (words: { text: string }) => { said.push(words) }, useBelowToasts: nothing }))
const added: unknown[] = []
let lands: ((file: { id: number; name: string }, key: string) => void) | undefined
vi.mock('../files/live.ts', () => ({ useSending: (goes: { lands: typeof lands }) => { lands = goes.lands; return { going: [] } } }))
vi.mock('../files/on-their-way.ts', () => ({ placeOfPage: nothing, onTheirWay: () => ({ add: (files: unknown) => { added.push(files); return ['key'] } }) }))

const { usePageSince } = await import('./since.ts')
const { usePageSuggesting } = await import('../../store/pages.ts')
const { usePageFiles } = await import('./page-files.tsx')
const { useInFront } = await import('./in-front.ts')
const { Ready } = await import('./suggesting.tsx')

afterEach(() => {
  resetHooks()
  calls.length = asks.length = said.length = added.length = 0
  drafts = {}
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

test('as long as the changes are those of another version than shows, none can be decided', async () => {
  const mark = { line: 0, was: null, now: 'B' }
  since = { version: 3, sha: 'c', read: { version: 1, at: 1, seen: [] }, places: [{ key: 'b', by: ['agent-b'], at: 2, took_out: false, overwritten: false, marks: [mark] }] }
  const useAt = (version: number) => usePageSince(1, { version, text: 'A' } as PageView, (action) => { calls.push(action); return Promise.resolve() }).since
  const old = renderHooks(() => useAt(2))
  for (const act of [old.onTakeBack, old.onPutBack, old.onLeaveOut]) await expect(act()).rejects.toThrow(/still loading/)
  old.onRead()
  old.onSaw(['b'])
  expect(calls).toEqual([])
  await renderHooks(() => useAt(3)).onTakeBack()
  expect(calls).toMatchObject([{ take_back_since: { places: ['b'], from: 'c' } }])
})

test('what the owner writes in a marked place doesn’t take its mark away, and a new change of somebody else does', async () => {
  const place = (key: string, at: number) => ({ key, by: ['agent-b'], at, took_out: false, overwritten: false, marks: [{ line: 0, was: null, now: key }] })
  const draw = (version: number, ...places: ReturnType<typeof place>[]) => {
    since = { version, sha: 'c', read: { version: 1, at: 1, seen: [] }, places }
    return renderHooks(() => usePageSince(1, { version, text: 'A' } as PageView, () => Promise.resolve()))
  }
  const asked = () => asks.at(-1)?.version
  draw(2, place('a', 5)).since.onSaw(['a'])
  await Promise.resolve()
  draw(3, place('a, and mine', 5))
  expect(asked()).toBe(1)
  draw(3, place('a, and mine', 5)).since.onSaw(['a, and mine'])
  draw(4, place('a, and mine', 5), place('b', 9))
  expect(asked()).toBe(3)
})

const draft = (text: string) => ({ from: 'First', text }) as Draft
const suggesting = () => renderHooks(() => usePageSuggesting(1, { text: 'First' } as PageView))

test('both drafts stay until a suggestion was recorded', async () => {
  drafts = { 'suggest-a': draft('Mine'), 'why-suggest-a': draft('Because') }
  answer = { suggested: { ids: [] } }
  expect(await suggesting().onSuggest({ from: 'First', text: 'Mine' })).toBe(0)
  expect(Object.keys(drafts)).toEqual(['suggest-a', 'why-suggest-a'])
  answer = { suggested: { ids: [4] } }
  expect(await suggesting().onSuggest({ from: 'First', text: 'Mine' })).toBe(1)
  expect(drafts).toEqual({})
})

test('a suggestion that went through only with “Save it again” is no draft any more, and a newer reason is kept', async () => {
  drafts = { 'suggest-a': draft('Mine'), 'why-suggest-a': draft('Because') }
  answer = new Error('Not now.')
  await expect(suggesting().onSuggest({ from: 'First', text: 'Mine' })).rejects.toThrow('Not now.')
  expect(Object.keys(drafts)).toHaveLength(2)
  drafts = { ...drafts, 'why-suggest-a': draft('Because of this') }
  answer = { suggested: { ids: [4] } }
  again?.()
  expect(Object.keys(drafts)).toEqual(['why-suggest-a'])
})

test('only the words that were shown are sent, and newer ones of another window are shown first', async () => {
  drafts = { 'suggest-a': draft('Shown') }
  answer = { suggested: { ids: [4] } }
  const before = suggesting()
  resetHooks()
  const box = () => renderWithHooks(<Ready suggesting={before} off={undefined} onClose={nothing} onSent={nothing} />, nothing)
  expect(box()).toContain('>Suggest<')
  before.text = { ...before.text, value: 'Newer' }
  const html = box()
  expect(html).toContain('changed in another window')
  expect(html).not.toContain('>Suggest<')
  drafts = { 'suggest-a': draft('Newer') }
  resetHooks()
  await suggesting().onSuggest({ from: 'First', text: 'Shown' })
  expect(calls).toMatchObject([{ write_page: { text: 'Shown', start: 'First' } }])
  expect(drafts['suggest-a']?.text).toBe('Newer')
})

test('a file never gets into the page from “Suggesting”, and one from before ends as an edit and says so', async () => {
  const files = (isSuggesting: boolean) => renderHooks(() => usePageFiles({ id: 1, project: null }, [], isSuggesting))
  const file = new File(['x'], 'cup.png')
  vi.stubGlobal('DataTransfer', Map)
  expect(files(true).attach?.([file])).toEqual([])
  expect(said).toMatchObject([{ note: 'Files can’t be part of a suggestion yet. Switch to Editing to add one.' }])
  expect(added).toEqual([])
  runEffects()
  answer = { sha: 'a' }
  lands?.({ id: 12, name: 'cup.png' }, 'key')
  await vi.waitFor(() => { expect(said).toHaveLength(2) })
  expect(said[1]?.text).toBe('Added “cup.png” to the page')
  expect(calls.at(-1)).toMatchObject({ write_page: { append: true, text: '![](/file/12)\n' } })
})

test('Undo leaves what the owner wrote over, and says so', async () => {
  const place = (key: string, overwritten: boolean) => ({ key, by: ['agent-b'], at: 2, took_out: false, overwritten, marks: [{ line: 0, was: 'A', now: key }] })
  const useAt = () => usePageSince(1, { version: 3, text: 'A' } as PageView, (action) => { calls.push(action); return Promise.resolve() })
  const draw = (...places: ReturnType<typeof place>[]) => {
    since = { version: 3, sha: 'c', read: { version: 1, at: 1, seen: [] }, places }
    resetHooks()
    return renderHooks(useAt).since
  }
  const both = draw(place('b', false), place('mine', true))
  expect(both.noUndo).toBeUndefined()
  expect(await both.onTakeBack()).toBe(1)
  expect(calls).toMatchObject([{ take_back_since: { places: ['b'] } }])
  expect(draw(place('mine', true)).noUndo).toContain('remove your edits too')
})

test('a place counts as read once all that changed in it was in sight, and never while some of it is cut', () => {
  vi.useFakeTimers()
  let tell: (all: unknown[]) => void = nothing
  let redraw: () => void = nothing
  vi.stubGlobal('IntersectionObserver', class {
    constructor(act: typeof tell) { tell = act }
    observe() { /* The test says what is in sight. */ }
    unobserve() { /* The same. */ }
    disconnect() { /* The same. */ }
  })
  vi.stubGlobal('MutationObserver', class { constructor(act: () => void) { redraw = act } observe() { /* The test says it. */ } disconnect() { /* The same. */ } })
  const events = { addEventListener: nothing, removeEventListener: nothing }
  vi.stubGlobal('window', { ...events, innerHeight: 800 })
  vi.stubGlobal('document', { ...events, visibilityState: 'visible', hasFocus: () => true, querySelector: () => null })
  let isCut = true
  let scrolled = 0
  const place = { dataset: { changed: '1' } }
  const word = (top: number, height: number) => ({
    parentElement: null, closest: (what: string) => (what === '[data-cut]' ? (isCut ? place : null) : place),
    getBoundingClientRect: () => ({ top: top - scrolled, bottom: top - scrolled + height, height }),
  })
  // One is near the top, and the other one is higher than the window and begins below it.
  const [first, long] = [word(100, 20), word(1000, 2000)]
  const box = { querySelectorAll: (what: string) => (what === '[data-changed]' ? [] : [first, long]) } as unknown as HTMLElement
  const seen: unknown[] = []
  renderHooks(() => { useInFront({ current: box }, { isOn: true, marks: true, of: '', onSeen: (places) => seen.push(places) }) })
  runEffects()
  const look = (target: unknown, height: number) => {
    tell([{ target, isIntersecting: true, intersectionRatio: 0.3, intersectionRect: { height }, rootBounds: { height: 20 } }])
    // A second that began before it was there doesn't count.
    vi.advanceTimersByTime(2100)
  }
  look(first, 20)
  for (scrolled of [1000, 1700, 2200]) look(long, 800)
  expect(seen).toEqual([])
  isCut = false
  scrolled = 0
  redraw()
  vi.advanceTimersByTime(1100)
  for (scrolled of [1000, 1700]) look(long, 800)
  expect(seen).toEqual([])
  scrolled = 2200
  look(long, 800)
  expect(seen).toEqual([[1]])
})

test('a page counts as read by its text, and never by what stands around it', () => {
  vi.useFakeTimers()
  const text = {}
  const watched: unknown[] = []
  let tell: (all: unknown[]) => void = nothing
  vi.stubGlobal('IntersectionObserver', class {
    constructor(act: typeof tell) { tell = act }
    observe(one: unknown) { watched.push(one) }
    unobserve() { /* Nothing goes here. */ }
    disconnect() { /* The same. */ }
  })
  vi.stubGlobal('MutationObserver', class { observe() { /* Nothing is drawn later here. */ } disconnect() { /* The same. */ } })
  const events = { addEventListener: nothing, removeEventListener: nothing }
  vi.stubGlobal('window', { ...events, innerHeight: 800 })
  vi.stubGlobal('document', { ...events, visibilityState: 'visible', hasFocus: () => true, querySelector: () => null })
  let its: unknown[] = []
  const around = { querySelectorAll: () => its } as unknown as HTMLElement
  const seen: unknown[] = []
  const look = () => {
    resetHooks()
    renderHooks(() => { useInFront({ current: around }, { isOn: true, marks: false, of: '', onSeen: (places) => seen.push(places) }) })
    runEffects()
    tell(watched.map((target) => ({ target, isIntersecting: true, intersectionRatio: 0.1, intersectionRect: { height: 10 }, rootBounds: { height: 800 } })))
    vi.advanceTimersByTime(1500)
  }
  look()
  expect(seen).toEqual([])
  its = [text]
  look()
  expect(watched).toEqual([text])
  expect(seen).toEqual([[]])
})
