import { useEffect, useEffectEvent, useState, type ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Button } from '../../parts/button.tsx'
import { Leads } from '../../parts/link.tsx'
import { toast } from '../../parts/toast.tsx'
import { Title } from '../../parts/title.tsx'
import { useAnswer, useBasics, useNotNow, useStore, useWhichData } from '../../store/hooks.tsx'
import type { DocsChoice } from '../../wire/DocsChoice.ts'
import type { DocsEntry } from '../../wire/DocsEntry.ts'
import type { DocsPlace } from '../../wire/DocsPlace.ts'
import type { DocsRead } from '../../wire/DocsRead.ts'
import { plainName } from '../files/kinds.ts'
import { folderHref } from '../find/leads.ts'
import { useSettled } from '../find/look.ts'
import { useSaidHere } from '../panes/said-here.ts'
import { useSending } from '../panes/sending.tsx'
import { Refused } from '../said/refused.tsx'
import { useGo, useWords } from '../shell/router.tsx'
import { useUndoing } from '../shell/undoing.tsx'
import { AddFolder } from './add-folder.tsx'
import { Folders } from './folders.tsx'
import { Listing } from './listing.tsx'
import type { Folder, NewFolder } from './made-of.ts'
import { Preview } from './preview.tsx'
import type { Seen } from './tree.tsx'
import { agentsInWords, folderOf, waysTo } from './words.ts'

const docsHref = '/docs'
const access = (folder: DocsPlace) => folder.agents ? 'read' : 'no'

export function DocsFolders({ children }: { children: (folders: ReactNode) => ReactNode }) {
  const { projects, copy } = useBasics()
  const store = useStore()
  const data = useWhichData()
  const off = useNotNow()
  const go = useGo()
  const [id] = useWords('folder')
  const [path] = useWords('path')
  const [settings] = useWords('settings')
  const [choice, choose] = useState<(DocsChoice & { data: number }) | null>(null)
  const chosen = choice?.data === data ? choice : null
  const { answer, problem } = useAnswer(typeof copy === 'object' ? undefined : 'folders', { parts: ['pages', 'trash', 'projects'] })
  const tell = useSaidHere(true)
  const undoing = useUndoing()
  const { send, stateOf } = useSending()
  const adding = stateOf('add')
  if (typeof copy === 'object') return children(null)
  const place = answer?.find((one) => String(one.id) === id)
  const onChoose = () => store.call({ window: 'pick_docs_folder' }).then((picked) => {
    if (picked) choose({ ...picked, data })
  })
  const editing = settings && place?.path && !chosen ? place : undefined
  const onCancel = () => {
    if (chosen) choose(null)
    else if (place) go.to(folderHref(place.id, path))
  }
  const onAdd = ({ agents, hidden, project }: NewFolder) => {
    const share = { agents: agents === 'read', hidden, project }
    const saved = chosen ? tell({ window: { add_docs_folder: { ...share, pick: chosen.pick } } })
      : tell({ window: { change_docs_folder: { ...share, id: Number(id) } } })
    return saved.then((number) => {
      choose(null)
      go.to(folderHref(number, chosen ? '' : path))
    })
  }
  const onRemove = () => {
    const result = tell({ owner: { trash: [{ kind: 'docs_folder', id }] } }, (events) => {
      undoing.changed('Removed the folder from Docs. Your files stayed on your Mac.', events ?? [], [])
    })
    undoing.sent(result)
    return result.then(() => { go.to(docsHref) })
  }
  if (chosen || editing) {
    return <AddFolder {...{ projects, docsHref, onChoose, onCancel, onAdd, off }}
      choice={chosen ?? { name: editing?.name ?? '', path: editing?.path ?? '' }}
      {...(editing && { current: { ...editing, agents: access(editing) }, onRemove })} />
  }
  if (place) return <Browse key={JSON.stringify([data, id, place.hidden])} {...{ place, path, onChoose }} />
  return children(
    <section aria-labelledby="docs-folders">
      <div className="folder-home-head">
        <h2 id="docs-folders">Folders on this Mac</h2>
        <Button icon="folder" off={off} isPending={adding.isSending} onPress={() => { send('add', onChoose) }}>Add a folder…</Button>
      </div>
      {adding.problem && <Refused what="Couldn’t add the folder.">{adding.problem}</Refused>}
      {problem && <Refused what="Couldn’t load folders.">{problem}</Refused>}
      {id && answer && <Refused what="This folder isn’t in Docs.">Choose another folder or check Trash.</Refused>}
      <ul className="docs-wikis">
        {answer?.map((one) => (
          <li key={one.id} className="docs-wiki">
            <Leads href={folderHref(one.id)} className="docs-wiki-name">
              <Icon name="folder" size={22} /><Title>{plainName(one.name)}</Title>
            </Leads>
            <span className="docs-wiki-goal"><Title>{plainName(one.path ?? '')}</Title></span>
            <span className="docs-wiki-goal">{agentsInWords[access(one)]}</span>
          </li>
        ))}
      </ul>
    </section>,
  )
}

const read = (id: number, path: string, known: string | null = null, offset = 0, words = '', reveal = false) =>
  ({ window: { read_docs_folder: { id, path, known, offset, words, reveal } } })

function useMatches(id: number, words: string) {
  const store = useStore()
  const settled = useSettled(words)
  const [found, setFound] = useState<{ words: string; entries: DocsEntry[] }>()
  useEffect(() => {
    if (!settled) return
    let here = true
    store.call(read(id, '', null, 0, settled)).then((answer) => {
      if (here) setFound({ words: settled, entries: typeof answer === 'object' && 'listing' in answer ? answer.listing.entries : [] })
    }).catch(() => {
      if (here) setFound({ words: settled, entries: [] })
    })
    return () => { here = false }
  }, [store, id, settled])
  return found?.words === words ? found.entries : undefined
}

