import { useEffect, useRef, useState } from 'react'
import { dayInWords } from '../../parts/ago.tsx'
import { Picker } from '../../parts/picker.tsx'
import { later } from '../../parts/days.ts'
import { updateOnItsWay } from '../../parts/on-its-way.ts'
import { toast } from '../../parts/toast.tsx'
import { useAnswer, useBasics, useDrafts, useNotNow, usePref, useStore, useUnsaved } from '../../store/hooks.tsx'
import type { Change } from '../../wire/Change.ts'
import type { MilestoneForm } from '../../wire/MilestoneForm.ts'
import type { Op } from '../../wire/Op.ts'
import type { ProjectPlan } from '../../wire/ProjectPlan.ts'
import type { ProjectView } from '../../wire/ProjectView.ts'
import type { SavedMilestone } from '../../wire/SavedMilestone.ts'
import type { UpdatesPage } from '../../wire/UpdatesPage.ts'
import type { JsonValue } from '../../wire/serde_json/JsonValue.ts'
import { useToday } from '../brain/today.ts'
import { copyLater } from '../copying.ts'
import { askAgain } from '../crew/live-asks.ts'
import { showThere, useKeptView } from '../issues/kept-view.ts'
import type { Condition } from '../issues/view.ts'
import { OWNER, whoName } from '../issues/words.tsx'
import { useNewIssues } from '../new/live.tsx'
import { useSaidHere } from '../panes/said-here.ts'
import { Problem } from '../panes/sending.tsx'
import { ProjectOrchestrator } from '../plan/project.tsx'
import type { Milestone } from '../planning/made-of.ts'
import type { DraftsOver, OnShow, OnShowIssues } from '../planning/pieces.tsx'
import { useIsBuilt } from '../shell/around.ts'
import { useNotedEdit, useNotedField } from '../shell/noted.ts'
import { useChoice, useGo, useWords } from '../shell/router.tsx'
import { addressOf } from '../shell/screen.ts'
import { useUndoing } from '../shell/undoing.tsx'
import { IssuesBehind, type Behind } from '../usage/behind.tsx'
import { statusesBehind } from './behind.ts'
import { plannedOf, updateOf } from './from-server.ts'
import { flowOf, paceOf } from './pace.ts'
import { Overview, type ProjectDays } from './overview.tsx'
import { Updates, type WrittenUpdate } from './updates.tsx'
import { PlanWays, type PlanWay } from './ways.tsx'

const PAGE = '/project/:project/:page?'
const ways = ['overview', 'orchestrator', 'updates'] as const

/** What a project is for, how far it is and what was said about it, with what the server has. */
export function LivePlan({ project }: { project: ProjectView }) {
  // Another project begins anew: nothing of this one shows there.
  return <Asked key={project.id} project={project} />
}

function Asked({ project }: { project: ProjectView }) {
  // An issue that moves changes a count, and whoever waits for this project can be another one.
  const { answer, problem } = useAnswer({ project_plan: { project: String(project.id) } }, { parts: ['projects', 'crew', 'trash'], anyIssue: true })
  const [way, onWay] = useChoice<PlanWay>('way', 'overview', ways)
  if (way === 'orchestrator') return (
    <>
      <PlanWays {...{ way, ways, onWay }} />
      <ProjectOrchestrator project={project} />
    </>
  )
  if (!answer) return <Problem>{problem}</Problem>
  // Each view says itself what was refused there. If somebody has gone to the other one by then, the window does.
  return <Shown key={way} plan={answer} way={way} onWay={onWay} />
}

/** After so many whole weeks a day is named on which it could be finished, in every project. 0 is never: without a
    value the usual one counts. */
const isWeeks = (value: JsonValue): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0

const formOf = ({ id, project, name, note, due_on, due_by }: Milestone): MilestoneForm => ({ id, project, name, note, due_on, due_by })

