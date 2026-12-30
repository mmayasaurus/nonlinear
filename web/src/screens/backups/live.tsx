import { useCallback, useEffect, useEffectEvent, useState } from 'react'
import { useClock, when } from '../../parts/ago.tsx'
import { toast } from '../../parts/toast.tsx'
import { Refused } from '../../store/carrier.ts'
import { useAnswer, useBasics, useNotNow, useStanding, useStore } from '../../store/hooks.tsx'
import type { BackupsView } from '../../wire/BackupsView.ts'
import type { Snapshot } from '../../wire/Snapshot.ts'
import { Problem, useSending } from '../panes/sending.tsx'
import { PreferencesColumn, PreferencesHead } from '../preferences/head.tsx'
import { useIsBuilt } from '../shell/around.ts'
import { useWords } from '../shell/router.tsx'
import { addressOf } from '../shell/screen.ts'
import { Backups } from './backups.tsx'
import { filesFound, secondOf, sinceOf, whyOf } from './from-server.ts'
import { GoBack, type GoBackProps } from './go-back.tsx'
import { useChooseSecond } from './second-folder.ts'

// The page of the backups, with what the server knows.

const wordsOf = (why: unknown) => (why instanceof Error ? why.message : String(why))
const failed = (text: string) => (why: unknown) => {
  toast({ text, note: wordsOf(why), wrong: true })
}

export function LiveBackups() {
  const { copy } = useBasics()
  if (typeof copy === 'object') {
    return (
      <div className="prefs">
        <PreferencesHead on="backups" />
        <PreferencesColumn label="Preferences, Backups" place="preferences-backups">
          <p className="backups-elsewhere">
            This window shows only a copy, and a copy has no backups. Yours are in Nonlinear’s other window, in the same
            place.
          </p>
        </PreferencesColumn>
      </div>
    )
  }
  return <Real />
}

/** What is known about the backups. The server tells when one was made or a folder was chosen. It
    can't tell that somebody has pulled out a disk, so whoever comes back to the window looks again. */
function useBackups() {
  const store = useStore()
  const isHere = useStanding().is === 'here'
  const { answer, problem } = useAnswer({ window: 'backups' }, { parts: ['backups'] })
  const [looked, setLooked] = useState<{ after: BackupsView | undefined; view: BackupsView }>()
  // What came by itself since then is newer.
  const view = looked !== undefined && looked.after === answer ? looked.view : answer
  const look = useCallback(
    () =>
      store.call({ window: 'backups' }).then(
        (now) => {
          setLooked({ after: answer, view: now })
          return now
        },
        // Then the page goes on saying what it said, and the window says who doesn't answer.
        () => undefined,
      ),
    [store, answer],
  )
  const lookNow = useEffectEvent(() => { look().catch(() => undefined) })
  useEffect(() => {
    if (!isHere) return
    const onFocus = () => { lookNow() }
    window.addEventListener('focus', onFocus)
    return () => { window.removeEventListener('focus', onFocus) }
  }, [isHere])
  // One that is under way ends without a word if it changed nothing, as when it failed once more.
  const minute = useClock((now) => Math.floor(now / 60_000))
  const isRunning = view?.is_running === true
  useEffect(() => {
    if (isHere && isRunning) lookNow()
  }, [isHere, isRunning, minute])
  return { view, problem, look }
}

