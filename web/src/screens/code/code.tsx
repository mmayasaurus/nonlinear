import { usePaneSize } from '../../parts/panes/active.ts'
import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { GridList, GridListItem } from 'react-aria-components/GridList'
import { Virtualizer } from 'react-aria-components/Virtualizer'
import { Portrait } from '../../icons/portraits.tsx'
import { Field } from '../../parts/field.tsx'
import { useGoesAway } from '../../parts/hanging.ts'
import { Markdown } from '../../parts/markdown.tsx'
import { WhileHere } from '../../parts/while-here.tsx'
import { Ago, useClock, When } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { Empty } from '../../parts/empty.tsx'
import { lettersAreShortcuts, useLines } from '../../parts/lines.ts'
import { ListLayout } from '../../parts/list-layout.ts'
import { Words } from '../../parts/long-words.tsx'
import { Picker } from '../../parts/picker.tsx'
import { Switch } from '../../parts/tick.tsx'
import type { CrewView } from '../../wire/CrewView.ts'
import type { IssueView } from '../../wire/IssueView.ts'
import type { Against } from '../../wire/Against.ts'
import type { CodeChange } from '../../wire/CodeChange.ts'
import type { CodeFile } from '../../wire/CodeFile.ts'
import type { CodeFolder } from '../../wire/CodeFolder.ts'
import type { CodeLook } from '../../wire/CodeLook.ts'
import { useMedia } from '../appearance/wear.ts'
import { AsNamed, FolderPath } from '../said/folder-name.tsx'
import { asOneLine, lastOf } from '../said/folders.ts'
import { Changes, WithoutLines, readingIn, type LineRange, type NotesHere, type QuotedLines, type Side, type ThreadsHere } from './changes.tsx'
import { first, inOrder, isHidden, nameOf, newest, placeOf } from './files.ts'
import { countOf } from './notes.tsx'
import type { CodeNotes } from './use-notes.tsx'
import './code.css'

// The Code tab of an issue. It asks for nothing by itself: `screen.tsx` gives it what the store has,
// and the gallery what it made up.

const comparisons = [
  { id: 'start', name: 'Since the work began' },
  { id: 'last_commit', name: 'Since the last commit' },
] as const

const did = { changed: 'Modified', new: 'Added', gone: 'Deleted', renamed: 'Renamed', unfinished: 'Merge conflict' }

/** An issue that nobody has worked on in a folder. */
export function NoFolder({ issue }: { issue: string }) {
  return (
    <Empty icon="folder" title="No work folder yet">
      Open an agent in your project’s Git folder and ask it to work on {issue}. Its changes will appear here as it saves them.
    </Empty>
  )
}

export interface Details {
  heading: ReactNode
  summary: ReactNode
  writer: string | undefined
  comparedWith: string
  tries: number
  onShow: () => void
}

export interface CodeTabProps {
  compact?: boolean
  /** A sidebar with an issue picker or a pin has its own first row. */
  followIn?: HTMLDivElement | null | undefined
  /** A single-file tab keeps the issue and comparison in place of the list. */
  single?: string | undefined
  onOpenOwnTab?: ((file: CodeChange) => void) | undefined
  crew?: readonly CrewView[]
  issue?: Pick<IssueView, 'claim' | 'comments'> | undefined
  /** All folders of the issue, the newest work first. */
  folders: readonly CodeFolder[]
  folder: CodeFolder
  onFolder: (n: string) => void
  against: Against
  onAgainst: (against: Against) => void
  /** What the last look found. It stays while the folder can't be read. */
  look: CodeLook | undefined
  /** Why there is nothing newer. */
  problem: string | undefined
  /** The file that somebody chose. */
  path: string | undefined
  onOpen: (path: string) => void
  /** Whether the page goes along to the file that was written last. */
  follows: boolean
  onFollow: (follows: boolean) => void
  /** The issue can also open an unchanged file, or a draft whose file is gone. */
  editor?: ReactNode
  /** The buttons of the work folder. */
  openIn: ReactNode
  /** What runs in the work folder, below the files. */
  below?: ReactNode
  /** The notes on the code, for those pages that show them. `aside` takes the place of the list of files. */
  notes?: Pick<CodeNotes, 'count' | 'countIn' | 'isListed' | 'list' | 'waits'> & { missing?: string | undefined; aside?: ReactNode; loose?: ReactNode; lost?: ReactNode } | undefined
  /** Draws the open file, below what stands at its top. */
  open: (file: CodeChange, details: Details) => ReactNode
}

