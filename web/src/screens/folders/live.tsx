import { Actions } from '../../parts/actions/actions.tsx'
import { LongList } from '../../parts/long-list.tsx'
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState, type ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Button } from '../../parts/button.tsx'
import { Leads } from '../../parts/link.tsx'
import { toast } from '../../parts/toast.tsx'
import { Title } from '../../parts/title.tsx'
import { Lost, Refused as CallRefused } from '../../store/carrier.ts'
import { useAnswer, useBasics, useNotNow, useStanding, useStore, useWhichData } from '../../store/hooks.tsx'
import type { DocsChoice } from '../../wire/DocsChoice.ts'
import type { DocsEntry } from '../../wire/DocsEntry.ts'
import type { DocsPlace } from '../../wire/DocsPlace.ts'
import type { DocsRead } from '../../wire/DocsRead.ts'
import { plainName } from '../files/kinds.ts'
import { folderHref } from '../find/leads.ts'
import { useSettled } from '../find/look.ts'
import { Screen } from '../panes/panes.tsx'
import { useSaidHere } from '../panes/said-here.ts'
import { useSending } from '../panes/sending.tsx'
import { Refused } from '../said/refused.tsx'
import { entryNow, useAddress, useGo, useWords } from '../shell/router.tsx'
import { useUndoing } from '../shell/undoing.tsx'
import { AddFolder } from './add-folder.tsx'
import { Folders } from './folders.tsx'
import { FileActions } from './file-actions.tsx'
import { Listing } from './listing.tsx'
import type { Folder, NewFolder } from './made-of.ts'
import { Edited } from '../docs/edited.tsx'
import { FolderChanges, MissingText, WriteFile, type LastText } from './write-file.tsx'
import { Preview } from './preview.tsx'
import type { Seen } from './tree.tsx'
import { agentsInWords, folderOf, waysTo } from './words.ts'

const docsHref = '/docs'
const access = (folder: DocsPlace) => folder.agent_write ? 'write' : folder.agents ? 'read' : 'no'

