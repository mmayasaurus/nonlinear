import { AccountHandoff } from '../crew/live-shift.tsx'
import { useGive } from '../issue/live-give.ts'
import { useEffect, useEffectEvent, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useClock } from '../../parts/ago.tsx'
import { dayAt } from '../../parts/days.ts'
import { useAllDrafts, useAnswer, useBasics, useDrafts, useNotNow, usePref, useSend, useStore, useUnsaved, useWhichData } from '../../store/hooks.tsx'
import { inParts } from '../../store/in-parts.ts'
import type { Answered } from '../../store/store.ts'
import type { InboxLine } from '../../wire/InboxLine.ts'
import type { InboxPage } from '../../wire/InboxPage.ts'
import { STEP } from '../history/reader.ts'
import { useOlderRows } from '../history/titles.ts'
import { byWork, CREW } from '../crew/live-asks.ts'
import { crewNowOf } from '../issue/holder.tsx'
import { Screen } from '../panes/panes.tsx'
import { Problem } from '../panes/sending.tsx'
import { useKept } from '../shell/around.ts'
import { useChoice } from '../shell/router.tsx'
import { addressOf } from '../shell/screen.ts'
import { SuggestedInInbox } from '../docs/suggestions.tsx'
import { roomHref } from '../rooms/live.tsx'
import { useSavedViews } from '../yours/saved-views.tsx'
import { Inbox, SUGGESTED, type InboxPart } from './inbox.tsx'

// "Inbox", with what the store has.

interface Part {
  window: { inbox: { filter: 'happened' | 'suggested'; before: number | null; limit: number } }
}

/** How many lines of the Inbox weren't read. The core counts them, for every place that shows it. */
export function useHowManyUnread(): number | undefined {
  return useAnswer({ window: 'numbers' }, { parts: ['inbox'] }).answer?.unread
}

function useLines(filter: 'happened' | 'suggested', count: number) {
  const store = useStore()
  const data = useWhichData()
  const read = useMemo(
    () => inParts((part: Part) => store.answered(part) as Answered<InboxPage>, ({ lines }) => lines, ({ id }: InboxLine) => id),
    [store],
  )
  const now = useSyncExternalStore(store.subscribe, () =>
    read(filter, data, (before, limit) => ({ window: { inbox: { filter, before, limit } } }), count),
  )
  const asked = JSON.stringify(now.parts)
  useEffect(() => {
    // A line says who did it by the name of today, and on which page.
    const ends = (JSON.parse(asked) as Part[]).map((part) => store.watch(part, { parts: filter === 'suggested' ? ['inbox', 'crew', 'pages'] : ['inbox', 'crew'] }))
    return () => {
      for (const end of ends) end()
    }
  }, [store, asked, filter])
  return now
}

/** When the owner was here before and when this visit began, and notes that they are here now. Both
    stay the same for this visit, also when somebody goes to an issue and comes back. */
function useVisit(newest: number | undefined, isOff: boolean): { since: number | null; began: number } {
  const [last, setLast] = usePref<number>('inbox.visited', 0)
  const [since, setSince] = useKept<number | null | undefined>('since', undefined)
  const [keptBegan, setBegan] = useKept<number | undefined>('began', undefined)
  const [first] = useState(last === 0 ? null : last)
  const [now] = useState(() => Date.now())
  const isHere = useEffectEvent(() => {
    // A window that nobody looks at shows nothing to anybody.
    if (!isOff && document.hasFocus()) setLast(Date.now())
  })
  const isThere = newest !== undefined
  useEffect(() => {
    if (!isThere) return
    if (since === undefined) setSince(first)
    if (keptBegan === undefined) setBegan(now)
  }, [isThere, since, setSince, first, keptBegan, setBegan, now])
  useEffect(() => {
    if (newest === undefined) return
    isHere()
    const again = new AbortController()
    window.addEventListener('focus', () => { isHere() }, again)
    return () => {
      again.abort()
    }
  }, [newest])
  return { since: since === undefined ? first : since, began: keptBegan ?? now }
}

