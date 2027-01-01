import { useEffect, useState } from 'react'
import { Button } from '../../parts/button.tsx'
import { Empty } from '../../parts/empty.tsx'
import { useThrowAway } from '../../parts/thrown-away.ts'
import { Refused } from '../../store/carrier.ts'
import { useAnswer, useBasics, useDrafts, useIssue, useLast, useNotNow, usePref, useSameIssue, useSend, useStanding, useStore, useWhichData } from '../../store/hooks.tsx'
import type { Against } from '../../wire/Against.ts'
import type { CodeFile } from '../../wire/CodeFile.ts'
import type { CodeFolder } from '../../wire/CodeFolder.ts'
import type { CodeLook } from '../../wire/CodeLook.ts'
import { useKept } from '../shell/around.ts'
import type { Side } from './changes.tsx'
import { CodeTab, NoFolder, OpenFile, type OpenFileProps } from './code.tsx'
import { first, inOrder } from './files.ts'
import { useCodeNotes, type CodeNotes } from './use-notes.tsx'

// The Code tab of an issue, with what the store has.

export function useCodeFolders(id: string) {
  return useAnswer({ window: { code_folders: { id } } }, { issues: [id], parts: ['crew'] })
}

export default function Code({ id }: { id: string }) {
  return <CodeOf key={JSON.stringify([useWhichData(), useSameIssue(id)])} id={id} />
}

function CodeOf({ id }: { id: string }) {
  const { answer: folders, problem } = useCodeFolders(id)
  const answer = useLast(folders)
  // The Undo of a discarded draft stays when the first work folder comes, or the last one goes.
  const drop = useThrowAway(useDrafts(id))
  const [chosen, choose] = useKept<string | undefined>('code-folder', undefined)
  const [against, compare] = useKept<Against>('code-against', 'start')
  const folder = answer?.find(({ n }) => n === chosen) ?? answer?.[0]
  if (!answer || (!folders && problem !== undefined)) return problem === undefined ? null : <Empty icon="folder" title="Can’t show the work folder">{problem}</Empty>
  if (!folder) return <WithoutFolder id={id} drop={drop} />
  return (
    <Work {...{ id, folder, against, drop }}
      folders={answer} onFolder={choose} onAgainst={compare} />
  )
}

// A reply still belongs to its note after the last work folder closes.
function WithoutFolder({ id, drop }: Pick<WorkProps, 'id' | 'drop'>) {
  const notes = useCodeNotes({ id, issue: undefined, folder: undefined, folders: [], look: undefined, path: undefined, drop, goTo: () => undefined })
  return <><div className="pane-lost">{notes.lost}</div>{notes.loose}<NoFolder issue={id} /></>
}

interface WorkProps {
  id: string
  folders: readonly CodeFolder[]
  folder: CodeFolder
  onFolder: (n: string) => void
  against: Against
  onAgainst: (against: Against) => void
  drop: (name: string) => void
}

function Work({ id, folder, against, drop, ...rest }: WorkProps) {
  const { crew } = useBasics()
  const { issue } = useIssue(id)
  const { look, problem } = useLooks(id, folder.n, against)
  const [path, open] = useKept<string | undefined>(`code-file-${folder.n}`, undefined)
  const [follows, follow] = useKept('code-follows', false)
  const [side, setSide] = usePref<Side>('code.side', 'one', (it) => it === 'one' || it === 'two')
  // The first one stays open, also if an agent changes one that comes before it.
  useEffect(() => {
    const opened = path === undefined && look ? first(inOrder(look.files)) : undefined
    if (opened) open(opened.path)
  }, [path, look, open])
  const [there, openThere] = useState<{ n: string; path: string }>()
  if (there?.n === folder.n) {
    openThere(undefined)
    open(there.path)
  }
  const notes = useCodeNotes({
    id, issue, folder, folders: rest.folders, look, path: follows ? undefined : path, drop,
    goTo: (to, n) => {
      follow(false)
      // Each folder remembers its own open file.
      if (n === folder.n || !rest.folders.some((one) => one.n === n)) open(to)
      else {
        openThere({ n, path: to })
        rest.onFolder(n)
      }
    },
  })
  return (
    <CodeTab {...{ crew, issue, folder, against, look, problem, path, follows, notes, ...rest }}
      onOpen={(to) => {
        // Whoever chooses a file wants to stay there.
        follow(false)
        open(to)
      }}
      onFollow={follow}
      openIn={<OpenIn id={id} folder={folder.n} />}
      open={(change, details) => look && (
        <ReadFile folder={folder.n} {...{ id, against, change, look, side, ...details }} onSide={setSide} notesOf={notes.forFile} />
      )} />
  )
}

export function OpenIn({ id, folder }: { id: string; folder: string }) {
  const off = useNotNow()
  const { send, isSaving, refused } = useSend()
  return (
    <>
      {refused !== undefined && <span role="alert">{refused}</span>}
      <Button size="snug" off={off} isPending={isSaving} onPress={() => { send({ window: { open_tool: { id, folder } } }) }}>Open in…</Button>
    </>
  )
}

