import { lazy, Suspense, useState } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Button } from '../button.tsx'
import { Empty } from '../empty.tsx'
import { Words } from '../long-words.tsx'
import { Segments } from '../segments.tsx'
import { toast } from '../toast.tsx'
import { useIssue, useNotNow, useStore } from '../../store/hooks.tsx'
import { addressOf } from '../../screens/shell/screen.ts'
import { useContent } from '../../screens/files/content.ts'
import { fileKind, MOST_TO_PLAY, opensOnMac, plainSize } from '../../screens/files/kinds.ts'
import { FetchingView, InsteadView, PictureView, PlayView, TextView, type Why } from '../../screens/files/views.tsx'
import type { FileContent } from '../../screens/usage-and-files.ts'
import '../../screens/files/files.css'

const Pdf = lazy(() => import('../../screens/files/pdf.tsx'))

export interface FileTabViewProps {
  issueId: string
  fileName: string
  version: number
  bytes?: number | undefined
  content: FileContent
  fullPageHref?: string | undefined
  off?: string | undefined
  onSave?: (() => void) | undefined
  onOpen?: (() => void) | undefined
  onShowInFinder?: (() => void) | undefined
}

/** Compact attached-file viewer for a sidebar File tab, reusing Nonlinear's existing file viewers. */
export function FileTabView({
  issueId,
  fileName,
  version,
  bytes,
  content,
  fullPageHref,
  off,
  onSave,
  onOpen,
  onShowInFinder,
}: FileTabViewProps) {
  const [known, setKnown] = useState('')
  const [failure, setFailure] = useState<Why>()
  const [size, setSize] = useState<'fit' | 'real'>('fit')
  const kind = fileKind(fileName)
  const inWords = bytes === undefined ? '' : plainSize(bytes)
  const isText = content.state === 'text'
  const lines = isText && content.lines !== null ? `${content.lines.toLocaleString('en-US')} ${content.lines === 1 ? 'line' : 'lines'}` : ''
  const about = [known, lines, kind === 'picture' && known !== '' ? '' : inWords].filter(Boolean).join(', ')
  const noop = () => undefined
  const instead = {
    name: fileName,
    size: inWords,
    kind: kind === 'page' || kind === 'text' ? 'other' : kind,
    onSave: onSave ?? noop,
    onOpen: onOpen ?? noop,
    onShowInFinder: onShowInFinder ?? noop,
    off,
  } as const
  const shown = { name: fileName, onKnown: setKnown, onOdd: () => { setFailure('odd') } }

  const body = () => {
    if (content.state === 'fetching') return <FetchingView got={content.got} size={bytes ?? 0} />
    if (content.state === 'refused') return <InsteadView {...instead} why="refused" said={content.why} />
    if (isText) return <TextView text={content.text} name={fileName} />
    if ((kind === 'film' || kind === 'sound') && (bytes ?? 0) > MOST_TO_PLAY) return <InsteadView {...instead} why="big" />
    if (failure) return <InsteadView {...instead} why={failure} />
    if (content.state === 'here' && kind === 'picture') return <PictureView {...shown} blob={content.blob} isReal={size === 'real'} />
    if (content.state === 'here' && (kind === 'film' || kind === 'sound')) return <PlayView {...shown} blob={content.blob} kind={kind} />
    return <InsteadView {...instead} why={kind === 'other' ? 'kind' : 'odd'} />
  }

  return (
    <div className="sfile-pane">
      <div className="sfile-head">
        <div className="sfile-title">
          <strong><Words>{fileName}</Words></strong>
          <small><Words>{`${issueId} · Version ${String(version)}${about ? ` · ${about}` : ''}`}</Words></small>
        </div>
        <div className="sfile-acts">
          {kind === 'picture' && known !== '' && !failure && (
            <Segments
              label="Size"
              choices={[{ id: 'fit', name: 'Fit' }, { id: 'real', name: 'Real' }]}
              value={size}
              onChange={setSize}
            />
          )}
          {fullPageHref && (
            <Button size="snug" look="quiet" href={fullPageHref}>Open full page</Button>
          )}
        </div>
      </div>
      {isText && kind === 'page' && (
        <p className="sfile-note">
          <Icon name="text" size={14} color="acc" />
          <span>Shown as plain text so nothing in the file can run.</span>
        </p>
      )}
      {isText && !content.whole && (
        <p className="sfile-note">
          <Icon name="text" size={14} color="acc" />
          <span><Words>{`Only the first part is shown (${inWords} total). ${opensOnMac(fileName) ? 'Open or save it' : 'Save it'} to read the full file.`}</Words></span>
        </p>
      )}
      <div className="sfile-body">
        {kind === 'pdf' && content.state === 'here' && !failure ? (
          <Suspense fallback={<p className="sfile-loading">Opening PDF…</p>}>
            <Pdf blob={content.blob} name={fileName} onFailure={setFailure} />
          </Suspense>
        ) : (
          body()
        )}
      </div>
    </div>
  )
}

