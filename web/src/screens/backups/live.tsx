import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react'
import { useClock, when } from '../../parts/ago.tsx'
import { toast } from '../../parts/toast.tsx'
import { Refused } from '../../store/carrier.ts'
import { useAnswer, useBasics, useNotNow, useStanding, useStore } from '../../store/hooks.tsx'
import type { BackupsView } from '../../wire/BackupsView.ts'
import type { Snapshot } from '../../wire/Snapshot.ts'
import { anything } from '../history/anything.ts'
import { Problem, useSending } from '../panes/sending.tsx'
import { PreferencesColumn, PreferencesHead } from '../preferences/head.tsx'
import { useIsBuilt } from '../shell/around.ts'
import { useWords } from '../shell/router.tsx'
import { addressOf } from '../shell/screen.ts'
import { Backups } from './backups.tsx'
import { filesFound, secondOf, sinceOf, whyOf } from './from-server.ts'
import { GoBack, type GoBackProps } from './go-back.tsx'
import { backupAt } from './groups.ts'
import { failed, wordsOf } from './says.ts'
import { sayStopped, useChooseSecond } from './second-folder.ts'

// The page of the backups, with what the server knows.

export function LiveBackups() {
  const { copy } = useBasics()
  if (typeof copy === 'object') {
    return (
      <div className="prefs">
        <PreferencesHead on="backups" />
        <PreferencesColumn label="Preferences, Backups" place="preferences-backups">
          <p className="backups-elsewhere">
            This is a copy, so it has no backups. You’ll find your backups here in the other Nonlinear window.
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
  const turn = useRef(0)
  const look = useCallback(() => {
    // A slow disk can answer an earlier focus check after the next one.
    const mine = ++turn.current
    return store.call({ window: 'backups' }).then(
      (now) => {
        if (turn.current === mine) setLooked({ after: answer, view: now })
        return now
      },
      // Then the page goes on saying what it said, and the window says who doesn't answer.
      () => undefined,
    )
  }, [store, answer])
  const lookNow = useEffectEvent(() => { look().catch(() => undefined) })
  useEffect(() => {
    if (!isHere) return
    const onFocus = () => { lookNow() }
    window.addEventListener('focus', onFocus)
    return () => { window.removeEventListener('focus', onFocus) }
  }, [isHere])
  // One that is under way ends without a word if it changed nothing, as when it failed once more.
  const minute = useClock((now) => Math.floor(now / 60_000))
  // A preview can also close without a change to the data.
  const watch = view?.is_running === true || view?.is_looked_into === true
  useEffect(() => {
    if (isHere && watch) lookNow()
  }, [isHere, watch, minute])
  return { view, problem, look }
}

function Real() {
  const store = useStore()
  const off = useNotNow()
  const isBuilt = useIsBuilt()
  const { view, problem, look } = useBackups()
  const { answer: asks } = useAnswer('ask_list', { parts: ['asks'] })
  const { send, stateOf } = useSending()
  const second = useChooseSecond(view?.second?.folder ?? null)
  const [opening, setOpening] = useState<Snapshot | null>(null)
  const [stoppedPlace, setStoppedPlace] = useState<string | null>(null)
  const closeUndo = useRef<(() => void) | null>(null)
  if (view === undefined) {
    return (
      <div className="prefs" aria-busy={problem === undefined || undefined}>
        <PreferencesHead on="backups" />
        <Problem>{problem}</Problem>
      </div>
    )
  }
  const stopSecond = async () => {
    const before = view.second
    if (before === null) return
    const place = before.kind === 'cloud' ? before.name : `“${before.name}”`
    try {
      await store.call({ owner: { set_second_backup_folder: { folder: null, from: before.folder } } })
      setStoppedPlace(place)
      closeUndo.current?.()
      closeUndo.current = sayStopped(store, before, place, () => { setStoppedPlace(null) })
    } catch {
      // The window says what is there now, and the store asks for the backups again.
    }
  }
  const backUp = async () => {
    try {
      // It may go on after this answer. Then the page says so until it is over.
      if ((await store.call({ owner: 'back_up_now' })) === 'still_running') await look()
    } catch (why) {
      // Why it didn't work stands on the page then.
      const now = await look()
      if (now?.failed !== wordsOf(why)) failed('No backup was made.', 'Nonlinear hasn’t confirmed whether it made a backup.')(why)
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
      // Keep other previews off until the server says whether one is open.
      .then(() => look())
      .finally(() => {
        setOpening(null)
      })
      .catch(failed('Couldn’t check the backup preview. Reopen Backups.'))
  }
  return (
    <>
      <Backups
        snapshots={view.snapshots}
        before={view.before}
        onShowBefore={(name) => {
          store.call({ window: { show_from_before: { name } } }).catch(failed('The Finder didn’t open.'))
        }}
        previewOpen={view.is_looked_into}
        bytes={view.bytes}
        failed={whyOf(view.failed)}
        unread={view.cant_be_read}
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
        onStopSecond={() => { send('stop second', stopSecond) }}
        isStoppingSecond={stateOf('stop second').isSending}
        stoppedPlace={view.second === null ? stoppedPlace : null}
        onTakeAway={() => { send('leftover', takeAway) }}
        isTakingAway={stateOf('leftover').isSending}
        onLookInside={lookInside}
        opening={opening}
        off={off}
      />
      <Asked view={view} />
    </>
  )
}

/** The question about going back to a backup, for as long as the address names one. The window of a
    backup opens this page with the time of that backup, see `GO_BACK_PAGE` in crates/wire. */
function Asked({ view: { snapshots, cant_be_read } }: { view: BackupsView }) {
  const [asked, setAsked] = useWords('go_back')
  const match = backupAt(snapshots, asked)
  const several = match === 'several'
  const backup = several ? undefined : match
  // While the folder can't be read, nobody knows whether it is there.
  const isGone = asked !== '' && backup === undefined && cant_be_read === null
  const close = useEffectEvent(() => { setAsked('') })
  useEffect(() => {
    if (!isGone) return
    toast(several
      ? { text: 'More than one backup was made at this time.', note: 'Preview a backup from a different time.', wrong: true }
      : { text: 'This backup is no longer available.', note: 'Preview another backup.', wrong: true })
    close()
  }, [isGone, several])
  // A question that is open stays while the folder can't be read for a moment.
  const [open, setOpen] = useState(backup)
  if (backup !== undefined && backup.dir !== open?.dir) setOpen(backup)
  const shown = backup ?? (asked !== '' && String(open?.at) === asked && cant_be_read !== null ? open : undefined)
  return shown && <Question key={shown.dir} backup={shown} onClose={() => { setAsked('') }} />
}

// The count includes draft saves too, even though History leaves them out.
const counted = [...anything, 'drafts'] as const

function Question({ backup: { at, dir }, onClose }: { backup: Snapshot; onClose: () => void }) {
  const store = useStore()
  const off = useNotNow()
  const standing = useStanding()
  const { answer, problem } = useAnswer({ window: { before_going_back: { backup: dir } } }, { anyIssue: true, parts: counted })
  const [state, setState] = useState<GoBackProps['state']>('asks')
  // The server has said yes, and then the app asks every window once more. If one has something that
  // isn't saved, nothing comes of it: the app says so, and tells each window that it stays.
  useEffect(() => {
    const onLeaving = ({ detail }: Event & { detail?: { how?: unknown } }) => {
      if (detail?.how === 'stayed') setState((now) => (now === 'goes' ? 'asks' : now))
    }
    window.addEventListener('nonlinear:leaving', onLeaving)
    return () => { window.removeEventListener('nonlinear:leaving', onLeaving) }
  }, [])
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
      failed(`Nonlinear hasn’t confirmed whether it restored the backup from ${when(at, Date.now(), 'at')}.`)(why)
    })
  }
  return (
    <GoBack
      // Another start has the data by now, and what isn't saved in this window has to be reached.
      isOpen={standing.is !== 'over'}
      to={at}
      since={answer && problem === undefined ? sinceOf(answer) : null}
      keptAs={answer?.kept_as ?? null}
      notCounted={problem}
      working={problem === undefined ? (answer ? answer.working : 0) : null}
      state={state}
      onClose={onClose}
      onGoBack={goBack}
      off={off}
    />
  )
}