export function CodeTab({ compact = false, followIn, single, onOpenOwnTab, issue, crew, folders, folder, onFolder, against, onAgainst, look, problem, path, onOpen, follows, onFollow, openIn, editor, open, notes, below }: CodeTabProps) {
  const box = useGoesAway<HTMLDivElement>()
  const narrow = useMedia(compact ? '(max-width: 1199px)' : '(max-width: 1100px)')
  const [smallPane, setSmallPane] = useState(false)
  useEffect(() => {
    const element = box.current
    if (!compact || !element || single) return
    const observer = new ResizeObserver(() => { setSmallPane(element.clientWidth < 540) })
    observer.observe(element)
    return () => { observer.disconnect() }
  }, [box, compact, single])
  const pane = usePaneSize()
  const isSmall = (pane ? pane.width <= (compact ? 1199 : 1100) : narrow) || (compact && smallPane)
  const statusRole = compact ? undefined : 'status'
  const files = useMemo(() => inOrder(look?.files ?? []), [look])
  const latest = newest(files)
  const chosen = follows ? latest?.path : path
  const current = chosen === undefined ? first(files) : files.find((file) => file.path === chosen) ?? files.find((file) => file.was === chosen)
  const waits = notes?.waits(current)
  const [query, search] = useState('')
  const matches = useMemo(() => {
    const word = query.trim().toLowerCase()
    return word ? files.filter((file) => asOneLine(file.path).toLowerCase().includes(word)) : files
  }, [files, query])

  // Both reveal buttons grant access only for this visit to this file. Never keep it in history.
  const key = (file: CodeChange) => JSON.stringify([folder.n, against, file.path, file.was, isHidden(file)])
  const currentKey = current && key(current)
  const [shown, reveal] = useState<{ key: string; tries: number }>()
  if (shown && shown.key !== currentKey) reveal(undefined)
  const show = (file: CodeChange) => {
    onOpen(file.path)
    const forFile = key(file)
    reveal((last) => ({ key: forFile, tries: last?.key === forFile ? last.tries + 1 : 1 }))
  }

  // Only the agent’s own words can explain a change. A file note is more specific than the
  // resolution, even if the agent finished the issue later.
  const explained = useMemo(() => {
    const byPath = new Map<string, { by: string; text: string }>()
    let resolution
    for (const comment of issue?.comments ?? []) {
      if (comment.outside || comment.author_is_person || !folder.crew.includes(comment.author)) continue
      const note = /^What this does \((.+)\):\s*([^]*)$/.exec(comment.body)
      if (note?.[1] && note[2]) byPath.set(note[1], { by: comment.author, text: note[2] })
      if (comment.kind === 'resolution' && folders.length === 1) {
        resolution = { by: comment.author, at: comment.at, text: comment.body.split('\n\n', 1)[0] }
      }
    }
    return { byPath, resolution }
  }, [issue, folder, folders.length])
  const fallback = explained.resolution
  const summary = current && (explained.byPath.get(current.path) ?? (fallback && fallback.at >= (current.at ?? 0) ? fallback : undefined))

  const claim = issue?.claim
  const working = claim && !claim.running_quiet && folder.crew.includes(claim.crew) ? claim : undefined
  const active = useClock((now) => working && latest?.at != null && latest.at >= working.since &&
    latest.at <= (look?.at ?? 0) && now - latest.at < 10_000 && now < working.ends_at && problem === undefined ? latest.path : '')
  const author = (file: CodeChange) => working && file.at !== null && file.at >= working.since ? working.crew : explained.byPath.get(file.path)?.by
  const portrait = (name: string | undefined) => name && <Portrait name={name} face={crew?.find((one) => one.name === name)?.portrait} size={22} />

  const comparison = <Picker<Against> label="Compare changes" none="Compare changes" look="plain" caret choices={comparisons} value={against} onChange={onAgainst} />
  const follow = files.length > 0 && (
    <WhileHere className="code-follow">
      <Switch label="Follow along" isSelected={follows} onChange={(on) => { if (on || !current) onFollow(on); else onOpen(current.path) }} />
      {!compact && !isSmall && <small>Opens each file as it’s saved.</small>}
    </WhileHere>
  )
  const picker = !single && isSmall && files.length > 0 && (
    <WhileHere className="code-picker">
      <Picker label="Changed files" none="Choose a file" look="plain" caret width={320} search="Find a file"
        choices={files.map((file) => ({
          id: file.path, name: asOneLine(nameOf(file.path)),
          note: asOneLine([placeOf(file.path), file.how ? did[file.how] : 'May hold passwords', author(file), active === file.path && 'writing now'].filter(Boolean).join(' · ')),
        }))}
        value={current?.path ?? null} onChange={onOpen} />
      {current && <small>{files.indexOf(current) + 1} of {files.length}</small>}
    </WhileHere>
  )
  return (
    <div className="code" ref={box} data-small={isSmall || undefined}>
      {compact && !single && <div className="code-bar">
        <div className="code-compare">
          {comparison}
          {followIn ? createPortal(follow, followIn) : follow}
        </div>
        {picker}
      </div>}
      <div className="code-work">
        {!single && !(compact && isSmall) && !notes?.aside && <section className="code-files" aria-label="Files">
          <div className="code-base">
            {!compact && comparison}
            {!isSmall && <Field label="Find a file" hideLabel placeholder="Find a file" icon="search" look="medium" value={query} onChange={search} />}
          </div>
          {!compact && picker}
          {!isSmall && query.trim() !== '' && matches.length === 0 && look && <p className="code-message" role={statusRole}>No matching files in this list.</p>}
          {!isSmall && <Files files={matches} selected={current?.path} onOpen={onOpen} onShow={show} countIn={notes?.countIn} {...{ active, author, portrait, onOpenOwnTab }} />}
          {!isSmall && look && look.more > 0 && <p className="code-message">{look.more.toLocaleString('en-US')} more {look.more === 1 ? 'file isn’t' : 'files aren’t'} listed.</p>}
          {!compact && follow}
        </section>}
        <div className="code-main">
          {single ? (
            <div className="scode-head-bar">
              <span className="scode-issue-label"><Words>{single}</Words></span>
              {comparison}
            </div>
          ) : <div className="code-tools">
            {folders.length > 1 ? (
              <Picker label="Work folder" none="Choose a folder" value={folder.n} onChange={onFolder} caret width={420}
                choices={folders.map(({ n, path: place, crew }) => ({ id: n, name: asOneLine(crew.join(', ')), note: asOneLine(place) }))} />
            ) : <span className="code-who"><AsNamed>{folder.crew.join(', ')}</AsNamed></span>}
            {compact ? (
              <div className="code-folder code-folder-short" title={asOneLine(folder.path)}>
                <span aria-hidden="true"><AsNamed>{lastOf(folder.path)}</AsNamed></span>
                <span className="unseen"><FolderPath>{folder.path}</FolderPath></span>
              </div>
            ) : <div className="code-folder"><FolderPath>{folder.path}</FolderPath></div>}
            {look && <div className="code-branch"><strong><AsNamed>{look.branch ?? 'No branch'}</AsNamed></strong><small>{look.compared_with}</small></div>}
            {notes && <Button size="snug" icon="comment" data-lists-notes="" aria-expanded={notes.isListed} onPress={() => { notes.list(!notes.isListed) }}>{countOf(notes.count)}</Button>}
            {openIn}
          </div>}
          <div className="pane-lost">{notes?.lost}</div>
          {notes?.missing && <p role="status"><Words>{notes.missing}</Words></p>}
          {waits && <WhileHere className="scode-mark-bar" returnTo={readingIn}><small>{waits.says}</small><Button size="snug" onPress={waits.does}>{waits.act}</Button></WhileHere>}
          {problem !== undefined && look && <p className="code-message" role={statusRole}>{problem} You’re seeing the files as of <When at={look.at} form="at" />.</p>}
          {editor ?? <>
          {problem !== undefined && !look && <Empty icon="folder" title="Can’t show this folder">{problem}</Empty>}
          {/* A note can be read and answered wherever its file went. */}
          {!current && (look || problem !== undefined) && notes?.loose}
          {problem === undefined && !look && <p className="code-message" role={statusRole}>Checking files…</p>}
          {look && (current ? <Fragment key={currentKey}>{open(current, {
            heading: (single || !isSmall) && <h2><AsNamed>{nameOf(current.path)}</AsNamed></h2>,
            summary: summary?.text && <div className="code-summary">{portrait(summary.by)}<div><strong>What this does</strong><Markdown text={summary.text} /></div></div>,
            writer: active === current.path ? author(current) : undefined,
            comparedWith: look.compared_with, tries: shown?.tries ?? 0, onShow: () => { show(current) },
          })}</Fragment> : files.length === 0 ? (
            <Empty icon="file" title="No changes yet">Files appear here as soon as they’re saved.</Empty>
          ) : look.more > 0 ? (
            <Empty icon="file" title="File isn’t listed"><Words>{`Only some changed files are shown. Check the work folder for ${asOneLine(nameOf(chosen ?? ''))}.`}</Words></Empty>
          ) : (
            <Empty icon="file" title="No changes in this file"><Words>{`${asOneLine(nameOf(chosen ?? ''))} matches the version you’re comparing with. Choose another file.`}</Words></Empty>
          ))}
          </>}
        </div>
        {notes?.aside}
      </div>
      {below}
    </div>
  )
}