export interface LiveFileTabProps {
  issueId: string
  fileId: number
  fileName: string
  version?: number | undefined
}

/** Store-backed attached file viewer. Mounted only when its sidebar tab is active, so inactive
    file tabs make no server requests. */
export function LiveFileTab({ issueId, fileId, fileName, version }: LiveFileTabProps) {
  const { issue, problem } = useIssue(issueId)
  if (!issue) {
    return (
      <div className="sfile-pane">
        {problem !== undefined
          ? <Empty icon="file" title="Can’t open this file">{problem}</Empty>
          : <p className="sfile-loading">Loading file…</p>}
      </div>
    )
  }
  const attachment = issue.attachments.find((one) => one.id === fileId)
  const chosen = attachment?.versions.find((one) => one.version === version) ?? attachment?.versions[0]
  if (!attachment || !chosen) {
    return (
      <div className="sfile-pane">
        <Empty icon="file" title="File no longer available">
          <Words>{`${fileName} is no longer attached to ${issue.id}.`}</Words>
        </Empty>
      </div>
    )
  }
  return (
    <LiveFileLoaded
      key={`${chosen.sha}-${String(chosen.version)}`}
      issueId={issue.id}
      fileId={attachment.id}
      fileName={attachment.name}
      version={chosen.version}
      bytes={chosen.size}
      shown={chosen}
    />
  )
}

function LiveFileLoaded({
  issueId,
  fileId,
  fileName,
  version,
  bytes,
  shown,
}: {
  issueId: string
  fileId: number
  fileName: string
  version: number
  bytes: number
  shown: Parameters<typeof useContent>[1]
}) {
  const store = useStore()
  const off = useNotNow()
  const content = useContent(fileName, shown)
  const fullPageHref = `${addressOf('/issue/:issue/file/:file', { issue: issueId, file: fileId })}?version=${String(version)}`
  const fail = (what: string) => (why: unknown) => {
    toast({ text: what, note: why instanceof Error ? why.message : String(why), wrong: true })
  }

  return (
    <FileTabView
      issueId={issueId}
      fileName={fileName}
      version={version}
      bytes={bytes}
      content={content}
      fullPageHref={fullPageHref}
      off={off}
      onSave={() => {
        store.call({ window: { save_as: { id: fileId, version } } }).then(
          (at) => { if (at !== null) toast({ text: `Saved “${fileName}”.`, note: at }) },
          fail(`Couldn’t save “${fileName}”.`),
        )
      }}
      onOpen={() => {
        store.call({ window: { open_file: { id: fileId, version } } }).catch(fail(`Couldn’t open “${fileName}”.`))
      }}
      onShowInFinder={() => {
        store.call({ window: { show_in_finder: { id: fileId, version } } }).catch(fail(`Couldn’t show “${fileName}” in Finder.`))
      }}
    />
  )
}
