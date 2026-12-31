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
  tab: 'issues' | 'plan' | 'room' | 'brain' | 'pages' | 'canvases'
  issuesHref: string
  /** Without one of these, nothing on the page leads there. */
  planHref?: string | undefined
  roomHref?: string | undefined
  brainHref?: string | undefined
  pagesHref?: string | undefined
  canvasesHref?: string | undefined
  settingsHref?: string | undefined
  /** Asks first. */
  onTrash?: (() => void) | undefined
  /** Who works in it now. Who leads it comes first. */
  crew: readonly CrewView[]
  onNew?: (() => void) | undefined
  /** Another button in the place of "New issue", on a page that adds something else. */
  action?: ReactNode
  /** Something else on the screen is what to press first. */
  isQuiet?: boolean
  off?: string | undefined
  /** Extra control at the right end of the project header (e.g. Room sidebar toggle). */
  extra?: ReactNode
  children: ReactNode
}

/** A project's page with its head: the name with its menu, the tabs, and who works in it. */
export function ProjectScreen(props: ProjectScreenProps) {
  const { project, tab, issuesHref, planHref, roomHref, brainHref, pagesHref, canvasesHref, settingsHref, onTrash, crew, onNew, action, extra, isQuiet = false, off, children } = props
  const tabs = [
    { id: 'issues', name: 'Issues', href: issuesHref },
    ...(planHref === undefined ? [] : [{ id: 'plan', name: 'Plan', href: planHref } as const]),
    ...(roomHref === undefined ? [] : [{ id: 'room', name: 'Room', href: roomHref } as const]),
    ...(canvasesHref === undefined ? [] : [{ id: 'canvases', name: 'Canvases', href: canvasesHref } as const]),
    ...(brainHref === undefined ? [] : [{ id: 'brain', name: 'Shared brain', href: brainHref } as const]),
    ...(pagesHref === undefined ? [] : [{ id: 'pages', name: 'Pages', href: pagesHref } as const]),
  ] as const
  const hasMenu = brainHref !== undefined || settingsHref !== undefined || onTrash !== undefined
  return (
    <div className="screen project-screen">
      <div className="screen-inside">
        <PageHead
          label="Pages of this project"
          tabs={tabs}
          page={tab}
          title={!hasMenu ? project.name : (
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
              {settingsHref !== undefined && <MenuItem icon="display" href={settingsHref}>Project settings</MenuItem>}
              {brainHref !== undefined && <MenuItem icon="brain" href={brainHref}>Shared brain</MenuItem>}
              {onTrash && <MenuRule />}
              {onTrash && <MenuItem icon="trash" off={off} onAction={onTrash}>Move to Trash…</MenuItem>}
            </Menu>
          )}
        >
          <span className="project-faces">
            {crew.slice(0, 5).map(({ id, name, portrait }) => <Portrait key={id} name={name} face={portrait} size={24} />)}
          </span>
          {action ?? (onNew && <Button look={isQuiet ? 'secondary' : 'primary'} icon="plus" off={off} onPress={onNew}><span className="project-new-issue">New issue</span></Button>)}
          {extra}
        </PageHead>
        {children}
      </div>
    </div>
  )
}