export function DocsFolders({ children }: { children: (folders: ReactNode, empty: boolean) => ReactNode }) {
  const { projects, copy } = useBasics()
  const store = useStore()
  const data = useWhichData()
  const off = useNotNow()
  const go = useGo()
  const { entry } = useAddress()
  const [id] = useWords('folder')
  const [path] = useWords('path')
  const [settings] = useWords('settings')
  const [choice, choose] = useState<(DocsChoice & { data: number; entry: string }) | null>(null)
  const chosen = choice?.data === data && choice.entry === entry ? choice : null
  if (choice && !chosen) choose(null)
  const { answer, problem } = useAnswer(typeof copy === 'object' ? undefined : 'folders', { parts: ['pages', 'trash', 'projects'] })
  const tell = useSaidHere(true)
  const undoing = useUndoing()
  const { send, stateOf } = useSending()
  const adding = stateOf('add')
  if (typeof copy === 'object') return children(null, true)
  const place = answer?.find((one) => String(one.id) === id)
  const onChoose = () => store.call({ window: { pick_docs_folder: { replace: null } } }).then((picked) => {
    if (picked && entryNow() === entry) choose({ ...picked, data, entry })
  })
  const editing = settings && place?.path && !chosen ? place : undefined
  const onCancel = () => {
    if (chosen) choose(null)
    else if (place) go.to(folderHref(place.id, path))
  }
  const onAdd = ({ agents, hidden, project, write }: NewFolder) => {
    const share = { agents: agents !== 'no', agent_write: agents === 'write', hidden, project, write }
    const saved = chosen ? tell({ window: { add_docs_folder: { ...share, pick: chosen.pick } } })
      : tell({ window: { change_docs_folder: { ...share, id: Number(id), from: editing?.revision ?? -1, pick: null } } })
    return saved.then((number) => {
      if (entryNow() !== entry) return
      choose(null)
      go.to(folderHref(number, chosen ? '' : path))
    })
  }
  const onRemove = () => {
    const result = tell({ owner: { trash: [{ kind: 'docs_folder', id }] } }, (events) => {
      undoing.changed('Removed the folder from Docs. Your files stayed on your Mac.', events ?? [], [])
    })
    undoing.sent(result)
    return result.then(() => { if (entryNow() === entry) go.to(docsHref) })
  }
  if (chosen || editing) {
    return <AddFolder key={chosen?.pick ?? id} {...{ projects, docsHref, onChoose, onCancel, onAdd, off }}
      choice={chosen ?? { name: editing?.name ?? '', path: editing?.path ?? '' }}
      {...(editing && { current: { ...editing, agents: access(editing) }, onRemove })} />
  }
  const failure = problem && <>
    <Refused what="Couldn’t load folders.">{problem}</Refused>
    <Button off={off} onPress={() => { void store.askAgain('folders').catch(() => { /* The watch shows the error. */ }) }}>Try again</Button>
  </>
  if (id && !answer) return <Screen title="Docs">{failure || <p className="docs-waits" role="status" aria-busy="true">Loading folder…</p>}</Screen>
  if (place) {
    const onReplace = () => store.call({ window: { pick_docs_folder: { replace: place.id } } }).then((picked) => {
      if (!picked || entryNow() !== entry) return
      const { id, agents, hidden, project, revision: from } = place
      return tell({ window: { change_docs_folder: { id, agents, hidden, project, from, write: false, agent_write: false, pick: picked.pick } } })
        .then(() => { if (entryNow() === entry) go.to(folderHref(id)) })
    })
    // The same number can now point at another folder or hide files that were in sight.
    return <Browse key={JSON.stringify([data, id, place.revision])} {...{ place, path, onChoose, onReplace }} />
  }
  return children(
    <section aria-labelledby="docs-folders">
      <div className="folder-home-head">
        <h2 id="docs-folders">Folders on this Mac</h2>
        <Button icon="folder" off={off} isPending={adding.isSending} onPress={() => { send('add', onChoose) }}>Add a folder…</Button>
      </div>
      {adding.problem && <Refused what="Couldn’t add the folder.">{adding.problem}</Refused>}
      {failure}
      {id && answer && <Refused what="This folder isn’t in Docs.">Choose another folder or check Trash.</Refused>}
      {!answer && !problem && <p aria-busy="true">Loading folders…</p>}
      {!!answer?.length && (
        <LongList label="Folders on this Mac" rows={answer} first={8} chosen={(one) => String(one.id) === id}>
          {(shown) => <ul className="docs-wikis">
            {shown.map((one) => (
              <li key={one.id} data-key={one.id} data-actions className="docs-wiki">
                <Leads href={folderHref(one.id)} className="docs-wiki-name">
                  <Icon name="folder" size={22} /><Title>{plainName(one.name)}</Title>
                </Leads>
                <Actions href={folderHref(one.id)} name={plainName(one.name)} />
                <span className="docs-wiki-goal"><Title>{plainName(one.path ?? '')}</Title></span>
                <span className="docs-wiki-goal">{agentsInWords[access(one)]}</span>
                {one.project !== null && <span className="docs-wiki-goal"><Title>{projects.find(({ id }) => id === one.project)?.name ?? ''}</Title></span>}
              </li>
            ))}
          </ul>}
        </LongList>
      )}
    </section>,
    answer?.length === 0,
  )
}

/** The folders that somebody added for this project, above its pages. */
export function ProjectFolders({ project }: { project: number }) {
  const { copy } = useBasics()
  const { answer } = useAnswer(typeof copy === 'object' ? undefined : 'folders', { parts: ['pages', 'trash', 'projects'] })
  const its = answer?.filter((one) => one.project === project) ?? []
  if (its.length === 0) return null
  return (
    <LongList label="Folders on this Mac" rows={its} first={8}>
      {(shown) => <nav className="docs-ways-bar" aria-label="Folders on this Mac">
        {shown.map((one) => (
          <span key={one.id} data-key={one.id} data-actions className="wiki-link">
            <Leads href={folderHref(one.id)} className="docs-wiki-page">
              <Icon name="folder" size={18} /><Title>{plainName(one.name)}</Title>
            </Leads>
            <Actions href={folderHref(one.id)} name={plainName(one.name)} />
          </span>
        ))}
      </nav>}
    </LongList>
  )
}

