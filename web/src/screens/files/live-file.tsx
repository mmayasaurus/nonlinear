import { lazy, Suspense, useRef, useState } from 'react'
import { Button } from '../../parts/button.tsx'
import { Empty } from '../../parts/empty.tsx'
import { useGoesAway } from '../../parts/hanging.ts'
import { Words } from '../../parts/long-words.tsx'
import { MenuItem } from '../../parts/menu.tsx'
import { PageHead } from '../../parts/page-head.tsx'
import { toast } from '../../parts/toast.tsx'
import { useAnswer, useBasics, useIssue, useNotNow, useSend, useStore } from '../../store/hooks.tsx'
import type { AnswerTo } from '../../store/calls.ts'
import type { FileView } from '../../wire/FileView.ts'
import type { IssueView } from '../../wire/IssueView.ts'
import type { PageFile } from '../../wire/PageFile.ts'
import type { VersionView } from '../../wire/VersionView.ts'
import type { Op } from '../../wire/Op.ts'
import { copyLater } from '../copying.ts'
import { pageHref, projectPagesHref } from '../find/leads.ts'
import { Refused } from '../said/refused.tsx'
import { useIsBuilt } from '../shell/around.ts'
import { useChoice } from '../shell/router.tsx'
import { addressOf, type ScreenProps } from '../shell/screen.ts'
import { useUndoing } from '../shell/undoing.tsx'
import type { Proves } from '../usage-and-files.ts'
import { fileKind } from './kinds.ts'
import { isDamaged, useContent } from './content.ts'
import type { FilePageProps } from './file-page.tsx'
import { GoingFiles } from './files.tsx'
import { useFileVersions, usePageFileVersions, type Sending } from './live.ts'
import { Since } from './said.tsx'

// The page of a file, with what the server has.

// Opening the window needn't load any of the file viewers.
const FilePage = lazy(() => import('./file-page.tsx').then(({ FilePage }) => ({ default: FilePage })))

const EditFile = lazy(() => import('./edit-file.tsx'))

const ADDRESS = '/issue/:issue/file/:file'

export function FileScreen({ issue: id, words }: ScreenProps) {
  const { issue, problem } = useIssue(id ?? '')
  const number = /^[1-9]\d{0,15}$/.test(words['file'] ?? '') ? Number(words['file']) : undefined
  const place = useRef<HTMLDivElement>(null)
  if (!issue) return problem === undefined ? null : <Empty icon="file" title="Couldn’t load this file">{problem}</Empty>
  const file = issue.attachments.find((one) => one.id === number)
  return (
    <div className="file-screen" ref={place} tabIndex={-1}>
      {file ? <FileOfIssue key={file.id} issue={issue} file={file} to={() => place.current} /> : <Gone key={number} issue={issue} number={number} to={() => place.current} />}
    </div>
  )
}

/** The lines of "done means" that a version of this file is the proof for. */
const provesOf = ({ done_means }: IssueView, id: number): Proves[] =>
  done_means.flatMap(({ text, attachment }, i) => (attachment?.id === id ? [{ version: attachment.version, line: i + 1, text }] : []))

const wrong = (text: string) => (why: unknown) => {
  toast({ text, note: why instanceof Error ? why.message : String(why), wrong: true })
}

/** Something that only the Mac can do. While it is at it, another press asks for nothing: a second
    dialog would open. What becomes of it is said at the edge, also when the page has gone. */
function useAskMac(onDamage: (message: string) => void) {
  const store = useStore()
  const [asked] = useState(() => new Set<string>())
  return <O extends Op>(name: string, op: O, failed: string, then: (answer: AnswerTo<O>) => void = () => undefined) => {
    if (asked.has(name)) return
    asked.add(name)
    store.call(op).then(then, (why: unknown) => {
      // Files without a preview are first checked when the Mac is asked for a copy.
      if (isDamaged(why)) onDamage(why.message)
      wrong(failed)(why)
    }).finally(() => { asked.delete(name) }).catch(() => undefined)
  }
}

/** The page of a file that stands on a page of Docs. */
export function PageFileScreen({ words }: ScreenProps) {
  const number = /^[1-9]\d{0,15}$/.test(words['file'] ?? '') ? Number(words['file']) : 0
  const { answer, problem } = useAnswer({ window: { page_file: { id: number } } }, { parts: ['pages', 'trash'] })
  const place = useRef<HTMLDivElement>(null)
  if (!answer && problem === undefined) return null
  return (
    <div className="file-screen" ref={place} tabIndex={-1}>
      {answer ? <FileOfPage key={answer.file.id} on={answer} to={() => place.current} /> : (
        <Empty icon="file" title="Couldn’t load this file" actions={<Button href="/trash">Open Trash</Button>}>{problem}</Empty>
      )}
    </div>
  )
}

