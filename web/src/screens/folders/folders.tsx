import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Button, IconButton } from '../../parts/button.tsx'
import { Field } from '../../parts/field.tsx'
import { Menu, MenuItem } from '../../parts/menu.tsx'
import { toast } from '../../parts/toast.tsx'
import type { OldVersions, PageChanges } from '../docs/made-of.ts'
import { Versions } from '../docs/versions.tsx'
import '../docs/docs.css'
import { Panes } from '../panes/panes.tsx'
import { useSending } from '../panes/sending.tsx'
import { Refused } from '../said/refused.tsx'
import { Gone } from './gone.tsx'
import { FolderHead } from './head.tsx'
import { KeysFile } from './keys-file.tsx'
import { IsAway, Listing } from './listing.tsx'
import type { Folder, FolderEntry, OpenKeys, OpenNote, OpenTable, OpenText, OutsideChange } from './made-of.ts'
import { Note } from './note.tsx'
import { TableFile } from './table-file.tsx'
import { TextFile } from './text-file.tsx'
import { FolderTree, type Seen } from './tree.tsx'
import { CHANGED, WayBack } from './way-back.tsx'
import { folderOf, waysTo } from './words.ts'
import './folders.css'

/** What is asked of the store for the file that is open. Each is a hook, and is called for one file
    at a time. */
export interface FileHooks {
  /** `needsAbout`: what stands behind "About this note", too. */
  useNote: (path: string, needsAbout: boolean) => OpenNote
  useText: (path: string) => OpenText
  useTable: (path: string) => OpenTable
  /** Asks for nothing before `isShown`. */
  useKeys: (path: string, isShown: boolean) => OpenKeys
  /** What has these words in its name, wherever it lies. `undefined` while it is looked for. Without
      words it asks for nothing. */
  useFound: (words: string) => readonly FolderEntry[] | undefined
  usePageVersions: (page: number, version: number | null) => OldVersions
}

export interface FoldersProps extends FileHooks, PageChanges {
  folder: Folder
  /** What the address names: '' for the folder itself, "Work" or "Work/costs.csv". */
  open: string
  /** What that is. `undefined`: it is looked for. `null`: it isn't there. The folder itself has none. */
  entry: FolderEntry | null | undefined
  /** "What Nonlinear changed here" is open instead. */
  isAtChanges: boolean
  onOpen: (path: string) => void
  seen: Seen
  onLook: (path: string) => void
  changes: readonly OutsideChange[] | undefined
  docsHref: string
  settingsHref: string
  changesHref: string
  hrefOf: (path: string) => string
  /** Makes a note in this folder, and gives back where it is. */
  onNewNote: (folder: string, name: string) => Promise<string>
  /** Opens the Mac's window to choose a folder, and then "Add a folder". */
  onAddFolder: () => Promise<void>
  onShowInFinder: (path: string) => Promise<void>
  /** Asks the Mac which program, and opens the file there. */
  onOpenIn: (path: string) => Promise<void>
  onPutFilesBack: (changes: readonly number[]) => Promise<void>
  onLookAt: (change: number) => void
  onLookAgain: () => Promise<void>
  /** What shows a picture and any other file: the finished page of a file. */
  showFile: (entry: FolderEntry) => ReactNode
  isAboutOpen: boolean
  onAbout: (isOpen: boolean) => void
  crew: readonly string[]
  ownerName: string
  faceOf: (name: string) => string | null
  off?: string | undefined
}

const NEW = 'New note'

