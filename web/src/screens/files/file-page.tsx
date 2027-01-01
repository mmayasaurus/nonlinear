import { lazy, Suspense, use, useState, type ReactNode } from 'react'
import { FileTrigger } from 'react-aria-components/FileTrigger'
import { Icon } from '../../icons/icon.tsx'
import type { IconName } from '../../icons/icons.ts'
import { StatusMark } from '../../icons/marks.tsx'
import { Button, IconButton } from '../../parts/button.tsx'
import { Leads, TextLink } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Menu } from '../../parts/menu.tsx'
import { Segments } from '../../parts/segments.tsx'
import type { FindPlace } from '../../wire/FindPlace.ts'
import { WhileHere } from '../../parts/while-here.tsx'
import type { FileView } from '../../wire/FileView.ts'
import { Around } from '../shell/around.ts'
import type { FileContent, Proves } from '../usage-and-files.ts'
import { fileKind, MOST_TO_PLAY, opensOnMac, plainSize } from './kinds.ts'
import { Face, Since, whoIs, type FaceOf } from './said.tsx'
import { FetchingView, fileAction, InsteadView, PictureView, PlayView, TextView, type Why } from './views.tsx'
import './files.css'

const Pdf = lazy(() => import('./pdf.tsx'))

export interface FilePageProps {
  found?: FindPlace
  issue: { id: string; href: string }
  project: { name: string; href: string } | null
  file: FileView
  /** The one that is looked at. */
  version: number
  versionHref: (version: number) => string
  /** What was fetched of this version. */
  content: FileContent
  edit?: ReactNode
  editor?: ReactNode
  /** The lines of "done means" that a version of this file is the proof for. */
  proves: readonly Proves[]
  /** What the owner is called. */
  owner: string
  faceOf: FaceOf
  onSave: () => void
  /** The Mac opens a copy. Only offered for what the server opens. */
  onOpen: () => void
  /** A copy, too. */
  onShowInFinder: () => void
  onAddVersion: (file: File) => void
  /** New versions that are on their way, as `GoingFiles`. */
  going?: ReactNode
  /** The lines of the menu behind the three dots, as `MenuItem`s. */
  more?: ReactNode
  /** Why nothing can be asked of the server now. */
  off?: string | undefined
}

/** A file of an issue: what is in it, its versions, and what it proves. */
export function FilePage(props: FilePageProps) {
  const { issue, project, file, version, more, onSave, onOpen, onShowInFinder, off } = props
  const { name } = file
  const damaged = props.content.state === 'refused' && props.content.damaged
  const step = <Icon name="chevron" size={14} color="mut" />
  return (
    <div className="file-page">
      <header data-actions className="file-top">
        <nav aria-label="File location">
          {project && <span className="file-project"><Leads href={project.href} className="file-way"><Words>{project.name}</Words></Leads>{step}</span>}
          <Leads href={issue.href} className="file-way"><Words>{issue.id}</Words></Leads>
          {step}
        </nav>
        <h1 title={name}><Words>{name}</Words></h1>
        {!damaged && <WhileHere className="file-does" returnTo={fileAction}>
          <Button compactIcon="file" size="snug" off={off} onPress={onSave}>Save as…</Button>
          {opensOnMac(name) && <Button compactIcon="window" size="snug" off={off} onPress={onOpen}>Open</Button>}
          <Button compactIcon="folder" size="snug" off={off} onPress={onShowInFinder}>Show in Finder</Button>
        </WhileHere>}
        {use(Around)?.favorite}
        {more !== undefined && <Menu label="More" width={260} button={<IconButton data-action-button icon="more" iconSize={18} label="More" />}>{more}</Menu>}
      </header>
      <div className="file-both">
        {/* Each version of each file begins anew: its size, how it is shown, and whether it can
            be. Two files can both be at version 1. */}
        <Version key={`${String(file.id)} ${String(version)}`} {...props} />
        <Beside {...props} />
      </div>
    </div>
  )
}