function FileOfPage({ on: { file, page, name, project: number }, to }: { on: PageFile; to: () => HTMLElement | null }) {
  const project = useBasics().projects.find(({ id }) => id === number)
  const sending = usePageFileVersions(page, file)
  return (
    <OneFile
      file={file}
      on={{ id: name, href: pageHref({ id: page, project: number }) }}
      project={project ? { name: project.name, href: projectPagesHref(project.id) } : null}
      here={addressOf('/file/:file', { file: file.id })}
      proves={[]}
      sending={sending}
      changes={[]}
      to={to}
    />
  )
}

function FileOfIssue({ issue, file, to }: { issue: IssueView; file: FileView; to: () => HTMLElement | null }) {
  const isBuilt = useIsBuilt()
  const project = useBasics().projects.find((one) => one.id === issue.project)
  const sending = useFileVersions(issue.id, file.id, issue.attachments)
  return (
    <OneFile
      file={file}
      on={{ id: issue.id, href: isBuilt('/issue/:issue') ? addressOf('/issue/:issue', { issue: issue.id }) : '' }}
      project={project ? { name: project.name, href: isBuilt('/project/:project/:page?') ? addressOf('/project/:project/:page?', { project: project.id }) : '' } : null}
      here={addressOf(ADDRESS, { issue: issue.id, file: file.id })}
      proves={provesOf(issue, file.id)}
      sending={sending}
      changes={[issue.id]}
      to={to}
    />
  )
}

interface OneFileProps {
  file: FileView
  /** The issue or the page that it is on. */
  on: FilePageProps['issue']
  project: FilePageProps['project']
  /** Its own address. */
  here: string
  proves: readonly Proves[]
  sending: Sending
  /** The issues that it changes to put the file into the trash. */
  changes: readonly string[]
  /** What has the focus once the file has gone. */
  to: () => HTMLElement | null
}

function OneFile({ file, on, project, here, proves, sending, changes, to }: OneFileProps) {
  const { id, name, versions } = file
  const store = useStore()
  const basics = useBasics()
  const off = useNotNow()
  const undoing = useUndoing()
  const goes = useGoesAway<HTMLDivElement>(to)
  // The one that was the newest when the page opened. If somebody adds another one meanwhile, this
  // one stays, and the page says that there is a newer one.
  const [opened] = useState(versions[0]?.version ?? 1)
  const [chosen] = useChoice('version', '', versions.map(({ version }) => String(version)))
  const shown = versions.find(({ version }) => version === (chosen === '' ? opened : Number(chosen))) ?? versions[0]
  const versionHref = (version: number) => `${here}?version=${String(version)}`
  if (!shown) return null

  const { version } = shown
  const page = {
    issue: on,
    project,
    file,
    version,
    versionHref,
    proves,
    owner: basics.owner_name ?? 'You',
    faceOf: (who) => [...basics.crew, ...basics.retired].find((one) => one.name === who)?.portrait,
    onAddVersion: (added) => {
      // Under the name of this file, whatever the other one is called.
      sending.onAttach([new File([added], name, { type: added.type })])
    },
    going: <GoingFiles {...sending} off={off} />,
    more: <>
      <MenuItem icon="link" onAction={() => { copyLater('the file link', Promise.resolve(here)) }}>Copy link</MenuItem>
      <MenuItem icon="link" onAction={() => { copyLater('the link to this version', Promise.resolve(versionHref(version))) }}>Copy link to this version</MenuItem>
      <MenuItem
        icon="trash"
        off={off}
        onAction={() => {
          // What was refused is said by the window, with the server's own words.
          undoing.sent(store.send({ owner: { trash: [{ kind: 'file', id: String(id) }] } }, (events) => {
            undoing.changed(`“${name}” is in Trash.`, events ?? [], [...changes])
          }).answer)
        }}
      >
        Move to Trash
      </MenuItem>
    </>,
    off,
  } satisfies FileDetails
  return (
    <div className="file-screen" ref={goes}>
      <WithContent key={`${shown.sha} ${String(version)}`} name={name} shown={shown} page={page} onIssue={changes.length > 0} />
    </div>
  )
}

