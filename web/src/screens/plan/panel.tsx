import { createContext, use, useRef, useState } from 'react'
import { Button } from '../../parts/button.tsx'
import { useGoesAway, type ReturnTo } from '../../parts/hanging.ts'
import { useBasics } from '../../store/hooks.tsx'
import type { ProjectView } from '../../wire/ProjectView.ts'
import { useGo, useWords } from '../shell/router.tsx'
import { AskAbout } from './beside.tsx'
import { planHref } from './conversation.tsx'
import { activeLead } from './lead-set.tsx'
import { ProjectTalk, useProjectChat } from './project.tsx'
import { goToLine } from './talk.tsx'
import { toTalk } from './frame.tsx'

interface Showing {
  here: string
  project: number
  issue: string | null
  returnTo: ReturnTo
}
interface Panel {
  project: number | undefined
  open: (project: number, issue: string | null, returnTo?: ReturnTo) => void
  close: () => void
}

export const LeadPanel = createContext<Panel | undefined>(undefined)
const PANEL = 'project-conversation'

/** A single place beside the screen, the same one the guide uses. Following a link closes it. */
export function useLeadPanel(path: string, choices: string, hidden: boolean) {
  const { projects, crew } = useBasics()
  const go = useGo()
  const way = new URLSearchParams(choices).get('way')
  const here = path + '?way=' + (way ?? '')
  const [shown, show] = useState<Showing>()
  const project = shown && projects.find((one) => one.id === shown.project)
  if (shown && (shown.here !== here || hidden || !project?.orchestrator)) show(undefined)
  const close = () => {
    show(undefined)
    requestAnimationFrame(() => { shown?.returnTo()?.focus() })
  }
  const controls: Panel = {
    project: shown?.project,
    open: (id, issue, returnTo = () => document.querySelector<HTMLElement>('main')) => {
      if (!projects.some((one) => one.id === id && activeLead(one, crew))) return
      const target = planHref(id)
      // When the very same chat is already on the screen, give it the focus.
      if (target === here) {
        goToLine(() => { toTalk()?.click() })
      } else if (hidden || path === '/chats' || way === 'orchestrator') {
        go.to(target)
      } else show({ here, project: id, issue, returnTo })
    },
    close,
  }
  return {
    controls,
    panel: shown && project && (
      <>
        <div className="guide-shade" aria-hidden="true" data-takes-press onClick={close} />
        <div
          className="guide lead-window"
          onKeyDown={(event) => {
            if (event.key !== 'Escape' || event.defaultPrevented || event.nativeEvent.isComposing || document.querySelector('.veil, .pop')) return
            event.preventDefault()
            event.stopPropagation()
            close()
          }}
        >
          <Beside key={project.id} {...{ project, shown, close }} />
        </div>
      </>
    ),
  }
}

function Beside({ project, shown, close }: { project: ProjectView; shown: Showing; close: () => void }) {
  const { answer, problem, eligible } = useProjectChat(project)
  if (answer) return <ProjectTalk key={answer} id={answer} project={project} panel={{ id: PANEL, onClose: close, returnTo: shown.returnTo, issue: shown.issue }} />
  const why = !eligible ? 'This agent no longer works on the project. Choose another orchestrator on the Plan page.'
    : problem ?? (answer === undefined ? 'Opening the chat…' : 'Choose a model to start this project’s chat.')
  return <Unavailable {...{ project, shown, close, why }} />
}

function Unavailable({ project, shown, close, why }: { project: ProjectView; shown: Showing; close: () => void; why: string }) {
  const sheet = useGoesAway<HTMLDivElement>(shown.returnTo)
  return (
    <div ref={sheet} className="lead-sheet">
      <Button icon="close" onPress={close}>Close the panel</Button>
      <p role="status">{why}</p>
      <Button href={planHref(project.id)}>Open Plan</Button>
    </div>
  )
}

export function Ask({ project, issue = null }: { project: number | null; issue?: string | null }) {
  const panel = use(LeadPanel)
  const { projects, crew } = useBasics()
  const [way] = useWords('way')
  const button = useRef<HTMLButtonElement>(null)
  const current = projects.find((one) => one.id === project)
  if (!panel || !current || !activeLead(current, crew) || way === 'orchestrator') return null
  const isOpen = panel.project === project
  return (
    <AskAbout
      ref={button}
      isOpen={isOpen}
      panelId={PANEL}
      onPress={() => {
        if (isOpen) panel.close()
        else panel.open(current.id, issue, () => button.current)
      }}
    />
  )
}
