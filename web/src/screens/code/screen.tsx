import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Button } from '../../parts/button.tsx'
import { Empty } from '../../parts/empty.tsx'
import { useAnswer, useNotNow, usePref, useSend, useStore, useWhichData } from '../../store/hooks.tsx'
import type { Against } from '../../wire/Against.ts'
import type { CodeChange } from '../../wire/CodeChange.ts'
import type { CodeFile } from '../../wire/CodeFile.ts'
import type { CodeFolder } from '../../wire/CodeFolder.ts'
import type { CodeLook } from '../../wire/CodeLook.ts'
import { useKept } from '../shell/around.ts'
import type { LineRange, Side } from './changes.tsx'
import { CodeTab, NoFolder, OpenFile, type FileQuoteRequest } from './code.tsx'
import { first, inOrder } from './files.ts'

// The Code tab of an issue, and the shared live hooks reused by the chat/room sidebar.

export function useCodeFolders(id: string) {
  return useAnswer({ window: { code_folders: { id } } }, { issues: [id], parts: ['crew'] })
}

export default function Code({ id }: { id: string }) {
  const data = useWhichData()
  const { answer, problem } = useCodeFolders(id)
  const [chosen, choose] = useKept<string | undefined>('code-folder', undefined)
  const [against, compare] = useKept<Against>('code-against', 'start')
  const folder = answer?.find(({ n }) => n === chosen) ?? answer?.[0]
  if (!answer) return problem === undefined ? null : <Empty icon="folder" title="Can’t show the work folder">{problem}</Empty>
  if (!folder) return <NoFolder issue={id} />
  return (
    <Work key={JSON.stringify([data, id, folder.n, against])} {...{ id, folder, against }}
      folders={answer} onFolder={choose} onAgainst={compare} />
  )
}

interface WorkProps {
  id: string
  folders: readonly CodeFolder[]
  folder: CodeFolder
  onFolder: (n: string) => void
  against: Against
  onAgainst: (against: Against) => void
}

function Work({ id, folder, against, ...rest }: WorkProps) {
  const { look, problem } = useLooks(id, folder.n, against)
  const [path, open] = useKept<string | undefined>(`code-file-${folder.n}`, undefined)
  const [follows, follow] = useKept('code-follows', false)
  const [side, setSide] = usePref<Side>('code.side', 'one', (it) => it === 'one' || it === 'two')
  // The first one stays open, also if an agent changes one that comes before it.
  useEffect(() => {
    const opened = path === undefined && look ? first(inOrder(look.files)) : undefined
    if (opened) open(opened.path)
  }, [path, look, open])
  return (
    <CodeTab {...{ folder, against, look, problem, path, follows, ...rest }}
      onOpen={(to) => {
        // Whoever chooses a file wants to stay there.
        follow(false)
        open(to)
      }}
      onFollow={follow}
      openIn={<OpenIn id={id} folder={folder.n} />}
      open={(change, heading) => look && (
        <ReadFile key={JSON.stringify([change.path, change.was])} folder={folder.n} {...{ id, against, change, heading, look, side }} onSide={setSide} />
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
/** The next look comes no sooner than so many times as long as the last one took: a slow repository
    is looked at less often, and nobody else waits for it. */
const REST = 3

/** What changed in a folder, looked at again whenever something in it changes. */
export function useLooks(id: string, n: string, against: Against) {
  const store = useStore()
  const [found, show] = useState<{ look?: CodeLook; problem?: string | undefined }>({})
  useEffect(() => {
    let listening: AbortController | undefined
    let retry: ReturnType<typeof setTimeout> | undefined
    let next: ReturnType<typeof setTimeout> | undefined
    let busy = false
    let changed = false
    let after = 0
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
          show({ look })
          after = performance.now() + look.took_ms * REST
          if (changed) refresh()
        },
        (why: unknown) => {
          busy = false
          if (!listening) return
          show((was) => ({ ...was, problem: say(why) }))
          after = performance.now() + Math.max(AGAIN, rest())
          refresh()
        },
      )
    }
    const follow = () => {
      listening?.abort()
      listening = undefined
      clearTimeout(next)
      next = undefined
      clearTimeout(retry)
      if (document.hidden) return
      listening = new AbortController()
      const { signal } = listening
      const ended = () => {
        if (signal.aborted) return
        // Still show saved changes if this disk can't send notifications.
        refresh()
        retry = setTimeout(follow, 3000)
      }
      const stream = store.followFolder(id, n, refresh, signal)
      if (stream) void stream.then(ended, ended)
      else ended()
    }
    follow()
    document.addEventListener('visibilitychange', follow)
    return () => {
      listening?.abort()
      listening = undefined
      clearTimeout(next)
      clearTimeout(retry)
      document.removeEventListener('visibilitychange', follow)
    }
  }, [store, id, n, against])
  return found
}

export interface ReadFileProps {
  id: string
  folder: string
  against: Against
  change: CodeChange
  heading: ReactNode
  look: CodeLook
  side: Side
  onSide: (side: Side) => void
  onOpenOwnTab?: ((change: CodeChange) => void) | undefined
  onQuote?: ((quote: FileQuoteRequest) => void) | undefined
  highlightLines?: LineRange | undefined
  quiet?: boolean | undefined
  forceUnified?: boolean | undefined
}

const isAsBefore = (was: CodeFile, now: CodeFile) => was.now === now.now && was.before === now.before && was.kind === now.kind && was.cut === now.cut

/** It lives for exactly one open file. That somebody wants to see a file which may hold passwords is
    known only here: it never goes into the store, the address, the history or the next file. */
export function ReadFile({
  id,
  folder,
  against,
  change,
  heading,
  look,
  side,
  onSide,
  onOpenOwnTab,
  onQuote,
  highlightLines,
  quiet = false,
  forceUnified = false,
}: ReadFileProps) {
  const { path, was } = change
  const store = useStore()
  const [anyway, reveal] = useState(false)
  const [{ file, problem }, set] = useState<{ file?: CodeFile; problem?: string | undefined }>({})
  useEffect(() => {
    let here = true
    store.call({ window: { code_file: { id, folder, against, path, was, anyway } } }).then(
      (answer) => { if (here) set((last) => ({ file: last.file && isAsBefore(last.file, answer) ? last.file : answer })) },
      (why: unknown) => { if (here) set((last) => ({ ...last, problem: say(why) })) },
    )
    return () => { here = false }
  }, [store, id, folder, against, path, was, anyway, look])
  const onShow = useCallback(() => { reveal(true) }, [])
  return (
    <OpenFile
      {...{ change, heading, file, problem, onShow, side, onSide, onOpenOwnTab, onQuote, highlightLines, quiet, forceUnified }}
      isShowing={anyway && problem === undefined}
    />
  )
}