function Real() {
  const store = useStore()
  const off = useNotNow()
  const isBuilt = useIsBuilt()
  const { view, problem, look } = useBackups()
  const { answer: asks } = useAnswer('ask_list', { parts: ['asks'] })
  const { send, stateOf } = useSending()
  const second = useChooseSecond()
  const [opening, setOpening] = useState<Snapshot | null>(null)
  if (view === undefined) {
    return (
      <div className="prefs" aria-busy={problem === undefined || undefined}>
        <PreferencesHead on="backups" />
        <Problem>{problem}</Problem>
      </div>
    )
  }
  const backUp = async () => {
    try {
      // It may go on after this answer. Then the page says so until it is over.
      if ((await store.call({ owner: 'back_up_now' })) === 'still_running') await look()
    } catch (why) {
      // Why it didn't work stands on the page then.
      const now = await look()
      if (now?.failed !== wordsOf(why)) failed('No backup was made.')(why)
    }
  }
  const takeAway = async () => {
    try {
      const stay = await store.call({ window: 'take_away_leftover' })
      if (stay > 0) toast({ text: 'Not all of it is gone.', note: 'Something else is in that folder, so it stays.' })
    } catch (why) {
      failed('It wasn’t taken away.')(why)
    }
  }
  const lookInside = (one: Snapshot) => {
    if (opening !== null) return
    setOpening(one)
    store
      .call({ window: { look_inside: { backup: one.dir } } })
      .catch(failed('The backup wasn’t opened.'))
      .finally(() => {
        setOpening(null)
      })
  }
  return (
    <>
      <Backups
        snapshots={view.snapshots}
        bytes={view.bytes}
        failed={whyOf(view.failed)}
        second={secondOf(view.second)}
        leftover={view.leftover}
        found={filesFound(asks ?? [])}
        foundHref={isBuilt('/waiting') ? (id) => `${addressOf('/waiting')}?open=ask-${String(id)}` : undefined}
        isRunning={view.is_running || stateOf('back up').isSending}
        onBackUp={() => { send('back up', backUp) }}
        onShowInFinder={() => {
          store.call({ window: 'show_backups' }).catch(failed('The Finder didn’t open.'))
        }}
        onChooseSecond={second.choose}
        isChoosing={second.isChoosing}
        onTakeAway={() => { send('leftover', takeAway) }}
        isTakingAway={stateOf('leftover').isSending}
        onLookInside={lookInside}
        opening={opening}
        off={off}
      />
      <Asked snapshots={view.snapshots} />
    </>
  )
}

/** The question about going back to a backup, for as long as the address names one. The window of a
    backup opens this page with the time of that backup, see `GO_BACK_PAGE` in crates/wire. */
function Asked({ snapshots }: { snapshots: readonly Snapshot[] }) {
  const [asked, setAsked] = useWords('go_back')
  const backup = snapshots.find(({ at }) => String(at) === asked)
  const isGone = asked !== '' && backup === undefined
  const close = useEffectEvent(() => { setAsked('') })
  useEffect(() => {
    if (!isGone) return
    toast({ text: 'That backup isn’t there any more.', note: 'Look inside another one.', wrong: true })
    close()
  }, [isGone])
  return backup && <Question key={backup.dir} backup={backup} onClose={() => { setAsked('') }} />
}

/** Everything that can change what the question counts. */
const anything = ['asks', 'brain', 'chats', 'crew', 'labels', 'projects', 'teams', 'trash'] as const

function Question({ backup: { at, dir }, onClose }: { backup: Snapshot; onClose: () => void }) {
  const store = useStore()
  const off = useNotNow()
  const standing = useStanding()
  const { answer, problem } = useAnswer({ window: { before_going_back: { backup: dir } } }, { anyIssue: true, parts: anything })
  const [state, setState] = useState<GoBackProps['state']>('asks')
  const goBack = () => {
    setState('goes')
    store.call({ window: { go_back: { backup: dir } } }).catch((why: unknown) => {
      // The server said no, and then nothing was changed.
      if (why instanceof Refused) {
        setState({ failed: why.message })
        return
      }
      // Without an answer nobody knows. If it goes on, this window goes by itself.
      onClose()
      failed(`Nobody knows yet whether Nonlinear goes back to ${when(at, Date.now(), 'at')}.`)(why)
    })
  }
  return (
    <GoBack
      // Another start has the data by now, and what isn't saved in this window has to be reached.
      isOpen={standing.is !== 'over'}
      to={at}
      since={answer ? sinceOf(answer) : null}
      keptAs={answer?.kept_as ?? null}
      working={answer?.working ?? 0}
      state={state === 'asks' && problem !== undefined && answer === undefined ? { failed: problem } : state}
      onClose={onClose}
      onGoBack={goBack}
      off={off}
    />
  )
}