const say = (why: unknown) => why instanceof Error ? why.message : String(why)

/** So long it waits after a look that failed, in milliseconds. */
const AGAIN = 5000
const longest = 60_000
const terminal = (why: unknown) => why instanceof Refused && [401, 403, 404].includes(why.status)
/** The next look comes no sooner than so many times as long as the last one took: a slow repository
    is looked at less often, and nobody else waits for it. */
const REST = 3

/** What changed in a folder, looked at again whenever something in it changes. */
export function useLooks(id: string, n: string, against: Against) {
  const store = useStore()
  const over = useStanding().is === 'over'
  const [found, show] = useState<{ n: string; against: Against; look?: CodeLook; problem?: string }>({ n, against })
  if (found.n !== n || found.against !== against) show({ n, against })
  useEffect(() => {
    if (over) return
    let stopped = false
    let streamDelay = AGAIN
    let readDelay = AGAIN
    let listening: AbortController | undefined
    let retry: ReturnType<typeof setTimeout> | undefined
    let next: ReturnType<typeof setTimeout> | undefined
    let busy = false
    let changed = false
    let after = 0
    const stop = () => {
      listening?.abort()
      listening = undefined
      clearTimeout(next)
      next = undefined
      clearTimeout(retry)
    }
    const failed = (why: unknown) => {
      show((was) => ({ ...was, problem: say(why) }))
      if (terminal(why)) {
        stopped = true
        stop()
      }
    }
    const refresh = () => {
      if (!listening) return
      changed = true
      if (busy || next !== undefined) return
      next = setTimeout(read, Math.max(0, after - performance.now()))
    }
    const read = () => {
      next = undefined
      changed = false
      busy = true
      const begun = performance.now()
      const rest = () => (performance.now() - begun) * REST
      store.call({ window: { code_look: { id, folder: n, against } } }).then(
        (look) => {
          busy = false
          if (!listening) return
          show({ n, against, look })
          readDelay = AGAIN
          after = performance.now() + look.took_ms * REST
          if (changed) refresh()
        },
        (why: unknown) => {
          busy = false
          if (!listening) return
          failed(why)
          after = performance.now() + Math.max(readDelay, rest())
          readDelay = Math.min(longest, readDelay * 2)
          refresh()
        },
      )
    }
    const follow = () => {
      stop()
      if (document.hidden || stopped) return
      listening = new AbortController()
      const { signal } = listening
      const ended = (why?: unknown) => {
        if (signal.aborted) return
        if (terminal(why)) {
          failed(why)
          return
        }
        // Still show saved changes if this disk can't send notifications.
        refresh()
        retry = setTimeout(follow, streamDelay)
        streamDelay = Math.min(longest, streamDelay * 2)
      }
      const stream = store.followFolder(id, n, () => {
        streamDelay = AGAIN
        refresh()
      }, signal)
      if (stream) void stream.then(ended, ended)
      else ended()
    }
    follow()
    document.addEventListener('visibilitychange', follow)
    return () => {
      stop()
      document.removeEventListener('visibilitychange', follow)
    }
  }, [store, id, n, against, over])
  return found
}

interface ReadProps extends Omit<OpenFileProps, 'file' | 'problem' | 'isShowing' | 'notes'> {
  notesOf?: CodeNotes['forFile']
  id: string
  folder: string
  against: Against
  look: CodeLook
}

const isAsBefore = (was: CodeFile, now: CodeFile) => was.now === now.now && was.before === now.before && was.kind === now.kind && was.cut === now.cut && JSON.stringify(was.notes) === JSON.stringify(now.notes)

/** It lives for exactly one file and comparison. */
export function ReadFile({ id, folder, against, change, look, side, onSide, tries, notesOf, ...details }: ReadProps) {
  const { path, was } = change
  const store = useStore()
  const [{ file, error }, set] = useState<{ file?: CodeFile; error?: { tries: number; message: string } }>({})
  const problem = error?.tries === tries ? error.message : undefined
  // A note that somebody adds has no place until the file is read again.
  const { answer: noted } = useAnswer(notesOf && { notes: { issue: id } }, { parts: ['notes', 'names', 'trash'] })
  useEffect(() => {
    let here = true
    store.call({ window: { code_file: { id, folder, against, path, was, anyway: tries > 0 } } }).then(
      (answer) => { if (here) set((last) => ({ file: last.file && isAsBefore(last.file, answer) ? last.file : answer })) },
      (why: unknown) => { if (here) set((last) => ({ ...last, error: { tries, message: say(why) } })) },
    )
    return () => { here = false }
  }, [store, id, folder, against, path, was, tries, look, noted])
  return <OpenFile {...{ change, file, problem, side, onSide, tries, notes: notesOf?.(change, file), ...details }} isShowing={tries > 0 && problem === undefined} />
}
