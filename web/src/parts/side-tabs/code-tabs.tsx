import { useEffect, useMemo, useState } from 'react'
import { Button } from '../button.tsx'
import { Empty } from '../empty.tsx'
import { Words } from '../long-words.tsx'
import { Picker } from '../picker.tsx'
import { useBasics, useIssue, useCalledNow, useRow, useRows, useStore, useWhichData } from '../../store/hooks.tsx'
import type { Against } from '../../wire/Against.ts'
import type { CodeChange } from '../../wire/CodeChange.ts'
import type { CodeFile } from '../../wire/CodeFile.ts'
import type { CodeFolder } from '../../wire/CodeFolder.ts'
import type { CodeLook } from '../../wire/CodeLook.ts'
import type { Side } from '../../screens/code/changes.tsx'
import { CodeTab, NoFolder, OpenFile, type FileQuoteRequest } from '../../screens/code/code.tsx'
import { first, inOrder } from '../../screens/code/files.ts'
import { OpenIn, ReadFile, useCodeFolders, useLooks } from '../../screens/code/screen.tsx'
import { asOneLine } from '../../screens/said/folders.ts'
import type { CodeQuote } from './code-quote.ts'
import type { SideTab } from './kinds.ts'

// Sidebar "Changes" and single-file "Changed file" tabs, sharing the exact CodeTab / OpenFile /
// useLooks / ReadFile implementation with the Issue Code tab.

export type ChangesContext =
  | { mode: 'issue'; issueId: string }
  | { mode: 'agent'; agentName: string; currentIssueId?: string | undefined }
  | { mode: 'pick'; projectId?: number | undefined }

export type SidebarQuotePayload = Omit<CodeQuote, 'key'> & { serverFlagged: boolean }

/** Pure resolver for which issue a Changes tab should show, ensuring an inaccessible issue is
    never displayed. */
export function resolveChangesIssue({
  context,
  tabIssue,
  pinned,
  visibleIds,
}: {
  context: ChangesContext
  tabIssue: string | undefined
  pinned: boolean
  visibleIds: ReadonlySet<string>
}): string | undefined {
  let candidate: string | undefined
  if (pinned && tabIssue !== undefined) {
    candidate = tabIssue
  } else if (context.mode === 'issue') {
    candidate = tabIssue ?? context.issueId
  } else if (context.mode === 'agent') {
    candidate = context.currentIssueId ?? tabIssue
  } else {
    candidate = tabIssue
  }
  if (candidate === undefined) return undefined
  return visibleIds.has(candidate) ? candidate : undefined
}

export interface LiveChangesTabProps {
  tab: Extract<SideTab, { kind: 'changes' }>
  context: ChangesContext
  onUpdateTab: (patch: (tab: SideTab) => SideTab) => void
  onOpenOwnTab: (issue: string, folder: string, change: CodeChange) => void
  onQuote?: ((payload: SidebarQuotePayload) => void) | undefined
}

/** Live "Changes" sidebar tab. Only mounted while active, so inactive tabs never poll or watch files. */
export function LiveChangesTab({ tab, context, onUpdateTab, onOpenOwnTab, onQuote }: LiveChangesTabProps) {
  const [followIn, setFollowIn] = useState<HTMLDivElement | null>(null)
  const rows = useRows()
  const visibleIds = useMemo(() => new Set(rows.map((row) => row.id)), [rows])
  const calledTabIssue = useCalledNow(tab.issue ?? '')
  const calledContextIssue = useCalledNow(
    context.mode === 'issue'
      ? context.issueId
      : context.mode === 'agent'
        ? (context.currentIssueId ?? '')
        : '',
  )

  const resolvedContext: ChangesContext =
    context.mode === 'issue'
      ? { mode: 'issue', issueId: calledContextIssue || context.issueId }
      : context.mode === 'agent'
        ? { mode: 'agent', agentName: context.agentName, currentIssueId: calledContextIssue || context.currentIssueId }
        : context

  const pinned = Boolean(tab.pinned)
  const effectiveIssue = resolveChangesIssue({
    context: resolvedContext,
    tabIssue: calledTabIssue || tab.issue,
    pinned,
    visibleIds,
  })

  if (context.mode === 'pick') {
    return (
      <PickedChangesTab
        projectId={context.projectId}
        selectedIssue={effectiveIssue}
        onPickIssue={(issue) => {
          onUpdateTab((current) => (current.kind === 'changes' ? { ...current, issue, pinned: false } : current))
        }}
        onOpenOwnTab={onOpenOwnTab}
        onQuote={onQuote}
      />
    )
  }

  const canPinAgent = context.mode === 'agent' && effectiveIssue !== undefined
  const pinBar = canPinAgent && (
    <div className="scode-head-bar">
      <span className="scode-issue-label">
        <Words>{pinned ? `Pinned to ${effectiveIssue}` : `Following ${context.agentName} · ${effectiveIssue}`}</Words>
      </span>
      <div ref={setFollowIn} className="scode-follow" />
      <Button
        size="snug"
        look="quiet"
        icon="pin"
        onPress={() => {
          onUpdateTab((current) =>
            current.kind === 'changes'
              ? { ...current, issue: pinned ? undefined : effectiveIssue, pinned: !pinned }
              : current,
          )
        }}
      >
        {pinned ? `Follow ${context.agentName}` : `Keep on ${effectiveIssue}`}
      </Button>
    </div>
  )

  if (effectiveIssue === undefined) {
    return (
      <div className="sfile-pane">
        <Empty icon="code" title="No changes yet">
          <Words>
            {context.mode === 'agent'
              ? `Changes will appear here as soon as ${context.agentName} starts working on an issue in a Git folder.`
              : 'Changes will appear here once an agent works on this issue in a Git folder.'}
          </Words>
        </Empty>
      </div>
    )
  }

  return (
    <div className="sfile-pane">
      {pinBar}
      <IssueChangesBody followIn={followIn} issueId={effectiveIssue} agentName={context.mode === 'agent' ? context.agentName : undefined} onOpenOwnTab={onOpenOwnTab} onQuote={onQuote} />
    </div>
  )
}

