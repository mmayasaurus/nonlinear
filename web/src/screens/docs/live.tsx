import { useEffect, useMemo, useState } from 'react'
import { Segments } from '../../parts/segments.tsx'
import { Button } from '../../parts/button.tsx'
import { toast } from '../../parts/toast.tsx'
import { useAnswer, useBasics, useNotNow, usePref, useRows, useStore, useWhichData } from '../../store/hooks.tsx'
import { usePageSuggesting, usePageWriting } from '../../store/pages.ts'
import type { Store } from '../../store/store.ts'
import type { NewPage } from '../../wire/NewPage.ts'
import type { PageAction } from '../../wire/PageAction.ts'
import type { PageView } from '../../wire/PageView.ts'
import { readPlace } from '../find/passage.ts'
import { useNewIssues } from '../new/live.tsx'
import { Screen } from '../panes/panes.tsx'
import { useSaidHere } from '../panes/said-here.ts'
import { Problem } from '../panes/sending.tsx'
import { entryNow, useAddress, useChoice, useGo, useWords } from '../shell/router.tsx'
import { pageHref as hrefOf, projectPagesHref as projectHref } from '../find/leads.ts'
import { useKept } from '../shell/around.ts'
import { addressOf } from '../shell/screen.ts'
import { useUndoing } from '../shell/undoing.tsx'
import { PageNotes } from './page-notes.tsx'
import { PageReview } from './suggestions.tsx'
import { IssuesBlock } from './issues-block.tsx'
import { PagesMap } from './map.tsx'
import { usePageFiles } from './page-files.tsx'
import { usePageNames } from './page-links.tsx'
import { ALL_DOCS } from './docs-table.tsx'
import { DocsFolders } from '../folders/live.tsx'
import { Docs } from './home.tsx'
import type { DocsView, OldVersions, OpenPage, ProjectFile } from './made-of.ts'
import { usePageSince } from './since.ts'
import { Pages } from './pages.tsx'

const asks = (page: number, version: number | null = null) => ({ page: { page, version, section: null } })
const follows = { parts: ['pages'] } as const
const blocks = { issues: IssuesBlock }
const noFiles: PageView['files'] = []
/** In the address, in the place of the number of a page. */
const HOME = 'home'
const pageNumber = /^[1-9]\d{0,15}$/

function usePage(page: number, needsAbout: boolean): OpenPage {
  const [found, setFound] = useWords('found')
  const at = useMemo(() => readPlace(found), [found])
  const { answer, isGone, problem } = useAnswer(asks(page), follows)
  const fields = usePageWriting(page, answer)
  const suggesting = usePageSuggesting(page, answer)
  const send = useSaidHere(true)
  const { changed, left_out, since } = usePageSince(page, answer, (change) => send({ owner: { change_page: { page, change } } }).then(() => undefined))
  const { answer: versions, problem: noVersions } = useAnswer({ page_versions: { page } }, follows)
  const { all, names, href, problem: noNames } = usePageNames(answer?.targets)
  // About lists backlinks. The editor can suggest any issue.
  const { answer: named, problem: notNamed } = useAnswer(needsAbout ? { window: { page_named_in: { page } } } : { page_versions: { page } }, needsAbout ? { ...follows, anyIssue: true } : follows)
  const issues = named?.flatMap((one) => ('status_kind' in one ? [one] : []))
  const rows = useRows()
  const go = useGo()
  const files = usePageFiles({ id: page, project: answer?.line.project ?? null }, answer?.files ?? noFiles, suggesting.isOn)
  const checked = answer?.line.checked
  const wrong = checked && typeof checked === 'object' && 'wrong' in checked ? checked.wrong : null
  const inEditor = (text: OpenPage['text']): OpenPage['text'] => ({
    ...text, onGo: go.to, pageNames: names, issues: rows,
    onChange: (words) => {
      if (found && words !== text.value) setFound('')
      text.onChange(words)
    },
  })
  return {
    ...fields,
    text: inEditor(fields.text),
    suggesting: { ...suggesting, text: inEditor(suggesting.text) },
    pageFiles: files,
    since,
    ...(answer && { notes: { version: answer.version, panel: PageNotes }, suggestions: { waiting: answer.suggestions ?? 0, panel: PageReview } }),
    blocks,
    linked: all && ((name) => href(name)),
    problem: answer ? noVersions ?? notNamed ?? noNames : problem,
    page: answer ? {
      ...answer.line, deciders: answer.deciders ?? [], only: answer.only ?? [], kept_access: answer.access, text: answer.text, checked_at: answer.checked_at,
      ...(at?.id === page && { found: at.version === answer.version ? at : null }),
      beside: answer.beside.map(({ place, ...other }) => ({ ...place, ...other })),
      here: answer.readers.map(({ name, issue }) => ({ name, doing: issue === null ? null : `Reading for ${issue}` })),
      needs_work: wrong && { text: wrong.words, at: wrong.at }, changed, left_out,
    } : isGone ? null : undefined,
    about: needsAbout && answer && versions && all && issues ? {
      versions,
      links: [
        ...all.filter(({ id }) => answer.links.includes(id)).map((line) => ({ kind: 'page', name: line.name, href: hrefOf(line) }) as const),
        ...issues.map(({ issue, title, status_kind }) => ({ kind: 'issue', name: `${issue}, ${title}`, href: addressOf('/issue/:issue', { issue }), status: status_kind }) as const),
      ],
    } : undefined,
  }
}

