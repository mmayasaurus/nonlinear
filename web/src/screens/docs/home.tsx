import { MenuItem } from '../../parts/actions/offer.tsx'
import { activeScreen, usePaneSize } from '../../parts/panes/active.ts'
import { Actions } from '../../parts/actions/actions.tsx'
import { LongList } from '../../parts/long-list.tsx'
import { needsCheck } from './words.ts'
import { useMemo, useState, type ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { pickedColors, ProjectMark } from '../../icons/marks.tsx'
import { Button, IconButton } from '../../parts/button.tsx'
import { Empty } from '../../parts/empty.tsx'
import { useGoesAway } from '../../parts/hanging.ts'
import { Leads } from '../../parts/link.tsx'
import { Picker } from '../../parts/picker.tsx'
import { Scroller } from '../../parts/scroller.tsx'
import { Title } from '../../parts/title.tsx'
import type { ProjectView } from '../../wire/ProjectView.ts'
import type { NewPage } from '../../wire/NewPage.ts'
import { Quiet, Screen } from '../panes/panes.tsx'
import { useSending } from '../panes/sending.tsx'
import { Refused } from '../said/refused.tsx'
import { DocsTable, type DocsTableProps } from './docs-table.tsx'
import { fromTop, inTree } from './tree.ts'
import './docs.css'

export interface DocsProps extends Omit<DocsTableProps, 'projects' | 'isOneProject'> {
  folders?: ReactNode
  noFolders?: boolean
  projects: readonly Pick<ProjectView, 'id' | 'name' | 'goal' | 'color'>[]
  /** The tab "Pages" of a project. */
  projectHref: (project: number) => string
  /** Makes a page and opens it. */
  onNew: (name: string, choices: Pick<NewPage, 'private' | 'project'>) => Promise<unknown>
  canChoose?: boolean
  onExport?: (page: number | null) => void
  off?: string | undefined
}

/** So many pages of a project stand on its card. */
const ON_CARD = 2

/** "Docs": the pages and files of all projects together. */
export function Docs({ folders, noFolders = !folders, projects, projectHref, onNew, canChoose, onExport, off, ...table }: DocsProps) {
  const { pages, files, hrefOf } = table
  const { send, stateOf } = useSending()
  const { isSending, problem } = stateOf('new')
  const wikis = useMemo(() => {
    const order = fromTop(inTree(pages))
    return projects
      .map((project) => ({ project, all: order.filter((page) => page.project === project.id) }))
      .filter(({ all }) => all.length > 0)
  }, [pages, projects])
  const pane = usePaneSize()
  const compact = pane && pane.width < 860
  const [project, pick] = useState(0)
  const gone = project !== 0 && !projects.some(({ id }) => id === project)
  const make = (onlyMe: boolean) => {
    send('new', async () => {
      await onNew('New page', { project: project || null, private: onlyMe })
    })
  }
  const button = (
    <AtHome>
      {canChoose && (projects.length > 0 || gone) && (
        <span className="docs-new-project">
          <Picker
            label="Project for the new page" none="Choose a project" caret width={300} search="Find a project"
            choices={[{ id: 0, name: 'All projects' }, ...projects.map(({ id, name }) => ({ id, name }))]}
            value={gone ? null : project} onChange={pick} isDisabled={isSending}
          />
        </span>
      )}
      <NewPageButtons primary isSending={isSending} off={gone ? 'That project is no longer available. Choose another project.' : off}
        onMake={() => { make(false) }} onPrivate={canChoose ? () => { make(true) } : undefined} />
    </AtHome>
  )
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
    <Screen title="Docs" sub={compact ? undefined : 'Pages and files from every project'}
      menu={compact && onExport && <MenuItem icon="send" onAction={() => { onExport(null) }}>Export shared pages…</MenuItem>}
      right={<>{!compact && onExport && <Button compactIcon="send" look="quiet" onPress={() => { onExport(null) }}>Export shared pages…</Button>}{button}</>}>
      <Scroller label="Docs" className="docs-home-scroll">
        <div className="docs-home">
          {refused}
          {folders}
          {wikis.length > 0 && (
            <section aria-labelledby="docs-wikis">
              <h2 id="docs-wikis">Project wikis</h2>
              <LongList label="Project wikis" rows={wikis} keyOf={({ project }) => project.id} first={8} keep={({ all }) => all.some((page) => needsCheck(page.checked))}>
                {(shown) => <ul className="docs-wikis">
                  {shown.map(({ project: { id, name, goal, color }, all }) => (
                    <li key={id} data-key={id} data-actions className="docs-wiki">
                      <Leads href={projectHref(id)} className="docs-wiki-name">
                        <ProjectMark color={pickedColors.find((one) => one === color) ?? 'mut'} size={22} />
                        <Title>{name}</Title>
                      </Leads>
                      <Actions href={projectHref(id)} name={name} />
                      {goal !== '' && <span className="docs-wiki-goal"><Title>{goal}</Title></span>}
                      <WikiPages pages={all} hrefOf={hrefOf} />
                    </li>
                  ))}
                </ul>}
              </LongList>
            </section>
          )}
          <DocsTable {...table} projects={projects} />
        </div>
      </Scroller>
    </Screen>
  )
}

function WikiPages({ pages, hrefOf }: Pick<DocsTableProps, 'pages' | 'hrefOf'>) {
  const shown = pages.slice(0, ON_CARD)
  return <>
    <div className="wiki-links">
      {shown.map((page) => (
        <div key={page.id} data-actions className="wiki-link">
          <Leads href={hrefOf(page)} className="docs-wiki-page">
            <Icon name="file" size={17} />
            <Title lines={1}>{page.name}</Title>
          </Leads>
          <Actions href={hrefOf(page)} name={page.name} />
        </div>
      ))}
    </div>
    {pages.length > ON_CARD && <span className="docs-wiki-goal">{pages.length} pages in this wiki</span>}
  </>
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

/** The buttons move from the middle to the top when the first page arrives. */
function AtHome({ children }: { children: ReactNode }) {
  const box = useGoesAway<HTMLSpanElement>(() => activeScreen().querySelector<HTMLElement>('.docs-home-new > .button'))
  return <span ref={box} className="docs-home-new">{children}</span>
}

/** Hiding a page after creation cannot take back anything an agent has already read. */
export function NewPageButtons({ primary, onMake, onPrivate, isSending, off }: {
  primary?: boolean
  onMake: () => void
  onPrivate: (() => void) | undefined
  isSending: boolean
  off: string | undefined
}) {
  return (
    <>
      <Button look={primary ? 'primary' : 'secondary'} icon="plus" off={off} isPending={isSending} onPress={onMake}>
        New page
      </Button>
      {onPrivate && <Button icon="person" off={off} isPending={isSending} onPress={onPrivate}>New private page</Button>}
    </>
  )
}