/** A folder of the Mac in Docs: what lies in it at the left, and at the right what is open. */
export function Folders(props: FoldersProps) {
  const { folder, open, entry, isAtChanges, onOpen, seen, onLook, changes, docsHref, settingsHref, changesHref, hrefOf, onNewNote, onAddFolder, onShowInFinder, useFound, off } = props
  const [words, setWords] = useState('')
  const found = useFound(words.trim())
  /** The note that was made here last. */
  const [fresh, setFresh] = useState<string | null>(null)
  /** Those that were put in the trash here. */
  const own = useRef(new Set<string>())
  const { send, stateOf } = useSending()
  const [making, adding] = [stateOf('new'), stateOf('add')]
  const now = useRef(open)
  useLayoutEffect(() => {
    now.current = open
  })
  const textOff = off ?? (folder.away ? `Not while the disk “${folder.away.disk}” isn’t here` : folder.write ? undefined : 'First let Nonlinear write here, in the settings of this folder')
  const isFolder = open === '' || entry?.kind === 'folder'
  const steps = [
    { name: 'Docs', href: docsHref },
    { name: 'Folders' },
    { name: folder.name, href: hrefOf('') },
    ...(isAtChanges
      ? [{ name: CHANGED }]
      : open === ''
        ? []
        : [...waysTo(open).map((path) => ({ name: path.slice(path.lastIndexOf('/') + 1), href: hrefOf(path) })), { name: entry?.name ?? open.slice(open.lastIndexOf('/') + 1) }]),
  ]
  const isAtRoot = open === '' && !isAtChanges
  const showInFinder = () => {
    onShowInFinder(isAtChanges ? '' : open).catch((why: unknown) => {
      toast({ text: 'The Finder didn’t show it', note: why instanceof Error ? why.message : 'Try again in a moment.', wrong: true })
    })
  }
  return (
    <div className="screen">
      <div className="screen-inside">
        <FolderHead steps={steps}>
          {isFolder && !isAtChanges && <Button size="snug" href={changesHref}>{CHANGED}</Button>}
          {!folder.away && <Button size="snug" onPress={showInFinder}>Show in Finder</Button>}
          <Menu label="More about this folder" width={230} button={<IconButton icon="more" iconSize={18} label="More about this folder" />}>
            <MenuItem icon="display" href={settingsHref}>Settings of this folder</MenuItem>
          </Menu>
        </FolderHead>
        <Panes>
          <section className="docs-list folder-list" data-behind={!isAtRoot || undefined} aria-label={folder.name}>
            <div className="folder-find">
              <Field label="Find by name" hideLabel placeholder="Find by name" look="medium" value={words} onChange={setWords} />
              <p role="status" className="unseen">{words.trim() !== '' && found && `${String(found.length)} found`}</p>
            </div>
            {/* With little room there is only this, and it has to say that the disk isn't here. */}
            {folder.away && <div className="folder-list-away"><IsAway away={folder.away} onLookAgain={props.onLookAgain} /></div>}
            <FolderTree
              name={folder.name}
              seen={seen}
              onLook={onLook}
              open={isAtChanges ? '' : open}
              isFile={open !== '' && !isFolder}
              onOpen={onOpen}
              found={words.trim() === '' ? undefined : (found ?? [])}
              isOwn={(path) => own.current.has(path)}
            />
            <div className="docs-list-foot">
              {making.problem !== undefined && <Refused what="There is no new note.">{making.problem}</Refused>}
              <Button
                icon="plus"
                off={textOff}
                isPending={making.isSending}
                onPress={() => {
                  const from = open
                  send('new', async () => {
                    const made = await onNewNote(isFolder ? open : folderOf(open), NEW)
                    // Whoever went somewhere else meanwhile stays there.
                    if (now.current !== from) return
                    setFresh(made)
                    onOpen(made)
                  })
                }}
              >
                {NEW}
              </Button>
              {adding.problem !== undefined && <Refused what="No folder was added.">{adding.problem}</Refused>}
              <Button icon="folder" off={off} isPending={adding.isSending} onPress={() => { send('add', onAddFolder) }}>Add a folder…</Button>
            </div>
          </section>
          <div className="docs-open folder-open" tabIndex={-1} data-behind={isAtRoot || undefined}>
            {isAtChanges ? (
              <WayBack changes={changes} onPutBack={props.onPutFilesBack} onLookAt={props.onLookAt} off={textOff} />
            ) : (
              <Opened
                key={isFolder ? 'folder' : (entry?.path ?? open)}
                {...props}
                textOff={textOff}
                isNew={fresh !== null && fresh === open}
                onSeen={() => {
                  setFresh(null)
                }}
                onGone={(path) => {
                  own.current.add(path)
                  if (now.current === path) onOpen(folderOf(path))
                }}
              />
            )}
          </div>
        </Panes>
      </div>
    </div>
  )
}

interface OpenedProps extends FoldersProps {
  textOff: string | undefined
  isNew: boolean
  onSeen: () => void
  /** Somebody here put it in the trash. */
  onGone: (path: string) => void
}