const read = (id: number, path: string, known: string | null = null, offset = 0, words = '', reveal = false, visible: string[] = []) =>
  ({ window: { read_docs_folder: { id, path, known, offset, words, reveal, visible } } })

function useMatches({ id, revision }: DocsPlace, words: string) {
  const store = useStore()
  const settled = useSettled(words)
  const online = useStanding().is === 'here'
  const [found, setFound] = useState<{ words: string; entries: DocsEntry[] | string; next?: number | null }>()
  useEffect(() => {
    if (!settled || !online) return
    let here = true
    store.call(read(id, '', null, 0, settled)).then((answer) => {
      if (here) setFound(typeof answer === 'object' && 'listing' in answer
        ? { words: settled, ...answer.listing }
        : { words: settled, entries: 'Reconnect the folder and try again.' })
    }).catch((why: unknown) => {
      if (here) setFound({ words: settled, entries: why instanceof Error ? why.message : 'Try again in a moment.' })
    })
    return () => { here = false }
  }, [store, id, revision, settled, online])
  if (!words) return undefined
  if (found?.words === words) {
    const { entries, next } = found
    if (typeof entries === 'string' || next == null || !online) return entries
    const onMore = () => store.call(read(id, '', null, next, words)).then((answer) => {
      if (typeof answer !== 'object' || !('listing' in answer)) throw new Error('Reconnect the folder and try again.')
      // A file can have moved down the list between the two looks.
      const all = new Map([...entries, ...answer.listing.entries].map((one) => [one.path, one]))
      setFound((now) => now === found ? { words, entries: [...all.values()], next: answer.listing.next } : now)
    })
    return { matches: entries, onMore }
  }
  return online ? undefined : 'Search will resume when Nonlinear reconnects.'
}

const editableKind = (kind: DocsEntry['kind']) => ['note', 'text', 'table'].includes(kind)

type Open = { path: string; answer?: DocsRead; problem?: string; last?: LastText | undefined }

