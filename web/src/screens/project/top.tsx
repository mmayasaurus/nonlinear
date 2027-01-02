import { usePaneSize } from '../../parts/panes/active.ts'
import { Counted } from '../../parts/counted.tsx'
import { Words } from '../../parts/long-words.tsx'
import type { ReactNode } from 'react'
import { AgentPortrait } from '../../parts/agent-portrait.tsx'
import { Button } from '../../parts/button.tsx'
import { PageHead } from '../../parts/page-head.tsx'
import type { CrewView } from '../../wire/CrewView.ts'
import type { ProjectView } from '../../wire/ProjectView.ts'
import { ProjectMenu } from './menu.tsx'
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
  rulesHref?: string | undefined
  onCopy?: (() => void) | undefined
  /** Asks first. */
  onTrash?: (() => void) | undefined
  /** Who works in it now. Who leads it comes first. */
  crew: readonly CrewView[]
  onNew?: (() => void) | undefined
  /** Another button in the place of "New issue", on a page that adds something else. */
  action?: ReactNode
  bell?: ReactNode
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
  const pane = usePaneSize()
  const compact = pane && pane.width < 600
  const tabs = [
    { id: 'issues', name: 'Issues', href: issuesHref },
    ...(planHref === undefined ? [] : [{ id: 'plan', name: 'Plan', href: planHref } as const]),
    ...(roomHref === undefined ? [] : [{ id: 'room', name: 'Room', href: roomHref } as const]),
    ...(canvasesHref === undefined ? [] : [{ id: 'canvases', name: 'Canvases', href: canvasesHref } as const]),
    ...(brainHref === undefined ? [] : [{ id: 'brain', name: 'Shared brain', href: brainHref } as const]),
    ...(pagesHref === undefined ? [] : [{ id: 'pages', name: 'Pages', href: pagesHref } as const]),
  ] as const
  const { rulesHref, onCopy } = props
  const hasMenu = rulesHref !== undefined || settingsHref !== undefined || onTrash !== undefined || onCopy !== undefined
  return (
    <div className="screen project-screen">
      <div className="screen-inside">
        <PageHead
          label="Pages of this project"
          tabs={tabs}
          page={tab}
          title={!hasMenu ? project.name : (
            <ProjectMenu {...{ project, settingsHref, rulesHref, onCopy, onTrash, onNew, off }} />
          )}
        >
          {crew.length > (compact ? 1 : 5) ? (
            <Counted label="People on this project" count={crew.length} preview={
              <span className="project-faces">{crew.slice(0, compact ? 1 : 2).map(({ id, name, portrait }) => <AgentPortrait key={id} name={name} face={portrait} size={18} />)}</span>
            }>
              <ul>{crew.map(({ id, name, portrait }) => <li key={id} className="counted-person"><AgentPortrait name={name} face={portrait} size={24} /><Words>{name}</Words></li>)}</ul>
            </Counted>
          ) : <span className="project-faces">
            {crew.map(({ id, name, portrait }) => <AgentPortrait key={id} name={name} face={portrait} size={24} />)}
          </span>}
          {props.bell}
          {action ?? (onNew && <Button look={isQuiet ? 'secondary' : 'primary'} icon="plus" off={off} onPress={onNew}>New issue</Button>)}
          {extra}
        </PageHead>
        {children}
      </div>
    </div>
  )
}
