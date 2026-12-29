import { useEffect, useEffectEvent, useState, type ReactNode } from 'react'
import { Empty } from '../parts/empty.tsx'
import { LinksProvider } from '../parts/link.tsx'
import { Toasts } from '../parts/toast.tsx'
import { CycleNow } from '../screens/cycles/cycle.tsx'
import { Roadmap } from '../screens/initiatives/roadmap.tsx'
import { usualView, type View } from '../screens/issues/view.ts'
import type { PlannedProject, Scope } from '../screens/planning/made-of.ts'
import { Overview } from '../screens/project/overview.tsx'
import { ProjectScreen } from '../screens/project/top.tsx'
import { usualLook, useLook } from '../theme/look.ts'
import { called } from './called.ts'
import { known, today } from './made-up.ts'
import { NamesPage } from './part.tsx'
import { after, came, claims, code, crew, cycleFlow, firstDay, inCycle, initiatives, issues as some, looks, more, partlyKnown, phone, projectFlow, projectPace, running, update } from './planning-samples.ts'
import './usage.css'

// A project's overview, a cycle and the roadmap, with made-up planning.

declare global {
  interface Window {
    /** The project that the overview shows now, so that a test can change something of it. */
    planning?: PlannedProject
    /** The same for the goals of the roadmap. */
    roadmap?: RoadProps['initiatives']
    roadProjects?: RoadProps['projects']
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
const days = ({ starts_on, due_on }: Parameters<Props['onDays']>[0]) => `${starts_on ?? 'none'} to ${due_on ?? 'none'}`

type ProjectGiven = Pick<Props, 'today' | 'planned' | 'course' | 'sayAfter' | 'update' | 'ways' | 'others'>

function OneProject(first: Partial<ProjectGiven>) {
  const [given, change] = useOthers<ProjectGiven>({
    today, sayAfter: 3, planned: claims, course: { flow: projectFlow, pace: projectPace }, update, ways: ['overview', 'goal', 'updates'], others: [phone, looks, code], ...first,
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
        onDays={(to, was) => { called('onDays', days(to), 'from', days(was)); return answer(() => { set(to) }) }}
        onWaitsFor={(id, on) => {
          called('onWaitsFor', id, on ? 'on' : 'off')
          return answer(() => { change({ planned: { ...planned, waits_for: on ? [...planned.waits_for, id] : planned.waits_for.filter((one) => one !== id) } }) })
        }}
      />
    </ProjectScreen>
  )
}

type RoadProps = Parameters<typeof Roadmap>[0]

function OneRoadmap(first: Partial<Pick<RoadProps, 'initiatives' | 'projects' | 'ways'>>) {
  const [given] = useOthers<Pick<RoadProps, 'today' | 'initiatives' | 'projects' | 'ways'>>({ today, initiatives, projects: [claims, phone, looks, code, more], ways: ['list', 'timeline'], ...first })
  useEffect(() => {
    window.roadmap = given.initiatives
    window.roadProjects = given.projects
  }, [given.initiatives, given.projects])
  const [folded, setFolded] = useState<ReadonlySet<number>>(new Set([5]))
  return (
    <Roadmap
      {...given}
      folded={folded}
      onFold={(id, isFolded) => {
        called('onFold', id, isFolded ? 'folded' : 'open')
        setFolded((now) => new Set(isFolded ? [...now, id] : [...now].filter((one) => one !== id)))
      }}
      onWay={(way) => { called('onWay', way) }}
      projectHref={(id) => `#project-${String(id)}`}
      onNew={() => { called('onNew') }}
      {...{ onShow, off }}
    />
  )
}

type CycleProps = Parameters<typeof CycleNow>[0]
type CycleGiven = Pick<CycleProps, 'today' | 'cycle' | 'flow' | 'came' | 'next' | 'usual'> & { rows: CycleProps['issues']['rows'] }
const usual: View = { ...usualView, finished: 'all' }
const movedOn = new Map([['TST-15', 3], ['TST-12', 1]])

function OneCycle(first: Partial<CycleGiven> & { alone?: boolean }) {
  const { alone, ...some } = first
  const [{ rows, ...given }] = useOthers<CycleGiven>({ today, cycle: running, flow: cycleFlow, came, next: { cycle: after, planned: 16 }, usual: [9, 14], rows: inCycle, ...some })
  const [view, setView] = useState<View>({ ...usual, layout: from.get('layout') === 'board' ? 'board' : 'list' })
  return (
    <CycleNow
      {...given}
      nowHref="#now"
      {...(!alone && { nextHref: '#next', finishedHref: '#finished' })}
      {...{ onShow, onShowIssues, off }}
      issues={{
        label: 'Issues of this cycle', kept: 'Kept for this team', rows, known, view, onView: setView, usual, movedOn,
        empty: <Empty title="Nothing is in this cycle yet" icon="cycle" />,
        onOpen: (id) => { called('onOpen', id) },
        onEdit: (edits) => { called('onEdit', JSON.stringify(edits)) },
        onTrash: (ids) => { called('onTrash', ids.join(', ')) },
        onSearchEverything: (typed) => { called('onSearchEverything', typed) },
      }}
    />
  )
}

const bare = { ...claims, project: { ...claims.project, goal: '', lead: null, starts_on: null, due_on: null }, steps: [], all: 0, begun: 0, done: 0 }

/** By the names of the drawings. Those with others have no drawing of their own. */
const states: Record<string, () => ReactNode> = {
  ProjectPlan: () => <OneProject />,
  ProjectPlanPartly: () => <OneProject course={{ flow: partlyKnown, pace: { more_comes_than_goes: { weeks: 8, added: some(24, 100), done: some(12, 200) } } }} ways={['overview']} />,
  ProjectPlanNew: () => <OneProject planned={bare} course={{ flow: { points: [], begun_known_from: null, emptied: 0 }, pace: 'nothing_left' }} update={null} />,
  ProjectPlanComes: () => <OneProject course={null} />,
  CycleNow: () => <OneCycle />,
  // On its last day, without a name, and nobody knows yet what is usual.
  CycleNowLast: () => <OneCycle alone cycle={{ ...running, name: null, ends_on: today }} usual={null} next={{ cycle: after, planned: 0 }} came={{ ...came, later: [] }} />,
  // It began today, and all that is in it was put in today.
  CycleNowFirst: () => <OneCycle cycle={{ ...running, starts_on: today }} flow={firstDay} came={{ at_start: [], later: some(10, 1), in_the_break: [] }} />,
  CycleNowEmpty: () => <OneCycle rows={[]} next={null} flow={{ points: [], begun_known_from: null, emptied: 0 }} />,
  CycleNowComes: () => <OneCycle flow={null} />,
  Roadmap: () => <OneRoadmap />,
  RoadmapNone: () => <OneRoadmap initiatives={[]} ways={['list']} />,
  RoadmapDeep: () => (
    <OneRoadmap ways={['list']} initiatives={Array.from({ length: 9 }, (_, i) => ({
      ...(initiatives[i % 4] ?? { ...initiatives[0] }), id: i + 1, position: i, parent: i === 0 ? null : i, projects: [(i % 4) + 1],
    }) as RoadProps['initiatives'][number])} />
  ),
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
