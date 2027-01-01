import { activeScreen } from '../../parts/panes/active.ts'
import { Destinations } from '../../parts/actions/actions.tsx'
import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Button, IconButton } from '../../parts/button.tsx'
import { Field } from '../../parts/field.tsx'
import { useGoesAway } from '../../parts/hanging.ts'
import { Menu, MenuItem, MenuRule } from '../../parts/menu.tsx'
import { useThrowAway } from '../../parts/thrown-away.ts'
import { toast } from '../../parts/toast.tsx'
import type { OldVersions, PageChanges } from '../docs/made-of.ts'
import { Versions } from '../docs/versions.tsx'
import '../docs/docs.css'
import { plainName } from '../files/kinds.ts'
import { Panes } from '../panes/panes.tsx'
import { useSending } from '../panes/sending.tsx'
import { Refused } from '../said/refused.tsx'
import { Gone } from './gone.tsx'
import { FolderHead } from './head.tsx'
import { KeysFile } from './keys-file.tsx'
import { More } from '../../parts/long-list.tsx'
import { IsAway, Listing } from './listing.tsx'
import type { Folder, FolderEntry, OpenKeys, OpenNote, OpenTable, OpenText, OutsideChange } from './made-of.ts'
import { Note } from './note.tsx'
import { isNowhere, toList, toOpen } from './places.ts'
import { TableFile } from './table-file.tsx'
import { TextFile } from './text-file.tsx'
import { FolderTree, type Seen } from './tree.tsx'
import { CHANGED, WayBack } from './way-back.tsx'
import { folderOf, plainEntry, waysTo } from './words.ts'
import { hasWrittenKeys } from './written-keys.ts'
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
  useFound: (words: string) => readonly FolderEntry[] | { matches: readonly FolderEntry[]; onMore: () => Promise<void> } | string | undefined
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
  /** Looks into a folder. What is in it comes with `seen`. It is asked for once somebody unfolds it, or
      opens it, or opens something in it. Also while its disk is away: then what was seen last comes,
      or a no in words. */
  onLook: (path: string) => Promise<void>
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
type ReadProps = Pick<FoldersProps, 'changesHref' | 'isAtChanges' | 'folder' | 'open' | 'entry' | 'onOpen' | 'seen' | 'onLook' | 'docsHref' | 'settingsHref' | 'hrefOf' | 'onAddFolder' | 'onLookAgain' | 'off' | 'useFound'> & {
  read: ReactNode
  newFile?: ((parent: string) => ReactNode) | undefined
  different?: boolean
  onMore?: (() => void) | undefined
  onUnfold: (paths: ReadonlySet<string>) => void
  onShowInFinder?: (path: string) => Promise<void>
  onOpenIn?: (() => void) | undefined
}