function Browse({ place, path, onChoose, onReplace }: { place: DocsPlace; path: string; onChoose: () => Promise<void>; onReplace: () => Promise<void> }) {
  const { id } = place
  const go = useGo()
  const store = useStore()
  const off = useNotNow()
  const online = useStanding().is === 'here'
  const { send, stateOf } = useSending()
  const replacing = stateOf('replace')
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
  const folder: Folder = { ...place, path: place.path ?? '', away, agents: access(place), agents_see_keys: false }
  const hrefOf = (to: string) => folderHref(id, to)
  const [changes] = useWords('changes')
  const changesHref = hrefOf('') + '&changes=1'
  const isAtChanges = changes === '1'
  const [version] = useWords('change')
  const preview = version && Number.isSafeInteger(Number(version)) ? Number(version) : null
  const note = file?.edited
  const edited = note && <Edited folder at={note[0]} writer={note[1]} onVersions={() => {
    go.to(changesHref + (note[2] === null ? '' : `&change=${String(note[2])}`))
  }} />
  const settingsHref = hrefOf(path) + '&settings=1'
  const onOpen = (to: string) => { go.to(hrefOf(to)) }
  const stamps = useRef(new Map<string, string>())
  // The parent can watch an open file or a refused name without opening it again.
  // A refusal has no stamp until the first check. A missing name has a null stamp.
  const waiting = useRef(new Map<string, string | null | undefined>())
  const visible = useRef(new Set<HTMLElement>())
  const observer = useRef<IntersectionObserver>(null)
  const watch = useCallback((row: HTMLElement | null) => {
    if (!row) return undefined
    const rows = visible.current
    observer.current ??= new IntersectionObserver((changes) => {
      for (const change of changes) {
        const item = change.target as HTMLElement
        if (change.isIntersecting && item.isConnected) rows.add(item)
        else rows.delete(item)
      }
    })
    const watching = observer.current
    watching.observe(row)
    return () => { watching.unobserve(row); rows.delete(row) }
  }, [])
  const load = async (at: string, active: () => boolean): Promise<string | undefined> => {
    const current = at === path
    const previous = Object.hasOwn(seen, at) ? seen[at] : undefined
    const known = current && !listing ? file?.stamp : stamps.current.get(at)
    const more = current && listing?.next === offset && known === listing.stamp
    const rows = current && listing ? [...visible.current].map((row) => row.dataset['key']?.split('/').at(-1) ?? '') : []
    const watched = [...waiting.current.keys()].filter((one) => one !== '' && folderOf(one) === at)
    const names = watched.map((one) => one.slice(at ? at.length + 1 : 0))
    const result = await store.call(read(id, at, more ? null : known, more ? offset : 0, '', false, [...names, ...rows])).catch((why: unknown) => {
      if (active() && why instanceof CallRefused && why.status < 500) {
        waiting.current.set(at, undefined)
        stamps.current.delete(at)
        // A folder that went away can no longer tell us that its open file went with it.
        for (const one of watched) waiting.current.delete(one)
      }
      throw why
    })
    if (!active()) return
    if (result === 'away' || result === 'different') {
      if (current || waiting.current.has(path)) {
        waiting.current.clear()
        if (result === 'different') {
          setAway(null)
          setOpened({ path, answer: result })
          return
        }
        const since = Date.now()
        setAway((before) => before ?? { disk: place.name, seen_at: since })
        setOpened({ path, answer: result })
        return 'Reconnect the disk and try again.'
      }
      return
    }
    waiting.current.delete(at)
    if (current) setAway(null)
    if (result === 'unchanged') {
      if (current && file) waiting.current.set(at, file.stamp)
      return
    }
    if (typeof result === 'object' && 'times' in result) {
      for (const [i, one] of watched.entries()) {
        const before = waiting.current.get(one)
        const now = result.times.find(([name]) => name === names[i])?.[2] ?? null
        if (before === undefined) waiting.current.set(one, now)
        else if (before !== now) waiting.current.delete(one)
      }
      if (previous && result.times.length) {
        const times = new Map(result.times.map(([name, time]) => [name, time]))
        const entries = previous.map((entry) => {
          const time = times.get(entry.path.split('/').at(-1) ?? '')
          return time === undefined || time === entry.at ? entry : { ...entry, at: time }
        })
        if (entries.some((entry, i) => entry !== previous[i])) setSeen((old) => ({ ...old, [at]: entries }))
      }
      return
    }
    // A new listing has no stamps for the children. Check them again, also when a folder returns.
    for (const one of watched) waiting.current.delete(one)
    if (typeof result === 'object' && 'listing' in result) {
      const page = result.listing
      if (more && listing.stamp !== page.stamp) {
        // A new ordering needs a fresh first page.
        setLimit({ path, offset: 0 })
        return
      }
      if (more && previous) page.entries = previous.concat(page.entries)
      // Only a changed directory needs its previously displayed pages read again.
      while (page.next !== null && page.entries.length < (previous?.length ?? 0) && active()) {
        const rest = await store.call(read(id, at, null, page.next))
        if (typeof rest !== 'object' || !('listing' in rest) || rest.listing.stamp !== page.stamp) return
        page.entries.push(...rest.listing.entries)
        page.next = rest.listing.next
      }
      if (!active()) return
      stamps.current.set(at, page.stamp)
      setSeen((old) => ({ ...old, [at]: page.entries }))
    }
    if (current) {
      if (typeof result === 'object' && 'file' in result) waiting.current.set(path, result.file.stamp)
      const last = place.write && typeof result === 'object' && 'file' in result && result.file.text !== null && editableKind(result.file.kind)
        ? { raw: result.file.text, revision: place.revision } : undefined
      setOpened({ path, answer: result, last })
    }
    return undefined
  }
  const onLook = (at: string) => at === path ? Promise.resolve() : load(at, () => true).then(() => undefined)
  const refresh = useEffectEvent(async (active: () => boolean) => {
    const current = () => load(path, active).catch((why: unknown) => {
      const message = why instanceof Error ? why.message : 'Try again in a moment.'
      if (active() && !(why instanceof Lost) && store.standing().is === 'here') {
        setAway(null)
        const last = here?.last
        setOpened({ path, problem: message, last: last && { ...last, since: last.since ?? Date.now() } })
      }
      return message
    })
    const parents = [...new Set(['', ...waysTo(path), ...expanded])].filter((at) => at !== path)
    const paused = waiting.current.has(path)
    const requests = parents.filter((at) => !waiting.current.has(at)).map((at) => load(at, active))
    const result = paused ? undefined : current()
    await Promise.allSettled(requests)
    if (paused && active() && !waiting.current.has(path)) return current()
    return result
  })
  const [again, check] = useState(0)
  const retry = useRef<() => Promise<string | undefined>>(null)
  const onLookAgain = async () => {
    const problem = retry.current ? await retry.current() : off
    if (problem) throw new Error(problem)
  }
  useEffect(() => {
    let here = true
    if (!online) return
    waiting.current.clear()
    let pending: Promise<string | undefined> | undefined
    const run = () => {
      pending ??= refresh(() => here).finally(() => { pending = undefined })
      return pending
    }
    retry.current = run
    const look = () => {
      if (pending || document.hidden) return
      run().catch((why: unknown) => {
        if (here) setOpened({ path, problem: why instanceof Error ? why.message : 'Try again in a moment.' })
      })
    }
    look()
    const timer = setInterval(look, 1_000)
    document.addEventListener('visibilitychange', look)
    return () => {
      here = false
      retry.current = null
      clearInterval(timer)
      document.removeEventListener('visibilitychange', look)
    }
  }, [store, id, place.revision, path, offset, again, online])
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
  const onMore = useMemo(() => next == null || next === offset || !online ? undefined :
    () => { setLimit({ path, offset: next }) }, [next, offset, path, online])
  const different = answer === 'different'
  const folderLoading = !here && (!path || entry?.kind === 'folder')
  const canOpen = file && file.kind !== 'keys'
  const editable = place.write && file?.text != null && editableKind(file.kind)
  const contents = isAtChanges ? <FolderChanges key={preview} {...{ place, hrefOf, preview }} readFile={(item) => store.call(read(id, item))} /> : different ? (
    <div className="folder-column">
      <p role="alert">This looks like a different folder than the one you added.</p>
      <Button off={off} isPending={replacing.isSending} onPress={() => { send('replace', onReplace) }}>Choose the folder again…</Button>
      {replacing.problem && <Refused what="Couldn’t reconnect the folder.">{replacing.problem}</Refused>}
    </div>
  ) : listing || away || folderLoading ? (
    <Listing key={path} {...{ folder, name, hrefOf, settingsHref, onOpen, onLookAgain }}
      entries={Object.hasOwn(seen, path) ? seen[path] : undefined} problem={here?.problem} onLook={() => { check((n) => n + 1) }}
      watch={watch} onMore={onMore} total={listing?.total} />
  ) : here?.problem ? (
    <div className="folder-column">
      <Refused what="Couldn’t open this item.">{here.problem}</Refused>
      <Button off={off} onPress={() => { check((n) => n + 1) }}>Check again</Button>
      {place.write && path && (place.hidden || !path.split('/').some((part) => part.startsWith('.'))) && (
        <MissingText key={path} {...{ place, path, name }} last={here.last} onSaved={() => { check((n) => n + 1) }} />
      )}
    </div>
  )
    : editable && file.text !== null ? <WriteFile key={JSON.stringify([path, place.revision])} {...{ name, path, place, hrefOf, edited }} file={file.text} links={file.links} recovery={file.recovery} changesHref={changesHref} onOpenIn={openIn}
        onSaved={() => { check((n) => n + 1) }} />
    : <Preview key={answer === 'protected' ? JSON.stringify([path, entry?.at]) : path} {...{ name, answer, reveal, hrefOf, edited }} onClose={() => { onOpen(folderOf(path)) }} />
  return (
    <Folders
      {...{ folder, entry, onOpen, seen, onLook, docsHref, settingsHref, hrefOf, onLookAgain, onUnfold, onMore, off, different }}
      open={path}
      read={contents}
      newFile={place.write && !away && !different && !isAtChanges
        ? (parent) => <FileActions key={parent} place={place} path={parent} off={off} /> : undefined}
      {...{ changesHref, isAtChanges }}
      onAddFolder={onChoose}
      {...(!different && { onShowInFinder: (target: string) => show(target, false) })}
      onOpenIn={canOpen && !editable ? openIn : undefined}
      useFound={function useFound(words) { return useMatches(place, words) }}
    />
  )
}
