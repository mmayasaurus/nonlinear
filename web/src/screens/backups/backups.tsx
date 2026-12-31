import { useRef, useState, type ReactElement, type ReactNode, type RefObject } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { StatusMark } from '../../icons/marks.tsx'
import { useClock, When, when } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { useGoesAway, type ReturnTo } from '../../parts/hanging.ts'
import { useNextLine } from '../../parts/lines.ts'
import { listed } from '../../parts/listed.ts'
import { Words } from '../../parts/long-words.tsx'
import type { FromBefore } from '../../wire/FromBefore.ts'
import type { Snapshot } from '../../wire/Snapshot.ts'
import { PreferencesColumn, PreferencesHead } from '../preferences/head.tsx'
import { counted, sizeInWords } from '../said/said.ts'
import { inGroups, sharingADay, type BackupGroup, type Often } from './groups.ts'
import './backups.css'

/** The folder that every backup is copied to as well. */
export interface SecondPlace {
  kind: 'cloud' | 'disk' | 'folder'
  /** Such as "iCloud Drive", or the name of the disk or the folder. */
  name: string
  folder?: string
  /** When the newest copy in it was made. */
  lastCopy: number | null
  /** `away`: the disk isn't there. `same_disk`: it works, but it is on the disk where
      Nonlinear's own backups are. */
  state: 'works' | 'same_disk' | 'away' | 'failed'
  /** Why it failed and what to do, in the server's words. */
  why?: string
}

/** What a look at the attached files found, as a notice says it. */
export interface FoundFiles {
  /** The number of the notice. */
  id: number
  /** Its first sentence. */
  what: string
  at: number
  /** They were put back, so all is well again. */
  isRight: boolean
}

export interface BackupsProps {
  /** Every backup on this Mac, in any order. */
  snapshots: readonly Snapshot[]
  /** What all of them take on the disk, with their files. */
  bytes: number
  /** The last one didn't work: why and what to do, in the server's words. */
  failed: string | null
  /** The folder of the backups on this Mac can't be read: why. Then nobody knows which there are. */
  unread?: string | null
  second: SecondPlace | null
  /** What a backup that was being put back left behind when Nonlinear was cut off. */
  leftover: { bytes: number; at: number } | null
  /** The notices about files that were missing or damaged. Which ones, and what to do, stands in
      the notice, where it is closed too. */
  found?: readonly FoundFiles[]
  /** Leads to one of them. */
  foundHref?: ((id: number) => string) | undefined
  /** One is being made now. */
  isRunning: boolean
  onBackUp: () => void
  onShowInFinder: () => void
  before?: readonly FromBefore[]
  onShowBefore?: (name: string) => void
  previewOpen?: boolean
  /** Opens the Mac's window to choose a folder. */
  onChooseSecond: () => void
  /** That window is open. */
  isChoosing?: boolean
  /** Gives up the second backup folder. Existing copies in it stay where they are. */
  onStopSecond?: (() => void) | undefined
  /** Giving up the second backup folder is on its way. */
  isStoppingSecond?: boolean
  /** Where backups were just stopped from copying to, so the page can say its copies stay. */
  stoppedPlace?: string | null | undefined
  onTakeAway: () => void
  /** What is left over is being taken away now. */
  isTakingAway?: boolean
  /** Opens a copy of it in a window of its own. The backup stays as it is. */
  onLookInside: (snapshot: Snapshot) => void
  /** The one that is being opened. It takes a moment. */
  opening?: Snapshot | null
  off?: string | undefined
}

const DAY = 24 * 60 * 60_000

