import { useState } from 'react'
import { toast } from '../../parts/toast.tsx'
import { useAnswer, useBasics, useNotNow, useRows, useStore, useWhichData } from '../../store/hooks.tsx'
import { usePageWriting } from '../../store/pages.ts'
import type { PageAction } from '../../wire/PageAction.ts'
import type { PageView } from '../../wire/PageView.ts'
import { useNewIssues } from '../new/live.tsx'
import { Screen } from '../panes/panes.tsx'
import { useSaidHere } from '../panes/said-here.ts'
import { Problem } from '../panes/sending.tsx'
import { useGo, useWords } from '../shell/router.tsx'
import { pageHref as hrefOf, projectPagesHref as projectHref } from '../find/leads.ts'
import { useUndoing } from '../shell/undoing.tsx'
import { Docs } from './home.tsx'
import type { OldVersions, OpenPage } from './made-of.ts'
import { Pages, type PagesProps } from './pages.tsx'

const asks = (page: number, version: number | null = null) => ({ page: { page, version, section: null } })
const follows = { parts: ['pages'] } as const

function usePage(page: number, needsAbout: boolean): OpenPage {
  const { answer, isGone } = useAnswer(asks(page), follows)
  const fields = usePageWriting(page, answer)
  const { answer: versions } = useAnswer({ page_versions: { page } }, follows)
  const { answer: all } = useAnswer({ pages: { project: null, words: '' } }, follows)
  const issues = useRows()
  const go = useGo()
  const targets = new Map(answer?.targets)
  const checked = answer?.line.checked
  const wrong = checked && typeof checked === 'object' && 'wrong' in checked ? checked.wrong : null
  return {
    ...fields,
    text: { ...fields.text, onGo: go.to, pageNames: all?.filter((line) => line.id !== page).map(({ name }) => name), issues },
    linked: all && ((name) => {
      const id = targets.get(name)
      const found = all.filter((line) => id === undefined ? line.name === name : line.id === id)
      return found.length === 1 && found[0] ? hrefOf(found[0]) : undefined
    }),
    page: answer ? {
      ...answer.line, text: answer.text, checked_at: answer.checked_at,
      beside: answer.beside.map(({ place, ...other }) => ({ ...place, ...other })),
      here: answer.readers.map((name) => ({ name, doing: null })),
      needs_work: wrong && { text: wrong.words, at: wrong.at }, changed: null, left_out: null,
    } : isGone ? null : undefined,
    about: needsAbout && answer && versions && all ? {
      versions,
      links: all.filter(({ id }) => answer.links.includes(id)).map((line) => ({ kind: 'page', name: line.name, href: hrefOf(line) })),
    } : undefined,
  }
}

function usePageVersions(page: number, version: number | null): OldVersions {
  const { answer: versions } = useAnswer({ page_versions: { page } }, follows)
  const { answer: now } = useAnswer(asks(page), follows)
  const { answer: was } = useAnswer(asks(page, version), follows)
  return {
    versions,
    compare: version !== null && now && was ? {
      version, stretches: [{ was: was.text, now: now.text, places: was.text === now.text ? [] : [
        { was: was.text, now: now.text, was_line: 0, now_line: 0, by: now.line.writer },
      ] }],
    } : undefined,
  }
}

function useDocs(project: number | null) {
  const store = useStore()
  const { crew, retired, projects, owner_name } = useBasics()
  const off = useNotNow()
  const { answer, problem } = useAnswer({ pages: { project, words: '' } }, follows)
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
  return { pages: answer, problem, projects, onExport, crew: crew.map(({ name }) => name), onNew, ownerName: owner_name ?? 'You', faceOf, off, hrefOf, projectHref }
}

export function LiveDocs() {
  const [chosen] = useWords('doc')
  const go = useGo()
  const docs = useDocs(null)
  const [fresh, setFresh] = useState<number>()
  const newFromHome = fresh === undefined ? undefined : { id: fresh, seen: () => { setFresh(undefined) } }
  if (chosen) return <Screen title="Docs"><ProjectPages project={null} newFromHome={newFromHome} /></Screen>
  if (!docs.pages) return docs.problem ? <Problem>{docs.problem}</Problem> : null
  return <Docs {...docs} pages={docs.pages} onNew={(name) => docs.onNew(name).then((id) => {
    setFresh(id)
    go.to(hrefOf({ id, project: null }))
  })} />
}

export function ProjectPages({ project, newFromHome }: { project: number | null } & Pick<PagesProps, 'newFromHome'>) {
  const docs = useDocs(project)
  const store = useStore()
  const data = useWhichData()
  const [chosen, select] = useWords('doc')
  const [isAboutOpen, onAbout] = useState(false)
  const [isVersionsOpen, onVersions] = useState(false)
  const undoing = useUndoing()
  const send = useSaidHere(true)
  const newIssues = useNewIssues()
  const go = useGo()
  if (!docs.pages) return docs.problem ? <Problem>{docs.problem}</Problem> : null
  const change = (page: number, action: PageAction) => send({ owner: { change_page: { page, change: action } } }).then(() => undefined)
  const from = (page: number) => (store.answered(asks(page)).answer as PageView | undefined)?.sha ?? ''
  const takeBack = (page: number, version: number) => change(page, { take_back: { version } })
  return (
    <Pages
      {...docs}
      key={data}
      newFromHome={newFromHome}
      pages={docs.pages.filter((line) => line.project === project)}
      open={chosen ? Number(chosen) : null}
      onOpen={(id) => { select(String(id)) }}
      {...{ usePage, usePageVersions, isAboutOpen, onAbout, isVersionsOpen, onVersions }}
      onOwner={(page, owner) => change(page, { owner })}
      onOnlyOwnerWrites={(page, only) => change(page, { access: { private: false, only_owner_writes: only } })}
      onMakePrivate={(page) => change(page, { access: { private: true, only_owner_writes: true } })}
      onShowToAgents={(page) => change(page, { access: { private: false, only_owner_writes: false } })}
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
      onTrash={(page) => {
        const answer = send({ owner: { trash: [{ kind: 'page', id: String(page) }] } }, (events) => {
          undoing.changed('Moved the page to the trash.', events ?? [], [])
        })
        undoing.sent(answer)
        return answer.then(() => undefined)
      }}
    />
  )
}
