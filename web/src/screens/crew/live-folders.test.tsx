import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, expect, test, vi } from 'vitest'
import type { AskView } from '../../wire/AskView.ts'
import type { NameFolder } from '../../wire/NameFolder.ts'
import type { NameFolders } from '../../wire/NameFolders.ts'
import { NO, YES } from '../said/folders.ts'
import { FolderAsk, type FolderAskView } from '../waiting/folder.tsx'
import { WaitingOnYou } from '../waiting/live.tsx'
import { sortWaiting } from '../waiting/sort.ts'
import type { WaitingProps } from '../waiting/waiting.tsx'
import type { FoldersPageProps } from './folders-page.tsx'
import { useCrewLinks } from './live-asks.ts'
import { foldersHref, foldersOver, knowsHowTheyEnded, LiveFolders, lookAgain, useFoldersCard, useFoldersOver, type SeenOpen } from './live-folders.tsx'

const NOW = Date.UTC(2026, 11, 28, 12)
const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE
vi.mock('react', async (original) => ({
  ...await original<typeof import('react')>(),
  useSyncExternalStore: (_subscribe: unknown, read: () => unknown) => read(),
}))
vi.mock('../../parts/clock.ts', () => ({ clockNow: () => Date.UTC(2026, 11, 28, 12), onClock: () => () => undefined }))

const folder = (id: number, counts: boolean | null = null, more: Partial<NameFolder> = {}): NameFolder => ({
  id, name: 'agent-a', folder: `/Users/somebody/Code/folder-${String(id)}`, repo: null, counts, ask: id + 60,
  asked_at: NOW - 3 * DAY, answered_at: counts === null ? null : NOW - MINUTE, ...more,
})
/** The question about it as the server has it, with its own words. */
const ask = (its: NameFolder): FolderAskView => ({
  id: its.ask, issue: null, crew: null, question: `Is this one of your agents?\n\n> ${its.name}\n> ${its.folder}`, choices: [`${YES}\nIt goes on.`, `${NO}\nNobody does.`],
  pick: null, reason: null, meanwhile: null, asked_at: its.asked_at, answer: null, answered_at: null, reported_by: null, reopened_at: null, closed_itself: false, folder: its,
})
const another: AskView = { ...ask(folder(9)), id: 5, issue: 'TST-5', crew: 'agent-b', question: 'Thin or medium?', folder: null }

/** What the server has said, by the name of what was asked. */
let said: Record<string, { answer?: unknown; at?: number | undefined; problem?: string }>
/** What it says after that, one look after the other: a component that notes something in the
    middle of a draw is drawn once more in the same one. */
let later: (typeof said)[]
const asked: [string, unknown][] = []
const unsaved: [] = []
const send = { send: vi.fn(), isSaving: false, refused: undefined, forget: () => undefined }
vi.mock('../../store/hooks.tsx', () => ({
  useAnswer: (op: string | { window: string }, goesBy: unknown) => {
    const name = typeof op === 'string' ? op : op.window
    asked.push([name, goesBy])
    const now = said[name]
    // The questions are the second of the two that are asked for.
    if (name === 'ask_list') said = later.shift() ?? said
    return { answer: undefined, problem: undefined, isGone: false, ...now }
  },
  useBasics: () => ({ crew: [{ name: 'agent-a', portrait: 'sheep-white' }], retired: [{ name: 'agent-z', portrait: 'skein-red' }] }),
  useNotNow: () => undefined,
  useDrafts: vi.fn(),
  useRows: () => [],
  useAllDrafts: () => [],
  useWhichData: () => 1,
  useStore: () => ({ subscribe: vi.fn() }),
  useSend: () => send,
  useUnsaved: () => unsaved,
}))
const page = vi.fn<(props: FoldersPageProps) => void>()
vi.mock('./folders-page.tsx', () => ({
  FoldersPage: (props: FoldersPageProps) => {
    page(props)
    return <p>all folders</p>
  },
}))

const built = vi.fn<(address: string, page?: string) => boolean>()
vi.mock('../shell/around.ts', async (original) => ({ ...await original<typeof import('../shell/around.ts')>(), useIsBuilt: () => built, useTeamShown: () => undefined }))
vi.mock('../shell/router.tsx', () => ({ useChoice: () => ['', vi.fn()], useGo: () => ({ to: vi.fn() }) }))
const waiting = vi.fn<(props: WaitingProps) => void>()
vi.mock('../waiting/waiting.tsx', () => ({ Waiting: (props: WaitingProps) => { waiting(props); return null } }))