/** Preferences, the page of the backups. */
export function Backups({
  snapshots, bytes, failed, unread = null, second, leftover, found = [], foundHref, isRunning,
  onBackUp, onShowInFinder, before = [], onShowBefore, previewOpen = false, onChooseSecond, isChoosing = false, onStopSecond, isStoppingSecond = false, stoppedPlace = null,
  onTakeAway, isTakingAway = false, onLookInside, opening = null, off,
}: BackupsProps) {
  const times = snapshots.map(({ at }) => at)
  const newest = times.length === 0 ? null : Math.max(...times)
  const oldest = times.length === 0 ? null : Math.min(...times)
  const groups = useGroups(snapshots)
  const places = useRef<HTMLUListElement>(null)
  // An unplugged disk is no trouble until its newest copy is a day old.
  const isOld = useClock((now) => now - (second?.lastCopy ?? 0) > DAY)
  const overdue = second?.state === 'away' && isOld
  const previewOff = previewOpen ? 'A backup preview is open. Close it to preview another backup.' : undefined
  // The backups are made, but something about the second place is wrong.
  const warned = failed === null && unread === null && newest !== null && (second?.state === 'same_disk' || second?.state === 'failed' || overdue)
  const state = failed !== null || unread !== null ? 'trouble' : newest === null ? 'none' : warned ? 'warned' : 'fine'
  return (
    <div className="prefs">
      <PreferencesHead on="backups" />
      <PreferencesColumn label="Preferences, Backups" place="preferences-backups">
        <div className="backups-now" data-state={state}>
          {/* Not the mark of "all is well" beside a "but". */}
          <StatusMark kind={{ trouble: 'stuck', none: 'todo', warned: 'progress', fine: 'done' }[state]} size={22} silent />
          <p role="status">
            <strong>
              {unread !== null
                ? 'Nonlinear can’t read your backups.'
                : failed !== null
                ? 'The last backup failed.'
                : newest === null
                  ? 'No backups yet.'
                  : warned
                    ? 'Backups on this Mac are working.'
                    : 'Backups are working.'}
            </strong>{' '}
            {unread !== null ? (
              'The list of backups is unavailable.'
            ) : failed !== null ? (
              newest === null ? 'No previous backups are available.' : 'Your previous backups are still available.'
            ) : newest === null ? (
              'Nonlinear makes the first backup within an hour.'
            ) : second?.state === 'same_disk' ? (
              'Both folders are on the same disk.'
            ) : second?.state === 'failed' ? (
              'The last copy to the second folder failed.'
            ) : overdue ? (
              second.lastCopy === null ? 'The second folder is unavailable. No copy has been confirmed.' : 'The second folder is unavailable. Its last copy is over a day old.'
            ) : (
              <>
                Latest backup <When at={newest} form="at" />.
              </>
            )}
          </p>
          <Button data-setting="back-up-now" look={failed === null ? 'secondary' : 'primary'} isPending={isRunning} onPress={onBackUp} off={off}>
            {failed === null ? 'Back up now' : 'Try again'}
          </Button>
        </div>

        {/* It can have the focus, for the moment after what is left over went. */}
        <ul className="backups-box" ref={places} tabIndex={-1} aria-label="Backup locations">
          <Place
            mark={<StatusMark kind={failed === null && unread === null ? 'done' : 'stuck'} silent />}
            name="On this Mac"
            says={
              unread !== null ? (
                'The folder can’t be read'
              ) : failed === null ? (
                newest === null || oldest === null ? (
                  'Nothing yet.'
                ) : (
                  <>
                    {counted(snapshots.length, 'backup')}, {sizeInWords(bytes)}. The oldest is from{' '}
                    <When at={oldest} form="on" />.
                  </>
                )
              ) : newest === null ? (
                'No backup yet'
              ) : (
                <>
                  No new backup since <When at={newest} form="near" />
                </>
              )
            }
            tone={failed === null && unread === null ? 'quiet' : 'stuck'}
            because={unread ?? failed ?? undefined}
          >
            <Button look="quiet" onPress={onShowInFinder} off={off}>
              Show in Finder
            </Button>
          </Place>
          <Second
            second={second}
            isOld={isOld}
            onChoose={onChooseSecond}
            isChoosing={isChoosing}
            onStop={onStopSecond}
            isStopping={isStoppingSecond}
            stoppedPlace={stoppedPlace}
            returnTo={() => places.current}
            off={off}
          />
        </ul>

        {onShowBefore && before.length > 0 && (
          <ul className="backups-box backups-left" aria-label="Data folders kept before restoring">
            {before.map(({ name, at, is_there }) => (
              <Place
                key={name}
                mark={<Icon name="folder" size={17} color="mut" />}
                name={name}
                says={<>Data kept before the restore <When at={at} form="at" />.</>}
                tone={is_there ? 'quiet' : 'soon'}
                because={is_there ? undefined : 'This folder may have moved. Search for its name in Finder.'}
              >
                <Button look="quiet" label={`Show in Finder, ${name}`} onPress={() => { onShowBefore(name) }} off={is_there ? off : 'The folder isn’t here.'}>
                  Show in Finder
                </Button>
              </Place>
            ))}
          </ul>
        )}

        {found.length > 0 && (
          <ul className="backups-box backups-left" aria-label="Attached files">
            {found.map(({ id, what, at, isRight }) => (
              <Place
                key={id}
                mark={<StatusMark kind={isRight ? 'done' : 'stuck'} silent />}
                name={what}
                says={<When at={at} form="line" />}
                tone={isRight ? 'quiet' : 'stuck'}
              >
                {foundHref && (
                  <Button look="quiet" href={foundHref(id)} label={`See which files, ${what}`}>
                    See which files
                  </Button>
                )}
              </Place>
            ))}
          </ul>
        )}

        {leftover && (
          <Leftover
            {...leftover}
            onTakeAway={onTakeAway}
            isTakingAway={isTakingAway}
            returnTo={() => places.current}
            off={off}
          />
        )}

        {groups.length > 0 && (
          <section className="backups-times" data-setting="earlier-time" aria-label="Restore from a backup">
            <h2>Restore from a backup</h2>
            <p>{previewOff ?? 'Preview a backup first. Nothing changes until you confirm.'}</p>
            <div className="backups-box">
              {groups.map((group) => (
                <Times key={group.often} {...group} opening={opening} onLookInside={onLookInside} off={off ?? previewOff} />
              ))}
            </div>
          </section>
        )}
      </PreferencesColumn>
    </div>
  )
}

