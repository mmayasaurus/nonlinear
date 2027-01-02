import { SETTINGS, settingsHref } from '../settings/table.ts'
import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef } from 'react'
import { useClock } from '../../parts/ago.tsx'
import { dayAt } from '../../parts/days.ts'
import type { Drafting } from '../../parts/drafts.ts'
import { restKeys } from '../../parts/hanging.ts'
import { whatIsOnItsWay } from '../../parts/on-its-way.ts'
import type { Look } from '../../store/calls.ts'
import { useBasics, useStore, useWhichData } from '../../store/hooks.tsx'
import type { GoesBy, Unsaved } from '../../store/store.ts'
import type { AskView } from '../../wire/AskView.ts'
import type { CrewView } from '../../wire/CrewView.ts'
import type { Op } from '../../wire/Op.ts'
import { rulesPageOf } from '../house-rules/live.tsx'
import { newIssuesOf } from '../new/filing.ts'
import { useGo } from '../shell/router.tsx'
import { useIsBuilt } from '../shell/around.ts'
import { addressOf, agentPage } from '../shell/screen.ts'
import { sortWaiting } from '../waiting/sort.ts'
import type { CrewLinks } from './types.ts'

// What Crew and the pages of Settings about agents ask the server, and what they share.

export const CREW = { window: 'crew' } as const satisfies Look
export const ACCOUNTS = { window: 'accounts' } as const satisfies Look
export const HOOKS = { window: 'hooks' } as const satisfies Look

/** What somebody of the crew is at changes with any issue, and with what they ask. */
export const byWork: GoesBy = { anyIssue: true, parts: ['crew', 'asks', 'teams', 'usage'] }
// Not with every reading of usage: each look at the accounts starts the programs that are on this Mac.
export const byCrew: GoesBy = { parts: ['crew'] }

/** The address stands by itself, so that the list of all addresses can name it. */
export const pullPage: CrewLinks['pull'] = ({ repo, number }) => new URL(`/${repo}/pull/${String(number)}`, 'https://github.com/').href

export function useCrewLinks(asks?: readonly AskView[]) {
  const isBuilt = useIsBuilt()
  const go = useGo()
  const { teams } = useBasics()
  const store = useStore()
  return useMemo(() => {
    // The work count can arrive first. Never open another agent's question in its place.
    const questions = asks && isBuilt('/waiting') ? sortWaiting(asks, []).question : []
    const askedBy = ({ name }: CrewView) => questions.flatMap((one) =>
      one.kind === 'question' && one.ask.crew === name
        ? [{ href: `${addressOf('/waiting')}?open=${one.key}`, question: one.ask.question }]
        : [])
    return {
      issue: (id: string) => (isBuilt('/issue/:issue') ? addressOf('/issue/:issue', { issue: id }) : undefined),
      pull: pullPage,
      agent: agentPage,
      give: (crew: CrewView) => {
        const team = teams.find(({ prefix }) => crew.teams.includes(prefix) || (!crew.teams.length && !crew.teams_in_trash.length))
        if (!isBuilt('/new')) return 'New issues aren’t available here'
        if (!teams.length) return 'Add a team first'
        if (!team) return 'Choose a team for this agent first'
        return () => {
          newIssuesOf(store).beginAt({ team: team.prefix, project: null, owners: [crew.name] })
          go.to('/new')
        }
      },
      askedBy,
      questions: (crew: CrewView) => askedBy(crew)[0]?.href,
      accounts: settingsHref('accounts'),
      rules: (id: number) => isBuilt(SETTINGS, 'rules') ? rulesPageOf('gets', String(id)) : undefined,
    }
  }, [isBuilt, asks, teams, store, go])
}

/** Asks again as time goes by, for what changes without a word: when somebody was last heard
    from, or what stands in the settings of another program. The clock of the page looks every
    ten seconds, so that is the least. */