/** Issues picker for chats and project rooms: lists only visible issues that have a work folder. */
function PickedChangesTab({
  projectId,
  selectedIssue,
  onPickIssue,
  onOpenOwnTab,
  onQuote,
}: {
  projectId?: number | undefined
  selectedIssue: string | undefined
  onPickIssue: (issue: string) => void
  onOpenOwnTab: (issue: string, folder: string, change: CodeChange) => void
  onQuote?: ((payload: SidebarQuotePayload) => void) | undefined
}) {
  const store = useStore()
  const [followIn, setFollowIn] = useState<HTMLDivElement | null>(null)
  const rows = useRows()
  const candidates = useMemo(() => {
    const filtered = projectId === undefined ? rows : rows.filter((row) => row.project === projectId)
    return [...filtered]
      .sort((a, b) => Number(b.claim !== null) - Number(a.claim !== null) || b.updated_at - a.updated_at)
      .slice(0, 30)
  }, [rows, projectId])

  const candidateKey = candidates.map((row) => row.id).sort().join(',')
  const [withFolders, setWithFolders] = useState<{ key: string; ids: readonly string[]; problem?: string }>({ key: '', ids: [] })

  useEffect(() => {
    if (!candidateKey) return
    let active = true
    Promise.all(candidateKey.split(',').map((id) =>
      store.call({ window: { code_folders: { id } } }).then((folders) => folders.length > 0 ? id : null),
    )).then((results) => {
      if (active) setWithFolders({ key: candidateKey, ids: results.filter((id) => id !== null) })
    }, (error: unknown) => {
      if (active) setWithFolders({ key: candidateKey, ids: [], problem: error instanceof Error ? error.message : 'Reopen this tab to try again.' })
    })
    return () => { active = false }
  }, [store, candidateKey])

  const isChecking = candidates.length > 0 && withFolders.key !== candidateKey
  const availableRows = useMemo(() => {
    const allowed = new Set(withFolders.ids)
    return candidates.filter((row) => allowed.has(row.id))
  }, [candidates, withFolders.ids])

  const activeIssue =
    selectedIssue && availableRows.some((row) => row.id === selectedIssue)
      ? selectedIssue
      : availableRows[0]?.id

  if (isChecking && activeIssue === undefined) {
    return (
      <div className="sfile-pane">
        <p className="sfile-loading">Checking work folders…</p>
      </div>
    )
  }

  if (candidateKey === withFolders.key && withFolders.problem) {
    return <Empty icon="folder" title="Couldn’t check work folders">{withFolders.problem}</Empty>
  }
  if (availableRows.length === 0) {
    return (
      <div className="sfile-pane">
        <Empty icon="code" title="No work folders yet">
          Changes appear here once an agent starts working on an issue in a Git folder.
        </Empty>
      </div>
    )
  }

  return (
    <div className="sfile-pane">
      <div className="scode-head-bar">
        <Picker
          label="Issue changes"
          none="Pick an issue"
          look="plain"
          caret
          width={320}
          search="Find an issue"
          choices={availableRows.map((row) => ({
            id: row.id,
            name: `${row.id} · ${asOneLine(row.title)}`,
            note: row.claim ? `Claimed by ${row.claim.crew}` : undefined,
          }))}
          value={activeIssue ?? null}
          onChange={onPickIssue}
        />
        <div ref={setFollowIn} className="scode-follow" />
      </div>
      {activeIssue && (
        <IssueChangesBody followIn={followIn} issueId={activeIssue} onOpenOwnTab={onOpenOwnTab} onQuote={onQuote} />
      )}
    </div>
  )
}