beforeEach(() => {
  said = {}
  later = []
  asked.length = 0
  page.mockClear()
  waiting.mockClear()
})
const given = () => {
  const [props] = page.mock.lastCall ?? []
  if (!props) throw new Error('The page wasn’t drawn.')
  return props
}

test('Answer opens the first question from that agent in Waiting, even with a newer question from somebody else', () => {
  const agent = { id: 2, name: 'agent-b', family: 'one', portrait: null, strengths: '', account: null, teams: [], teams_in_trash: [], on_shift: true }
  const newest = { ...another, id: 6, asked_at: NOW - MINUTE }
  const other = { ...another, id: 7, crew: 'agent-a', asked_at: NOW }
  function Answer({ open }: { open: AskView[] }) {
    return useCrewLinks(open).questions(agent) ?? null
  }
  built.mockReturnValueOnce(true).mockReturnValueOnce(true)
  expect(renderToStaticMarkup(<Answer open={[ask(folder(1)), another, newest, other]} />)).toBe('/waiting?open=ask-6')
  expect(renderToStaticMarkup(<Answer open={[other]} />)).toBe('')
})

test('the page waits until both answers are here, and says so if there are none', () => {
  const empty = renderToStaticMarkup(<LiveFolders />)
  expect(empty).toContain('aria-busy="true"')
  expect(empty).toContain('Agent names in folders')
  // Behind the page of the crew, also while nothing is there.
  expect(empty).toContain('href="/crew"')
  said = { name_folders: { answer: { ask: true, folders: [] } } }
  expect(renderToStaticMarkup(<LiveFolders />)).toContain('aria-busy="true"')
  said = { name_folders: { problem: 'Nonlinear didn’t answer.' } }
  const problem = renderToStaticMarkup(<LiveFolders />)
  expect(problem).toContain('Nonlinear didn’t answer.')
  expect(problem).not.toContain('aria-busy')
  expect(page).not.toHaveBeenCalled()
  // An answer to a question is a change of that question, and the switch is one of the settings.
  expect(new Map(asked).get('name_folders')).toEqual({ parts: ['asks', 'prefs', 'crew'] })
})

test('the page gets the folders, who has which face, and which questions are open', () => {
  const [open, closed] = [folder(1), folder(2)]
  const now: NameFolders = { ask: true, folders: [open, closed, folder(3, true)] }
  said = { name_folders: { answer: now }, ask_list: { answer: [another, ask(open)] } }
  expect(renderToStaticMarkup(<LiveFolders waitingHref="/waiting" />)).toBe('<p>all folders</p>')
  const { now: shown, crew, isOpen, questionHref, crewHref } = given()
  expect(shown).toBe(now)
  expect(crew.map(({ name }) => name)).toEqual(['agent-a', 'agent-z'])
  expect(now.folders.map(isOpen)).toEqual([true, false, false])
  expect(questionHref(open)).toBe('/waiting?open=ask-61')
  expect(crewHref).toBe('/crew')
  // Without "Waiting on you" nothing leads there.
  renderToStaticMarkup(<LiveFolders />)
  expect(given().questionHref(open)).toBeUndefined()
})

test('if nobody knows which questions are open, the folders say it', () => {
  for (const [on, is] of [[true, true], [false, false]] as const) {
    const now: NameFolders = { ask: on, folders: [folder(1), folder(3, false)] }
    said = { name_folders: { answer: now }, ask_list: { problem: 'Not now.' } }
    renderToStaticMarkup(<LiveFolders />)
    expect(now.folders.map(given().isOpen)).toEqual([is, false])
  }
})

test('the card on the page of the crew counts the folders, and those that wait', () => {
  const Card = () => <>{JSON.stringify(useFoldersCard() ?? 'nothing')}</>
  const card = () => JSON.parse(renderToStaticMarkup(<Card />).replaceAll('&quot;', '"')) as unknown
  expect(card()).toBe('nothing')
  const open = folder(1)
  said = { name_folders: { answer: { ask: false, folders: [open, folder(2), folder(3, true)] } }, ask_list: { answer: [another, ask(open)] } }
  expect(card()).toEqual({ ask: false, folders: 3, waiting: 1, href: '/crew/folders' })
  expect(foldersHref).toBe('/crew/folders')
})