function Version({ file, found, version, versionHref, content, edit, editor, onSave, onOpen, onShowInFinder, off }: FilePageProps) {
  const { name, versions } = file
  const [known, setKnown] = useState('')
  const [failure, setFailure] = useState<Why>()
  const [size, setSize] = useState<'fit' | 'real'>('fit')
  const kind = fileKind(name)
  const bytes = versions.find((one) => one.version === version)?.size
  const inWords = bytes === undefined ? '' : plainSize(bytes)
  const newest = versions[0]?.version ?? version
  const isText = content.state === 'text'
  const lines = isText && content.lines !== null ? `${content.lines.toLocaleString('en-US')} ${content.lines === 1 ? 'line' : 'lines'}` : ''
  const about = [known, lines, kind === 'picture' && known !== '' ? '' : inWords].filter(Boolean).join(', ')
  const instead = { name, size: inWords, kind: kind === 'page' || kind === 'text' ? 'other' : kind, onSave, onOpen, onShowInFinder, off } as const
  const shown = { name, onKnown: setKnown, onOdd: () => { setFailure('odd') } }

  const view = () => {
    if (content.state === 'fetching') return <FetchingView got={content.got} size={bytes ?? 0} />
    if (content.state === 'refused') return <InsteadView {...instead} why={content.damaged ? 'mismatch' : 'refused'} said={content.why} />
    if (isText) return <TextView text={content.text} name={name} found={found} />
    if ((kind === 'film' || kind === 'sound') && (bytes ?? 0) > MOST_TO_PLAY) return <InsteadView {...instead} why="big" />
    if (failure) return <InsteadView {...instead} why={failure} />
    if (content.state === 'here' && kind === 'picture') return <PictureView {...shown} blob={content.blob} isReal={size === 'real'} />
    if (content.state === 'here' && (kind === 'film' || kind === 'sound')) return <PlayView {...shown} blob={content.blob} kind={kind} />
    return <InsteadView {...instead} why={kind === 'other' ? 'kind' : 'odd'} />
  }

  return (
    <div className="file-shown">
      {/* Above the file, where it is in sight however many versions there are. */}
      {file.outside && (
        <Note icon="away"><strong>This file or its name came from outside Nonlinear.</strong> Check the file before opening it.</Note>
      )}
      {version < newest && (
        <Note icon="away" end={<TextLink look="words" href={versionHref(newest)}>Show latest version</TextLink>}>
          <strong>This is version {version}.</strong> Version {newest} is newer.
        </Note>
      )}
      {isText && kind === 'page' && (
        <Note icon="text">
          <strong>This is {/\.svg$/i.test(name) ? 'a picture made of text' : 'a web page'}, shown as text.</strong> So nothing in it can run.
          If you trust it, save it and open it in your browser.
        </Note>
      )}
      {isText && !content.whole && !editor && (
        <Note icon="text">
          <strong>This is only the first part.</strong> The whole file has {inWords}. To read all of it, {opensOnMac(name) ? 'open it or save it' : 'save it'}.
        </Note>
      )}
      {kind === 'pdf' && content.state === 'here' && !failure ? (
        <Suspense fallback={<p role="status">Opening the PDF…</p>}>
          <Pdf firstPage={found?.pdf_page} blob={content.blob} name={name} onFailure={setFailure} />
        </Suspense>
      ) : (
        <>
          <div className="file-about">
            <span role="status">{about}</span>
            {edit}
            {kind === 'picture' && known !== '' && !failure && (
              <Segments label="Zoom" choices={[{ id: 'fit', name: 'Fit' }, { id: 'real', name: 'Actual size' }]} value={size} onChange={setSize} />
            )}
          </div>
          <div className="file-view">{editor ?? view()}</div>
        </>
      )}
    </div>
  )
}

function Note({ icon, children, end }: { icon: IconName; children: ReactNode; end?: ReactNode }) {
  return (
    <div className="file-note" role="status">
      <Icon name={icon} size={17} color="acc" />
      <p>{children}</p>
      {end}
    </div>
  )
}

/** Its versions, what it proves, and what happens to a copy. */
function Beside({ issue, file, version, versionHref, proves, owner, faceOf, onAddVersion, going, off }: FilePageProps) {
  const { versions, name } = file
  return (
    <aside className="file-beside" aria-label="About this file" data-place="file-beside">
      <section>
        <h2>{versions.length > 1 ? 'Versions' : 'Version'}</h2>
        <ul>
          {versions.map((one) => (
            <li key={one.version}>
              <Leads className="file-version" href={versionHref(one.version)} current={one.version === version}>
                <Face author={one.author} owner={owner} faceOf={faceOf} size={26} />
                <span>
                  <strong>Version {one.version}</strong>
                  <small>{whoIs(one.author)}, <Since at={one.at} />, <span className="file-size">{plainSize(one.size)}</span></small>
                </span>
              </Leads>
            </li>
          ))}
        </ul>
        <FileTrigger onSelect={(chosen) => { if (chosen?.[0]) onAddVersion(chosen[0]) }}>
          <Button look="quiet" size="small" icon="plus" off={off}>Add a new version</Button>
        </FileTrigger>
        {going}
      </section>
      {proves.map(({ version: proved, line, text }) => (
        <section key={`${String(proved)} ${String(line)}`} className="file-proves">
          <h2>Version {proved} is the proof for</h2>
          <Leads href={issue.href} className="file-line">
            <StatusMark kind="done" size={18} silent />
            <strong><Words>{text}</Words></strong>
          </Leads>
        </section>
      ))}
      <p className="file-copy">
        {opensOnMac(name) ? 'Open and Show in Finder give' : 'Show in Finder gives'} you a copy. To keep what you change in it, add it as a new version.
      </p>
    </aside>
  )
}