function usePageVersions(page: number, version: number | null): OldVersions {
  // Versions replaces the editor. Keep watching the page whose saved text Restore will check.
  const { answer: current, problem: noPage } = useAnswer(asks(page), follows)
  const { answer: versions, problem: noVersions } = useAnswer({ page_versions: { page } }, follows)
  const selected = versions?.find((one) => one.version === version)
  const { answer: beside, problem } = useAnswer(version === null || !selected || (typeof selected.how === 'object' && 'renamed' in selected.how) ? { page_versions: { page } } : { window: { page_compare: { page, version } } }, follows)
  const compare = beside && 'stretches' in beside ? beside : undefined
  // Three answers, and an edit can come between them. Only the text that is shown may be replaced.
  const matches = current && current.version === versions?.[0]?.version && current.sha === compare?.sha
  const failed = noVersions ?? noPage ?? problem
  return {
    versions, from: compare?.sha, problem: failed,
    compare: matches && !failed ? compare : undefined,
  }
}

const fileHref = ({ id, issue }: ProjectFile) => addressOf('/issue/:issue/file/:file', { issue, file: String(id) })

export function useDocs(project: number | null) {
  const store = useStore()
  const { crew, retired, projects, owner_name } = useBasics()
  const off = useNotNow()
  const list = { pages: { project, words: '' } }
  const { answer, problem } = useAnswer(list, follows)
  const waiting = problem ? <>
    <Problem>{problem}</Problem>
    <Button onPress={() => { void store.askAgain(list).catch(() => { /* The watch shows the error. */ }) }}>Try again</Button>
  </> : <p className="docs-waits" role="status" aria-busy="true">Loading pages…</p>
  // Any issue can get a file, or go into a project.
  const { answer: files } = useAnswer({ window: { project_files: { project } } }, { anyIssue: true, parts: ['trash'] })
  const [view, onView] = useKept<DocsView>('docs.view', ALL_DOCS)
  const faceOf = (name: string) => [...crew, ...retired].find((one) => one.name === name)?.portrait ?? null
  const send = useSaidHere(true)
  const onNew = (name: string, choices: Pick<NewPage, 'private'> & Partial<Pick<NewPage, 'parent' | 'project'>>) =>
    send({ new_page: { name, project, parent: null, text: '', ...choices } })
  const onExport = (page: number | null) => {
    void store.call({ window: { export_pages: { page } } }).then((folder) => {
      if (folder !== null) toast({ text: 'Exported the saved Markdown.', icon: 'check' })
    }).catch((why: unknown) => {
      toast({ text: 'Couldn’t export the pages.', note: why instanceof Error ? why.message : String(why), wrong: true })
    })
  }
  return { pages: answer, files, fileHref, view, onView, waiting, projects, onExport, crew: crew.map(({ name }) => name), onNew, ownerName: owner_name ?? 'You', faceOf, off, hrefOf, projectHref }
}

