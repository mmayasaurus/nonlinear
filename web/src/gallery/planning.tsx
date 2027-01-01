import { useEffect, useEffectEvent, useState, type ReactNode } from 'react'
import { later } from '../parts/days.ts'
import { Empty } from '../parts/empty.tsx'
import { LinksProvider } from '../parts/link.tsx'
import { Toasts } from '../parts/toast.tsx'
import { CycleNow } from '../screens/cycles/cycle.tsx'
import { CycleNext } from '../screens/cycles/next.tsx'
import { CycleOver, type CycleOverProps as OverProps } from '../screens/cycles/over.tsx'
import { Roadmap } from '../screens/initiatives/roadmap.tsx'
import { usualView, type View } from '../screens/issues/view.ts'
import type { PlannedProject, Scope } from '../screens/planning/made-of.ts'
import { Field } from '../parts/field.tsx'
import { PageHead } from '../parts/page-head.tsx'
import { SettingsLine } from '../parts/settings.tsx'
import { EstimatePick, TooBig } from '../screens/estimates/size.tsx'
import { PlanFacts } from '../screens/issue/plan-facts.tsx'
import { Issues } from '../screens/issues/issues.tsx'
import { Screen } from '../screens/panes/panes.tsx'
import type { Estimates } from '../wire/Estimates.ts'
import type { Repeating } from '../screens/planning/made-of.ts'
import type { RunningVote } from '../wire/RunningVote.ts'
import type { VoteResult } from '../wire/VoteResult.ts'
import { ComeBack } from '../screens/repeats/come-back.tsx'
import { Repeats, type RepeatsProps } from '../screens/repeats/repeats.tsx'
import { TeamGeneral, TeamPlanning, type TeamPlanningProps } from '../screens/team/planning.tsx'
import { VoteOver } from '../screens/votes/over.tsx'
import { VoteRuns } from '../screens/votes/running.tsx'
import { Overview } from '../screens/project/overview.tsx'
import { Updates } from '../screens/project/updates.tsx'
import { draftAfter, type Draft } from '../parts/drafts.ts'
import type { DraftsOver } from '../screens/planning/pieces.tsx'
import { lateSteps } from '../screens/planning/words.ts'
import { ProjectMenu } from '../screens/project/menu.tsx'
import type { ActionProps } from '../screens/projects/actions.tsx'
import { Projects } from '../screens/projects/projects.tsx'
import { usual as usualProjects } from '../screens/projects/view.ts'
import { ProjectScreen } from '../screens/project/top.tsx'
import { usualLook, useLook } from '../theme/look.ts'
import { called } from './called.ts'
import { known, madeUp, today } from './made-up.ts'
import { OneIssue } from './issue.tsx'
import { NamesPage } from './part.tsx'
import { after, came, claims, code, crew, cycleFlow, dayFrom, draft, firstDay, growing, inCycle, initiatives, issues as some, late, looks, more, movedRows, out, over, overFlow, overRows, partlyKnown, past, phone, plannedRows, projectFlow, projectPace, repeats, running, since, templates, update, waiting, young } from './planning-samples.ts'
import './usage.css'

// A project's overview, a cycle and the roadmap, with made-up planning.

declare global {
  interface Window {
    /** The project that the overview shows now, so that a test can change something of it. */
    planning?: PlannedProject
    /** The same for the goals of the roadmap. */
    roadmap?: RoadProps['initiatives']
    roadProjects?: RoadProps['projects']
    /** What is being written on the page. */
    drafts?: Readonly<Record<string, Draft>>
  }
}

const from = new URLSearchParams(window.location.search)
const off = from.has('off') ? 'Unavailable while Nonlinear isn’t responding' : undefined
const scope = (of: Scope) => Object.entries(of).map(([what, id]) => `${what} ${String(id)}`).join()
const onShow = (of: Scope, which: string, day: string | null) => { called('onShow', scope(of), which, day ?? 'now') }
const onShowIssues = (issues: string[], title: string) => { called('onShowIssues', `${title}: ${issues.join(', ')}`) }

