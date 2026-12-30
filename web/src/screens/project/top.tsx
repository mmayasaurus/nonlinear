import type { ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { Button } from '../../parts/button.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Menu, MenuItem, MenuRule } from '../../parts/menu.tsx'
import { PageHead } from '../../parts/page-head.tsx'
import type { CrewView } from '../../wire/CrewView.ts'
import type { ProjectView } from '../../wire/ProjectView.ts'
import '../panes/panes.css'
import './project.css'

export interface ProjectScreenProps {
  project: ProjectView
  tab: 'issues' | 'plan' | 'brain' | 'pages'
  issuesHref: string
  /** Without one there is no such tab. */
  planHref?: string | undefined
  brainHref: string
  /** Without it there is no tab for the pages. */
  pagesHref?: string | undefined
  settingsHref: string
  /** Asks first. */
  onTrash: () => void
  /** Who works in it now. Who leads it comes first. */
  crew: readonly CrewView[]
  onNew: () => void
  /** Something else on the screen is what to press first. */
  isQuiet?: boolean
  off?: string | undefined
  children: ReactNode
}

/** A project's page with its head: the name with its menu, the tabs, and who works in it. */
export function ProjectScreen(props: ProjectScreenProps) {
  const { project, tab, issuesHref, planHref, brainHref, pagesHref, settingsHref, onTrash, crew, onNew, isQuiet = false, off, children } = props
  const tabs = [
    { id: 'issues', name: 'Issues', href: issuesHref },
    ...(planHref === undefined ? [] : [{ id: 'plan', name: 'Plan', href: planHref } as const]),
    { id: 'brain', name: 'Shared brain', href: brainHref },
    ...(pagesHref === undefined ? [] : [{ id: 'pages', name: 'Pages', href: pagesHref } as const]),
  ] as const
  return (
    <div className="screen project-screen">
      <div className="screen-inside">
        <PageHead
          label="Pages of this project"
          tabs={tabs}
          page={tab}
          title={
            <Menu
              label={project.name}
              side="bottom start"
              width={250}
              button={
                <Button look="plain">
                  <span><Words>{project.name}</Words></span>
                  <span className="project-caret"><Icon name="chevron" size={13} color="mut" /></span>
                </Button>
              }
            >
              <MenuItem icon="display" href={settingsHref}>Settings of this project</MenuItem>
              <MenuItem icon="brain" href={brainHref}>How to work here</MenuItem>
              <MenuRule />
              <MenuItem icon="trash" off={off} onAction={onTrash}>Put it in the trash…</MenuItem>
            </Menu>
          }
        >
          <span className="project-faces">
            {crew.slice(0, 5).map(({ id, name, portrait }) => <Portrait key={id} name={name} face={portrait} size={24} />)}
          </span>
          <Button look={isQuiet ? 'secondary' : 'primary'} icon="plus" off={off} onPress={onNew}>New issue</Button>
        </PageHead>
        {children}
      </div>
    </div>
  )
}