// Opening a project leaves Docs. Only this window should start editing the new page's name.
const madeHere = new WeakMap<Store, { id: number; data: number }>()

export function LiveDocs() {
  const [chosen] = useWords('doc')
  const { entry } = useAddress()
  const go = useGo()
  const docs = useDocs(null)
  const store = useStore()
  const data = useWhichData()
  if (pageNumber.test(chosen)) return <Screen title="Docs"><ProjectPages project={null} docs={docs} /></Screen>
  if (!docs.pages) return <Screen title="Docs">{docs.waiting}</Screen>
  const pages = docs.pages
  return <DocsFolders>{(folders, empty) => <Docs {...docs} key={data} canChoose folders={folders} noFolders={empty} pages={pages} files={docs.files} onNew={(name, choices) => docs.onNew(name, choices).then((id) => {
    if (entryNow() !== entry || store.whichData() !== data) return
    madeHere.set(store, { id, data })
    go.to(hrefOf({ id, project: choices.project }))
  })} />}</DocsFolders>
}

export function ProjectPages({ project, docs }: { project: number | null; docs: ReturnType<typeof useDocs> }) {
  const store = useStore()
  const data = useWhichData()
  const { entry } = useAddress()
  const [chosen, select] = useWords('doc', 'note')
  const [note] = useWords('note')
  const hasNote = pageNumber.test(note) || note.startsWith('page note ')
  const [isAboutOpen, onAbout] = useState(hasNote)
  const [found, setFound] = useWords('found')
  useEffect(() => {
    if (found && readPlace(found)?.id !== Number(chosen)) setFound('')
  }, [found, chosen, setFound])
  const fresh = madeHere.get(store)
  const newFromHome = fresh?.data === data && String(fresh.id) === chosen ? {
    id: fresh.id,
    seen: () => { if (madeHere.get(store) === fresh) madeHere.delete(store) },
  } : undefined
  // Following a link in the comparison opens the other page itself.
  const [versionsAt, setVersionsAt] = useState<string>()
  const isVersionsOpen = versionsAt === entry
  const onVersions = (open: boolean) => {
    setVersionsAt((at) => open ? entry : at === entry ? undefined : at)
  }
  const link = `${chosen}/${note}`
  const [lastLink, rememberLink] = useState(link)
  if (lastLink !== link) {
    rememberLink(link)
    if (hasNote) {
      onAbout(true)
      onVersions(false)
    }
  }
  const undoing = useUndoing()
  const send = useSaidHere(true)
  const newIssues = useNewIssues()
  const go = useGo()
  const [folded, onFold] = useKept<string[]>('docs.folded', [])
  // In the address: a page that is opened from the map is left again with Back.
  const [shows, onShows] = useChoice('shows', 'pages', ['pages', 'map'])
  const [finding] = usePref<boolean>('finding.enabled', true)
  const [map] = usePref<boolean>('finding.map', true)
  const isMap = finding && map && project !== null && shows === 'map' && !isVersionsOpen
  const { answer: more, problem: unknown } = useAnswer(isMap ? { window: { pages_map: { project } } } : { pages: { project, words: '' } }, { ...follows, anyIssue: isMap })
  if (!docs.pages) return docs.waiting
  const its = docs.projects.find(({ id }) => id === project)
  const pages = docs.pages.filter((line) => line.project === project)
  const change = (page: number, action: PageAction) => send({ owner: { change_page: { page, change: action } } }).then(() => undefined)
  const saved = (page: number) => store.answered(asks(page)).answer as PageView | undefined
  const takeBack = (page: number, version: number) => change(page, { take_back: { version } })
  const list = (
    <Pages
      {...docs}
      key={data}
      canChoose
      newFromHome={newFromHome}
      pages={pages}
      project={its?.name}
      // The files of all projects have their place in Docs.
      files={project === null ? [] : (docs.files ?? [])}
      onFile={(file) => { go.to(fileHref(file)) }}
      {...{ folded, onFold }}
      homeHref={project === null ? '/docs' : projectHref(project) + '?doc=home'}
      homeName={project === null ? 'All docs' : 'Wiki home'}
      isHome={project !== null && chosen === HOME}
      onHome={() => {
        if (project === null) go.to('/docs')
        else select(HOME)
      }}
      home={its ? { ...docs, pages, name: its.name, goal: its.goal } : null}
      open={pageNumber.test(chosen) ? Number(chosen) : null}
      onOpen={(id) => { if (entryNow() === entry) select(String(id)) }}
      {...{ usePage, usePageVersions, isAboutOpen, onAbout, isVersionsOpen, onVersions }}
      onOwner={(page, owner) => change(page, { owner })}
      onAccess={(page, access, from) => change(page, { access: { private: access === 'none', only_owner_writes: access !== 'write', suggests: access === 'suggest', ...(from !== undefined && { from }) } })}
      onAccessFor={(page, agents, from) => change(page, { access_for: { agents, from } })}
      onDeciders={(page, deciders) => change(page, { deciders })}
      onCheck={(page, until, how) => send({ check_page: { page, until, how } }).then(() => undefined)}
      onKeepWords={(page, words) => send({ page_wrong: { page, words } }).then(() => undefined)}
      onIssue={(page, words) => {
        const where = saved(page)?.line.project
        const inProject = where === undefined ? its : docs.projects.find(({ id }) => id === where)
        newIssues.begin(words, inProject && { team: inProject.team, project: inProject.id, priority: 0, parent: null }, '', page)
        go.to('/new')
        return undefined
      }}
      onTakeBack={(page, version) => takeBack(page, version).then(() => ({ stayed: 0 }))}
      onPutPiecesBack={takeBack}
      onSettle={(page, id, how) => change(page, { settle: { id, how, from: saved(page)?.sha ?? '' } })}
      onPutBack={(page, version, seen) => change(page, { put_back: { version, from: seen ?? '' } })}
      onMove={(page, to, isShown) => {
        const name = pages.find(({ id }) => id === page)?.name ?? 'The page'
        const inside = pages.find(({ id }) => id === to.parent)?.name ?? 'another page'
        const where = to.parent === null ? 'at the top level' : `inside “${inside}”`
        const tell = (events: readonly number[]) => {
          if (isShown) undoing.noted(events, [], `Moved “${name}”.`)
          else undoing.changed(`“${name}” is ${where}.`, events, [])
        }
        const answer = send({ owner: { move_page: { page, ...to } } }, (events) => { tell(events ?? []) })
        undoing.sent(answer)
        return answer.then(() => undefined)
      }}
      onDuplicate={(page) => {
        store.call({ owner: { duplicate_page: { page } } }).then((id) => {
          if (entryNow() !== entry) return
          select(String(id))
          toast({ text: 'This is the duplicate.', icon: 'docs' })
          // The window says what was refused.
        }, () => undefined)
      }}
      onTrash={(page) => {
        const answer = send({ owner: { trash: [{ kind: 'page', id: String(page) }] } }, (events) => {
          undoing.changed('Moved the page to Trash.', events ?? [], [])
        })
        undoing.sent(answer)
        return answer.then(() => undefined)
      }}
    />
  )
  if (!finding || !map || project === null || isVersionsOpen) return list
  // Keep Pages mounted when the first page arrives. It knows whose name to focus.
  const ways = <Segments label="Page layout" choices={[{ id: 'pages', name: 'Pages' }, { id: 'map', name: 'Map' }]} value={shows} onChange={onShows} />
  return (
    <div className="docs-ways">
      {isMap && pages.length > 0 ? (
        <PagesMap
          key={data}
          ways={ways}
          name={its?.name ?? 'the project'}
          pages={pages}
          problem={unknown}
          more={more?.flatMap((one) => ('begins' in one ? [one] : []))}
          hrefOf={(page) => hrefOf(page)}
          {...{ folded, onFold }}
        />
      ) : <>{pages.length > 0 && <div className="docs-ways-bar">{ways}</div>}{list}</>}
    </div>
  )
}