/** What the page has seen, one look after the other. */
const looks = (...all: [open: AskView[] | undefined, now: NameFolders | undefined, at?: number][]) =>
  all.reduce<SeenOpen>((seen, [open, now, at = NOW]) => lookAgain(seen, open, now, at, false), new Map())

test('a question that was answered stands under “Closed” for a day, or as long as the page is there', () => {
  const answered = folder(1, true)
  const now: NameFolders = { ask: true, folders: [answered, folder(2, false, { answered_at: NOW - DAY + 1 }), folder(3, false, { answered_at: NOW - DAY })] }
  const over = foldersOver(new Map(), [another], now, NOW)
  expect(over.map(({ id, answer, answered_at }) => [id, answer, answered_at])).toEqual([[61, YES, NOW - MINUTE], [62, NO, NOW - DAY + 1]])
  expect(over[0]?.folder).toBe(answered)
  expect(sortWaiting(over, []).over.map(({ key }) => key)).toEqual(['ask-61', 'ask-62'])
  // It can be answered again, with the same two answers.
  expect(over[0]?.choices.map((choice) => choice.split('\n')[0])).toEqual([YES, NO])
  // The third was open while the page was there.
  const seen = looks([[ask(folder(3))], { ask: true, folders: [folder(3)] }])
  expect(foldersOver(seen, [], now, NOW).map(({ id }) => id)).toEqual([61, 62, 63])
  // What is open isn't over too, and before the open ones are here nobody knows.
  expect(foldersOver(seen, [ask(folder(3))], now, NOW).map(({ id }) => id)).toEqual([61, 62])
  expect(foldersOver(seen, undefined, now, NOW)).toEqual([])
})

test('until the folders say how it ended, a question stands as it did', () => {
  const open = ask(folder(1))
  const before: NameFolders = { ask: true, folders: [folder(1)] }
  const seen = looks([[open], before], [[], before])
  expect(foldersOver(seen, [], before, NOW)).toEqual([open])
  expect(foldersOver(seen, [], undefined, NOW)).toEqual([open])
  expect(foldersOver(seen, [], { ask: true, folders: [folder(1, false)] }, NOW).map(({ answer }) => answer)).toEqual([NO])
  // It is gone with its folder.
  expect(foldersOver(seen, [], { ask: true, folders: [] }, NOW)).toEqual([])
})

test('one that closed because the question was turned off has no answer, and the time when that was seen', () => {
  const open = ask(folder(1))
  const off: NameFolders = { ask: false, folders: [folder(1), folder(2)] }
  const seen = looks([[open], { ask: true, folders: [folder(1)] }], [[], off, NOW + MINUTE], [[], off, NOW + 9 * MINUTE])
  const over = foldersOver(seen, [], off, NOW + 9 * MINUTE)
  // Only the one that was open here: nobody saw the other one close.
  expect(over.map(({ id, answered_at, folder: its }) => [id, answered_at, its.counts])).toEqual([[61, NOW + MINUTE, null]])
  // Turned on again, the same question can come back.
  const back = lookAgain(seen, [open], { ask: true, folders: [folder(1)] }, NOW + 10 * MINUTE, true)
  expect(foldersOver(back, [open], { ask: true, folders: [folder(1)] }, NOW)).toEqual([])
  // Turned off once more, it is the later time.
  const again = lookAgain(back, [], off, NOW + 12 * MINUTE, false)
  expect(foldersOver(again, [], off, NOW + 12 * MINUTE).map(({ answered_at }) => answered_at)).toEqual([NOW + 12 * MINUTE])
  // The same map as long as nothing is new, or the page would draw itself for ever.
  expect(lookAgain(back, [open], { ask: true, folders: [folder(1)] }, NOW + 11 * MINUTE, true)).toBe(back)
})

test('one that closed is over also if nobody saw that asking was off for a moment', () => {
  const [mine, others] = [folder(1), folder(2)]
  const now: NameFolders = { ask: true, folders: [mine, others] }
  const [asksMine, asksOthers] = [ask(mine), ask(others)]
  const before = lookAgain(new Map(), [asksMine, asksOthers], now, NOW, false)
  // Turned off and on again in another window. Answers of two moments don't say yet which it was:
  // the folders can be older than the end of the question, and know nothing of an answer.
  expect(lookAgain(before, [asksOthers], now, NOW + MINUTE, false)).toBe(before)
  expect(foldersOver(before, [asksOthers], now, NOW + MINUTE)).toEqual([asksMine])
  const seen = lookAgain(before, [asksOthers], now, NOW + 2 * MINUTE, true)
  const over = foldersOver(seen, [asksOthers], now, NOW + 2 * MINUTE)
  expect(over.map(({ id, answered_at, folder: its }) => [id, answered_at, its.counts])).toEqual([[61, NOW + 2 * MINUTE, null]])
  expect(sortWaiting([asksOthers, ...over], []).question.map(({ key }) => key)).toEqual(['ask-62'])
})