function Files({ files, selected, onOpen, onShow, countIn, active, author, portrait, onOpenOwnTab }: {
  onOpenOwnTab: CodeTabProps['onOpenOwnTab']
  files: readonly CodeChange[]
  selected: string | undefined
  onOpen: (path: string) => void
  onShow: (file: CodeChange) => void
  countIn: ((file: CodeChange) => number) | undefined
  active: string
  author: (file: CodeChange) => string | undefined
  portrait: (name: string | undefined) => ReactNode
}) {
  const around = useRef<HTMLDivElement>(null)
  const shown = useMemo(() => [{ id: 'code-files', keys: files.map(({ path }) => path) }], [files])
  useLines({ around, shown, isOwn: () => false })
  // The heads are lines of the same list. No path ends in a slash, so none is called like a head.
  const lines = useMemo(() => files.flatMap((file, at): { id: string; file?: CodeChange; head?: string }[] => {
    const headOf = (one: CodeChange | undefined) => one && (isHidden(one) ? '/' : placeOf(one.path))
    const head = headOf(file)
    const line = { id: file.path, file }
    return head === headOf(files[at - 1]) || !head ? [line] : [{ id: `${head}/`, head: head === '/' ? 'May hold passwords' : head }, line]
  }), [files])
  return (
    <div className="code-list" ref={around}>
      <Virtualizer layout={ListLayout} layoutOptions={{ estimatedRowSize: 46 }} shouldObserveItemSize>
        <GridList {...lettersAreShortcuts} aria-label="Changed files" data-place="code-files" className="code-rows"
          items={lines} dependencies={[selected, active, author, portrait, onShow, countIn, onOpenOwnTab]} onAction={(key) => { onOpen(String(key)) }}>
          {({ id, file, head }) => file ? (
            <GridListItem id={id} className="code-row" textValue={asOneLine(`${nameOf(id)}, ${file.how ? did[file.how] : 'may hold passwords'}`)}
              // A line of React Aria passes no `aria-current` on.
              render={(line) => (
                <div {...line} {...(id === selected && { 'aria-current': 'true' })}
                  onClickCapture={onOpenOwnTab ? (event) => {
                    if (!event.altKey) return
                    event.preventDefault()
                    event.stopPropagation()
                    onOpenOwnTab(file)
                  } : undefined} />
              )}>
              {portrait(author(file))}
              <div className="code-entry">
                <strong><AsNamed>{nameOf(id)}</AsNamed></strong>
                {file.how ? (
                  <small>{active === id ? <span className="code-active">Writing now</span> : <>{did[file.how]}{file.at !== null && <>, <Ago at={file.at} short /></>}</>}</small>
                ) : placeOf(id) !== '' && <small><AsNamed>{placeOf(id)}</AsNamed></small>}
              </div>
              {countIn && countIn(file) > 0 && <small className="code-count">{countOf(countIn(file))}</small>}
              {!file.how && <Button size="small" look="plain" label={`Show file anyway, ${asOneLine(id)}`} onPress={() => { onShow(file) }}>Show file anyway</Button>}
            </GridListItem>
          ) : (
            <GridListItem id={id} isDisabled className="code-place" textValue={asOneLine(head ?? '')}><AsNamed>{head ?? ''}</AsNamed></GridListItem>
          )}
        </GridList>
      </Virtualizer>
    </div>
  )
}

