import { useMemo, useRef, type ReactNode } from 'react'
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
import { Changes, type Side } from './changes.tsx'
import { first, inOrder, isHidden, nameOf, newest, placeOf } from './files.ts'
import './code.css'

// The Code tab of an issue. It asks for nothing by itself: `screen.tsx` gives it what the store has,
// and the gallery what it made up.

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
  /** Whether the page goes along to the file that was written last. */
  follows: boolean
  onFollow: (follows: boolean) => void
  /** The button that hands the folder to another app. */
  openIn: ReactNode
  /** Draws the open file, below what stands at its top. */
  open: (file: CodeChange, heading: ReactNode) => ReactNode
}

export function CodeTab({ folders, folder, onFolder, against, onAgainst, look, problem, path, onOpen, follows, onFollow, openIn, open }: CodeTabProps) {
  const isSmall = useMedia('(max-width: 1100px)')
  const files = useMemo(() => inOrder(look?.files ?? []), [look])
  const chosen = follows ? newest(files)?.path : path
  // Nobody has chosen yet: the first one that can be read.
  const current = chosen === undefined ? first(files) : files.find((file) => file.path === chosen)
  const picker = isSmall && files.length > 0 && (
    <Picker label="Changed files" none="Choose a file" look="plain" caret width={320} search="Find a file"
      choices={files.map((file) => ({ id: file.path, name: asOneLine(nameOf(file.path)), note: asOneLine([placeOf(file.path), file.how ? did[file.how] : 'May hold passwords'].filter(Boolean).join(' · ')) }))}
      value={current?.path ?? null} onChange={onOpen} />
  )
  return (
    <div className="code">
      <div className="code-tools">
        <Picker<Against> label="Compare changes" none="Compare changes" look="plain" caret choices={comparisons} value={against} onChange={onAgainst} />
        {folders.length > 1 ? (
          <Picker label="Work folder" none="Choose a folder" value={folder.n} onChange={onFolder} caret width={420}
            choices={folders.map(({ n, path: place, crew }) => ({ id: n, name: asOneLine(crew.join(', ')), note: asOneLine(place) }))} />
        ) : <span className="code-who"><AsNamed>{folder.crew.join(', ')}</AsNamed></span>}
        <div className="code-folder"><FolderPath>{folder.path}</FolderPath></div>
        {openIn}
      </div>
      {problem !== undefined && look && <p className="code-message" role="status">{problem} You’re seeing the files as of <When at={look.at} form="at" />.</p>}
      {problem !== undefined && !look && <Empty icon="folder" title="Can’t show this folder">{problem}</Empty>}
      {problem === undefined && !look && <p className="code-message" role="status">Checking files…</p>}
      {look && (
        <div className="code-work">
          {!isSmall && (
            <section className="code-files" aria-label="Files">
              <div className="code-base">
                <strong><AsNamed>{look.branch ?? 'No branch'}</AsNamed></strong>
                <small>{look.compared_with}</small>
              </div>
              <Files files={files} selected={current?.path} onOpen={onOpen} />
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

function Files({ files, selected, onOpen }: { files: readonly CodeChange[]; selected: string | undefined; onOpen: (path: string) => void }) {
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
  return (
    <div className="code-list" ref={around}>
      <Virtualizer layout={ListLayout} layoutOptions={{ estimatedRowSize: 46 }} shouldObserveItemSize>
        <GridList {...lettersAreShortcuts} aria-label="Changed files" data-place="code-files" className="code-rows"
          items={lines} dependencies={[selected]} onAction={(key) => { onOpen(String(key)) }}>
          {({ id, file, head }) => file ? (
            <GridListItem id={id} className="code-row" textValue={asOneLine(`${nameOf(id)}, ${file.how ? did[file.how] : 'may hold passwords'}`)}
              // A line of React Aria passes no `aria-current` on.
              render={(line) => <div {...line} {...(id === selected && { 'aria-current': 'true' })} />}>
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

interface OpenFileProps {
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
}

export function OpenFile({ change, heading, file, problem, onShow, isShowing, side, onSide }: OpenFileProps) {
  const place = placeOf(change.path)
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
      {more}
    </div>
  )
  const section = useRef<HTMLElement>(null)
  // The button that somebody pressed goes. Without this nothing has the focus then.
  const stay = () => { section.current?.focus({ preventScroll: true }) }
  return (
    <section className="code-file" aria-label="File changes" tabIndex={-1} ref={section}>
      {!file || file.kind === 'hidden' ? head(null) : null}
      {problem !== undefined && <p className="code-message" role="status">{problem}</p>}
      {file?.kind === 'hidden' ? (
        <Empty icon="key" title="This file may hold passwords" actions={<Button isPending={isShowing} onPress={() => { stay(); onShow() }}>Show it anyway</Button>}>
          It stays visible until you open another file or leave this tab. Agents may still be able to read it.
        </Empty>
      ) : file ? <Changes {...{ file, head, side, onSide, stay }} /> : problem === undefined && <p className="code-message" role="status">Reading the file…</p>}
    </section>
  )
}
