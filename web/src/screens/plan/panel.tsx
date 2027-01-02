import { activeScreen } from '../../parts/panes/active.ts'
import { activeMain } from '../../parts/panes/active.ts'
import { createContext, use, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Button } from '../../parts/button.tsx'
import { useGoesAway, type ReturnTo } from '../../parts/hanging.ts'
import { useVeilIsGone } from '../../parts/veil-is-gone.ts'
import { useBasics } from '../../store/hooks.tsx'
import type { ProjectView } from '../../wire/ProjectView.ts'
import { useAddress, useGo, useWords } from '../shell/router.tsx'
import { AskAbout } from './beside.tsx'
import { planHref } from './conversation.tsx'
import { activeLead } from './lead-set.tsx'
import { ProjectTalk, useProjectChat } from './project.tsx'
import { goToLine } from './talk.tsx'
import { toTalk } from './frame.tsx'

interface Showing {
  turn: number
  here: string
  project: number
  issue: string | null
  returnTo: ReturnTo
}
interface Panel {
  project: number | undefined
  open: (project: number, issue: string | null, returnTo?: ReturnTo) => void
  takeIssue: (project: number) => string | undefined
  close: () => void
}

export const LeadPanel = createContext<Panel | undefined>(undefined)
const PANEL = 'project-conversation'

/** A single place beside the screen, the same one the guide uses. Following a link closes it. */
export function useLeadPanel(path: string, choices: string, hidden: boolean, closeGuide?: () => void) {
  const { projects, crew } = useBasics()
  const go = useGo()
  const way = new URLSearchParams(choices).get('way')
  const here = path + '?way=' + (way ?? '')
  const [shown, show] = useState<Showing>()
  const turn = useRef(0)
  const { entry } = useAddress()
  const pending = useRef<{ target: string; issue: string } | undefined>(undefined)
  useLayoutEffect(() => {
    if (hidden || pending.current?.target !== here) pending.current = undefined
  }, [entry, hidden, here])
  // Escape isn't a press in the panel, but it is the owner's doing: the keys don't rest after it.
  const closed = useRef(false)
  const wasClosed = () => closed.current || undefined
  const free = useVeilIsGone(0, shown?.turn ?? null)
  const onPage = shown && planHref(shown.project) === here
  useEffect(() => {
    if (free && onPage) goToLine(() => {
      const next = toTalk()
      if (next instanceof HTMLButtonElement) next.click()
      else next?.focus()
    })
  }, [free, onPage])
  const project = shown && projects.find((one) => one.id === shown.project)
  if (shown && (shown.here !== here || closeGuide || hidden || !project?.orchestrator)) show(undefined)
  const close = () => {
    closed.current = true
    show(undefined)
    requestAnimationFrame(() => { shown?.returnTo()?.focus() })
  }
  const controls: Panel = {
    project: onPage ? undefined : shown?.project,
    takeIssue: (id) => {
      if (pending.current?.target !== planHref(id) || pending.current.target !== here) return
      const { issue } = pending.current
      pending.current = undefined
      return issue
    },
    open: (id, issue, returnTo = () => activeMain()) => {
      if (!projects.some((one) => one.id === id && activeLead(one, crew))) return
      const target = planHref(id)
      closeGuide?.()
      if (target !== here && (hidden || path === '/chats' || way === 'orchestrator')) {
        pending.current = issue ? { target, issue } : undefined
        go.to(target)
        return
      }
      closed.current = false
      show({ here, project: id, issue, turn: ++turn.current, returnTo: shown?.project === id ? shown.returnTo : returnTo })
    },
    close,
  }
  return {
    controls,
    panel: !onPage && shown && project && (
      <>
        <div className="guide-shade" aria-hidden="true" data-takes-press onClick={close} />
        <div
          className="guide lead-window"
          tabIndex={-1}
          onKeyDown={(event) => {
            if (event.key !== 'Escape' || event.defaultPrevented || event.nativeEvent.isComposing || document.querySelector('.veil, .pop')) return
            event.preventDefault()
            event.stopPropagation()
            close()
          }}
        >
          <Beside key={project.id} {...{ project, shown, close, wasClosed, free }} />
        </div>
      </>
    ),
  }
}

interface BesideProps { project: ProjectView; shown: Showing; close: () => void; wasClosed: () => true | undefined }

function Beside({ project, shown, close, wasClosed, free }: BesideProps & { free: boolean }) {
  const { answer, problem, eligible } = useProjectChat(project)
  // Keep Escape inside the panel while either the project or its chat is loading.
  useEffect(() => {
    if (!free) return
    const panel = activeScreen().querySelector<HTMLElement>('.lead-window')
    if (panel && !panel.querySelector('.lead-talk')) (panel.querySelector<HTMLElement>('.lead-sheet button') ?? panel).focus()
  }, [free, answer])
  if (answer) return <ProjectTalk key={answer} id={answer} project={project} panel={{ id: PANEL, turn: free ? shown.turn : undefined, onClose: close, returnTo: shown.returnTo, wasClosed, issue: shown.issue }} />
  const why = !eligible ? 'This agent no longer works on the project. Choose another orchestrator on the Plan tab.'
    : problem ?? (answer === undefined ? 'Opening the chat…' : 'Choose a model to start this project’s chat.')
  return <Unavailable {...{ project, shown, close, wasClosed, why }} />
}

function Unavailable({ project, shown, close, wasClosed, why }: BesideProps & { why: string }) {
  const sheet = useGoesAway<HTMLDivElement>(shown.returnTo, wasClosed)
  return (
    <div ref={sheet} id={PANEL} className="lead-sheet">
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
