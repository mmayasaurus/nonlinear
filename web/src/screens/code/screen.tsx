import { useEffect, useRef, useState } from 'react'
import { Button } from '../../parts/button.tsx'
import { Empty } from '../../parts/empty.tsx'
import { Words } from '../../parts/long-words.tsx'
import { useThrowAway } from '../../parts/thrown-away.ts'
import { Refused } from '../../store/carrier.ts'
import { useAnswer, useBasics, useDrafts, useIssue, useLast, usePref, useSameIssue, useStanding, useStore, useWhichData } from '../../store/hooks.tsx'
import type { Against } from '../../wire/Against.ts'
import type { CodeDraft } from '../../wire/CodeDraft.ts'
import type { CodeFile } from '../../wire/CodeFile.ts'
import type { CodeFolder } from '../../wire/CodeFolder.ts'
import type { CodeLook } from '../../wire/CodeLook.ts'
import { Picker } from '../../parts/picker.tsx'
import { AsNamed } from '../said/folder-name.tsx'
import { asOneLine } from '../said/folders.ts'
import { copyLater } from '../copying.ts'
import { Editor, OpenIn, RecoveryActions, type Writing } from './writing.tsx'
import { Find } from './Find.tsx'
import { interrupted, useCodeDrafts } from './drafts.ts'
import { useKept, useScreenKeys } from '../shell/around.ts'
import type { Side } from './changes.tsx'
import { CodeTab, NoFolder, OpenFile, type OpenFileProps } from './code.tsx'
import { first, inOrder } from './files.ts'
import { useCodeNotes, type CodeNotes } from './use-notes.tsx'
import { KeptOutputComment, useRuns } from './runs.tsx'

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
  if (!answer || (!folders && problem !== undefined)) return problem === undefined ? null : <WithoutFolder {...{ id, drop, problem }} />
  if (!folder) return <WithoutFolder {...{ id, drop }} />
  return (
    <Work {...{ id, folder, against, drop }}
      folders={answer} onFolder={choose} onAgainst={compare} />
  )
}

function DraftPicker({ drafts, label, choose }: { drafts: readonly CodeDraft[]; label: string; choose: (draft: CodeDraft) => void }) {
  if (!drafts.length) return null
  return <Picker label="Code drafts" search={drafts.length > 12 ? 'Find a draft' : undefined} none={`${label} (${String(drafts.length)})`} caret value={null}
    choices={drafts.map((draft) => ({ id: draft.key, name: asOneLine(draft.path), ...(draft.interrupted && { note: interrupted }) }))}
    onChange={(key) => {
      const draft = drafts.find((item) => item.key === key)
      if (draft) choose(draft)
    }} />
}