export function WhatHappened() {
  const store = useStore()
  const { crew, teams, projects } = useBasics()
  const give = useGive()
  const { answer: views } = useSavedViews()
  const off = useNotNow()
  const unreadCount = useHowManyUnread()
  const { answer: members } = useAnswer(CREW, byWork)
  const [count, setCount] = useKept('lines', STEP)
  const { parts, answers: happened, lines: what, hasMore, isLoading, problem } = useLines('happened', count)
  // As long as one waits, its line stands first, however old it is.
  const [suggestedCount, setSuggestedCount] = useKept('suggested', SUGGESTED)
  const suggested = useLines('suggested', suggestedCount)
  const answers = [...happened, ...suggested.answers]
  const lines = [...suggested.lines, ...what]
  const isThere = happened.length > 0
  // Either of the two can be there without the other one.
  const isAny = isThere || suggested.answers.length > 0
  // The number of the event that each page is of. What came to a line after that stays new.
  const pageAt = Math.min(...answers.map(({ at }) => at))
  const { since, began } = useVisit(isThere ? Math.max(0, ...lines.map(({ at }) => at)) : undefined, off !== undefined)
  const [open, setOpen] = useChoice('open', '', ['', ...lines.map(({ id }) => String(id))])

  // A link leads to a line, and that says which list it is in. From then on it stays, also once the last
  // suggestion was answered.
  const [chosenPart, setPart] = useKept<InboxPart | null>('part', null)
  const linked = lines.find(({ id }) => String(id) === open)
  const part = chosenPart ?? (linked && (linked.page_suggested ? 'suggested' : 'activity'))
  if (chosenPart === null && part) setPart(part)

  // An issue that was finished more than 14 days ago isn't among those that the window has.
  const older = useOlderRows(lines.flatMap(({ issue }) => (issue === null ? [] : [store.calledNow(issue)])))
  const row = (issue: string) => {
    const now = store.calledNow(issue)
    return store.row(now) ?? older.get(now)
  }

  /** What is being said to be read, as it stands: a press and the choice that comes of it are
      two, and the answer can take a moment. Once that is there, a press counts anew: the core
      leaves a line alone that changed after this page was read. */
  const said = useRef(new Set<string>())
  const read = (ids: readonly number[]) => {
    const name = ({ id, at }: InboxLine) => `${String(id)} ${String(at)}`
    const some = lines.filter((line) => line.read_at === null && ids.includes(line.id) && !said.current.has(name(line)))
    if (some.length === 0) return
    for (const line of some) said.current.add(name(line))
    store.call({ owner: { mark_read: { these: { lines: some.map(({ id }) => id), page_at: pageAt } } } }).catch(() => {
      // The window says what was refused, and why.
    }).finally(() => {
      for (const line of some) said.current.delete(name(line))
    })
  }
  const today = useClock(dayAt)
  if (!isAny) return <Screen title="Inbox"><Problem>{problem ?? suggested.problem}</Problem></Screen>
  return (
    <Inbox
      {...{ lines, since, began, crew, teams, projects, views, row, today, unreadCount, hasMore, off, useSend, useUnsaved, useDrafts, useAllDrafts }}
      crewNow={(team) => crewNowOf(crew, members, team)}
      write={store.write}
      messageHref={roomHref}
      hrefOf={(issue) => addressOf('/issue/:issue', { issue })}
      part={part}
      onPart={(to) => {
        setPart(to)
        setOpen('')
      }}
      open={open === '' ? null : Number(open)}
      onOpen={(line) => {
        setPart(lines.find(({ id }) => id === line)?.page_suggested ? 'suggested' : 'activity')
        setOpen(String(line))
      }}
      onRead={read}
      suggestions={SuggestedInInbox}
      handoff={AccountHandoff}
      onReadAll={() => {
        store.call({ owner: { mark_read: { all: { page_at: pageAt } } } }).catch(() => {
          // The window says what was refused, and why.
        })
      }}
      onGive={give}
      onMore={() => {
        // As in the history: what couldn't be read is asked for once more.
        const failed = [...parts, ...suggested.parts].filter((part) => store.answered(part).problem !== undefined)
        for (const part of failed) store.askAgain(part).catch(() => {
          // The part says itself what went wrong.
        })
        if (failed.length === 0) setCount(count + STEP)
      }}
      onMoreSuggested={() => { setSuggestedCount(suggestedCount + SUGGESTED) }}
      suggestedTotal={suggested.answers[0]?.total ?? undefined}
      problem={problem}
      suggestedState={{ isLoading: suggested.isLoading, problem: suggested.problem }}
      total={happened[0]?.total}
      isLoading={isLoading}
      waitingHref={addressOf('/waiting', {})}
    />
  )
}
