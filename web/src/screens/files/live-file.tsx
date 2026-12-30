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
import type { VersionView } from '../../wire/VersionView.ts'
import type { Op } from '../../wire/Op.ts'
import { Refused } from '../said/refused.tsx'
import { useIsBuilt } from '../shell/around.ts'
import { useChoice } from '../shell/router.tsx'
import { addressOf, type ScreenProps } from '../shell/screen.ts'
import { useUndoing } from '../shell/undoing.tsx'
import type { Proves } from '../usage-and-files.ts'
import { useContent } from './content.ts'
import type { FilePageProps } from './file-page.tsx'
import { GoingFiles } from './files.tsx'
import { useFileVersions } from './live.ts'
import { Since } from './said.tsx'

// The page of a file, with what the server has.

// Opening the window needn't load any of the file viewers.
const FilePage = lazy(() => import('./file-page.tsx').then(({ FilePage }) => ({ default: FilePage })))

const ADDRESS = '/issue/:issue/file/:file'

export function FileScreen({ issue: id, words }: ScreenProps) {
  const { issue, problem } = useIssue(id ?? '')
  const number = /^[1-9]\d{0,15}$/.test(words['file'] ?? '') ? Number(words['file']) : undefined
  const place = useRef<HTMLDivElement>(null)
  if (!issue) return problem === undefined ? null : <Empty icon="file" title="This file didn’t come">{problem}</Empty>
  const file = issue.attachments.find((one) => one.id === number)
  return (
    <div className="file-screen" ref={place} tabIndex={-1}>
      {file ? <OneFile key={file.id} issue={issue} file={file} to={() => place.current} /> : <Gone key={number} issue={issue} number={number} to={() => place.current} />}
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
function useAskMac() {
  const store = useStore()
  const [asked] = useState(() => new Set<string>())
  return <O extends Op>(name: string, op: O, failed: string, then: (answer: AnswerTo<O>) => void = () => undefined) => {
    if (asked.has(name)) return
    asked.add(name)
    store.call(op).then(then, wrong(failed)).finally(() => { asked.delete(name) }).catch(() => undefined)
  }
}

interface OneFileProps {
  issue: IssueView
  file: FileView
  /** What has the focus once the file has gone. */
  to: () => HTMLElement | null
}

function OneFile({ issue, file, to }: OneFileProps) {
  const { id, name, versions } = file
  const store = useStore()
  const basics = useBasics()
  const off = useNotNow()
  const isBuilt = useIsBuilt()
  const undoing = useUndoing()
  const ask = useAskMac()
  const goes = useGoesAway<HTMLDivElement>(to)
  // The one that was the newest when the page opened. If somebody adds another one meanwhile, this
  // one stays, and the page says that there is a newer one.
  const [opened] = useState(versions[0]?.version ?? 1)
  const [chosen] = useChoice('version', '', versions.map(({ version }) => String(version)))
  const shown = versions.find(({ version }) => version === (chosen === '' ? opened : Number(chosen))) ?? versions[0]
  const here = addressOf(ADDRESS, { issue: issue.id, file: id })
  const versionHref = (version: number) => `${here}?version=${String(version)}`
  const sending = useFileVersions(issue.id, id, issue.attachments)
  if (!shown) return null

  const { version } = shown
  const project = basics.projects.find((one) => one.id === issue.project)
  const page = {
    issue: { id: issue.id, href: isBuilt('/issue/:issue') ? addressOf('/issue/:issue', { issue: issue.id }) : '' },
    project: project ? { name: project.name, href: isBuilt('/project/:project/:page?') ? addressOf('/project/:project/:page?', { project: project.id }) : '' } : null,
    file,
    version,
    versionHref,
    proves: provesOf(issue, id),
    owner: basics.owner_name ?? 'You',
    faceOf: (who) => [...basics.crew, ...basics.retired].find((one) => one.name === who)?.portrait,
    onSave: () => {
      ask('save', { window: { save_as: { id, version } } }, `“${name}” wasn’t saved.`, (at) => {
        // Nothing, if the dialog was closed.
        if (at !== null) toast({ text: `“${name}” is saved.`, note: at })
      })
    },
    onOpen: () => { ask('open', { window: { open_file: { id, version } } }, `“${name}” wasn’t opened.`) },
    onShowInFinder: () => { ask('show', { window: { show_in_finder: { id, version } } }, `“${name}” can’t be shown in the Finder.`) },
    onAddVersion: (added) => {
      // Under the name of this file, whatever the other one is called.
      sending.onAttach([new File([added], name, { type: added.type })])
    },
    going: <GoingFiles {...sending} off={off} />,
    more: (
      <MenuItem
        icon="trash"
        off={off}
        onAction={() => {
          // What was refused is said by the window, with the server's own words.
          undoing.sent(store.send({ owner: { trash: [{ kind: 'file', id: String(id) }] } }, (events) => {
            undoing.changed(`“${name}” is in the trash.`, events ?? [], [issue.id])
          }).answer)
        }}
      >
        Put it in the trash
      </MenuItem>
    ),
    off,
  } satisfies Omit<FilePageProps, 'content'>
  return (
    <div className="file-screen" ref={goes}>
      <WithContent key={`${shown.sha} ${String(version)}`} name={name} shown={shown} page={page} />
    </div>
  )
}

/** By itself, because what was fetched goes with the version that it is of. */
function WithContent({ name, shown, page }: { name: string; shown: VersionView; page: Omit<FilePageProps, 'content'> }) {
  const content = useContent(name, shown)
  return <Suspense fallback={<p role="status">Opening the file…</p>}><FilePage {...page} content={content} /></Suspense>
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
      <PageHead title={`A file of ${issue.id}`} />
      <div className="nowhere" role="status">
        {there ? (
          <Empty
            icon="trash"
            title="This file is in the trash"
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
                      undoing.noted(back?.events ?? [], [issue.id], `“${there.title}” is out of the trash.`)
                    })
                  }}
                >
                  Put it back
                </Button>
              </>
            }
          >
            {there.by === 'owner' ? 'You' : there.by} put “<Words>{there.title}</Words>” there, <Since at={there.at} />. All its versions come back with it.
          </Empty>
        ) : (
          <Empty icon="file" title={`This file isn’t on ${issue.id}`} actions={toIssue}>
            {trash ? <WhyNot number={number} issue={issue.id} /> : <>Nonlinear couldn’t look for it in the trash. {problem}</>}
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
