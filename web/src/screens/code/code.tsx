import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { GridList, GridListItem } from 'react-aria-components/GridList'
import { Virtualizer } from 'react-aria-components/Virtualizer'
import { Ago, When } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { Empty } from '../../parts/empty.tsx'
import { lettersAreShortcuts, useLines } from '../../parts/lines.ts'
import { ListLayout } from '../../parts/list-layout.ts'
import { Words } from '../../parts/long-words.tsx'
import { Picker } from '../../parts/picker.tsx'
import { Switch } from '../../parts/tick.tsx'
import type { Against } from '../../wire/Against.ts'
import type { CodeChange } from '../../wire/CodeChange.ts'
import type { CodeFile } from '../../wire/CodeFile.ts'
import type { CodeFolder } from '../../wire/CodeFolder.ts'
import type { CodeLook } from '../../wire/CodeLook.ts'
import { useMedia } from '../appearance/wear.ts'
import { AsNamed, FolderPath } from '../said/folder-name.tsx'
import { asOneLine } from '../said/folders.ts'
import { Changes, type LineRange, type QuotedLines, type Side } from './changes.tsx'
import { first, inOrder, isHidden, nameOf, newest, placeOf } from './files.ts'
import './code.css'

// The Code tab of an issue and the Changes tab of the chat/room sidebar share this component.
// It asks for nothing by itself: `screen.tsx` and `code-tabs.tsx` give it what the store has,
// and the gallery gives it sample data.