/** What is open, by its kind. */
function Opened(props: OpenedProps) {
  const { folder, open, entry: now, seen, hrefOf, settingsHref, onOpen, onLookAgain, onShowInFinder, onOpenIn, useKeys, useText, useTable, showFile, textOff, off } = props
  // What it was stays known when it goes: somebody may have been writing in it.
  const [was, setWas] = useState(now)
  if (now && (was?.path !== now.path || was.kind !== now.kind || was.name !== now.name)) setWas(now)
  const entry = now === null ? (was ?? null) : now
  const openIn = () => {
    onOpenIn(open).catch((why: unknown) => {
      toast({ text: 'It wasn’t opened', note: why instanceof Error ? why.message : 'Try again in a moment.', wrong: true })
    })
  }
  if (open === '' || entry?.kind === 'folder') {
    return <Listing key={open} {...{ folder, hrefOf, settingsHref, onOpen, onLookAgain }} name={entry?.name ?? folder.name} entries={seen[open]} />
  }
  if (entry === undefined) return <p className="docs-waits" aria-busy="true">Opening the file…</p>
  if (entry === null) return <Gone what="file" />
  if (entry.kind === 'note') return <OpenedNote {...props} entry={entry} />
  if (entry.kind === 'text') return <WithText name={entry.name} path={open} useText={useText} onOpenIn={openIn} off={textOff} />
  if (entry.kind === 'table') return <WithTable name={entry.name} path={open} useTable={useTable} onOpenIn={openIn} off={textOff} />
  if (entry.kind === 'keys') {
    return (
      <KeysFile
        path={open}
        name={entry.name}
        useKeys={useKeys}
        onShowInFinder={() => {
          onShowInFinder(open).catch((why: unknown) => {
            toast({ text: 'The Finder didn’t show it', note: why instanceof Error ? why.message : 'Try again in a moment.', wrong: true })
          })
        }}
        onOpenIn={openIn}
        onClose={() => {
          onOpen(folderOf(open))
        }}
        off={off}
        textOff={textOff}
      />
    )
  }
  return now === null ? <Gone what="file" /> : showFile(entry)
}

interface WithProps {
  name: string
  path: string
  onOpenIn: () => void
  off: string | undefined
}

function WithText({ path, useText, ...rest }: WithProps & Pick<FileHooks, 'useText'>) {
  return <TextFile {...rest} open={useText(path)} />
}

function WithTable({ path, useTable, ...rest }: WithProps & Pick<FileHooks, 'useTable'>) {
  return <TableFile {...rest} open={useTable(path)} />
}

/** Who has the focus once the note is gone: its folder in the list, which is open then, or what is
    open where there is no room for a list. */
const afterNote = () =>
  ['.folder-list [aria-current]', '.folder-list [role=treegrid]', '.folder-open']
    .map((one) => document.querySelector<HTMLElement>(one))
    .find((one) => one?.checkVisibility() === true)

function OpenedNote({ entry, useNote, usePageVersions, onGone, seen, hrefOf, ...props }: OpenedProps & { entry: FolderEntry }) {
  const { path } = entry
  const [isAtVersions, setAtVersions] = useState(false)
  const open = useNote(path, props.isAboutOpen)
  const { page, text, name, writing } = open
  // As in other programs that keep notes: by the name alone, wherever the note lies. The nearest one
  // of what was seen counts, and whoever looks further than that is the server.
  const linked = (to: string) => {
    const all = Object.values(seen).flat().filter((one) => one.kind === 'note' && one.name === to)
    const its = all.find((one) => folderOf(one.path) === folderOf(path)) ?? all[0]
    return its && hrefOf(its.path)
  }
  if (page === undefined) return <p className="docs-waits" aria-busy="true">Opening the note…</p>
  if (page === null) {
    const written = { ...writing.drafts, ...(text.isWritten && { text: { from: '', text: text.value } }), ...(name.isWritten && { name: { from: '', text: name.value } }) }
    const of = (where: string) => (where === 'name' ? name : where === 'text' ? text : undefined)
    return (
      <Gone
        what="note"
        writing={{
          drafts: written,
          write: (where, words) => {
            const field = of(where)
            if (field) field.onChange(words)
            else writing.write(where, words)
          },
          throwAway: (where) => {
            const field = of(where)
            if (field) field.reset()
            else writing.throwAway(where)
          },
        }}
      />
    )
  }
  if (isAtVersions) {
    return (
      <Versions
        page={page.id}
        name={page.name}
        usePageVersions={usePageVersions}
        onPutBack={props.onPutBack}
        onClose={() => {
          setAtVersions(false)
        }}
        pages={linked}
        returnTo={() => document.querySelector<HTMLElement>('.folder-open')}
        ownerName={props.ownerName}
        faceOf={props.faceOf}
        off={props.textOff}
      />
    )
  }
  return (
    <Note
      {...props}
      file={path.slice(path.lastIndexOf('/') + 1)}
      page={page}
      open={open}
      onVersions={() => {
        setAtVersions(true)
      }}
      pages={linked}
      returnTo={afterNote}
      onTrash={async (id) => {
        await props.onTrash(id)
        toast({ text: `“${page.name}” is in the Mac’s trash`, icon: 'trash' })
        onGone(path)
      }}
    />
  )
}