interface LeftoverProps {
  bytes: number
  at: number
  onTakeAway: () => void
  isTakingAway: boolean
  returnTo: ReturnTo
  off: string | undefined
}

/** What a backup that was being put back left behind. When it is taken away, this box goes
    with the focus in it, and the list of the places above has it then. */
function Leftover({ bytes, at, onTakeAway, isTakingAway, returnTo, off }: LeftoverProps) {
  const box = useGoesAway<HTMLUListElement>(returnTo)
  return (
    <ul className="backups-box backups-left" ref={box}>
      <Place
        mark={<Icon name="folder" size={20} color="mut" />}
        name="Incomplete restore"
        says={sizeInWords(bytes)}
        tone="quiet"
        because={
          <>
            Nonlinear stopped on <When at={at} form="plain" /> during a restore. You can safely remove the unfinished copy.
          </>
        }
      >
        <Button onPress={onTakeAway} isPending={isTakingAway} off={off}>
          Remove unfinished copy
        </Button>
      </Place>
    </ul>
  )
}

/** The groups, and anew only when one of the backups goes into another. */
function useGroups(snapshots: readonly Snapshot[]): BackupGroup[] {
  // The clock takes words and numbers only. An hour is fine enough for days and months.
  const hour = useClock((now) => Math.floor(now / 3_600_000))
  return inGroups(snapshots, (hour + 1) * 3_600_000 - 1)
}