type FileDetails = Omit<FilePageProps, 'content' | 'onSave' | 'onOpen' | 'onShowInFinder'>

/** By itself, because what was fetched goes with the version that it is of. */
function WithContent({ name, shown, page, onIssue }: { onIssue: boolean; name: string; shown: VersionView; page: FileDetails }) {
  const fetched = useContent(name, shown)
  const [damage, setDamage] = useState<string>()
  const ask = useAskMac(setDamage)
  const content: FilePageProps['content'] = damage === undefined ? fetched : { state: 'refused', why: damage, damaged: true }
  const { file: { id }, version } = page
  const copy = { id, version, ...(content.state === 'refused' && content.damaged && { as_it_is: true }) }
  const actions = {
    onSave: () => {
      ask('save', { window: { save_as: copy } }, `“${name}” wasn’t saved.`, (at) => {
        // Nothing, if the dialog was closed.
        if (at !== null) toast({ text: `“${name}” is saved.`, note: at })
      })
    },
    onOpen: () => { ask('open', { window: { open_file: { id, version } } }, `“${name}” wasn’t opened.`) },
    onShowInFinder: () => { ask('show', { window: { show_in_finder: copy } }, `“${name}” can’t be shown in Finder.`) },
  }
  return (
    <Suspense fallback={<p role="status">Opening the file…</p>}>
      {onIssue && fileKind(name) === 'text' && content.state === 'text'
        ? <EditFile {...page} {...actions} content={content} shown={shown} />
        : <FilePage {...page} {...actions} content={content} />}
    </Suspense>
  )
}

/** There is no such file on the issue: it is in the trash, was removed for good, or never was. It
    can have gone while the page was open. */
function Gone({ issue, number, to }: { issue: IssueView; number: number | undefined; to: () => HTMLElement | null }) {
  const undoing = useUndoing()
  const { send, isSaving, refused } = useSend(undoing.sent)
  const off = useNotNow()
  const isBuilt = useIsBuilt()
  const goes = useGoesAway<HTMLDivElement>(to)
  // A new version can have been on its way when the file went.
  const sending = useFileVersions(issue.id, number ?? 0, issue.attachments)
  const { answer: trash, problem } = useAnswer({ window: 'trash' }, { parts: ['trash'] })
  // The box is there from the beginning, or nobody would see it go, and the focus with it.
  if (!trash && problem === undefined) return <div className="file-not-here" ref={goes} />
  const there = trash?.items.find((one) => one.kind === 'file' && one.id === String(number))
  const toIssue = isBuilt('/issue/:issue') && <Button href={addressOf('/issue/:issue', { issue: issue.id })}>{`Go to ${issue.id}`}</Button>
  return (
    <div className="file-not-here" ref={goes}>
      <PageHead title={`File attached to ${issue.id}`} />
      <div className="nowhere" role="status">
        {there ? (
          <Empty
            icon="trash"
            title="This file is in Trash"
            note={refused !== undefined && <Refused>{refused}</Refused>}
            actions={
              <>
                {toIssue}
                <Button
                  look="primary"
                  icon="undo"
                  off={off}
                  isPending={isSaving}
                  onPress={() => {
                    send({ owner: { put_back: [{ kind: 'file', id: there.id }] } }, (back) => {
                      undoing.noted(back?.events ?? [], [issue.id], `Restored “${there.title}” from Trash.`)
                    })
                  }}
                >
                  Restore file
                </Button>
              </>
            }
          >
            {there.by === 'owner' ? 'You' : there.by} put “<Words>{there.title}</Words>” there, <Since at={there.at} />. Restoring it restores all versions.
          </Empty>
        ) : (
          <Empty icon="file" title={`This file isn’t on ${issue.id}`} actions={toIssue}>
            {trash ? <WhyNot number={number} issue={issue.id} /> : <>Nonlinear couldn’t check Trash for this file. {problem}</>}
          </Empty>
        )}
      </div>
      <GoingFiles {...sending} off={off} />
    </div>
  )
}

/** What the server says of a file that is neither on the issue nor in the trash. */
function WhyNot({ number, issue }: { number: number | undefined; issue: string }) {
  // Number 0 is none, so of that it says what it says of any that never was.
  const { answer, problem } = useAnswer({ file: { id: number ?? 0, version: null } }, { issues: [issue], parts: ['trash'] })
  return answer ? `It is on ${answer.issue}.` : problem
}