export interface FileQuoteRequest extends QuotedLines {
  path: string
  was: string | null
  /** True when the server flagged this file as potentially holding passwords. */
  serverFlagged: boolean
}

export interface OpenFileProps extends Details {
  threads?: ThreadsHere | undefined
  onEdit?: () => void
  /** Opens this file in its own sidebar tab. */
  onOpenOwnTab?: ((change: CodeChange) => void) | undefined
  /** Quotes marked lines or this file into the chat beside it. */
  onQuote?: ((quote: FileQuoteRequest) => void) | undefined
  /** Lines to unfold, mark, and scroll into view. */
  highlightLines?: LineRange | undefined
  /** Suppresses live regions when rendered inside the sidebar beside a talk. */
  quiet?: boolean | undefined
  /** Forces unified diff mode (for sidebar tabs). */
  forceUnified?: boolean | undefined
  change: CodeChange
  /** Nothing until the first answer. */
  file: CodeFile | undefined
  problem: ReactNode
  isShowing: boolean
  notes?: NotesHere | undefined
  side: Side
  onSide: (side: Side) => void
}

export function OpenFile({ change, heading, file, problem, onShow, isShowing, side, onSide, summary, writer, comparedWith,
  tries, onEdit, onOpenOwnTab, onQuote, highlightLines, quiet, forceUnified, notes, threads }: OpenFileProps) {
  const place = placeOf(change.path)
  const statusRole = quiet ? undefined : 'status'
  const hidden = file?.kind === 'hidden' || (isHidden(change) && (!file || tries === 0))
  // Permission to read a hidden file lasts for this visit. It never grants permission to quote it.
  const restricted = isHidden(change) || tries > 0
  const head = (more: ReactNode) => !onOpenOwnTab && !heading && !more && !place && !change.was ? null : (
    <div className="code-name">
      <div className="code-title">
        {heading}
        {(place !== '' || change.was !== null) && (
          <small>
            {change.was === null ? <AsNamed>{place}</AsNamed> : <>Renamed from <AsNamed>{change.was}</AsNamed></>}
          </small>
        )}
      </div>
      <div className="code-name-acts">
        {onOpenOwnTab && <Button size="snug" look="quiet" onPress={() => { onOpenOwnTab(change) }}>Open in its own tab</Button>}
        {onEdit && !restricted && file?.now != null && (file.kind === 'text' || file.kind === 'generated') && <Button size="snug" onPress={onEdit}>Edit</Button>}
        {more}
      </div>
    </div>
  )
  const section = useGoesAway<HTMLElement>()
  // The button that somebody pressed goes. Without this nothing has the focus then.
  const stay = () => { section.current?.focus({ preventScroll: true }) }
  return (
    <section className="code-file" aria-label="File changes" tabIndex={-1} ref={section}>
      {!file || hidden ? head(null) : null}
      {problem !== undefined && <p className="code-message" role={statusRole}>{problem}</p>}
      {!hidden && !file && problem !== undefined && threads?.draw(threads.places)}
      {notes && (restricted || hidden || (!file && problem !== undefined)) && <WithoutLines notes={notes} />}
      {hidden ? (
        <Empty icon="key" title="This file may hold passwords" actions={<Button isPending={isShowing} onPress={() => { stay(); onShow() }}>Show file anyway</Button>}>
          It stays visible until you open another file or leave this tab. Agents may still be able to read it.
        </Empty>
      ) : file ? (
        <Changes {...{ file, head, side, onSide, stay, writer, comparedWith, forceUnified, threads }} path={change.path}
          summary={restricted ? null : summary}
          notes={restricted ? undefined : notes}
          highlightLines={restricted ? undefined : highlightLines}
          onQuote={!restricted && onQuote ? (quoted) => {
            onQuote({ ...quoted, path: change.path, was: change.was, serverFlagged: isHidden(change) })
          } : undefined} />
      ) : problem === undefined && <p className="code-message" role={statusRole}>Reading the file…</p>}
    </section>
  )
}
