import { useMemo, useState } from 'react'
import { useClock } from '../../parts/ago.tsx'
import { Empty } from '../../parts/empty.tsx'
import type { Look } from '../../store/calls.ts'
import { useAnswer, useBasics, useNotNow, useSend, useUnsaved } from '../../store/hooks.tsx'
import type { GoesBy } from '../../store/store.ts'
import type { AskView } from '../../wire/AskView.ts'
import type { NameFolder } from '../../wire/NameFolder.ts'
import type { NameFolders } from '../../wire/NameFolders.ts'
import { NO, WAYS, YES } from '../said/folders.ts'
import { addressOf } from '../shell/screen.ts'
import { ASKED, isAboutFolder, type FolderAskView } from '../waiting/folder.tsx'
import { FoldersPage, type FoldersCardProps } from './folders-page.tsx'
import { CrewScreen } from './head.tsx'

// "Names in folders" with what the store has: the page, the card on the page of the crew that
// leads there, and what "Waiting on you" needs of it.

const FOLDERS = { window: 'name_folders' } as const satisfies Look
/** An answer is a change of a question, and the switch one of the settings. The names are those of
    the crew. */
const byFolders: GoesBy = { parts: ['asks', 'prefs', 'crew'] }
export const byAsks: GoesBy = { parts: ['asks', 'crew'] }

const pageOfCrew = (page?: string) => addressOf('/crew/:page?', page === undefined ? {} : { page })

/** Where the page is: the `foldersHref` of "Waiting on you". */
export const foldersHref = pageOfCrew('folders')

/** Every folder that was asked about, and the questions that are open now. */
function useFolders() {
  const folders = useAnswer(FOLDERS, byFolders)
  const asks = useAnswer('ask_list', byAsks)
  return {
    now: folders.answer, problem: folders.problem, open: asks.answer, asksProblem: asks.problem,
    isWaiting: asks.answer === undefined && asks.problem === undefined,
    knows: knowsHowTheyEnded(asks, folders),
  }
}

interface Said { at?: number | undefined }

/** Whether the folders say how each question ended that isn't open any more. They do if they are
    from the same moment, or a later one. */
export const knowsHowTheyEnded = (asks: Said, folders: Said): boolean => asks.at !== undefined && folders.at !== undefined && folders.at >= asks.at

/** Whether the question about a folder is open. As long as nobody knows which are, it is by what
    the folder says itself. */
const isOpenIn = (open: readonly AskView[] | undefined, now: NameFolders) => ({ ask, counts }: NameFolder) =>
  open ? open.some(({ id }) => id === ask) : now.ask && counts === null

/** The page. `waitingHref`: where "Waiting on you" is, if the window has it. */
export function LiveFolders({ waitingHref }: { waitingHref?: string | undefined }) {
  const { crew, retired } = useBasics()
  const off = useNotNow()
  const { now, problem, open, isWaiting } = useFolders()
  if (!now || (isWaiting && problem === undefined)) {
    return (
      <CrewScreen page="folders" behindHref={pageOfCrew()} isLoading={problem === undefined}>
        {problem !== undefined && <div className="crew-empty"><Empty icon="folder" title="The folders can’t be shown now">{problem}</Empty></div>}
      </CrewScreen>
    )
  }
  return (
    <FoldersPage
      now={now}
      crew={[...crew, ...retired]}
      isOpen={isOpenIn(open, now)}
      questionHref={({ ask }) => waitingHref && `${waitingHref}?open=ask-${String(ask)}`}
      crewHref={pageOfCrew()}
      {...{ off, useSend, useUnsaved }}
    />
  )
}

/** The `folders` of the page of the crew. Nothing until the server has answered. */
export function useFoldersCard(): FoldersCardProps | undefined {
  const { now, open } = useFolders()
  return now && { ask: now.ask, folders: now.folders.length, waiting: now.folders.filter(isOpenIn(open, now)).length, href: foldersHref }
}

const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE

/** The questions about folders that were open while the page was there, by their numbers. `closed`:
    when the page saw that one had closed without an answer. The server doesn't say when. */
export type SeenOpen = ReadonlyMap<number, Seen>
interface Seen {
  ask: FolderAskView
  closed?: number
}

/** One more look. The same map as long as nothing is new. `at`: what time it is. `knows`: whether
    `now` says how each question ended that isn't in `open`. */
export function lookAgain(seen: SeenOpen, open: readonly AskView[] | undefined, now: NameFolders | undefined, at: number, knows: boolean): SeenOpen {
  const others: [number, Seen][] = []
  for (const ask of open ?? []) {
    const before = seen.get(ask.id)
    if (isAboutFolder(ask) && (before?.ask !== ask || before.closed !== undefined)) others.push([ask.id, { ask }])
  }
  // Only turning the question off closes one without an answer. It can be on again by now.
  if (open && now && (knows || !now.ask)) {
    for (const [id, { ask, closed }] of seen) {
      const isClosed = !open.some((one) => one.id === id) && now.folders.some((one) => one.ask === id && one.counts === null)
      if (closed === undefined && isClosed) others.push([id, { ask, closed: at }])
    }
  }
  return others.length === 0 ? seen : new Map([...seen, ...others])
}

/** The questions about folders that aren't open: those that were answered within a day, and those
    that were open while the page was there. No issue has them, so only the folders tell how they
    ended. The two answers of the server can be a moment apart. Until both are here, a question
    stands as it did, and doesn't go away under whoever reads it. */
export function foldersOver(seen: SeenOpen, open: readonly AskView[] | undefined, now: NameFolders | undefined, at: number): FolderAskView[] {
  if (!open) return []
  const over: FolderAskView[] = []
  for (const [id, { ask }] of now ? [] : seen) if (!open.some((one) => one.id === id)) over.push(ask)
  for (const folder of now?.folders ?? []) {
    if (open.some(({ id }) => id === folder.ask)) continue
    const here = seen.get(folder.ask)
    if (folder.counts !== null) {
      const answered = folder.answered_at ?? folder.asked_at
      if (here || at - answered < DAY) over.push(asked(folder, folder.counts ? YES : NO, answered))
    } else if (here) over.push(here.closed === undefined ? here.ask : asked(folder, 'This no longer applies.', here.closed))
  }
  return over
}

/** The question about a folder, as the server had it, and how it ended. */
function asked(folder: NameFolder, answer: string, answered_at: number): FolderAskView {
  return {
    id: folder.ask, issue: null, crew: null, question: ASKED, choices: [...WAYS], pick: null, reason: null, meanwhile: null,
    asked_at: folder.asked_at, answer, answered_at, reported_by: null, reopened_at: null, folder,
    // Without an answer of the owner's only turning the question off can have ended it.
    closed_itself: folder.counts === null,
  }
}

/** Those for the `asks` of "Waiting on you", beside the ones that are open. */
export function useFoldersOver() {
  const { now, open, knows, asksProblem } = useFolders()
  const at = useClock((time) => Math.floor(time / MINUTE) * MINUTE)
  const [seen, setSeen] = useState<SeenOpen>(new Map())
  const next = lookAgain(seen, open, now, at, knows)
  if (next !== seen) setSeen(next)
  const folders = useMemo(() => foldersOver(next, open, now, at), [next, open, now, at])
  return { open, problem: asksProblem, folders }
}
