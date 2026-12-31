import { useMemo, type ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { pickedColors, ProjectMark } from '../../icons/marks.tsx'
import { Button, IconButton } from '../../parts/button.tsx'
import { Empty } from '../../parts/empty.tsx'
import { useGoesAway } from '../../parts/hanging.ts'
import { Leads } from '../../parts/link.tsx'
import { Scroller } from '../../parts/scroller.tsx'
import { Title } from '../../parts/title.tsx'
import type { ProjectView } from '../../wire/ProjectView.ts'
import { Quiet, Screen } from '../panes/panes.tsx'
import { useSending } from '../panes/sending.tsx'
import { Refused } from '../said/refused.tsx'
import { DocsTable, type DocsTableProps } from './docs-table.tsx'
import type { PageLine } from './made-of.ts'
import { fromTop, inTree } from './tree.ts'
import './docs.css'

export interface DocsProps extends Omit<DocsTableProps, 'projects' | 'isOneProject'> {
  folders?: ReactNode
  noFolders?: boolean
  projects: readonly Pick<ProjectView, 'id' | 'name' | 'goal' | 'color'>[]
  /** The tab "Pages" of a project. */
  projectHref: (project: number) => string
  /** Makes a page for all projects, and opens it. */
  onNew: (name: string) => Promise<unknown>
  onExport?: (page: number | null) => void
  off?: string | undefined
}

/** So many pages of a project stand on its card. */
const ON_CARD = 2

/** "Docs": the pages and files of all projects together. */
export function Docs({ folders, noFolders = !folders, projects, projectHref, onNew, onExport, off, ...table }: DocsProps) {
  const { pages, files, hrefOf } = table
  const { send, stateOf } = useSending()
  const { isSending, problem } = stateOf('new')
  const wikis = useMemo(() => {
    const order = fromTop(inTree(pages))
    return projects
      .map((project) => ({ project, first: order.filter((page) => page.project === project.id).slice(0, ON_CARD) }))
      .filter(({ first }) => first.length > 0)
  }, [pages, projects])
  const make = () => {
    send('new', async () => {
      await onNew('New page')
    })
  }
  const button = <NewPage {...{ off, isSending }} onPress={make} />
  const refused = problem !== undefined && <Refused what="Couldn’t create the page.">{problem}</Refused>
  if (noFolders && pages.length === 0 && !files?.length) {
    return (
      <Screen title="Docs" sub="Pages and files from every project">
        <Quiet>
          <div className="docs-home-none">
            <Empty icon="docs" title="No pages yet" actions={<>{button}{refused}</>}>
              Document how things work, decisions, and discoveries. A page can include lists, tables, pictures, and other pages.
            </Empty>
            {folders}
          </div>
        </Quiet>
      </Screen>
    )
  }
  return (
    <Screen title="Docs" sub="Pages and files from every project" right={<>{onExport && <Button look="quiet" onPress={() => { onExport(null) }}>Export shared pages…</Button>}{button}</>}>
      <Scroller label="Docs" className="docs-home-scroll">
        <div className="docs-home">
          {refused}
          {folders}
          {wikis.length > 0 && (
            <section aria-labelledby="docs-wikis">
              <h2 id="docs-wikis">Project wikis</h2>
              <ul className="docs-wikis">
                {wikis.map(({ project: { id, name, goal, color }, first }) => (
                  <li key={id} className="docs-wiki">
                    <Leads href={projectHref(id)} className="docs-wiki-name">
                      <ProjectMark color={pickedColors.find((one) => one === color) ?? 'mut'} size={22} />
                      <Title>{name}</Title>
                    </Leads>
                    {goal !== '' && <span className="docs-wiki-goal"><Title>{goal}</Title></span>}
                    {first.map((page) => <WikiPage key={page.id} page={page} href={hrefOf(page)} />)}
                  </li>
                ))}
              </ul>
            </section>
          )}
          <DocsTable {...table} projects={projects} />
        </div>
      </Scroller>
    </Screen>
  )
}

function WikiPage({ page, href }: { page: PageLine; href: string }) {
  return (
    <Leads href={href} className="docs-wiki-page">
      <Icon name="file" size={17} />
      <Title lines={1}>{page.name}</Title>
    </Leads>
  )
}

export interface WikiHomeProps extends DocsTableProps, Pick<ProjectView, 'name' | 'goal'> {
  /** Shows the list again, where there is no room for it beside this. */
  onList: () => void
}

/** "Wiki home": everything that a project has written down or attached, in one place. */
export function WikiHome({ name, goal, onList, ...table }: WikiHomeProps) {
  return (
    <Scroller label="Wiki home" className="docs-home-scroll">
      <div className="docs-home">
        <header>
          <span className="docs-home-list"><IconButton icon="list" iconSize={19} label="Show the list of pages" onPress={onList} /></span>
          <h2 className="docs-home-title"><Title>{name}</Title></h2>
          {goal !== '' && <p className="docs-wiki-goal"><Title>{goal}</Title></p>}
        </header>
        <DocsTable {...table} isOneProject />
      </div>
    </Scroller>
  )
}

/** It stands in the middle while there is no page, and at the top from then on. Whoever is at the one
    is at the other then. */
function NewPage({ onPress, isSending, off }: { onPress: () => void; isSending: boolean; off: string | undefined }) {
  const box = useGoesAway<HTMLSpanElement>(() => document.querySelector<HTMLElement>('.docs-home-new button'))
  return (
    <span ref={box} className="docs-home-new">
      <Button look="primary" icon="plus" off={off} isPending={isSending} onPress={onPress}>
        New page
      </Button>
    </span>
  )
}