function Shown({ plan, way, onWay }: { plan: ProjectPlan; way: PlanWay; onWay: (way: PlanWay) => void }) {
  const store = useStore()
  const go = useGo()
  const isBuilt = useIsBuilt()
  const off = useNotNow()
  const today = useToday()
  const undoing = useUndoing()
  const { crew, teams, projects } = useBasics()
  const edit = useNotedEdit()
  const say = useSaidHere(true)
  const planned = plannedOf(plan.planned)
  const { project } = planned
  const draftsForIssues = useNewIssues()
  const what = { project: project.id }
  const about = `project-${String(project.id)}`
  const goal = useNotedField(what, 'goal', project.goal)
  const drafts = useDrafts(about)
  const unsaved = useUnsaved(what)
  const onItsWay = updateOnItsWay(useUnsaved(), project.id)
  const [view] = useKeptView(about)
  const [behind, setBehind] = useState<Behind | null>(null)
  const isRunning = project.state !== 'planned'
  const { answer: course, problem: noCourse } = useAnswer(way === 'overview' && isRunning ? { window: { project_course: { project: project.id } } } : undefined, { parts: ['projects', 'trash'], anyIssue: true })
  // The last point changes at midnight even if nobody has touched an issue.
  const day = useRef(today)
  useEffect(() => {
    if (day.current === today) return
    day.current = today
    if (way === 'overview' && isRunning) askAgain(store, { window: { project_course: { project: project.id } } })
  }, [store, project.id, way, isRunning, today])
  const [weeks, setWeeks] = usePref<number>('plan.say_after', 3, isWeeks)
  const sayAfter = weeks === 0 ? null : weeks

  const writing: DraftsOver = { ...drafts, writeOver: (name, text, shown) => { store.write(about, name, text, shown) } }
  const [chosen, choose] = useWords('draft')
  const [correction, read] = useWords('correction')
  const reading = Number(correction) || null
  const saved = plan.draft ? [plan.draft, ...plan.other_drafts] : []
  const suggestions = saved.filter((one) => one.drafted_by !== OWNER)
  // An agent's saved draft can disappear while the owner is still writing over it.
  // Keep those fields reachable until they have been sent or discarded here.
  const choices = [{ id: 0, name: 'My draft' }, ...suggestions.map((one) => ({ id: one.number, name: whoName(one.drafted_by) }))]
  for (const name of Object.keys(drafts.drafts)) {
    const id = Number(/^update(?: health)? (\d+)$/u.exec(name)?.[1])
    if (id && !choices.some((one) => one.id === id)) choices.push({ id, name: `Unsaved changes to draft ${String(id)}` })
  }
  const own = saved.find((one) => one.drafted_by === OWNER)
  const mine = own ?? drafts.drafts.update ?? drafts.drafts['update health']
  // A notice only knows who wrote it.
  const selected = choices.find((one) => String(one.id) === chosen)?.id ?? suggestions.find((one) => one.drafted_by === chosen)?.number ?? (mine ? 0 : choices[1]?.id ?? 0)
  const draft = (selected ? suggestions.find((one) => one.number === selected) : own) ?? null
  const suffix = selected ? ` ${String(selected)}` : ''
  const words = `update${suffix}`
  const rating = `update health${suffix}`
  const others = plan.others.map(plannedOf)
  /** Those that came when somebody asked for older ones, with those that were there then. */
  const [older, setOlder] = useState<UpdatesPage & { head: UpdatesPage }>()
  const all = [...plan.updates.updates, ...(older?.updates ?? []).filter(({ id }) => !plan.updates.updates.some((one) => one.id === id))]
  const updates = all.map(updateOf)
  const [update = null] = updates
  const oldest = all.at(-1)?.id
  const hasOlder = (older ?? plan.updates).more && oldest !== undefined
  const onOlder = () => {
    if (oldest === undefined) return Promise.resolve()
    return store.call({ window: { project_updates: { project: project.id, before: oldest } } }).then((page) => {
      setOlder({ head: plan.updates, updates: [...all, ...page.updates], more: page.more })
    })
  }
  // A correction in another window may be on an earlier page.
  useEffect(() => {
    const missing = reading !== null && !plan.updates.updates.some((one) => one.id === reading)
    if (!older && !missing) return
    if (older?.head === plan.updates && (!missing || !older.more || older.updates.some((one) => one.id === reading))) return
    let current = true
    const refresh = async () => {
      const rows = [...plan.updates.updates]
      let more = plan.updates.more
      const loaded = older?.updates.length ?? 0
      while (more && current && (rows.length < loaded || (missing && !rows.some((one) => one.id === reading)))) {
        const before = rows.at(-1)?.id
        if (before === undefined) break
        const page = await store.call({ window: { project_updates: { project: project.id, before } } })
        rows.push(...page.updates)
        more = page.more
      }
      if (current) setOlder({ head: plan.updates, updates: rows, more })
    }
    refresh().catch((why: unknown) => {
      if (current) toast({ text: 'Couldn’t refresh earlier updates.', note: why instanceof Error ? why.message : String(why), wrong: true })
    })
    return () => { current = false }
  }, [older, plan.updates, project.id, reading, store])

  /** The last number that was pressed. An answer to an earlier press, or to one on a page that is gone, shows nothing. */
  const pressed = useRef(0)
  useEffect(() => () => { pressed.current += 1 }, [])
  const onShowIssues: OnShowIssues = (issues, title) => {
    pressed.current += 1
    setBehind({ issues, title, isOpen: true })
  }
  /** The issues behind a number stand in the list of the project, with the filter that the number goes by. */
  const onShow: OnShow = (of, which, day) => {
    if (day !== null && day !== today) {
      const title = `${{ all: 'In all', begun: 'Begun', done: 'Done', not_begun: 'Not begun', open: 'Open' }[which]} on ${dayInWords(day, today, 'plain')}`
      const press = (pressed.current += 1)
      store.call({ window: { project_day: { project: project.id, day, which } } }).then((issues) => { if (press === pressed.current) onShowIssues(issues, title) }, (why: unknown) => {
        if (press !== pressed.current) return
        toast({ text: 'Couldn’t load those issues.', note: why instanceof Error ? why.message : String(why), wrong: true })
      })
      return
    }
    const statuses = statusesBehind(which, project, teams)
    const filter: Condition[] = [
      ...('milestone' in of ? [{ by: 'milestone', is: true, any: [of.milestone] } as const] : []),
      ...statuses,
    ]
    // A map leaves finished issues out, and a timeline and a calendar those without a date.
    const layout = view.layout === 'board' || view.layout === 'table' ? view.layout : 'list'
    showThere(about, { ...view, filter, layout, finished: 'all', snoozed: 'show' }, store.whichData())
    go.to(addressOf(PAGE, { project: project.id, page: 'issues' }))
  }
  const change = (changes: Change[]) => edit([{ what, changes }])
  const dates = (to: ProjectDays, from: ProjectDays) => (['starts_on', 'due_on'] as const).filter((field) => to[field] !== from[field]).map((field) => ({ field, from: from[field], to: to[field] }))

  /** `isInForm`: the form says itself what was refused. Otherwise the window does. */
  const save = (from: Milestone | null, to: MilestoneForm, before: number | null, says: string, isInForm = true) => {
    const op = { owner: { save_milestone: { from: from && formOf(from), to, before } } } satisfies Op
    const then = (saved: SavedMilestone | undefined) => {
      if (saved) undoing.changed(says, saved.events, [])
    }
    const answer = isInForm ? say(op, then) : store.send(op, then).answer
    undoing.sent(answer)
    return answer
  }
  const onPublish = ({ draft, health, text }: WrittenUpdate) =>
    say({ owner: { publish_update: { project: project.id, draft, health, text } } }, () => {
      // Here too: whoever sent it can be at another page by now, and its words would wait to be published again.
      drafts.putAway(words, text, '')
      drafts.putAway(rating, health, '')
      toast({ text: `Published the update for ${project.name}.` })
    })
  const onVersions = (update: number, before: number) => store.call({ window: { update_versions: { update, before } } })
  const shared = { planned, crew, today, ways, onWay, onShowIssues, onVersions, off, onPublish }
  return (
    <>
      {way === 'updates' ? (
        <Updates
          {...shared}
          writing={writing}
          onItsWay={onItsWay}
          draft={draft}
          suffix={suffix}
          publication={{ reading, open: (id) => { read(id === null ? '' : String(id)) } }}
          chooseDraft={choices.length > 1 && <Picker label="Draft" none="Choose a draft" choices={choices} value={selected} onChange={(id) => { choose(String(id)) }} isDisabled={onItsWay !== undefined} />}
          onCorrect={(revision, health, text, clear) => {
            const answer = say({ edit_update: { project: String(project.id), revision, health, text } }, (event) => {
              if (event === undefined) return
              clear(event)
              undoing.changed('Edited the project update.', [event], [])
            })
            undoing.sent(answer)
            return answer
          }}
          since={plan.since}
          earlier={updates}
          onOlder={hasOlder ? onOlder : undefined}
          onDiscard={(draft, unsaved) => {
            const answer = say({ owner: { discard_update: { project: project.id, draft, ...(unsaved && { unsaved }) } } }, (event) => {
              if (event !== undefined) undoing.changed('Discarded the project update draft.', [event], [])
            })
            undoing.sent(answer)
            return answer
          }}
          onKeep={({ draft, health, text }) => {
            const answer = say({ draft_update: { project: String(project.id), over: draft, health, text } }, (event) => {
              drafts.putAway(words, text, text)
              drafts.putAway(rating, health, health)
              if (event !== undefined) undoing.changed('Saved the draft.', [event], [])
            })
            undoing.sent(answer)
            return answer
          }}
          onCopy={(markdown) => { copyLater('the update', Promise.resolve(markdown)) }}
        />
      ) : (
        <Overview
          {...shared}
          others={others}
          projects={projects}
          update={update}
          waiting={draft && { draft, since: plan.since }}
          updateFields={[words, rating]}
          isUpdateOnItsWay={onItsWay !== undefined}
          goal={goal}
          isGoalSaving={unsaved.some(({ state }) => state === 'saving' || state === 'said')}
          writing={drafts}
          onShow={onShow}
          projectHref={(id) => addressOf(PAGE, { project: id })}
          timelineHref={isBuilt('/roadmap') ? '/roadmap?road=timeline' : undefined}
          roomHref={isBuilt(PAGE) ? addressOf(PAGE, { project: project.id, page: 'room' }) : undefined}
          onWriteUpdate={() => { onWay('updates') }}
          // Without any answer the page says how it stands now.
          course={!isRunning ? undefined : course ? { flow: flowOf(course), pace: paceOf(course, weeks, today), needs: sayAfter } : noCourse === undefined ? null : undefined}
          noCourse={noCourse}
          sayAfter={sayAfter}
          onSayAfter={(to) => { setWeeks(to ?? 0) }}
          onNewIssue={isBuilt('/new') ? (milestone) => {
            draftsForIssues.beginAt({ team: project.team, project: project.id, milestone })
            go.to('/new')
          } : undefined}
          onSaveMilestone={(to, from) => {
            const next = from && planned.steps[planned.steps.findIndex(({ id }) => id === from.id) + 1]
            return save(from, { id: from?.id ?? 0, project: project.id, ...to }, next?.id ?? null, from ? 'Milestone updated.' : 'Milestone added.')
          }}
          onMoveMilestone={(one, before) => save(one, formOf(one), before, 'Milestone moved.', false)}
          onTrashMilestone={({ id, name }) => {
            const { answer } = store.send({ owner: { trash: [{ kind: 'milestone', id: String(id) }] } }, (events) => {
              undoing.changed(`Moved ${name} to Trash.`, events ?? [], [], 'Its issues stay in the project.')
            })
            undoing.sent(answer)
            answer.catch(() => {
              // The window says what was refused, and the list shows what is there.
            })
          }}
          onState={(to, from) => change([{ field: 'state', from, to }])}
          onLead={(to, from) => change([{ field: 'lead', from, to }])}
          onDays={(to, from) => change(dates(to, from))}
          onShift={(days, also = []) => edit([project, ...also].map((one) => ({
            what: { project: one.id },
            changes: dates({ starts_on: one.starts_on && later(one.starts_on, { days }), due_on: one.due_on && later(one.due_on, { days }) }, one),
          })))}
          onWaitsFor={(id, on) => change([{ field: 'waits_for', from: { add: planned.waits_for, remove: [] }, to: { add: on ? [id] : [], remove: on ? [] : [id] } }])}
        />
      )}
      <IssuesBehind behind={behind} issueHref={(id) => (isBuilt('/issue/:issue') ? addressOf('/issue/:issue', { issue: id }) : '')} onClose={() => { setBehind((now) => now && { ...now, isOpen: false }) }} />
    </>
  )
}