function IssueChangesBody({
  agentName,
  followIn,
  issueId,
  tab,
  onOpenOwnTab,
  onQuote,
}: {
  issueId: string
  followIn?: HTMLDivElement | null | undefined
  agentName?: string | undefined
  tab?: LiveDiffTabProps['tab'] | undefined
  onOpenOwnTab?: ((issue: string, folder: string, change: CodeChange) => void) | undefined
  onQuote?: ((payload: SidebarQuotePayload) => void) | undefined
}) {
  const data = useWhichData()
  const { answer, problem } = useCodeFolders(issueId)
  const [chosenFolder, setChosenFolder] = useState<string | undefined>(undefined)
  const [against, setAgainst] = useState<Against>('start')
  const folders = agentName === undefined ? answer : answer?.filter(({ crew }) => crew.includes(agentName))
  const folder = tab?.folder !== undefined
    ? folders?.find(({ n }) => n === tab.folder)
    : folders?.find(({ n }) => n === chosenFolder) ?? folders?.[0]

  if (!folders) {
    return problem === undefined
      ? <p className="sfile-loading">Checking work folder…</p>
      : <Empty icon="folder" title="Can’t show the work folder">{problem}</Empty>
  }
  if (!folders.length && agentName !== undefined) {
    return <Empty icon="folder" title="No changes yet"><Words>{`${agentName} has no work folder for ${issueId}.`}</Words></Empty>
  }
  if (!folder && tab) return <Empty icon="folder" title="Work folder unavailable">Open Changes to choose another file.</Empty>
  if (!folder) return <NoFolder issue={issueId} />

  return (
    <SidebarCodeWork
      key={JSON.stringify([data, issueId, folder.n, against])}
      issueId={issueId}
      followIn={followIn}
      tab={tab}
      folders={folders}
      folder={folder}
      against={against}
      onFolder={setChosenFolder}
      onAgainst={setAgainst}
      onOpenOwnTab={onOpenOwnTab}
      onQuote={onQuote}
    />
  )
}

function SidebarCodeWork({
  followIn,
  issueId,
  tab,
  folders,
  folder,
  against,
  onFolder,
  onAgainst,
  onOpenOwnTab,
  onQuote,
}: {
  issueId: string
  followIn?: HTMLDivElement | null | undefined
  tab?: LiveDiffTabProps['tab'] | undefined
  folders: readonly CodeFolder[]
  folder: CodeFolder
  against: Against
  onFolder: (n: string) => void
  onAgainst: (against: Against) => void
  onOpenOwnTab?: ((issue: string, folder: string, change: CodeChange) => void) | undefined
  onQuote?: ((payload: SidebarQuotePayload) => void) | undefined
}) {
  const { crew } = useBasics()
  const { issue } = useIssue(issueId)
  const { look, problem } = useLooks(issueId, folder.n, against)
  const [path, setPath] = useState<string | undefined>(undefined)
  const [follows, setFollows] = useState(false)
  const [side, setSide] = useState<Side>('one')

  // Keep the first file in place when a later save adds one ahead of it.
  if (!tab && path === undefined && look) {
    const opened = first(inOrder(look.files))
    if (opened) setPath(opened.path)
  }

  const openOwn = onOpenOwnTab
    ? (change: CodeChange) => { onOpenOwnTab(issueId, folder.n, change) }
    : undefined
  const handleQuote = onQuote
    ? (req: FileQuoteRequest) => { onQuote({ ...req, issue: issueId, folder: folder.n }) }
    : undefined

  return (
    <CodeTab
      compact
      single={tab && issueId}
      followIn={followIn}
      crew={crew}
      issue={issue}
      folders={folders}
      folder={folder}
      onFolder={onFolder}
      against={against}
      onAgainst={onAgainst}
      look={look}
      problem={problem}
      path={tab?.path ?? path}
      onOpen={(to) => {
        setFollows(false)
        setPath(to)
      }}
      onOpenOwnTab={openOwn}
      follows={follows}
      onFollow={setFollows}
      openIn={<OpenIn id={issueId} folder={folder.n} />}
      open={(change, details) => look && (
        <ReadFile
          id={issueId}
          folder={folder.n}
          against={against}
          change={change}
          {...details}
          highlightLines={tab?.lines}
          look={look}
          side={side}
          onSide={setSide}
          onOpenOwnTab={openOwn}
          onQuote={handleQuote}
          quiet
          forceUnified
        />
      )}
    />
  )
}

