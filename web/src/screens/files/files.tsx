import { FileTrigger } from 'react-aria-components/FileTrigger'
import { ProgressBar } from 'react-aria-components/ProgressBar'
import { Icon } from '../../icons/icon.tsx'
import { StatusMark } from '../../icons/marks.tsx'
import { Button, IconButton } from '../../parts/button.tsx'
import { Leads } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import type { FileView } from '../../wire/FileView.ts'
import type { Going } from '../usage-and-files.ts'
import { plainSize, sentOf, tooBig } from './kinds.ts'
import { fileIcon, Since, whoIs } from './said.tsx'
import './files.css'

export interface FilesProps {
  /** The files of the issue, without those in the trash. */
  files: readonly FileView[]
  /** What is being attached now, or was refused, in the order in which it came. */
  going: readonly Going[]
  fileHref: (file: FileView) => string
  /** They were chosen. What is too big comes back in `going` and isn't sent. */
  onAttach: (files: File[]) => void
  onStop: (key: string) => void
  onStopAll: () => void
  /** Takes away the line of one that was refused. */
  onTakeAway: (key: string) => void
  off?: string | undefined
}

/** The files of an issue, and those on their way to it. */
export function Files({ files, going, fileHref, onAttach, onStop, onStopAll, onTakeAway, off }: FilesProps) {
  // What was refused isn't on its way, so it isn't one of them.
  const sent = going.filter(({ state }) => state !== 'too_big' && state !== 'refused')
  const attached = sent.filter(({ state }) => state === 'attached').length
  const isGoing = attached < sent.length
  return (
    <section aria-label="Files" className="files">
      <div className="files-head">
        <h2>Files</h2>
        <span role="status">{sent.length > 0 && `${String(attached)} of ${String(sent.length)} attached`}</span>
        {isGoing ? (
          <Button look="quiet" size="small" icon="close" onPress={onStopAll}>Stop all of them</Button>
        ) : (
          <FileTrigger allowsMultiple onSelect={(chosen) => { if (chosen && chosen.length > 0) onAttach([...chosen]) }}>
            <Button look="quiet" size="small" icon="clip" off={off}>Attach</Button>
          </FileTrigger>
        )}
      </div>
      {going.length > 0 && (
        <ul className="files-going">
          {going.map((one) => <OnItsWay key={one.key} file={one} onStop={onStop} onTakeAway={onTakeAway} off={off} />)}
        </ul>
      )}
      {files.length > 0 && (
        <ul className="files-there">
          {files.map((file) => <li key={file.id}><FileChip file={file} href={fileHref(file)} /></li>)}
        </ul>
      )}
      {files.length === 0 && going.length === 0 && (
        <p className="files-none">Nothing is attached yet. Drop files anywhere on this page, or paste them.</p>
      )}
    </section>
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

interface OnItsWayProps extends Pick<FilesProps, 'onStop' | 'onTakeAway' | 'off'> {
  file: Going
}

function OnItsWay({ file, onStop, onTakeAway }: OnItsWayProps) {
  const { key, name, size } = file
  const isRefused = file.state === 'too_big' || file.state === 'refused'
  return (
    <li data-state={file.state}>
      {isRefused ? <StatusMark kind="stuck" size={22} silent /> : <Icon name={fileIcon(name)} size={22} color="acc" />}
      <span className="going-says">
        <strong><Words>{name}</Words></strong>
        <small>{saysOf(file)}</small>
      </span>
      {file.state === 'going' && (
        <ProgressBar className="going-bar" aria-label={name} value={size > 0 ? Math.min(100, (file.sent / size) * 100) : 100}>
          {({ percentage }) => <span style={{ width: `${String(percentage ?? 0)}%` }} />}
        </ProgressBar>
      )}
      {file.state === 'attached' ? <StatusMark kind="done" size={20} name="Attached" /> : isRefused ? (
        <IconButton icon="close" iconSize={15} size={28} label={`Take away the line about ${name}`} onPress={() => { onTakeAway(key) }} />
      ) : (
        <Button size="small" label={`Stop ${name}`} onPress={() => { onStop(key) }}>Stop</Button>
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
      return file.version === null ? 'Comes next' : `Comes next, as version ${String(file.version)}`
    case 'too_big':
      return tooBig(file.size)
    case 'refused':
      return file.why
  }
}