export function Folders(props: FoldersProps | ReadProps) {
  const live = 'read' in props
  const { isAtChanges } = props
  const { folder: given, open, entry: its, onOpen, seen: all, docsHref, settingsHref, hrefOf, onAddFolder, onShowInFinder, useFound, off } = props
  const folder = useMemo(() => plainEntry(given), [given])
  const seen = useMemo(() => Object.fromEntries(Object.entries(all).map(([path, some]) => [path, some.map(plainEntry)])), [all])
  const entry = useMemo(() => (its ? plainEntry(its) : its), [its])
  // "Add a folder" comes in its place. The whole window has the focus then, as for any other page.
  const box = useGoesAway<HTMLDivElement>()
  const [words, setWords] = useState('')
  const result = useFound(words.trim())
  const paged = typeof result === 'object' && 'matches' in result
  const hits = paged ? result.matches : result
  const found = useMemo(() => typeof hits === 'string' ? undefined : hits?.map(plainEntry), [hits])
  /** The note that was made here last. */
  const [fresh, setFresh] = useState<string | null>(null)
  /** Those that were put in the trash here. */
  const own = useRef(new Set<string>())
  const { send, stateOf } = useSending()
  const moreNames = `more ${words.trim()}`
  const notFound = stateOf(moreNames).problem
  const [making, adding] = [stateOf('new'), stateOf('add')]
  const now = useRef(open)
  useLayoutEffect(() => {
    now.current = open
  })
  const textOff = off ?? (folder.away ? `Reconnect “${folder.away.disk}” first` : folder.write ? undefined : 'Choose Read and write in Folder settings first.')
  const isFolder = open === '' || entry?.kind === 'folder'
  /** The folder that somebody unfolded last. What is wrong with one that is open stands at the right. */
  const [unfolded, setUnfolded] = useState<string | null>(null)
  /** Why a folder wasn't looked into, by its path. */
  const [refused, setRefused] = useState<Readonly<Record<string, string>>>({})
  const isAway = folder.away !== null
  const isAwayNow = useRef(isAway)
  useLayoutEffect(() => {
    isAwayNow.current = isAway
  }, [isAway])
  const look = (path: string) => {
    const said = (why?: string) => {
      setRefused((before) => ({ ...Object.fromEntries(Object.entries(before).filter(([one]) => one !== path)), ...(why !== undefined && { [path]: why }) }))
    }
    send(`look ${path}`, () => {
      said()
      return props.onLook(path).catch((why: unknown) => {
        // A no from while the disk was away, and it is back since then.
        if (isAway && !isAwayNow.current) return props.onLook(path)
        throw why
      }).catch((why: unknown) => {
        said(why instanceof Error && why.message ? why.message : 'Try again in a moment.')
      })
    })
  }
  const notUnfolded = unfolded === null || unfolded === open || !Object.hasOwn(refused, unfolded) ? undefined : refused[unfolded]
  // What is open, and all around it: the list is unfolded down to there.
  const needed = JSON.stringify(['', ...waysTo(open), ...(isFolder && open !== '' ? [open] : [])].filter((path) => !Object.hasOwn(all, path)))
  const lookInto = useEffectEvent(look)
  useEffect(() => {
    if (off === undefined) for (const path of JSON.parse(needed) as string[]) lookInto(path)
  }, [needed, off])
  // As long as its disk is away, the answer is what was seen last, or a no if nobody had looked
  // there. Once the disk is back, and Nonlinear answers, it can be another one.
  const lookOnceBack = useEffectEvent(() => {
    for (const path of Object.keys(refused)) look(path)
  })
  useEffect(() => {
    if (!isAway && off === undefined) lookOnceBack()
  }, [isAway, off])
  // With what was open, or with the list in a small window, whatever had the focus there is gone.
  const at = isAtChanges ? null : open
  const wasAt = useRef(at)
  /** A note was put in the trash here, so the list has the focus. */
  const isTrashed = useRef(false)
  useLayoutEffect(() => {
    if (wasAt.current === at) return
    wasAt.current = at
    const where = isTrashed.current ? toList : toOpen
    isTrashed.current = false
    // After whatever hands the focus on by itself. The list of a folder gives it to the whole window.
    queueMicrotask(() => {
      if (isNowhere() || document.activeElement?.matches('main') === true) where()?.focus()
    })
  }, [at])
  const steps = [
    { name: 'Docs', href: docsHref },
    { name: 'Folders' },
    { name: folder.name, href: hrefOf('') },
    ...(isAtChanges
      ? [{ name: CHANGED }]
      : open === ''
        ? []
        : [...waysTo(open).map((path) => ({ name: plainName(path.slice(path.lastIndexOf('/') + 1)), href: hrefOf(path) })), { name: entry?.name ?? plainName(open.slice(open.lastIndexOf('/') + 1)) }]),
  ]
  const isAtRoot = open === '' && !isAtChanges && !(live && props.different)
  const showInFinder = () => {
    onShowInFinder?.(isAtChanges ? '' : open).catch((why: unknown) => {
      toast({ text: 'Couldn’t show the item in Finder', note: why instanceof Error ? why.message : 'Try again in a moment.', wrong: true })
    })
  }
  return (
    <div ref={box} className="screen">
      <div className="screen-inside">
        <FolderHead steps={steps}>
          {isFolder && !isAtChanges && <Button compactIcon="list" size="snug" href={props.changesHref}>{CHANGED}</Button>}
          {live && props.onOpenIn && <Button compactIcon="window" size="snug" off={off} onPress={props.onOpenIn}>Open in…</Button>}
          {!folder.away && onShowInFinder && <ShowInFinder off={off} onPress={showInFinder} />}
          <Menu label="More about this folder" width={230} button={<IconButton data-action-button icon="more" iconSize={18} label="More about this folder" />}>
            <MenuItem icon="display" href={settingsHref}>Folder settings</MenuItem>
            <MenuRule />
            <Destinations href={hrefOf(isFolder && !isAtChanges ? open : '')} />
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
            {typeof hits === 'string' ? <Refused what="Couldn’t search the folder.">{hits}</Refused> : <FolderTree hrefOf={hrefOf}
              name={folder.name}
              seen={seen}
              onUnfold={live ? props.onUnfold : undefined}
              onLook={(path) => {
                setUnfolded(path)
                look(path)
              }}
              refused={refused}
              open={isAtChanges ? '' : open}
              isFile={open !== '' && !isFolder}
              onOpen={onOpen}
              isSearching={words.trim() !== ''}
              found={found}
              isOwn={(path) => own.current.has(path)}
            />}
            <div className="docs-list-foot">
              {paged && (
                <div className="folder-list-away">
                  <More onPress={() => { send(moreNames, result.onMore) }} returnTo={toList} />
                  {notFound && <Refused what="Couldn’t load more names.">{notFound}</Refused>}
                </div>
              )}
              {live && isAtRoot && !words.trim() && props.onMore && (
                <div className="folder-list-away"><More onPress={props.onMore} returnTo={toList} /></div>
              )}
              {notUnfolded !== undefined && <Refused what={`Couldn’t load “${plainName(unfolded?.split('/').at(-1) ?? '')}”.`}>{notUnfolded}</Refused>}
              {making.problem !== undefined && <Refused what="Couldn’t create the note.">{making.problem}</Refused>}
              {live ? props.newFile?.(isFolder ? open : folderOf(open)) : <Button
                icon="plus"
                off={textOff}
                isPending={making.isSending}
                onPress={() => {
                  const from = open
                  send('new', async () => {
                    const made = await props.onNewNote(isFolder ? open : folderOf(open), NEW)
                    // Whoever went somewhere else meanwhile stays there.
                    if (now.current !== from) return
                    setFresh(made)
                    onOpen(made)
                  })
                }}
              >
                {NEW}
              </Button>}
              {adding.problem !== undefined && <Refused what="No folder was added.">{adding.problem}</Refused>}
              <Button icon="folder" off={off} isPending={adding.isSending} onPress={() => { send('add', onAddFolder) }}>Add a folder…</Button>
            </div>
          </section>
          <div className="docs-open folder-open" tabIndex={-1} data-behind={isAtRoot || undefined}>
            {live ? props.read : isAtChanges ? (
              <WayBack changes={props.changes} onPutBack={props.onPutFilesBack} onLookAt={props.onLookAt} off={textOff} />
            ) : (
              <Opened
                key={isFolder ? 'folder' : (entry?.path ?? open)}
                {...props}
                {...{ folder, seen, entry }}
                problem={refused[open]}
                onLookInto={() => {
                  look(open)
                }}
                textOff={textOff}
                isNew={fresh !== null && fresh === open}
                isLeft={(path) => now.current !== path && folderOf(path) !== now.current}
                onSeen={() => {
                  setFresh(null)
                }}
                onGone={(path) => {
                  own.current.add(path)
                  if (now.current !== path) return
                  isTrashed.current = true
                  onOpen(folderOf(path))
                }}
              />
            )}
          </div>
        </Panes>
      </div>
    </div>
  )
}