test('the folders know how a question ended if they are no older than the questions', () => {
  const Over = () => <>{JSON.stringify(useFoldersOver().folders.map(({ id, answer }) => [id, answer]))}</>
  const over = () => JSON.parse(renderToStaticMarkup(<Over />).replaceAll('&quot;', '"')) as unknown
  const [open, closed] = [folder(1), folder(2)]
  const now: NameFolders = { ask: true, folders: [open, closed] }
  // Nobody saw either of them open, so neither is over here, whatever the times are.
  for (const [asks, folders] of [[7, 7], [7, 9], [9, 7], [undefined, 7], [7, undefined]] as const) {
    said = { name_folders: { answer: now, at: folders }, ask_list: { answer: [ask(open)], at: asks } }
    expect(over()).toEqual([])
    expect(knowsHowTheyEnded({ at: asks }, { at: folders }), `${String(asks)} ${String(folders)}`).toBe(asks !== undefined && folders !== undefined && folders >= asks)
  }
})

test('“Waiting on you” sees that a question closed by the times of the two answers', () => {
  const its = folder(1)
  const now: NameFolders = { ask: true, folders: [its] }
  const Over = () => <>{JSON.stringify(useFoldersOver().folders.map(({ answered_at }) => answered_at))}</>
  for (const [folders, closed] of [[9, NOW], [8, null]] as const) {
    said = { name_folders: { answer: now, at: 7 }, ask_list: { answer: [ask(its)], at: 7 } }
    later = [{ name_folders: { answer: now, at: folders }, ask_list: { answer: [], at: 9 } }]
    // `null`: it stands as it did, until the folders are as new as the questions.
    expect(renderToStaticMarkup(<Over />), String(folders)).toBe(JSON.stringify([closed]))
  }
})

test('“Waiting on you” gets them from the store', () => {
  const Over = () => <>{useFoldersOver().folders.map(({ id }) => id).join()}</>
  said = { name_folders: { answer: { ask: true, folders: [folder(1, true), folder(2)] } }, ask_list: { answer: [ask(folder(2)), another] } }
  expect(renderToStaticMarkup(<Over />)).toBe('61')
})

test('an answered folder stays under Over and isn’t an open question', () => {
  const open = folder(2)
  said = { name_folders: { answer: { ask: true, folders: [folder(1, true), open] } }, ask_list: { answer: [ask(open)] } }
  built.mockReturnValue(false)
  renderToStaticMarkup(<WaitingOnYou />)
  const [props] = waiting.mock.lastCall ?? []
  if (!props) throw new Error('The page wasn’t drawn.')
  expect(props.foldersHref).toBeUndefined()
  const { question, over } = sortWaiting(props.asks, [])
  expect(question.map((one) => one.key)).toEqual(['ask-62'])
  expect(over.map((one) => one.key)).toEqual(['ask-61'])
})

test('Waiting on you leads to Agent names in folders once that page is there', () => {
  said = { ask_list: { answer: [] } }
  built.mockImplementation((address, page) => address === '/crew/:page?' && page === 'folders')
  renderToStaticMarkup(<WaitingOnYou />)
  expect(waiting.mock.lastCall?.[0].foldersHref).toBe('/crew/folders')
})

test('without the folders page, another answer is offered while the question is here', () => {
  const open = folder(1)
  const [closed] = foldersOver(new Map(), [], { ask: true, folders: [folder(1, true)] }, NOW)
  if (!closed) throw new Error('The question isn’t there.')
  for (const one of [ask(open), closed]) {
    const html = renderToStaticMarkup(
      <FolderAsk ask={one} face={null} useSend={() => send} useUnsaved={() => []} returnTo={() => null} onTaken={() => undefined} isAgain={false} setAgain={vi.fn()} off={undefined} />,
    )
    expect(html).not.toContain('at any time')
    expect(html).not.toContain('Crew and accounts')
    expect(html).toContain('under “Closed”')
  }
})