export interface LiveDiffTabProps {
  agentName?: string | undefined
  tab: Extract<SideTab, { kind: 'diff' }>
  onQuote?: ((payload: SidebarQuotePayload) => void) | undefined
}

/** Live single-file diff tab ("Open in its own tab" or clicked quote tag). Never shows changes
    for an issue that isn't visible to the current user. */
export function LiveDiffTab({ tab, agentName, onQuote }: LiveDiffTabProps) {
  const calledId = useCalledNow(tab.issue)
  const row = useRow(calledId)
  if (!row) {
    return (
      <div className="sfile-pane">
        <Empty icon="file" title="Can’t show this file">
          <Words>{`${tab.issue} isn’t available here.`}</Words>
        </Empty>
      </div>
    )
  }
  return <IssueChangesBody key={tab.id} issueId={row.id} tab={tab} agentName={agentName} onQuote={onQuote} />
}

// ---------- Gallery / pure wrappers (no store) ----------

export interface GalleryCodeData {
  issueId: string
  folder: CodeFolder
  look: CodeLook
  files: Readonly<Record<string, CodeFile>>
}

/** Pure Changes tab for the gallery, rendering the exact same CodeTab and OpenFile UI. */
export function GalleryChangesTab({
  data,
  initialPath,
  single,
  highlightLines,
  onOpenOwnTab,
  onQuote,
}: {
  data: GalleryCodeData
  initialPath?: string | undefined
  single?: boolean
  highlightLines?: { from: number; to: number } | undefined
  onOpenOwnTab?: ((issue: string, folder: string, change: CodeChange) => void) | undefined
  onQuote?: ((payload: SidebarQuotePayload) => void) | undefined
}) {
  const [path, setPath] = useState<string | undefined>(initialPath ?? first(inOrder(data.look.files))?.path)
  const [against, setAgainst] = useState<Against>('start')
  const [follows, setFollows] = useState(false)
  const [side, setSide] = useState<Side>('one')

  const openOwn = onOpenOwnTab
    ? (change: CodeChange) => { onOpenOwnTab(data.issueId, data.folder.n, change) }
    : undefined

  return (
    <CodeTab
      compact
      single={single ? data.issueId : undefined}
      folders={[data.folder]}
      folder={data.folder}
      onFolder={() => undefined}
      against={against}
      onAgainst={setAgainst}
      look={data.look}
      problem={undefined}
      path={path}
      onOpen={(to) => {
        setFollows(false)
        setPath(to)
      }}
      onOpenOwnTab={openOwn}
      follows={follows}
      onFollow={setFollows}
      openIn={<Button size="snug" onPress={() => undefined}>Open in…</Button>}
      open={(change, details) => {
        const raw = data.files[change.path]
        const shown: CodeFile | undefined =
          raw?.kind === 'hidden' && details.tries > 0
            ? { ...raw, kind: 'text', before: 'PORT=3000\n', now: 'PORT=3000\nAPI_KEY=example-value\n' }
            : raw
        return (
          <OpenFile
            change={change}
            {...details}
            file={shown}
            problem={undefined}
            isShowing={false}
            side={side}
            onSide={setSide}
            onOpenOwnTab={openOwn}
            onQuote={onQuote ? (req) => { onQuote({ ...req, issue: data.issueId, folder: data.folder.n }) } : undefined}
            highlightLines={change.path === (initialPath ?? first(inOrder(data.look.files))?.path) ? highlightLines : undefined}
            quiet
            forceUnified
          />
        )
      }}
    />
  )
}

/** Pure single-file Diff tab for the gallery. */
export function GalleryDiffTab({
  data,
  path,
  highlightLines,
  onQuote,
}: {
  data: GalleryCodeData
  path: string
  highlightLines?: { from: number; to: number } | undefined
  onQuote?: ((payload: SidebarQuotePayload) => void) | undefined
}) {
  return <GalleryChangesTab key={path} single data={data} initialPath={path} highlightLines={highlightLines} onQuote={onQuote} />
}
