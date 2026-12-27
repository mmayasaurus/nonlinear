import type { ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { Button } from '../../parts/button.tsx'
import { Leads } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Menu, MenuItem, MenuRule } from '../../parts/menu.tsx'
import type { CrewView } from '../../wire/CrewView.ts'
import type { ProjectView } from '../../wire/ProjectView.ts'
import '../panes/panes.css'
import './project.css'

export interface ProjectScreenProps {
  project: ProjectView
  tab: 'issues' | 'brain'
  issuesHref: string
  brainHref: string
  settingsHref: string
  /** Asks first. */
  onTrash: () => void
  /** Who works in it now. Who leads it comes first. */
  crew: readonly CrewView[]
  onNew: () => void
  off?: string | undefined
  children: ReactNode
}

/** A project's page with its head: the name with its menu, the tabs, and who works in it. */
export function ProjectScreen(props: ProjectScreenProps) {
  const { project, tab, issuesHref, brainHref, settingsHref, onTrash, crew, onNew, off, children } = props
  const tabs = [
    { id: 'issues', name: 'Issues', href: issuesHref },
    { id: 'brain', name: 'Shared brain', href: brainHref },
  ] as const
  return (
    <div className="screen">
      <div className="screen-inside">
        <header className="screen-head">
          <h1 className="project-name">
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
          </h1>
          <nav className="project-tabs" aria-label="Pages of this project">
            {tabs.map(({ id, name, href }) => (
              // The part for links doesn't take `aria-current`, so the words say it.
              <Leads key={id} href={href} className={id === tab ? 'project-tab project-tab-here' : 'project-tab'}>
                {name}
                {id === tab && <span className="unseen">, open now</span>}
              </Leads>
            ))}
          </nav>
          <div className="screen-right">
            <span className="project-faces">
              {crew.slice(0, 5).map(({ id, name, portrait }) => <Portrait key={id} name={name} face={portrait} size={24} />)}
            </span>
            <Button look="primary" icon="plus" off={off} onPress={onNew}>New issue</Button>
          </div>
        </header>
        {children}
      </div>
    </div>
  )
}
