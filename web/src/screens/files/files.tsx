import { LongList } from '../../parts/long-list.tsx'
import { Actions } from '../../parts/actions/actions.tsx'
import { FileLines } from '../../parts/actions/file.tsx'
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { FileTrigger } from 'react-aria-components/FileTrigger'
import { ProgressBar } from 'react-aria-components/ProgressBar'
import { Icon } from '../../icons/icon.tsx'
import { FromOutside, StatusMark } from '../../icons/marks.tsx'
import { Button, IconButton } from '../../parts/button.tsx'
import { restKeys } from '../../parts/hanging.ts'
import { useNextLine } from '../../parts/lines.ts'
import { Leads, TextLink } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import type { FileView } from '../../wire/FileView.ts'
import { Goes } from '../goes.tsx'
import type { Going } from '../usage-and-files.ts'
import { plainName, plainSize, sentOf, tooBig } from './kinds.ts'
import { fileIcon, Since, whoIs } from './said.tsx'
import './files.css'

export interface FilesProps {
  /** The files of the issue, without those in the trash. */
  files: readonly FileView[]
  issue?: string
  /** What is being attached now, was stopped or was refused, in the order in which it came.
      Which lines stay when the next files come, `staysWithNext` says. */
  going: readonly Going[]
  fileHref: (file: FileView) => string
  /** They were chosen. What is too big comes back in `going` and isn't sent. They come after
      the lines of before that stay. */
  onAttach: (files: File[]) => void
  /** Stops one. It becomes `stopped` and keeps its line. */
  onStop: (key: string) => void
  /** Stops all that are on their way. Each becomes `stopped`. */
  onStopAll: () => void
  /** Sends one again that was refused. */
  onAgain: (key: string) => void
  /** Takes away the line of one that wasn't attached. */
  onTakeAway: (key: string) => void
  /** Show large side-by-side preview cards instead of compact chips (used while awaiting check). */
  large?: boolean | undefined
  /** Picture object URL for a preview card. */
  picture?: ((file: FileView) => string | undefined) | undefined
  /** Inline video/audio player for a preview card. */
  player?: ((file: FileView) => ReactNode) | undefined
  off?: string | undefined
}

/** What "Try again" does first if the file whose version it is lies in the trash. */
export const againName = (inTrash: boolean) => (inTrash ? 'Restore and retry' : 'Try again')

const notAttached = new Set<Going['state']>(['too_big', 'refused', 'stopped'])

/** What stays when the next files come: what is on its way, and what was refused. That can be
    tried again, and a pasted picture is nowhere else. The other lines are over, and go. */
export const staysWithNext = ({ state }: Pick<Going, 'state'>) => state === 'going' || state === 'next' || state === 'refused'

/** "3 of 4 attached, 1 wasn’t". Nothing while nothing was sent. */
export function howMany(going: readonly Going[]): string {
  if (going.length === 0) return ''
  const attached = going.filter(({ state }) => state === 'attached').length
  const failed = going.filter(({ state }) => notAttached.has(state)).length
  const all = `${String(attached)} of ${String(going.length)} attached`
  return failed === 0 ? all : `${all}, ${String(failed)} ${failed === 1 ? 'wasn’t' : 'weren’t'}`
}

/** The files of an issue, and those on their way to it. */
export function Files({ files, issue, going, fileHref, onAttach, onStop, onStopAll, onAgain, onTakeAway, large = false, picture, player, off }: FilesProps) {
  const actions = (file: FileView) => issue && file.versions[0] && (
    <Actions name={file.name}><FileLines file={file} shown={file.versions[0]} href={fileHref(file)} changes={[issue]} /></Actions>
  )
  const isGoing = going.some(({ state }) => state === 'going' || state === 'next')
  const chooser = useRef<HTMLInputElement>(null)
  // The button at the top is one button with two meanings. When it gets the other one, a key that
  // was meant for the first is on its way. So the keys rest, and a press that has begun does nothing.
  const top = useRef<HTMLButtonElement>(null)
  const was = useRef(isGoing)
  const begun = useRef(isGoing)
  useLayoutEffect(() => {
    if (was.current === isGoing) return
    was.current = isGoing
    if (top.current === document.activeElement) restKeys()
  }, [isGoing])
  return (
    <section aria-label="Files" className="files">
      <div className="files-head">
        <h2>Files</h2>
        {/* What wasn't attached is in the count, and VoiceOver reads it out when it changes. */}
        <span role="status">{howMany(going)}</span>
        {/* One button that stays, so it keeps the focus when the files are on their way and when
            the last one is there. Stopping needs no server, so it is never off. */}
        <Button
          ref={top}
          compactIcon
          look="quiet"
          size="small"
          icon={isGoing ? 'close' : 'clip'}
          off={isGoing ? undefined : off}
          onPressStart={() => { begun.current = isGoing }}
          onPress={() => {
            if (begun.current !== isGoing) return
            if (isGoing) onStopAll()
            else if (chooser.current) {
              // Else the same file again would be no change to the web view, and nothing would happen.
              chooser.current.value = ''
              chooser.current.click()
            }
          }}
        >
          {isGoing ? 'Stop all' : 'Attach'}
        </Button>
        <FileTrigger ref={chooser} allowsMultiple onSelect={(chosen) => { if (chosen && chosen.length > 0) onAttach([...chosen]) }} />
      </div>
      <GoingFiles going={going} onStop={onStop} onAgain={onAgain} onTakeAway={onTakeAway} off={off} />
      {files.length > 0 && (
        <LongList label="Attachments" rows={files} first={8} keep={() => large}>
          {(shown) => large ? (
            <ul className="files-proofs">
              {shown.map((file) => (
                <li key={file.id} data-key={file.id} data-actions={!!issue || undefined}>
                  <FilePreview file={file} href={fileHref(file)} picture={picture?.(file)} player={player?.(file)} />
                  {actions(file)}
                </li>
              ))}
            </ul>
          ) : (
            <ul className="files-there">
              {shown.map((file) => <li key={file.id} data-key={file.id} data-actions={!!issue || undefined}><FileChip file={file} href={fileHref(file)} />{actions(file)}</li>)}
            </ul>
          )}
        </LongList>
      )}
      {files.length === 0 && going.length === 0 && (
        <p className="files-none">No attachments yet. Drop files anywhere on this page or paste them here.</p>
      )}
    </section>
  )
}