/** The drafts of one thing, as the store keeps them. A test reads them in `window.drafts`. */
function useDraftsHere(first: Record<string, Draft> = {}): DraftsOver {
  const [drafts, setDrafts] = useState(first)
  useEffect(() => { window.drafts = drafts }, [drafts])
  const put = (name: string, by: (now: Draft | undefined) => Draft | null) => {
    setDrafts((all) => {
      const next = by(all[name])
      const rest = Object.fromEntries(Object.entries(all).filter(([key]) => key !== name))
      return next ? { ...rest, [name]: next } : rest
    })
  }
  return {
    drafts,
    write: (name, text, shown = '') => { put(name, (now) => ({ from: now?.from ?? shown, text })) },
    writeOver: (name, text, shown) => { put(name, (now) => ({ from: now?.from ?? shown, text })) },
    putAway: (name, sent, saved) => { put(name, (now) => draftAfter(now, sent, saved)) },
    throwAway: (name) => { put(name, () => null) },
  }
}

/** What a test says that somebody else did, as `gallery-others` with some of the props. */
function useOthers<T extends object>(first: T): [T, (more: Partial<T> | ((now: T) => Partial<T>)) => void] {
  const [given, setGiven] = useState(first)
  // A function for an answer that comes later: something else may have changed since the press.
  const change = (more: Partial<T> | ((now: T) => Partial<T>)) => { setGiven((now) => ({ ...now, ...(typeof more === 'function' ? more(now) : more) })) }
  const take = useEffectEvent((event: Event) => { change((event as CustomEvent<Partial<T>>).detail) })
  useEffect(() => {
    const onEvent = (event: Event) => { take(event) }
    window.addEventListener('gallery-others', onEvent)
    return () => { window.removeEventListener('gallery-others', onEvent) }
  }, [])
  return [given, change]
}

/** The server takes a moment. `answers=no`: it refuses. `answers=never`: nothing comes back.
    `answers=wait`: waits for `gallery-next` (with detail `'no'` to refuse). */
function answer(then: () => void): Promise<unknown> {
  const how = from.get('answers')
  return new Promise((yes, no) => {
    if (how === 'never') return
    const done = (refuse: boolean) => {
      if (refuse) no(new Error('The server said no.'))
      else { then(); yes(undefined) }
    }
    if (how === 'wait') {
      window.addEventListener('gallery-next', (event) => { done((event as CustomEvent<unknown>).detail === 'no') }, { once: true })
      return
    }
    setTimeout(() => { done(how === 'no') }, 200)
  })
}

type Props = Parameters<typeof Overview>[0]
const days = ({ starts_on, due_on }: Parameters<Props['onDays']>[0]) => `${starts_on ?? 'none'} to ${due_on ?? 'none'}`

type ProjectGiven = Pick<Props, 'today' | 'planned' | 'course' | 'sayAfter' | 'update' | 'waiting' | 'roomHref' | 'ways' | 'others'>

/** The head of a project with its tabs, around one view of its plan. */
function Around({ of, children }: { of: PlannedProject; children: ReactNode }) {
  const soon = (what: string) => () => { called(what) }
  return (
    <ProjectScreen
      project={of.project} tab="plan" issuesHref="#issues" planHref="#plan" brainHref="#brain" settingsHref="#settings"
      rulesHref="#rules" onCopy={soon('onCopy')}
      onTrash={soon('onTrash')} crew={of.project.state === 'planned' ? [] : crew} onNew={soon('onNew')} off={off}
    >
      {children}
    </ProjectScreen>
  )
}
const onWay = (way: string) => { called('onWay', way) }

