import { useEffect, useEffectEvent, useState, type ReactNode } from 'react'
import { LinksProvider } from '../parts/link.tsx'
import { Toasts } from '../parts/toast.tsx'
import type { PlannedProject, Scope } from '../screens/planning/made-of.ts'
import { Overview } from '../screens/project/overview.tsx'
import { ProjectScreen } from '../screens/project/top.tsx'
import { usualLook, useLook } from '../theme/look.ts'
import { called } from './called.ts'
import { NamesPage } from './part.tsx'
import { claims, code, crew, looks, partlyKnown, phone, projectFlow, projectPace, update } from './planning-samples.ts'
import './usage.css'

// A project's overview, a cycle and the roadmap, with made-up planning.

declare global {
  interface Window {
    /** The project that the overview shows now, so that a test can change something of it. */
    planning?: PlannedProject
  }
}

const from = new URLSearchParams(window.location.search)
const off = from.has('off') ? 'Not while Nonlinear doesn’t answer' : undefined
const scope = (of: Scope) => Object.entries(of).map(([what, id]) => `${what} ${String(id)}`).join()
const onShow = (of: Scope, which: string, day: string | null) => { called('onShow', scope(of), which, day ?? 'now') }
const onShowIssues = (issues: string[], title: string) => { called('onShowIssues', `${title}: ${issues.join(', ')}`) }

/** What a test says that somebody else did, as `gallery-others` with some of the props. */
function useOthers<T extends object>(first: T): [T, (more: Partial<T>) => void] {
  const [given, setGiven] = useState(first)
  const change = (more: Partial<T>) => { setGiven((now) => ({ ...now, ...more })) }
  const take = useEffectEvent((event: Event) => { change((event as CustomEvent<Partial<T>>).detail) })
  useEffect(() => {
    const onEvent = (event: Event) => { take(event) }
    window.addEventListener('gallery-others', onEvent)
    return () => { window.removeEventListener('gallery-others', onEvent) }
  }, [])
  return [given, change]
}

/** The server takes a moment. `answers=no`: it refuses. `answers=never`: nothing comes back. */
function answer(then: () => void): Promise<unknown> {
  const how = from.get('answers')
  return new Promise((yes, no) => {
    if (how === 'never') return
    setTimeout(() => {
      if (how === 'no') no(new Error('The server said no.'))
      else { then(); yes(undefined) }
    }, 200)
  })
}

type Props = Parameters<typeof Overview>[0]

function OneProject(first: Partial<Pick<Props, 'planned' | 'course' | 'update' | 'ways'>>) {
  const [given, change] = useOthers<Pick<Props, 'planned' | 'course' | 'update' | 'ways' | 'others'>>({
    planned: claims, course: { flow: projectFlow, pace: projectPace }, update, ways: ['overview', 'goal', 'updates'], others: [phone, looks, code], ...first,
  })
  const { planned } = given
  useEffect(() => { window.planning = planned }, [planned])
  const set = (more: Partial<typeof planned.project>) => { change({ planned: { ...planned, project: { ...planned.project, ...more } } }) }
  const soon = (what: string) => () => { called(what) }
  return (
    <ProjectScreen
      project={planned.project} tab="plan" issuesHref="#issues" planHref="#plan" brainHref="#brain" settingsHref="#settings"
      onTrash={soon('onTrash')} crew={crew} onNew={soon('onNew')} off={off}
    >
      <Overview
        {...given}
        crew={crew}
        onWay={(way) => { called('onWay', way) }}
        projectHref={(id) => `#project-${String(id)}`}
        {...{ onShow, onShowIssues, off }}
        onAddStep={soon('onAddStep')}
        onWriteUpdate={soon('onWriteUpdate')}
        onState={(to, was) => { called('onState', to, 'from', was); return answer(() => { set({ state: to }) }) }}
        onLead={(to, was) => { called('onLead', to ?? 'nobody', 'from', was ?? 'nobody'); return answer(() => { set({ lead: to }) }) }}
        onDay={(which, to, was) => { called('onDay', which, to ?? 'none', 'from', was ?? 'none'); return answer(() => { set({ [which]: to }) }) }}
        onWaitsFor={(id, on) => {
          called('onWaitsFor', id, on ? 'on' : 'off')
          return answer(() => { change({ planned: { ...planned, waits_for: on ? [...planned.waits_for, id] : planned.waits_for.filter((one) => one !== id) } }) })
        }}
      />
    </ProjectScreen>
  )
}

const bare = { ...claims, project: { ...claims.project, goal: '', lead: null, starts_on: null, due_on: null }, steps: [], all: 0, begun: 0, done: 0 }

/** By the names of the drawings. Those with others have no drawing of their own. */
const states: Record<string, () => ReactNode> = {
  ProjectPlan: () => <OneProject />,
  ProjectPlanPartly: () => <OneProject course={{ flow: partlyKnown, pace: { more_comes_than_goes: { in_: 5.2, out: 3 } } }} ways={['overview']} />,
  ProjectPlanNew: () => <OneProject planned={bare} course={{ flow: { points: [], begun_known_from: null, emptied: 0 }, pace: 'nothing_left' }} update={null} />,
  ProjectPlanComes: () => <OneProject course={null} />,
}

/** `gallery.html?only=planning&show=ProjectPlan`: one page as big as the window. */
export function Planning() {
  const mode = from.get('mode')
  useLook({ theme: from.get('theme') ?? usualLook.theme, mode: mode === 'dark' ? 'dark' : 'light', font: from.get('font') ?? usualLook.font })
  const state = states[from.get('show') ?? '']
  if (!state) return <NamesPage unknown={from.get('show')} names={Object.keys(states).map((name) => ({ name, href: `/gallery.html?only=planning&show=${name}` }))} />
  return (
    <LinksProvider openLink={() => undefined} issue={() => undefined}>
      <div className="gallery-window">
        <main tabIndex={-1}>{state()}</main>
        <Toasts />
      </div>
    </LinksProvider>
  )
}
