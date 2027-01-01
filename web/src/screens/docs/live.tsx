import { useEffect, useMemo, useState } from 'react'
import { Segments } from '../../parts/segments.tsx'
import { Button } from '../../parts/button.tsx'
import { toast } from '../../parts/toast.tsx'
import { useAnswer, useBasics, useNotNow, usePref, useRows, useStore, useWhichData } from '../../store/hooks.tsx'
import { usePageWriting } from '../../store/pages.ts'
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
import { IssuesBlock } from './issues-block.tsx'
import { PagesMap } from './map.tsx'
import { usePageFiles } from './page-files.tsx'
import { usePageNames } from './page-links.tsx'
import { ALL_DOCS } from './docs-table.tsx'
import { DocsFolders } from '../folders/live.tsx'
import { Docs } from './home.tsx'
import type { DocsView, OldVersions, OpenPage, ProjectFile } from './made-of.ts'
import { Pages, type PagesProps } from './pages.tsx'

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
  const { answer: versions, problem: noVersions } = useAnswer({ page_versions: { page } }, follows)
  const { all, names, href } = usePageNames()
  // About lists backlinks. The editor can suggest any issue.
  const { answer: named, problem: notNamed } = useAnswer(needsAbout ? { window: { page_named_in: { page } } } : { page_versions: { page } }, needsAbout ? { ...follows, anyIssue: true } : follows)
  const issues = named?.flatMap((one) => ('status_kind' in one ? [one] : []))
  const rows = useRows()
  const go = useGo()
  const files = usePageFiles({ id: page, project: answer?.line.project ?? null }, answer?.files ?? noFiles)
  const targets = new Map(answer?.targets)
  const checked = answer?.line.checked
  const wrong = checked && typeof checked === 'object' && 'wrong' in checked ? checked.wrong : null
  return {
    ...fields,
    text: {
      ...fields.text, onGo: go.to, pageNames: names, issues: rows,
      onChange: (words) => {
        if (found && words !== fields.text.value) setFound('')
        fields.text.onChange(words)
      },
    },
    pageFiles: files,
    blocks,
    linked: all && ((name) => href(name, targets.get(name))),
    problem: answer ? noVersions : problem,
    page: answer ? {
      ...answer.line, text: answer.text, checked_at: answer.checked_at,
      ...(at?.id === page && { found: at.version === answer.version ? at : null }),
      beside: answer.beside.map(({ place, ...other }) => ({ ...place, ...other })),
      here: answer.readers.map(({ name, issue }) => ({ name, doing: issue === null ? null : `Reading for ${issue}` })),
      needs_work: wrong && { text: wrong.words, at: wrong.at }, changed: null, left_out: null,
    } : isGone ? null : undefined,
    about: needsAbout && answer && versions && all && (issues ?? notNamed) !== undefined ? {
      versions,
      links: [
        ...all.filter(({ id }) => answer.links.includes(id)).map((line) => ({ kind: 'page', name: line.name, href: hrefOf(line) }) as const),
        ...(issues ?? []).map(({ issue, title, status_kind }) => ({ kind: 'issue', name: `${issue}, ${title}`, href: addressOf('/issue/:issue', { issue }), status: status_kind }) as const),
      ],
    } : undefined,
  }
}

function usePageVersions(page: number, version: number | null): OldVersions {
  const { answer: versions, problem: noVersions } = useAnswer({ page_versions: { page } }, follows)
  const { answer: compare, problem } = useAnswer(version === null ? { page_versions: { page } } : { window: { page_compare: { page, version } } }, follows)
  return { versions, compare: compare && 'stretches' in compare ? compare : undefined, problem: versions ? problem : noVersions }
}

const fileHref = ({ id, issue }: ProjectFile) => addressOf('/issue/:issue/file/:file', { issue, file: String(id) })

function useDocs(project: number | null) {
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
  const onNew = (name: string, parent?: number) => send({ new_page: { name, project, parent: parent ?? null, text: '', private: false } })
  const onExport = (page: number | null) => {
    void store.call({ window: { export_pages: { page } } }).then((folder) => {
      if (folder !== null) toast({ text: 'Exported the saved Markdown.', icon: 'check' })
    }).catch((why: unknown) => {
      toast({ text: 'Couldn’t export the pages.', note: why instanceof Error ? why.message : String(why), wrong: true })
    })
  }
  return { pages: answer, files, fileHref, view, onView, waiting, projects, onExport, crew: crew.map(({ name }) => name), onNew, ownerName: owner_name ?? 'You', faceOf, off, hrefOf, projectHref }
}