interface PlaceProps {
  rowRef?: RefObject<HTMLLIElement | null>
  mark: ReactElement
  name: string
  says: ReactNode
  tone: 'quiet' | 'soon' | 'stuck'
  /** Why, and what to do. */
  because?: ReactNode
  children: ReactNode
}

function Place({ rowRef, mark, name, says, tone, because, children }: PlaceProps) {
  return (
    <li className="backups-place" ref={rowRef}>
      {mark}
      <div>
        <h2>
          <Words>{name}</Words>
        </h2>
        <p className={`backups-says backups-says-${tone}`}>{says}</p>
        {because !== undefined && <p>{typeof because === 'string' ? <Words>{because}</Words> : because}</p>}
      </div>
      {children}
    </li>
  )
}

interface SecondProps {
  isOld: boolean
  second: SecondPlace | null
  onChoose: () => void
  isChoosing: boolean
  onStop: (() => void) | undefined
  isStopping: boolean
  stoppedPlace: string | null
  returnTo: ReturnTo
  off: string | undefined
}

function Second({ second, isOld, onChoose, isChoosing, onStop, isStopping, stoppedPlace, returnTo, off }: SecondProps) {
  const row = useRef<HTMLLIElement>(null)
  const focusAfterStop = () => row.current?.querySelector<HTMLElement>('button') ?? returnTo()
  if (second === null) {
    return (
      <Place
        rowRef={row}
        mark={<StatusMark kind="todo" silent />}
        name="No second folder"
        says="If this Mac is lost, your backups are lost with it."
        tone="soon"
        because={
          stoppedPlace !== null ? (
            <>
              <Words>{`The copies in ${stoppedPlace} stay where they are.`}</Words> Choose a folder on another disk or one that automatically
              syncs over the internet.
            </>
          ) : (
            'Choose a folder on another disk or one that automatically syncs over the internet.'
          )
        }
      >
        <Button onPress={onChoose} isPending={isChoosing} off={off}>
          Choose…
        </Button>
      </Place>
    )
  }
  const { kind, name, lastCopy, state, why } = second
  const location = second.folder && <Words>{second.folder}</Words>
  const where = { cloud: `In ${name}`, disk: `On the disk “${name}”`, folder: `In the folder “${name}”` }[kind]
  const last = lastCopy === null ? (state === 'away' ? 'No copy has been confirmed.' : 'No copies here yet.') : (
    <>
      The last copy is from <When at={lastCopy} form="at" />.
    </>
  )
  const stop = onStop && (
    <GoesAway returnTo={focusAfterStop}>
      <Button look="quiet" onPress={onStop} isPending={isStopping} off={off}>
        Stop copying here
      </Button>
    </GoesAway>
  )
  if (state === 'works' || (state === 'away' && !isOld)) {
    return (
      <Place
        rowRef={row}
        mark={<StatusMark kind="done" silent />}
        name={where}
        says={
          <>
            {state === 'away' && 'The disk is disconnected. '}
            {last}
          </>
        }
        tone="quiet"
        because={location}
      >
        <span className="backups-actions">
          <Button look="quiet" onPress={onChoose} isPending={isChoosing} off={off}>
            Choose another…
          </Button>
          {stop}
        </span>
      </Place>
    )
  }
  const said = {
    same_disk: {
      mark: 'progress',
      says: 'Both folders are on the same disk',
      because: 'If this disk fails, you’ll lose both copies. Choose a folder on another disk or one that automatically syncs over the internet.',
    },
    away: {
      mark: 'todo',
      says: 'Folder unavailable',
      because: <>Connect the disk it’s on, or choose another folder. {last}</>,
    },
    failed: {
      mark: 'stuck',
      says: 'The last copy failed',
      because: (
        <>
          {why !== undefined && <Words>{`${why} `}</Words>}
          {last}
        </>
      ),
    },
  }[state]
  return (
    <Place
      rowRef={row}
      mark={<StatusMark kind={said.mark} silent />}
      name={where}
      says={said.says}
      tone={state === 'failed' ? 'stuck' : 'soon'}
      because={<>{said.because}{location && <><br />{location}</>}</>}
    >
      <span className="backups-actions">
        <Button onPress={onChoose} isPending={isChoosing} off={off}>
          Choose…
        </Button>
        {stop}
      </span>
    </Place>
  )
}