type Open = { path: string; answer?: DocsRead; problem?: string }

function Browse({ place, path, onChoose }: { place: DocsPlace; path: string; onChoose: () => Promise<void> }) {
  const { id } = place
  const go = useGo()
  const store = useStore()
  const off = useNotNow()
  const [expanded, onUnfold] = useState<ReadonlySet<string>>(new Set())
  const [seen, setSeen] = useState<Seen>({})
  const [opened, setOpened] = useState<Open>()
  const [away, setAway] = useState<Folder['away']>(null)
  const [limit, setLimit] = useState({ path, offset: 0 })
  const offset = limit.path === path ? limit.offset : 0
  const here = opened?.path === path ? opened : undefined
  const answer = here?.answer
  const file = typeof answer === 'object' && 'file' in answer ? answer.file : undefined
  const listing = typeof answer === 'object' && 'listing' in answer ? answer.listing : undefined
  const folder: Folder = { ...place, path: place.path ?? '', away, write: false, agents: access(place), agents_see_keys: false }
  const hrefOf = (to: string) => folderHref(id, to)
  const settingsHref = hrefOf(path) + '&settings=1'
  const onOpen = (to: string) => { go.to(hrefOf(to)) }
  const remember = (at: string, entries: DocsEntry[]) => {
    setSeen((old) => JSON.stringify(old[at]) === JSON.stringify(entries) ? old : { ...old, [at]: entries })
  }
  const onLook = (at: string) => {
    if (at === path) return Promise.resolve()
    return store.call(read(id, at)).then((result) => {
      if (typeof result === 'object' && 'listing' in result) remember(at, result.listing.entries)
    })
  }
  const refresh = useEffectEvent((active: () => boolean) => {
    // Once-only reads don't enter the store's cache, even when a protected file is open.
    const current = store.call(read(id, path, file?.stamp ?? null)).then(async (result) => {
      if (!active()) return
      if (result === 'away') {
        const since = Date.now()
        setAway((before) => before ?? { disk: place.name, seen_at: since })
        setOpened({ path, answer: result })
        return
      }
      setAway(null)
      if (result === 'unchanged') return
      if (typeof result === 'object' && 'listing' in result) {
        let next = result.listing.next
        while (next !== null && next <= offset && active()) {
          const more = await store.call(read(id, path, null, next))
          if (typeof more !== 'object' || !('listing' in more)) break
          result.listing.entries.push(...more.listing.entries)
          next = more.listing.next
        }
        if (!active()) return
        result.listing.next = next
        remember(path, result.listing.entries)
      }
      setOpened({ path, answer: result })
    }).catch((why: unknown) => {
      if (active()) {
        setAway(null)
        setSeen((old) => Object.fromEntries(Object.entries(old).filter(([at]) => at !== path)))
        setOpened({ path, problem: why instanceof Error ? why.message : 'Try again in a moment.' })
      }
    })
    const parents = [...new Set(['', ...waysTo(path), ...expanded])].filter((at) => at !== path)
    return Promise.allSettled([current, ...parents.map(onLook)]).then(() => undefined)
  })
  const [again, check] = useState(0)
  const onLookAgain = () => { check((n) => n + 1); return Promise.resolve() }
  useEffect(() => {
    let here = true
    let busy = false
    const look = () => {
      if (busy || document.hidden) return
      busy = true
      refresh(() => here).catch((why: unknown) => {
        if (here) setOpened({ path, problem: why instanceof Error ? why.message : 'Try again in a moment.' })
      }).finally(() => { busy = false })
    }
    look()
    const timer = setInterval(look, 1_000)
    document.addEventListener('visibilitychange', look)
    return () => {
      here = false
      clearInterval(timer)
      document.removeEventListener('visibilitychange', look)
    }
  }, [store, id, path, offset, again])
  const show = (target: string, open_in: boolean) => store.call({ window: { show_docs_item: { id, path: target, open_in } } }).then(() => undefined)
  const openIn = () => {
    show(path, true).catch((why: unknown) => {
      toast({ text: 'Couldn’t open the file.', note: why instanceof Error ? why.message : 'Try again.', wrong: true })
    })
  }
  const reveal = () => store.call(read(id, path, null, 0, '', true))
  const name = plainName(path.split('/').at(-1) || place.name)
  const parent = folderOf(path)
  const entry = (Object.hasOwn(seen, parent) ? seen[parent] : undefined)?.find((one) => one.path === path) ?? (listing || file
    ? { path, name, kind: file?.kind ?? 'folder', at: 0, count: null } as const : undefined)
  const next = listing?.next
  const onMore = next == null ? undefined : () => { setLimit({ path, offset: next }) }
  const contents = listing || away ? (
    <Listing key={path} {...{ folder, name, hrefOf, settingsHref, onOpen, onLookAgain }}
      entries={Object.hasOwn(seen, path) ? seen[path] : undefined} problem={here?.problem} onLook={() => { check((n) => n + 1) }}
      onMore={onMore} />
  ) : here?.problem ? <Refused what="Couldn’t open this file.">{here.problem}</Refused>
    : <Preview key={answer === 'protected' ? JSON.stringify([path, entry?.at]) : path} {...{ name, answer, reveal, hrefOf }} onClose={() => { onOpen(folderOf(path)) }} />
  return (
    <Folders
      {...{ folder, entry, onOpen, seen, onLook, docsHref, settingsHref, hrefOf, onLookAgain, onUnfold, onMore, off }}
      open={path}
      read={contents}
      onAddFolder={onChoose}
      onShowInFinder={(target) => show(target, false)}
      onOpenIn={file ? openIn : undefined}
      useFound={function useFound(words) { return useMatches(id, words) }}
    />
  )
}