function OneProject(first: Partial<ProjectGiven>) {
  const [given, change] = useOthers<ProjectGiven>({
    today, sayAfter: 3, planned: claims, course: { needs: 3, flow: projectFlow, pace: projectPace }, update, ways: ['overview', 'goal', 'updates'], others: [phone, looks, code], ...first,
  })
  const { planned } = given
  useEffect(() => { window.planning = planned }, [planned])
  const set = (more: Partial<typeof planned.project>) => { change(({ planned: now }) => ({ planned: { ...now, project: { ...now.project, ...more } } })) }
  const soon = (what: string) => () => { called(what) }
  const writing = useDraftsHere()
  const saveGoal = () => {
    const text = writing.drafts['goal']?.text
    if (text === undefined) return
    called('onGoal', text)
    set({ goal: text })
    writing.throwAway('goal')
  }
  return (
    <Around of={planned}>
      <Overview
        {...given}
        {...{ crew, onWay, onShow, onShowIssues, off }}
        projectHref={(id) => `#project-${String(id)}`}
        timelineHref="#timeline"
        writing={writing}
        goal={{ value: writing.drafts['goal']?.text ?? planned.project.goal, isWritten: writing.drafts['goal'] !== undefined, state: undefined, onChange: (text) => { writing.write('goal', text) }, saveTyped: saveGoal, saveShown: saveGoal, reset: () => { writing.throwAway('goal') } }}
        isGoalSaving={false}
        onPublish={({ draft: of, health, text }) => { called('onPublish', `${String(of)} ${health}: ${text}`); return answer(() => { change({ waiting: null }) }) }}
        onSaveMilestone={(to, was) => {
          called('onSaveMilestone', was?.id ?? 'new', to.name, to.note, to.due_on ?? 'none', to.due_by)
          return answer(() => {
            change(({ planned: now }) => ({ planned: { ...now, steps: was
              ? now.steps.map((one) => (one.id === was.id ? { ...one, ...to } : one))
              : [...now.steps, { id: 99, project: now.project.id, all: 0, begun: 0, done: 0, finished_on: null, ...to }] } }))
          })
        }}
        onMoveMilestone={({ id }, before) => { called('onMoveMilestone', id, before ?? 'last'); return answer(() => undefined) }}
        onTrashMilestone={({ id }) => { called('onTrashMilestone', id) }}
        onWriteUpdate={soon('onWriteUpdate')}
        onSayAfter={(weeks) => {
          called('onSayAfter', weeks ?? 'never')
          change({ sayAfter: weeks })
          // The numbers for it come a little later.
          answer(() => { change(({ course }) => ({ course: course && { ...course, needs: weeks } })) }).catch(() => undefined)
        }}
        onState={(to, was) => { called('onState', to, 'from', was); return answer(() => { set({ state: to }) }) }}
        onLead={(to, was) => { called('onLead', to ?? 'nobody', 'from', was ?? 'nobody'); return answer(() => { set({ lead: to }) }) }}
        onDays={(to, was) => { called('onDays', days(to), 'from', days(was)); return answer(() => { set(to) }) }}
        onShift={(count) => {
          called('onShift', count)
          const by = (day: string | null) => (day === null ? null : later(day, { days: count }))
          return answer(() => { set({ starts_on: by(planned.project.starts_on), due_on: by(planned.project.due_on) }) })
        }}
        onWaitsFor={(id, on) => {
          called('onWaitsFor', id, on ? 'on' : 'off')
          return answer(() => { change(({ planned: now }) => ({ planned: { ...now, waits_for: on ? [...now.waits_for, id] : now.waits_for.filter((one) => one !== id) } })) })
        }}
      />
    </Around>
  )
}

type UpdatesGiven = Pick<Parameters<typeof Updates>[0], 'today' | 'planned' | 'draft' | 'since' | 'earlier' | 'every'>

function OneUpdate(first: Partial<UpdatesGiven>) {
  const [given, change] = useOthers<UpdatesGiven>({ today, planned: late, draft, since, earlier: out, every: { weeks: 1, weekday: 1 }, ...first })
  const writing = useDraftsHere()
  const said = ({ draft: of, health, text }: { draft: number | null; health: string; text: string }) => `${String(of ?? 'new')} ${health}: ${text}`
  return (
    <Around of={given.planned}>
      <Updates
        {...given}
        {...{ crew, onWay, onShowIssues, writing, off }}
        ways={['overview', 'goal', 'updates']}
        onPublish={(one) => {
          called('onPublish', said(one))
          return answer(() => {
            const late_steps = one.health === 'on_track'
              ? lateSteps(given.planned.steps, given.today).flatMap(({ id, name, due_on, due_by, all, done }) => (due_on === null ? [] : [{ id, name, due_on, due_by, all, done }]))
              : []
            change({ draft: null, earlier: [{ ...update, id: 9, health: one.health, text: one.text, late_steps, at: Date.now() }, ...given.earlier] })
          })
        }}
        onKeep={(one) => { called('onKeep', said(one)); return answer(() => { change({ draft: { id: 3, health: one.health, text: one.text, drafted_by: 'owner', at: Date.now(), done_since: [] } }) }) }}
        onCopy={(markdown) => { called('onCopy', markdown) }}
        onEvery={() => { called('onEvery') }}
      />
    </Around>
  )
}