function GoesAway({ returnTo, children }: { returnTo: ReturnTo; children: ReactNode }) {
  return <span ref={useGoesAway<HTMLSpanElement>(returnTo)} className="backups-go">{children}</span>
}

/** How each group is called, and how many of it are shown at first. */
const kinds: Record<Often, { title: string; first: number }> = {
  hour: { title: 'Every hour', first: 3 },
  day: { title: 'Every day', first: 1 },
  month: { title: 'Every month', first: 2 },
}

interface TimesProps extends BackupGroup {
  opening: Snapshot | null
  onLookInside: (snapshot: Snapshot) => void
  off: string | undefined
}

function Times({ often, snapshots, opening, onLookInside, off }: TimesProps) {
  const [isOpen, setIsOpen] = useState(false)
  const { title: name, first } = kinds[often]
  const rest = snapshots.slice(first)
  // How many there are, and not how many days or months: several can be of one day.
  const more = useClock((now) => {
    const count = `${String(rest.length)} more`
    if (often !== 'hour') return count
    const days = [...new Set(rest.map(({ at }) => when(at, now, 'on')))]
    return days.length <= 2 ? `${count} from ${listed(days)}` : `${count}, back to ${days.at(-1) ?? ''}`
  })
  const shared = sharingADay(snapshots)
  // The next backup pushes the last one that shows out of the list.
  const list = useNextLine()
  return (
    <section aria-label={name}>
      <h3 className="backups-often">{name}</h3>
      <ul ref={list}>
        {(isOpen ? snapshots : snapshots.slice(0, first)).map((snapshot) => (
          <Time
            key={snapshot.dir}
            snapshot={snapshot}
            form={often === 'hour' ? 'line' : often === 'day' ? 'date' : 'plain'}
            withTime={shared.has(snapshot.dir)}
            isOpening={opening?.dir === snapshot.dir}
            onLookInside={onLookInside}
            off={off ?? (opening && opening.dir !== snapshot.dir ? 'A backup preview is opening.' : undefined)}
          />
        ))}
      </ul>
      {rest.length > 0 && (
        <div className="backups-more">
          {/* It stays where it is, and keeps the focus. */}
          <Button
            look="quiet"
            size="small"
            icon={isOpen ? 'undo' : 'plus'}
            aria-expanded={isOpen}
            again
            onPress={() => {
              setIsOpen(!isOpen)
            }}
          >
            {isOpen ? 'Show fewer' : more}
          </Button>
        </div>
      )}
    </section>
  )
}

interface TimeProps {
  snapshot: Snapshot
  form: 'line' | 'date' | 'plain'
  /** Another one of the same group is from the same day, so the day alone doesn't say which. */
  withTime: boolean
  isOpening: boolean
  onLookInside: (snapshot: Snapshot) => void
  off: string | undefined
}

function Time({ snapshot, form, withTime, isOpening, onLookInside, off }: TimeProps) {
  const words = useClock((now) => {
    const day = when(snapshot.at, now, form)
    // By the hour the line has its time already.
    return withTime && form !== 'line' ? `${day}, ${when(snapshot.at, now, 'time')}` : day
  })
  return (
    <li className="backups-time" data-key={snapshot.dir}>
      <Icon name="away" size={17} color="mut" />
      <span>{words}</span>
      <Button
        look="text"
        label={`Preview backup, ${words}`}
        isPending={isOpening}
        onPress={() => {
          onLookInside(snapshot)
        }}
        off={off}
      >
        {isOpening ? 'Opening…' : 'Preview backup'}
      </Button>
    </li>
  )
}