const comparisons = [
  { id: 'start', name: 'Since work began' },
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

export interface CodeTabProps {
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
  /** Opens a changed file in its own sidebar tab (triggered by ⌥-click on a file row or button). */
  onOpenOwnTab?: ((file: CodeChange) => void) | undefined
  /** Whether the page goes along to the file that was written last. */
  follows: boolean
  onFollow: (follows: boolean) => void
  /** The button that hands the folder to another app. */
  openIn: ReactNode
  /** Compact sidebar mode: collapses the file list below 1200px viewport or narrow sidebar width,
      suppresses live-region announcements, and shows "1 of N" beside the file picker. */
  compact?: boolean | undefined
  /** Draws the open file, below what stands at its top. */
  open: (file: CodeChange, heading: ReactNode) => ReactNode
}

export function CodeTab({
  folders,
  folder,
  onFolder,
  against,
  onAgainst,
  look,
  problem,
  path,
  onOpen,
  onOpenOwnTab,
  follows,
  onFollow,
  openIn,
  compact = false,
  open,
}: CodeTabProps) {
  const belowFull = useMedia('(max-width: 1100px)')
  const below1200 = useMedia('(max-width: 1199px)')
  const boxRef = useRef<HTMLDivElement>(null)
  const [boxWidth, setBoxWidth] = useState(0)

  useEffect(() => {
    if (!compact) return
    const el = boxRef.current
    if (!el) return
    const measure = () => { setBoxWidth(el.clientWidth) }
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    measure()
    return () => { observer.disconnect() }
  }, [compact])

  // Below 1,200px of viewport width (or inside a narrow sidebar), only two columns show:
  // the talk and the diff, with changed files folded into the header picker ("1 of 5").
  const isSmall = compact ? below1200 || (boxWidth > 0 && boxWidth < 540) : belowFull
  const files = useMemo(() => inOrder(look?.files ?? []), [look])
  const chosen = follows ? newest(files)?.path : path
  // Nobody has chosen yet: the first one that can be read.
  const current = chosen === undefined ? first(files) : files.find((file) => file.path === chosen)
  const currentIndex = current ? files.findIndex((file) => file.path === current.path) : -1
  const countLabel = currentIndex >= 0 && files.length > 0 ? `${String(currentIndex + 1)} of ${String(files.length)}` : undefined

  const picker = isSmall && files.length > 0 && (
    <span className="code-picker-wrap">
      <Picker
        label="Changed files"
        none="Choose a file"
        look="plain"
        caret
        width={320}
        search="Find a file"
        choices={files.map((file) => ({
          id: file.path,
          name: asOneLine(nameOf(file.path)),
          note: asOneLine([placeOf(file.path), file.how ? did[file.how] : 'May hold passwords'].filter(Boolean).join(' · ')),
        }))}
        value={current?.path ?? null}
        onChange={onOpen}
      />
      {countLabel !== undefined && <span className="code-of">{countLabel}</span>}
    </span>
  )
  const statusRole = compact ? undefined : 'status'

  return (
    <div ref={boxRef} className={compact ? 'code code-compact' : 'code'}>
      <div className="code-tools">
        <Picker<Against> label="Compare changes" none="Compare changes" look="plain" caret choices={comparisons} value={against} onChange={onAgainst} />
        {folders.length > 1 ? (
          <Picker
            label="Work folder"
            none="Choose a folder"
            value={folder.n}
            onChange={onFolder}
            caret
            width={420}
            choices={folders.map(({ n, path: place, crew }) => ({ id: n, name: asOneLine(crew.join(', ')), note: asOneLine(place) }))}
          />
        ) : (
          <span className="code-who"><AsNamed>{folder.crew.join(', ')}</AsNamed></span>
        )}
        <div className="code-folder"><FolderPath>{folder.path}</FolderPath></div>
        {openIn}
      </div>
      {problem !== undefined && look && (
        <p className="code-message" role={statusRole}>{problem} You’re seeing the files as of <When at={look.at} form="at" />.</p>
      )}
      {problem !== undefined && !look && <Empty icon="folder" title="Can’t show this folder">{problem}</Empty>}
      {problem === undefined && !look && <p className="code-message" role={statusRole}>Checking files…</p>}
      {look && (
        <div className="code-work">
          {!isSmall && (
            <section className="code-files" aria-label="Files">
              <div className="code-base">
                <strong><AsNamed>{look.branch ?? 'No branch'}</AsNamed></strong>
                <small>{look.compared_with}</small>
              </div>
              <Files files={files} selected={current?.path} onOpen={onOpen} onOpenOwnTab={onOpenOwnTab} />
              {look.more > 0 && <p className="code-message">{look.more.toLocaleString('en-US')} more files aren’t listed.</p>}
              {files.length > 0 && (
                <div className="code-follow">
                  {/* Whoever turns it off stays at the file that is open. */}
                  <Switch label="Follow along" isSelected={follows} onChange={(on) => { if (on || !current) onFollow(on); else onOpen(current.path) }} />
                  <small>Opens each file as it’s saved.</small>
                </div>
              )}
            </section>
          )}
          {current ? open(current, isSmall ? picker : <h2><AsNamed>{nameOf(current.path)}</AsNamed></h2>)
            : files.length === 0 ? (
              <Empty icon="file" title="No changes yet">Files appear here as soon as they’re saved.</Empty>
            ) : (
              <section className="code-file" aria-label="File changes">
                {isSmall && <div className="code-name">{picker}</div>}
                <Empty icon="file" title="No changes in this file"><Words>{`${asOneLine(nameOf(chosen ?? ''))} matches the version you’re comparing with. Choose another file.`}</Words></Empty>
              </section>
            )}
        </div>
      )}
    </div>
  )
}

function Files({
  files,
  selected,
  onOpen,
  onOpenOwnTab,
}: {
  files: readonly CodeChange[]
  selected: string | undefined
  onOpen: (path: string) => void
  onOpenOwnTab?: ((file: CodeChange) => void) | undefined
}) {
  const around = useRef<HTMLDivElement>(null)
  const shown = useMemo(() => [{ id: 'code-files', keys: files.map(({ path }) => path) }], [files])
  useLines({ around, shown, isOwn: () => false })
  // The heads are lines of the same list. No path ends in a slash, so none is called like a head.
  const lines = useMemo(() => files.flatMap((file, at): { id: string; file?: CodeChange; head?: string }[] => {
    const headOf = (one: CodeChange | undefined) => one && (isHidden(one) ? 'May hold passwords' : placeOf(one.path))
    const head = headOf(file)
    const line = { id: file.path, file }
    return head === headOf(files[at - 1]) || !head ? [line] : [{ id: `${head}/`, head }, line]
  }), [files])
  const altClickRef = useRef<string | null>(null)
  return (
    <div className="code-list" ref={around}>
      <Virtualizer layout={ListLayout} layoutOptions={{ estimatedRowSize: 46 }} shouldObserveItemSize>
        <GridList
          {...lettersAreShortcuts}
          aria-label="Changed files"
          data-place="code-files"
          className="code-rows"
          items={lines}
          dependencies={[selected, onOpenOwnTab]}
          onAction={(key) => {
            const id = String(key)
            if (altClickRef.current === id) {
              altClickRef.current = null
              return
            }
            onOpen(id)
          }}
        >
          {({ id, file, head }) => file ? (
            <GridListItem
              id={id}
              className="code-row"
              textValue={asOneLine(`${nameOf(id)}, ${file.how ? did[file.how] : 'may hold passwords'}`)}
              // A line of React Aria passes no `aria-current` on.
              render={(line) => (
                <div
                  {...line}
                  {...(id === selected && { 'aria-current': 'true' })}
                  onClickCapture={onOpenOwnTab ? (event) => {
                    if (!event.altKey) return
                    event.preventDefault()
                    event.stopPropagation()
                    altClickRef.current = id
                    onOpenOwnTab(file)
                  } : undefined}
                />
              )}
            >
              <strong><AsNamed>{nameOf(id)}</AsNamed></strong>
              {file.how ? (
                <small>{did[file.how]}{file.at !== null && <>, <Ago at={file.at} short /></>}</small>
              ) : placeOf(id) !== '' && <small><AsNamed>{placeOf(id)}</AsNamed></small>}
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

export interface OpenFileProps {
  change: CodeChange
  /** The name of the file, or what chooses one. */
  heading: ReactNode
  /** Nothing until the first answer. */
  file: CodeFile | undefined
  problem: string | undefined
  /** The owner wants to see a file that may hold passwords. */
  onShow: () => void
  isShowing: boolean
  side: Side
  onSide: (side: Side) => void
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
}

export function OpenFile({
  change,
  heading,
  file,
  problem,
  onShow,
  isShowing,
  side,
  onSide,
  onOpenOwnTab,
  onQuote,
  highlightLines,
  quiet = false,
  forceUnified = false,
}: OpenFileProps) {
  const place = placeOf(change.path)
  const ownTabButton = onOpenOwnTab && (
    <Button size="snug" look="quiet" onPress={() => { onOpenOwnTab(change) }}>Open in its own tab</Button>
  )
  const head = (more: ReactNode) => (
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
        {ownTabButton}
        {more}
      </div>
    </div>
  )
  const section = useRef<HTMLElement>(null)
  // The button that somebody pressed goes. Without this nothing has the focus then.
  const stay = () => { section.current?.focus({ preventScroll: true }) }
  const statusRole = quiet ? undefined : 'status'

  return (
    <section className="code-file" aria-label="File changes" tabIndex={-1} ref={section}>
      {!file || file.kind === 'hidden' ? head(null) : null}
      {problem !== undefined && <p className="code-message" role={statusRole}>{problem}</p>}
      {file?.kind === 'hidden' ? (
        <Empty icon="key" title="This file may hold passwords" actions={<Button isPending={isShowing} onPress={() => { stay(); onShow() }}>Show it anyway</Button>}>
          It stays visible until you open another file or leave this tab. Agents may still be able to read it.
        </Empty>
      ) : file ? (
        <Changes
          {...{ file, head, side, onSide, stay, highlightLines, forceUnified }}
          onQuote={onQuote ? (quoted) => {
            onQuote({ ...quoted, path: change.path, was: change.was, serverFlagged: change.how === null })
          } : undefined}
        />
      ) : problem === undefined && <p className="code-message" role={statusRole}>Reading the file…</p>}
    </section>
  )
}