function ProjectActions({ project, anchor, returnTo, onClose }: ActionProps) {
  const at = `#project-${String(project.id)}`
  return <ProjectMenu {...{ project, off }} settingsHref={`${at}-settings`} rulesHref={`${at}-rules`}
    onCopy={() => { called('onCopy', project.id) }}
    onTrash={() => { called('onTrash', project.id) }}
    row={{ anchor, returnTo, onClose, href: at, onNew: () => { called('onNew', project.id) },
      favorite: { isOn: false, toggle: () => { called('onFavorite', project.id) }, off } }} />
}

function AllProjects({ count = 5 }: { count?: number }) {
  const [view, onView] = useState(usualProjects)
  const [search, onSearch] = useState('')
  const [given] = useOthers({ plans: Array.from({ length: count }, (_, index) => {
    const sample = [claims, phone, looks, code, more][index % 5] ?? claims
    const name = index === 5 ? sample.project.goal : index < 5 ? sample.project.name : `${sample.project.name} ${String(index + 1)}`
    const state = sample === more ? 'planned' : sample === phone ? 'paused' : sample.project.state
    return { ...sample, project: { ...sample.project, id: index + 1, name, state, priority: (index + 1) % 5 } }
  }) })
  return <Projects {...{ view, onView, search, onSearch, today, crew }}
    projects={given.plans.map(({ project }) => project)} teams={[{ id: 1, prefix: 'TST', name: 'Test' }]}
    planned={new Map(given.plans.map((one) => [one.project.id, one]))}
    Actions={ProjectActions} onOpen={(id) => { called('onOpen', id) }} newHref="#new" roadmapHref="/gallery.html?only=planning&show=Roadmap" />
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
type CycleGiven = Pick<CycleProps, 'today' | 'cycle' | 'flow' | 'came' | 'next' | 'usual'> & { rows: CycleProps['issues']['rows']; movedOn: ReadonlyMap<string, number> }
const usual: View = { ...usualView, finished: 'all' }
const movedOn = new Map([['TST-15', 3], ['TST-12', 1]])

/** What the list of every cycle is given. */
function useList(rows: CycleProps['issues']['rows'], empty: ReactNode): OverProps['issues'] {
  const [view, setView] = useState<View>({ ...usual, layout: from.get('layout') === 'board' ? 'board' : 'list' })
  return {
    label: 'Issues of this cycle', kept: 'Kept for this team', rows, known, view, onView: setView, usual, empty,
    onOpen: (id) => { called('onOpen', id) },
    onEdit: (edits) => { called('onEdit', JSON.stringify(edits)) },
    onTrash: (ids) => { called('onTrash', ids.join(', ')) },
    onSearchEverything: (typed) => { called('onSearchEverything', typed) },
  }
}
const cycleHrefs = { nowHref: '#now', nextHref: '#next', finishedHref: '#finished' }

function OneCycle(first: Partial<CycleGiven> & { alone?: boolean }) {
  const { alone, ...some } = first
  const [{ rows, movedOn: moved, ...given }] = useOthers<CycleGiven>({ today, cycle: running, flow: cycleFlow, came, next: { cycle: after, planned: 16 }, usual: [9, 14], rows: inCycle, movedOn, ...some })
  const list = useList(rows, null)
  return <CycleNow {...given} {...(alone ? { nowHref: '#now' } : cycleHrefs)} {...{ onShow, onShowIssues, off }} onChoose={() => { called('onChoose') }} issues={{ ...list, movedOn: moved }} />
}

type NextGiven = Pick<Parameters<typeof CycleNext>[0], 'today' | 'cycle' | 'running' | 'usual'> & { rows: CycleProps['issues']['rows'] }

function OneNext(first: Partial<NextGiven>) {
  const [{ rows, ...given }, change] = useOthers<NextGiven>({ today, cycle: { ...after, name: 'Undo, and the board by keyboard' }, running: { cycle: running, open: 8 }, usual: [9, 14], rows: plannedRows, ...first })
  const list = useList(rows, <Empty title="Nothing is planned yet" icon="cycle" />)
  const both = ({ starts_on, ends_on }: { starts_on: string; ends_on: string }) => `${starts_on} to ${ends_on}`
  return (
    <CycleNext
      {...given}
      {...cycleHrefs}
      {...{ onShow, off }}
      issues={list}
      onDays={(to, was) => { called('onDays', both(to), 'from', both(was)); return answer(() => { change(({ cycle }) => ({ cycle: { ...cycle, ...to } })) }) }}
      onBegin={() => { called('onBegin') }}
    />
  )
}

type OverGiven = Pick<OverProps, 'today' | 'cycle' | 'past' | 'flow' | 'moved' | 'canceled' | 'reopened'>

function OneOver(first: Partial<OverGiven>) {
  const [given, change] = useOthers<OverGiven>({
    today, cycle: over, past, flow: overFlow, moved: { to: running, issues: movedRows.map(({ id }) => id), rows: movedRows }, canceled: some(1, 84), reopened: [{ issue: 'TST-70', on: dayFrom(-7) }], ...first,
  })
  return (
    <CycleOver
      {...given}
      {...cycleHrefs}
      {...{ running, onShow, onShowIssues, off }}
      next={after}
      issues={useList(overRows, <Empty title="Nothing was done in it" icon="cycle" />)}
      cycleHref={(id) => `#cycle-${String(id)}`}
      issueHref={(id) => `#${id}`}
      onTakeOut={(id) => { called('onTakeOut', id); return answer(() => { change(({ moved }) => ({ moved: { ...moved, rows: moved.rows.filter((one) => one.id !== id) } })) }) }}
    />
  )
}

const fibonacci: Estimates = { scale: 'fibonacci', longer: false, zero: false, split_above: 8 }

interface SizedGiven {
  crew: typeof crew
  step: number | null | undefined
  cycle: number | null | undefined
  today: string
  estimates: Estimates
  size: number | null
  vote: RunningVote | null
  result: VoteResult | null
  /** The owner left it as it is. */
  isLeft: boolean
  off?: string | null | undefined
}

/** One issue, with its size and the vote on it. */
function Sized(first: Partial<SizedGiven>) {
  const [{ estimates, size, vote, result, isLeft, off: isOff, step, cycle, ...given }, change] = useOthers<SizedGiven>({ today, crew, step: 3, cycle: 7, estimates: fibonacci, size: null, vote: null, result: null, isLeft: false, off, ...first })
  const away = isOff ?? undefined
  const onAsk: Parameters<typeof EstimatePick>[0]['onAsk'] = (asked) => {
    called('onAsk', JSON.stringify(asked))
    return answer(() => { change({ vote: { id: 4, until: null, asked: asked.who.map((name) => ({ crew: name, has_voted: false })), mine: null }, result: null }) })
  }
  return (
    <OneIssue
      sample="free"
      around={(page) => page}
      planning={(writing) => ({
        vote: vote?.id ?? null,
        beside: vote && (
          <VoteRuns
            {...{ vote, estimates, crew, writing }}
            off={away}
            onVote={(id, mine, why) => { called('onVote', id, mine, why); return answer(() => { change({ vote: { ...vote, mine: { size: mine, why } } }) }).then(() => undefined) }}
            onEnd={(id) => { called('onEnd', id); return answer(() => { change({ vote: null, result: { too_few: { said: [], of: 3 } } }) }) }}
          />
        ),
        top: result ? (
          <VoteOver
            {...{ result, estimates, crew }}
            off={away}
            onTake={(to) => { called('onTake', to); return answer(() => { change({ size: to, result: null }) }) }}
            onLeave={() => { called('onLeave'); return answer(() => { change({ result: null }) }) }}
            onAskAgain={() => { called('onAskAgain') }}
          />
        ) : size !== null && size > (estimates.split_above ?? Infinity) && !isLeft && (
          <TooBig {...{ estimates }} off={away} value={size} onAddSubIssue={() => { called('onAddSubIssue') }} onLeave={() => { called('onLeave'); change({ isLeft: true }) }} />
        ),
        facts: (
          <PlanFacts
            off={away}
            estimate={estimates.scale === 'off' ? undefined : (
              <EstimatePick
                {...{ estimates, onAsk }}
                crew={given.crew}
                off={away}
                today={given.today}
                value={size}
                isVotedOn={vote !== null}
                suggested={['agent-a', 'agent-b', 'agent-c']}
                onEstimate={(to, was) => { called('onEstimate', to ?? 'none', 'from', was ?? 'none'); return answer(() => { change({ size: to }) }) }}
              />
            )}
            step={step === undefined ? undefined : { value: step, choices: claims.steps, onChange: (to, was) => { called('onStep', to ?? 'none', 'from', was ?? 'none'); return answer(() => { change({ step: to }) }) } }}
            cycle={cycle === undefined ? undefined : { value: cycle, choices: [7, 8].map((id) => ({ id, name: `Cycle ${String(id)}` })), onChange: (to, was) => { called('onCycle', to ?? 'none', 'from', was ?? 'none'); return answer(() => { change({ cycle: to }) }) } }}
          />
        ),
      })}
    />
  )
}
const votes: RunningVote = { id: 3, until: new Date().setHours(18, 0, 0, 0), asked: [{ crew: 'agent-a', has_voted: true }, { crew: 'agent-b', has_voted: true }, { crew: 'agent-c', has_voted: false }], mine: null }
const five = { all_say: { size: 5, said: [{ who: 'agent-a', size: 5, why: 'Two screens and a table. The rest is there already.' }, { who: 'agent-b', size: 5, why: 'A table, and what reads it.' }, { who: 'agent-c', size: 5, why: '' }] } }
const apart = { apart: {
  low: { who: 'agent-a', size: 3, why: 'It is one number in one file. The notes stay with the issue already.' },
  high: { who: 'agent-b', size: 8, why: 'What if the Mac slept? Then every claim ends at once. That needs a rule and its own tests.' },
  others: [{ who: 'agent-c', size: 5, why: '' }, { who: 'owner', size: 5, why: '' }],
} }

const sizes = new Map([['TST-17', 5], ['TST-23', 3], ['TST-19', 8], ['TST-36', 2]])

/** A list of issues that says how big they are. */
function SizedList() {
  const list = useList(['TST-17', 'TST-23', 'TST-19', 'TST-35', 'TST-36', 'TST-14'].flatMap((id) => {
    const row = madeUp.find((one) => one.id === id)
    const estimate = sizes.get(id)
    return row ? [{ ...row, ...(estimate !== undefined && { estimate }) }] : []
  }), <Empty title="Nothing here" icon="list" />)
  const sized = { ...list.known, teams: list.known.teams.map((team) => ({ ...team, estimates: fibonacci })) }
  return <Screen title="All issues"><Issues {...list} known={sized} label="All issues" today={today} {...(off !== undefined && { off })} /></Screen>
}

const bare = { ...claims, project: { ...claims.project, goal: '', lead: null, starts_on: null, due_on: null }, steps: [], all: 0, begun: 0, done: 0 }

const teamTabs = ['General', 'Statuses', 'Labels', 'Proof', 'GitHub'].map((name) => ({ id: name.toLowerCase(), name, href: `#${name.toLowerCase()}` }))

type TeamGiven = Pick<TeamPlanningProps, 'triage' | 'estimates' | 'cycles' | 'more'> & { off?: string | null | undefined }
const team: TeamGiven = {
  triage: { on: true, agents_wait: true, sorted_by: null },
  estimates: fibonacci,
  cycles: { on: true, weeks: 2, weekday: 1, rest_weeks: 0, ahead: 2, adds_begun: false, adds_done: false },
  more: { templates: { count: 6, for_agents: 1, href: '#templates' }, rules: { count: 4, turned_off: 1, href: '#rules' }, repeats: { count: 4, href: '#recurring' }, claim: { quiet_minutes: 30, href: '#claim' }, trash: { href: '#trash' } },
}

/** The first page of a team's settings. Its name and its letters are here already, and only stand around it. */
function OneTeam(first: Partial<TeamGiven>) {
  const [{ off: isOff, ...given }, change] = useOthers<TeamGiven>({ ...team, off, ...first })
  const away = isOff ?? undefined
  const save = (what: 'triage' | 'estimates' | 'cycles') => (to: object, was: object) => {
    called(what, JSON.stringify(to), 'from', JSON.stringify(was))
    return answer(() => { change({ [what]: to }) })
  }
  return (
    <div className="screen"><div className="screen-inside">
      <PageHead title="Settings of Test" tabs={teamTabs} page="general" />
      <TeamGeneral label="Settings of Test">
        <SettingsLine name="Name"><div><Field label="Name" hideLabel look="medium" width={300} defaultValue="Test" /></div></SettingsLine>
        <TeamPlanning {...given} crew={crew} off={away} onTriage={save('triage')} onEstimates={save('estimates')} onCycles={save('cycles')} />
      </TeamGeneral>
    </div></div>
  )
}

function OneRepeats(first: Partial<Pick<RepeatsProps, 'repeats' | 'templates'>>) {
  const [given, change] = useOthers<Pick<RepeatsProps, 'repeats' | 'templates' | 'crew'>>({ repeats, templates, crew, ...first })
  const with_ = (id: number, more: Partial<Repeating>) => { change((now) => ({ repeats: now.repeats.map((one) => (one.id === id ? { ...one, ...more } : one)) })) }
  return (
    <Repeats
      {...given}
      {...{ today, off }}
      team={{ name: 'Test' }}
      tabs={teamTabs}
      onLook={(repeat, day) => {
        called('onLook', JSON.stringify(repeat.every), repeat.each, day)
        // Made up. Only the core knows the calendar.
        const step = repeat.every === 'day' ? 1 : typeof repeat.every !== 'string' && 'week' in repeat.every ? 7 : 28
        return from.has('blind') ? Promise.reject(new Error('Not now')) : Promise.resolve([0, 1, 2].map((i) => later(day, { days: i * step * repeat.each })))
      }}
      onSave={(draft, seen) => {
        called('onSave', JSON.stringify(draft), 'seen', seen?.id ?? 'none')
        const { template } = draft
        const as = { ...draft, name: given.templates.find(({ id }) => id === template)?.name ?? '', next_on: draft.first_on, is_template_in_trash: false, on: true }
        return answer(() => { change((now) => ({ repeats: seen ? now.repeats.map((one) => (one.id === seen.id ? { ...one, ...as } : one)) : [...now.repeats, { id: 99, open: null, ...as }] })) })
      }}
      onTurn={(id, on) => { called('onTurn', id, String(on)); return answer(() => { with_(id, { on }) }) }}
      onMakeNow={(id) => { called('onMakeNow', id); return answer(() => { with_(id, { open: { id: 'TST-90', since: today } }) }) }}
      onTrash={(id) => { called('onTrash', id); return answer(() => { change((now) => ({ repeats: now.repeats.filter((one) => one.id !== id) })) }) }}
    />
  )
}

/** An issue that is there already is to come back. */
function OneComeBack() {
  const [isOpen, setOpen] = useState(true)
  return (
    <>
      <OneRepeats />
      <ComeBack
        what={{ issue: 'Bring the libraries up to date' }}
        first={{ template: null, repeat: { every: { week: [1] }, each: 2, at: '08:00' }, first_on: '2026-12-28', due_after_days: 5, turns: ['agent-c', 'agent-a'] }}
        {...{ crew, today, isOpen, off }}
        onLook={(repeat, day) => Promise.resolve([0, 1, 2].map((i) => later(day, { days: i * 7 * repeat.each })))}
        onSave={(draft) => { called('onSave', JSON.stringify(draft)); return answer(() => undefined) }}
        onClose={() => { setOpen(false) }}
      />
    </>
  )
}

/** By the names of the drawings. Those with others have no drawing of their own. */
const states: Record<string, () => ReactNode> = {
  ProjectPlan: () => <OneProject />,
  ProjectPlanPartly: () => <OneProject course={{ needs: 3, flow: partlyKnown, pace: { more_comes_than_goes: { weeks: 8, added: some(24, 100), done: some(12, 200) } } }} ways={['overview']} />,
  ProjectPlanNew: () => <OneProject planned={bare} course={{ needs: 3, flow: { points: [], begun_known_from: null, emptied: 0 }, pace: 'nothing_left' }} update={null} />,
  ProjectPlanComes: () => <OneProject course={null} />,
  // As the window has it: a project with a name and issues, and nothing that anybody wrote.
  ProjectBare: () => <OneProject planned={{ ...bare, all: 11, begun: 2, done: 3 }} course={undefined} update={null} ways={['overview', 'updates']} />,
  ProjectStepAdd: () => <OneProject waiting={{ draft, since }} roomHref="#room" />,
  ProjectYoung: () => <OneProject planned={looks} others={[claims]} update={null} course={{ needs: 3, flow: young, pace: { too_short: { weeks: 2 } } }} />,
  ProjectGrows: () => <OneProject planned={looks} others={[claims]} update={null} course={{ needs: 3, flow: growing, pace: { more_comes_than_goes: { weeks: 8, added: some(24, 100), done: some(12, 200) } } }} />,
  ProjectWaits: () => <OneProject planned={waiting} others={[claims, looks, code]} update={null} course={null} />,
  // Both end at about the same time. Nothing is done yet: a bar that is full up to the middle of a name
  // can't be measured, and theme/rules.ts holds both of its colors.
  ProjectWaitsLong: () => <OneProject planned={{ ...waiting, done: 0, steps: waiting.steps.map((step) => ({ ...step, done: 0 })), project: { ...waiting.project, starts_on: '2026-12-20', due_on: '2027-01-30' } }} others={[claims, looks, code]} update={null} course={null} />,
  UpdateWrite: () => <OneUpdate />,
  UpdateNew: () => <OneUpdate draft={null} earlier={[]} planned={claims} every={{ weeks: 2, weekday: 5 }} />,
  CycleNow: () => <OneCycle />,
  // On its last day, without a name, and nobody knows yet what is usual.
  CycleNowLast: () => <OneCycle alone cycle={{ ...running, name: null, ends_on: today }} usual={null} next={{ cycle: after, planned: 0 }} came={{ ...came, later: [] }} />,
  // It began today, and all that is in it was put in today.
  CycleNowFirst: () => <OneCycle cycle={{ ...running, starts_on: today }} flow={firstDay} came={{ at_start: [], later: some(10, 1), in_the_break: [] }} />,
  CycleNowEmpty: () => <OneCycle rows={[]} next={null} flow={{ points: [], begun_known_from: null, emptied: 0 }} />,
  CycleNowComes: () => <OneCycle flow={null} />,
  CycleNext: () => <OneNext />,
  // Nothing runs, and nobody knows yet what is usual.
  CycleNextAlone: () => <OneNext running={null} usual={null} rows={[]} />,
  CycleOver: () => <OneOver />,
  CycleOverNone: () => <OneOver cycle={null} past={[]} />,
  Estimates: () => <SizedList />,
  IssueSize: () => <Sized size={5} />,
  IssueTooBig: () => <Sized size={13} />,
  IssueOdd: () => <Sized size={7} />,
  VoteRuns: () => <Sized vote={votes} />,
  VoteSame: () => <Sized result={five} />,
  VoteApart: () => <Sized result={apart} />,
  VoteFew: () => <Sized result={{ too_few: { said: [{ who: 'agent-a', size: 3, why: '' }], of: 3 } }} />,
  TeamPlanning: () => <OneTeam />,
  TeamPlanningOff: () => <OneTeam triage={{ on: false, agents_wait: false, sorted_by: null }} estimates={{ ...fibonacci, scale: 'off' }} cycles={{ on: false, weeks: 2, weekday: 1, rest_weeks: 0, ahead: 2, adds_begun: false, adds_done: false }} more={{ rules: { count: 1, turned_off: 0, href: '#rules' } }} />,
  Recurring: () => <OneRepeats />,
  RecurringNone: () => <OneRepeats repeats={[]} />,
  RecurringNew: () => <OneComeBack />,
  Projects: () => <AllProjects />,
  ProjectsMany: () => <AllProjects count={45} />,
  ProjectsNone: () => <AllProjects count={0} />,
  Roadmap: () => <OneRoadmap />,
  RoadmapRests: () => <OneRoadmap projects={[{ ...claims, project: { ...claims.project, state: 'paused' } }, phone, { ...looks, project: { ...looks.project, state: 'canceled' } }, code, more]} />,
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