function WithoutFolder({ id, drop, problem }: Pick<WorkProps, 'id' | 'drop'> & { problem?: string }) {
  // A reply still belongs to its note after the last work folder closes.
  const notes = useCodeNotes({ id, issue: undefined, folder: undefined, folders: [], look: undefined, path: undefined, drop, goTo: () => undefined })
  const { drafts, book, discard } = useCodeDrafts(id)
  const [selected, choose] = useState<string>()
  const draft = drafts.find((item) => item.key === selected)
  return <>
    {problem
      ? <Empty icon="folder" title="Can’t show the work folder">{problem}</Empty>
      : <><div className="pane-lost">{notes.lost}</div>{notes.loose}{notes.missing && <p role="status"><Words>{notes.missing}</Words></p>}<NoFolder issue={id} /></>}
    <KeptOutputComment {...{ id, drop }} />
    {book.problem && <p role="alert">{book.problem}</p>}
    <DraftPicker drafts={drafts} label="Copy draft" choose={(item) => {
      choose(item.interrupted ? item.key : undefined)
      if (!item.interrupted) copyLater('the draft', Promise.resolve(item.edit.to))
    }} />
    {draft && <div className="code-tools">
      <span className="code-title"><AsNamed>{draft.path}</AsNamed></span>
      <RecoveryActions {...{ draft, book, discard }} close={() => { choose(undefined) }} />
    </div>}
  </>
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
  const { drafts, book, discard } = useCodeDrafts(id)
  const [writing, write] = useState<Writing>()
  const [finding, find] = useState(false)
  const save = useRef<() => void>(null)
  useScreenKeys(() => 'code', (does) => {
    if (does === 'find-code') {
      find(true)
      return true
    }
    if (does === 'save-code' && writing) {
      save.current?.()
      return true
    }
    return false
  })
  const { issue } = useIssue(id)
  const { look, problem } = useLooks(id, folder.n, against)
  const merged = writing?.folder === folder.n && look?.head
    ? issue?.pulls.find((pull) => pull.state === 'merged' && !pull.from_outside && pull.branch === look.branch && pull.work?.commit === look.head)
    : undefined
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
  const begin = (to: string, line?: number, key?: string) => {
    const draft = drafts.find((item) => key ? item.key === key : !item.interrupted && item.folder === folder.n && item.path === to)
    const n = draft?.folder ?? folder.n
    follow(false)
    if (n !== folder.n && rest.folders.some((item) => item.n === n)) {
      rest.onFolder(n)
      openThere({ n, path: to })
    } else open(to)
    write({ key: crypto.randomUUID(), folder: n, path: to, line, draft })
  }
  const notes = useCodeNotes({
    id, issue, folder, folders: rest.folders, look, path: follows ? undefined : path, drop,
    goTo: (to, n) => {
      write(undefined)
      follow(false)
      // Each folder remembers its own open file.
      if (n === folder.n || !rest.folders.some((one) => one.n === n)) open(to)
      else {
        openThere({ n, path: to })
        rest.onFolder(n)
      }
    },
  })
  const runs = useRuns({ id, folder: folder.n, path: folder.path, issue, drop })
  return (
    <CodeTab {...{ crew, issue, folder, against, look, problem, path, follows, notes, ...rest }}
      onOpen={(to) => {
        write(undefined)
        // Whoever chooses a file wants to stay there.
        follow(false)
        open(to)
      }}
      onFolder={(n) => { write(undefined); rest.onFolder(n) }}
      onFollow={(on) => { write(undefined); follow(on) }}
      editor={writing && <Editor key={writing.key} {...{ id, writing, book, discard, look }} merged={merged?.number} close={() => { write(undefined) }} saveRef={save} />}
      openIn={<>
        <Button size="snug" icon="search" keys="⌘P" onPress={() => { find(true) }}>Find files</Button>
        {finding && <Find key={folder.n} id={id} folder={folder.n} onClose={() => { find(false) }} open={begin} />}
        {book.problem && <span role="alert">{book.problem}</span>}
        <DraftPicker drafts={drafts} label="Drafts" choose={(draft) => { begin(draft.path, undefined, draft.key) }} />
        <OpenIn id={id} folder={folder.n} />
        {runs.buttons}
      </>}
      below={<>{runs.kept}{runs.panel}</>}
      open={(change, details) => look && (
        <ReadFile folder={folder.n} {...{ id, against, change, look, side, ...details }} onSide={setSide} onEdit={() => { begin(change.path) }} notesOf={notes.forFile} />
      )} />
  )
}

export { OpenIn }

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
  const [{ file, error }, set] = useState<{ file?: CodeFile; error?: { tries: number; message: string; linked: boolean } }>({})
  const problem = error?.tries === tries ? <>
    {error.message} {error.linked && <OpenIn {...{ id, folder, path }} />}
  </> : undefined
  // A note that somebody adds has no place until the file is read again.
  const { answer: noted } = useAnswer(notesOf && { notes: { issue: id } }, { parts: ['notes', 'names', 'trash'] })
  useEffect(() => {
    let here = true
    store.call({ window: { code_file: { id, folder, against, path, was, anyway: tries > 0 } } }).then(
      (answer) => { if (here) set((last) => ({ file: last.file && isAsBefore(last.file, answer) ? last.file : answer })) },
      (why: unknown) => { if (here) set((last) => ({ ...last, error: { tries, message: say(why), linked: why instanceof Refused && why.detail === 'multiple_links' } })) },
    )
    return () => { here = false }
  }, [store, id, folder, against, path, was, tries, look, noted])
  return <OpenFile {...{ change, file, problem, side, onSide, tries, notes: notesOf?.(change, file), ...details }} isShowing={tries > 0 && problem === undefined} />
}