export function useAskedEvery(op: Look, milliseconds: number) {
  const store = useStore()
  const turn = useClock((now) => Math.floor(now / milliseconds))
  const last = useRef({ turn, milliseconds })
  useEffect(() => {
    const before = last.current
    last.current = { turn, milliseconds }
    if (before.turn === turn || before.milliseconds !== milliseconds) return
    askAgain(store, op)
  }, [store, op, turn, milliseconds])
}

/** Asks again when another day begins, for what counts from midnight on. A Mac that slept over it comes
    to the same: the clock tells of the new day, or the window connects anew and asks for everything. */
export function useAskedEachDay(op: Look) {
  const store = useStore()
  const today = useClock(dayAt)
  const last = useRef(today)
  useEffect(() => {
    if (last.current === today) return
    last.current = today
    askAgain(store, op)
  }, [store, op, today])
}

/** Asks again when somebody comes back to this window: from Terminal, or from an editor. */
export function useAskedOnReturn(op: Look, isWanted: () => boolean = () => true) {
  const store = useStore()
  const wanted = useRef(isWanted)
  useEffect(() => { wanted.current = isWanted })
  useEffect(() => {
    const onReturn = () => {
      if (wanted.current()) askAgain(store, op)
    }
    window.addEventListener('focus', onReturn)
    return () => { window.removeEventListener('focus', onReturn) }
  }, [store, op])
}

export function askAgain(store: ReturnType<typeof useStore>, op: Look) {
  store.askAgain(op).catch(() => {
    // It is asked again with everything else, once Nonlinear answers.
  })
}

/** What to do with a form that has its yes: close it, or what is given. The focus goes back to
    what opened it, and a second Enter that was meant for the form would open it again. So the
    keys rest. A yes that comes when its form is gone does nothing here: somebody may be writing
    in the next one. */
export function useAfterYes(close: () => void): (then?: () => void) => void {
  const isHere = useRef(false)
  useEffect(() => {
    isHere.current = true
    return () => { isHere.current = false }
  }, [])
  return (then = close) => {
    if (!isHere.current) return
    restKeys()
    then()
  }
}

/** A question goes by the data that it was opened on. Once the owner has gone back to a backup, it
    closes. Somebody may be about to answer it, so the keys rest. This belongs to the page and not
    to the question: that one is gone while the page loads the other data, and would begin anew. */
export function useClosesWithItsData(isAsking: boolean, close: () => void) {
  const data = useWhichData()
  const last = useRef(data)
  const onOther = useEffectEvent(() => {
    if (!isAsking) return
    restKeys()
    close()
  })
  useLayoutEffect(() => {
    if (last.current === data) return
    last.current = data
    onOther()
  }, [data])
}

/** For a form that is opened again while its call is on its way. The yes goes to the form that
    sent it, and that one is gone. So this one closes when the call leaves the line with a yes.
    `op`: a call from the same form, as `isOnItsWay` takes it.
    `isWriting`: somebody has written on in it since, and it stays open. */
export function useClosesWithYes(calls: readonly Unsaved[], op: Op, isWriting: (drafts: Drafting['drafts']) => boolean, afterYes: () => void) {
  const store = useStore()
  const found = useRef(whatIsOnItsWay(calls, op)?.key)
  useEffect(() => {
    if (found.current === undefined) return
    const it = calls.find(({ key }) => key === found.current)
    if (it && !it.needsYou) return
    found.current = undefined
    if (it) return
    // The original form puts away what it sent in a microtask. Only newer drafts count.
    queueMicrotask(() => {
      if (!isWriting(store.drafts('crew').drafts)) afterYes()
    })
  })
}

/** A refusal goes with the next letter unless the change may already be saved. */
export function useForgets(writing: Drafting, refused: string | undefined, changed: () => void): Drafting {
  const before = <A extends unknown[]>(does: (...given: A) => void) => (...given: A) => {
    if (refused !== undefined) changed()
    does(...given)
  }
  return { ...writing, write: before(writing.write), throwAway: before(writing.throwAway) }
}