export function LiveDocs() {
  const [chosen] = useWords('doc')
  const go = useGo()
  const docs = useDocs(null)
  const [fresh, setFresh] = useState<number>()
  const newFromHome = fresh === undefined ? undefined : { id: fresh, seen: () => { setFresh(undefined) } }
  if (pageNumber.test(chosen)) return <Screen title="Docs"><ProjectPages project={null} newFromHome={newFromHome} /></Screen>
  if (!docs.pages) return <Screen title="Docs">{docs.waiting}</Screen>
  const pages = docs.pages
  return <DocsFolders>{(folders, empty) => <Docs {...docs} folders={folders} noFolders={empty} pages={pages} files={docs.files} onNew={(name) => docs.onNew(name).then((id) => {
    setFresh(id)
    go.to(hrefOf({ id, project: null }))
  })} />}</DocsFolders>
}

export function ProjectPages({ project, newFromHome }: { project: number | null } & Pick<PagesProps, 'newFromHome'>) {
  const docs = useDocs(project)
  const store = useStore()
  const data = useWhichData()
  const { entry } = useAddress()
  const [chosen, select] = useWords('doc')
  const [found, setFound] = useWords('found')
  useEffect(() => {
    if (found && readPlace(found)?.id !== Number(chosen)) setFound('')
  }, [found, chosen, setFound])
  const [isAboutOpen, onAbout] = useState(false)
  const [isVersionsOpen, onVersions] = useState(false)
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
  const from = (page: number) => (store.answered(asks(page)).answer as PageView | undefined)?.sha ?? ''
  const takeBack = (page: number, version: number) => change(page, { take_back: { version } })
  const list = (
    <Pages
      {...docs}
      key={data}
      newFromHome={newFromHome}
      pages={pages}
      project={its?.name}
      // The files of all projects have their place in Docs.
      files={project === null ? [] : (docs.files ?? [])}
      onFile={(file) => { go.to(fileHref(file)) }}
      {...{ folded, onFold }}
      homeName={project === null ? 'All docs' : 'Wiki home'}
      isHome={project !== null && chosen === HOME}
      onHome={() => {
        if (project === null) go.to('/docs')
        else select(HOME)
      }}
      home={its ? { ...docs, pages, name: its.name, goal: its.goal } : null}
      open={pageNumber.test(chosen) ? Number(chosen) : null}
      onOpen={(id) => { select(String(id)) }}
      {...{ usePage, usePageVersions, isAboutOpen, onAbout, isVersionsOpen, onVersions }}
      onOwner={(page, owner) => change(page, { owner })}
      onAccess={(page, access) => change(page, { access: { private: access === 'none', only_owner_writes: access !== 'write' } })}
      onCheck={(page, until, how) => send({ check_page: { page, until, how } }).then(() => undefined)}
      onKeepWords={(page, words) => send({ page_wrong: { page, words } }).then(() => undefined)}
      onIssue={(_, words) => {
        newIssues.begin(words)
        go.to('/new')
        return Promise.resolve(false)
      }}
      onTakeBack={(page, version) => takeBack(page, version).then(() => ({ stayed: 0 }))}
      onPutPiecesBack={takeBack}
      onSettle={(page, id, how) => change(page, { settle: { id, how, from: from(page) } })}
      onPutBack={(page, version) => change(page, { put_back: { version, from: from(page) } })}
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
        send({ owner: { duplicate_page: { page } } }).then((id) => {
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
  if (!finding || !map || project === null || pages.length === 0 || isVersionsOpen) return list
  const ways = <Segments label="Page layout" choices={[{ id: 'pages', name: 'Pages' }, { id: 'map', name: 'Map' }]} value={shows} onChange={onShows} />
  return (
    <div className="docs-ways">
      {isMap ? (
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
      ) : <><div className="docs-ways-bar">{ways}</div>{list}</>}
    </div>
  )
}
