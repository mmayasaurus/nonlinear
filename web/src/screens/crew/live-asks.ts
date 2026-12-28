import { useEffect, useMemo, useRef } from 'react'
import { useClock } from '../../parts/ago.tsx'
import type { Drafting } from '../../parts/drafts.ts'
import { restKeys } from '../../parts/hanging.ts'
import type { Look } from '../../store/calls.ts'
import { useStore } from '../../store/hooks.tsx'
import type { GoesBy, Unsaved } from '../../store/store.ts'
import type { Op } from '../../wire/Op.ts'
import { useIsBuilt } from '../shell/around.ts'
import { addressOf } from '../shell/screen.ts'
import type { CrewLinks } from './types.ts'

// What the three pages of "Crew and accounts" ask the server, and what they share.

export const CREW = { window: 'crew' } as const satisfies Look
export const ACCOUNTS = { window: 'accounts' } as const satisfies Look
export const HOOKS = { window: 'hooks' } as const satisfies Look

/** What somebody of the crew is at changes with any issue, and with what they ask. */
export const byWork: GoesBy = { anyIssue: true, parts: ['crew', 'asks', 'teams'] }
export const byCrew: GoesBy = { parts: ['crew'] }

export function useCrewLinks(): CrewLinks {
  const isBuilt = useIsBuilt()
  return useMemo(() => {
    const page = (name?: string) => addressOf('/crew/:page?', name === undefined ? {} : { page: name })
    return {
      issue: (id) => (isBuilt('/issue/:issue') ? addressOf('/issue/:issue', { issue: id }) : undefined),
      pull: ({ repo, number }) => `https://github.com/${repo}/pull/${String(number)}`,
      agent: (id) => `${page()}?agent=${String(id)}`,
      questions: () => (isBuilt('/waiting') ? addressOf('/waiting') : undefined),
      crew: page(),
      accounts: page('accounts'),
      hooks: page('hooks'),
    }
  }, [isBuilt])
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

/** Whether such a call is on its way, also if another window of this page sent it: whoever
    closed the form meanwhile and opened it again finds it still saving. */
export const isOnItsWay = (unsaved: readonly Unsaved[], isIt: (op: Op) => boolean) => unsaved.some((one) => !one.needsYou && isIt(one.op))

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

/** For a form that is opened again while its call is on its way. The yes goes to the form that
    sent it, and that one is gone. So this one closes when the call leaves the line with a yes.
    `isWriting`: somebody has written on in it since, and it stays open. */
export function useClosesWithYes(calls: readonly Unsaved[], isIt: (op: Op) => boolean, isWriting: boolean, afterYes: () => void) {
  const found = useRef(calls.find(({ op, needsYou }) => !needsYou && isIt(op))?.key)
  useEffect(() => {
    if (found.current === undefined) return
    const it = calls.find(({ key }) => key === found.current)
    if (it && !it.needsYou) return
    found.current = undefined
    if (!it && !isWriting) afterYes()
  })
}

/** The drafts for a form that shows a refusal: that goes with the next letter. */
export function useForgets(writing: Drafting, refused: string | undefined, forget: () => void): Drafting {
  const before = <A extends unknown[]>(does: (...given: A) => void) => (...given: A) => {
    if (refused !== undefined) forget()
    does(...given)
  }
  return { ...writing, write: before(writing.write), throwAway: before(writing.throwAway) }
}