/** A file as a large proof preview card, matching `WaitingCheck` and `IssueCheck`. */
function FilePreview({ file, href, picture, player }: { file: FileView; href: string; picture: string | undefined; player: ReactNode }) {
  const [failed, setFailed] = useState<string>()
  const src = picture !== undefined && failed !== picture ? picture : undefined
  return (
    <div className="files-proof-card">
      <div className="proof-picture">
        {player ?? (src === undefined ? (
          <Icon name={fileIcon(file.name)} size={34} color="mut" />
        ) : (
          <img
            src={src}
            alt=""
            onError={() => {
              setFailed(picture)
            }}
          />
        ))}
      </div>
      <div className="files-proof-name">
        <Icon name={fileIcon(file.name)} size={18} color="acc" />
        <TextLink href={href}><Words>{file.name}</Words></TextLink>
        {file.outside && <FromOutside />}
      </div>
    </div>
  )
}

/** A file as a small card: what it is, who added it, and when. */
export function FileChip({ file, href }: { file: FileView; href: string }) {
  const [newest] = file.versions
  return (
    <Leads href={href} className="file-chip">
      <Icon name={fileIcon(file.name)} size={22} color="acc" />
      <span>
        <strong><Words>{file.name}</Words></strong>
        <small>
          {newest && newest.version > 1 && `Version ${String(newest.version)}, `}
          {newest && <>{whoIs(newest.author)}, <Since at={newest.at} /></>}
          {file.outside && ', from outside'}
        </small>
      </span>
    </Leads>
  )
}

/** Those that are on their way, or didn't get there, a line for each. */
export function GoingFiles({ going, ...does }: Pick<FilesProps, 'going' | 'onStop' | 'onAgain' | 'onTakeAway' | 'off'>) {
  const lines = useNextLine()
  if (going.length === 0) return null
  return (
    <ul className="files-going" ref={lines}>
      {going.map((one) => <OnItsWay key={one.key} file={one} {...does} />)}
    </ul>
  )
}

interface OnItsWayProps extends Pick<FilesProps, 'onStop' | 'onAgain' | 'onTakeAway' | 'off'> {
  file: Going
}

function OnItsWay({ file, onStop, onAgain, onTakeAway, off }: OnItsWayProps) {
  const { key, size, state } = file
  // It hasn't met the core yet, which refuses a name that turns its letters around.
  const name = plainName(file.name)
  const line = useRef<HTMLLIElement>(null)
  const isLeft = notAttached.has(state)
  return (
    <li ref={line} data-key={key} data-state={state} tabIndex={-1}>
      {isLeft ? <StatusMark kind="stuck" size={22} silent /> : <Icon name={fileIcon(name)} size={22} color="acc" />}
      <span className="going-says">
        <strong><Words>{name}</Words></strong>
        <small>{saysOf(file)}</small>
      </span>
      {file.state === 'going' && (
        <ProgressBar className="going-bar" aria-label={name} value={size > 0 ? Math.min(100, (file.sent / size) * 100) : 100}>
          {({ percentage }) => <span style={{ width: `${String(percentage ?? 0)}%` }} />}
        </ProgressBar>
      )}
      {state === 'attached' ? <StatusMark kind="done" size={20} name="Attached" /> : (
        // Other buttons once it is over. The line has the focus when they change. While it is on
        // its way, "Stop" stays the same button, also when its turn comes.
        <Goes key={isLeft ? state : 'on its way'} to={line} className="going-does">
          {file.state === 'refused' && !file.isGone && (
            <Button size="small" off={off} label={`${againName(file.inTrash === true)}: ${name}`} onPress={() => { onAgain(key) }}>
              {againName(file.inTrash === true)}
            </Button>
          )}
          {isLeft
            ? <IconButton icon="close" iconSize={15} size={28} label={`Dismiss ${name}`} onPress={() => { onTakeAway(key) }} />
            : <Button size="small" label={`Stop ${name}`} onPress={() => { onStop(key) }}>Stop</Button>}
        </Goes>
      )}
    </li>
  )
}

function saysOf(file: Going): string {
  switch (file.state) {
    case 'attached':
      return `Attached, ${plainSize(file.size)}`
    case 'going':
      return sentOf(file.sent, file.size)
    case 'next':
      if (file.isHeld) return 'Waiting for the previous version to attach. Retry it or remove it.'
      return file.version === null ? 'Queued' : `Queued as version ${String(file.version)}`
    case 'too_big':
      return tooBig(file.size)
    case 'refused':
      return file.why
    case 'stopped':
      return `Stopped, so it isn’t attached${file.isBack ? '. The file was restored from Trash' : ''}`
  }
}