/** It goes when the disk does. */
function ShowInFinder({ onPress, off }: { onPress: () => void; off: string | undefined }) {
  const box = useGoesAway<HTMLSpanElement>(toOpen)
  return <span ref={box} className="folder-goes"><Button compactIcon="folder" size="snug" off={off} onPress={onPress}>Show in Finder</Button></span>
}

interface OpenedProps extends FoldersProps {
  textOff: string | undefined
  /** Why the folder that is open wasn't looked into, if that is so. */
  problem: string | undefined
  onLookInto: () => void
  isNew: boolean
  /** Somebody has opened something else, and the note is still there. */
  isLeft: (path: string) => boolean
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
      toast({ text: 'Couldn’t open the file.', note: why instanceof Error ? why.message : 'Try again in a moment.', wrong: true })
    })
  }
  if (open === '' || entry?.kind === 'folder') {
    return <Listing key={open} {...{ folder, hrefOf, settingsHref, onOpen, onLookAgain }} name={entry?.name ?? folder.name} entries={seen[open]} problem={props.problem} onLook={props.onLookInto} />
  }
  if (entry === undefined) return <p className="docs-waits" aria-busy="true">Opening the file…</p>
  if (entry === null && !hasWrittenKeys(folder.id, open)) return <Gone what="file" />
  if (entry === null || entry.kind === 'keys') {
    return (
      <KeysFile
        folder={folder}
        path={open}
        name={entry?.name ?? plainName(open.slice(open.lastIndexOf('/') + 1))}
        isGone={now === null}
        useKeys={useKeys}
        onShowInFinder={() => {
          onShowInFinder(open).catch((why: unknown) => {
            toast({ text: 'Couldn’t show the item in Finder', note: why instanceof Error ? why.message : 'Try again in a moment.', wrong: true })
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
  if (entry.kind === 'note') return <OpenedNote {...props} entry={entry} />
  if (entry.kind === 'text') return <WithText name={entry.name} path={open} useText={useText} onOpenIn={openIn} off={textOff} />
  if (entry.kind === 'table') return <WithTable name={entry.name} path={open} useTable={useTable} onOpenIn={openIn} off={textOff} />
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

function OpenedNote({ entry, useNote, usePageVersions, onGone, seen, hrefOf, ...props }: OpenedProps & { entry: FolderEntry }) {
  const { path } = entry
  const [isAtVersions, setAtVersions] = useState(false)
  const open = useNote(path, props.isAboutOpen)
  const { page: its, text, name, writing } = open
  const page = useMemo(() => (its ? plainEntry(its) : its), [its])
  // As in other programs that keep notes: by the name alone, wherever the note lies. The nearest one
  // of what was seen counts, and whoever looks further than that is the server.
  const linked = (to: string) => {
    const all = Object.values(seen).flat().filter((one) => one.kind === 'note' && one.name === to)
    const its = all.find((one) => folderOf(one.path) === folderOf(path)) ?? all[0]
    return its && hrefOf(its.path)
  }
  const of = (where: string) => (where === 'name' ? name : where === 'text' ? text : undefined)
  const written = {
    drafts: { ...writing.drafts, ...(text.isWritten && { text: { from: '', text: text.value } }), ...(name.isWritten && { name: { from: '', text: name.value } }) },
    write: (where: string, words: string) => {
      const field = of(where)
      if (field) field.onChange(words)
      else writing.write(where, words)
    },
    throwAway: (where: string) => {
      const field = of(where)
      if (field) field.reset()
      else writing.throwAway(where)
    },
  }
  // Here, and not in the note: its Undo stays when another program takes the note away, or puts it back.
  const drop = useThrowAway({ ...written, between: (where) => (where === 'name' ? ' ' : '\n\n') })
  if (page === undefined) return <p className="docs-waits" aria-busy="true">Opening the note…</p>
  if (page === null) return <Gone what="note" writing={{ ...written, drop }} />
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
        // Whoever comes back finds the name of the note, and what is open if that went meanwhile.
        returnTo={() => activeScreen().querySelector<HTMLElement>('.folder-open .docs-name-words') ?? toOpen()}
        ownerName={props.ownerName}
        faceOf={props.faceOf}
        off={props.textOff}
      />
    )
  }
  return (
    <Note
      {...props}
      file={plainName(path.slice(path.lastIndexOf('/') + 1))}
      page={page}
      open={open}
      drop={drop}
      onVersions={() => {
        setAtVersions(true)
      }}
      pages={linked}
      returnTo={() => (props.isLeft(path) ? toOpen() : toList())}
      onTrash={async (id) => {
        await props.onTrash(id)
        toast({ text: `“${page.name}” is in your Mac’s Trash`, icon: 'trash' })
        onGone(path)
      }}
    />
  )
}
