import { activeScreen } from '../../parts/panes/active.ts'
import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { labelInFull } from '../issues/edits.ts'
import { LabelDot, PriorityMark, ProjectMark, StatusMark, priorityName } from '../../icons/marks.tsx'
import { crewOf, emptyDraft, toNewIssue, withTemplate } from '../new/draft.ts'
import { whoName } from '../issues/words.tsx'
import { dayAt, later } from '../../parts/days.ts'
import { useGoesAway, type ReturnTo } from '../../parts/hanging.ts'
import { toast } from '../../parts/toast.tsx'
import { useThrowAway } from '../../parts/thrown-away.ts'
import { YouWereWriting } from '../../parts/you-were-writing.tsx'
import { scheduleDraftWords, scheduleWords } from '../repeats/words.ts'
import { ComeBack, type ScheduleDraft } from '../repeats/come-back.tsx'
import { useTemplates } from '../templates/live.tsx'
import { Ago, useClock, When } from '../../parts/ago.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { UndoChanged } from '../history/undo-changed.tsx'
import type { AutomationRun } from '../../wire/AutomationRun.ts'
import { Menu, MenuItem } from '../../parts/menu.tsx'
import { Button, IconButton } from '../../parts/button.tsx'
import { Switch } from '../../parts/tick.tsx'
import { TextLink } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Refused } from '../../parts/refused.tsx'
import { useAnswer, useBasics, useDrafts, useNotNow, useRow, useRows, useSend, useStore, useUnsaved } from '../../store/hooks.tsx'
import { askAgain } from '../crew/live-asks.ts'
import type { Automation } from '../../wire/Automation.ts'
import type { Effect as Action } from '../../wire/Effect.ts'
import type { TeamView } from '../../wire/TeamView.ts'
import { useFields } from '../yours/live-fields.tsx'
import { useWords } from '../shell/router.tsx'
import { isOwn, type OwnBy, type Known } from '../issues/view.ts'
import { useChoices } from '../issue/screen.tsx'
import { Problem, useSendingTold } from '../panes/sending.tsx'
import { addressOf } from '../shell/screen.ts'
import { changedSince, useUndoing } from '../shell/undoing.tsx'
import { TeamStep } from '../team/step.tsx'
import { defaults, type Effect, type RuleDraft, type RuleView } from './made-of.ts'
import { Rules, sameAutomation, type RulesProps } from './rules.tsx'
import { Sentence, triggers, triggerOf, type Trigger } from './kinds.tsx'

const skipped = () => { toast({ text: 'Skipped the next scheduled issue.' }) }

function actionOf(action: Action, team: TeamView): Effect {
  if (action === 'wake') return { wake: true }
  if (action === 'trash') return { trash: true }
  if (!('set' in action)) return action
  const { field, to } = action.set
  if (field === 'own' && to && typeof to === 'object') {
    const [[id, value] = []] = Object.entries(to)
    if (id && (value === null || typeof value === 'string' || typeof value === 'boolean' || typeof value === 'number' || (Array.isArray(value) && value.every((v): v is number => typeof v === 'number')))) {
      return { own: Number(id), value }
    }
  }
  if (field === 'status') return { leave_triage: { ...(typeof to === 'number' && { id: to }), to: team.statuses.find((one) => one.id === to)?.name ?? 'Unavailable status' } }
  if (field === 'owners' || field === 'type' || field === 'project' || field === 'priority' || field === 'labels') return { set: { field, to } }
  return { field: action }
}

const displayValue = (value: unknown) => typeof value === 'boolean' ? String(value) : value

function saved(team: TeamView, known: Known, id: number, draft: RuleDraft, original?: Automation): Automation {
  return {
    ...(draft.options ?? defaults), next_at: null, team: team.prefix, id, name: draft.name, on: true,
    only_if: draft.only_if.map(({ by, is, any }) => {
      if (!isOwn(by)) return { by, is, any: [...any] }
      const own = Number(by.slice(4))
      // A field in Trash is missing from the picker. Keep the saved value's type.
      const kept = original?.only_if.find((one) => typeof one.by === 'object' && one.by.own === own)
      if (kept && kept.is === is && JSON.stringify(kept.any.map(displayValue)) === JSON.stringify(any)) return kept
      const yesNo = known.fields?.find((one) => one.id === own)?.kind === 'yes_no'
      return { by: { own }, is, any: any.map((value) => yesNo && value !== null ? value === 'true' : value) }
    }),
    then: draft.then.map((action) => {
      if ('own' in action) return { set: { field: 'own', to: { [action.own]: action.value } } }
      if ('field' in action) return action.field
      if ('wake' in action) return 'wake'
      if ('trash' in action) return 'trash'
      if ('leave_triage' in action) return { set: { field: 'status', to: action.leave_triage.id ?? team.statuses.find((one) => one.name === action.leave_triage.to)?.id ?? null } }
      return action
    }),
  }
}

export function LiveAutomations({ team, tabs }: { team: TeamView; tabs: RulesProps['tabs'] }) {
  const store = useStore()
  const { fields, problem: fieldProblem, loading } = useFields(team.prefix)
  const known = { ...useBasics(), fields }
  const rows = useRows({ team: team.prefix })
  const off = useNotNow()
  const undoing = useUndoing()
  const { types, areas } = useChoices({ team: team.prefix })
  const today = useClock(dayAt)
  const templates = useTemplates(team.prefix)
  const filing = useSend(undoing.sent)
  const skipping = useSend(undoing.sent)
  const switching = useSend(undoing.sent)
  // The draft belongs to the same automation in Trash as its other edits.
  const schedules = useDrafts(`rules-${String(team.id)}-schedule`)
  const discard = useThrowAway({
    ...schedules,
    placeAgain: (name) => name,
    write: (name, text, from) => {
      if (schedules.drafts[name]) toast({ text: 'Couldn’t restore the earlier draft. Your newer draft is still here.', wrong: true })
      else schedules.write(name, text, from, 'choice')
    },
  })
  const [kind, filter] = useState<Trigger | 'all'>('all')
  const [editing, schedule] = useState<Automation | null>()
  const [resume, setResume] = useWords('automation')
  const [editFirst, edit] = useState<RuleView>()
  const [selected, select] = useState<number>()
  const [returnFrom, remember] = useState<number>()
  const [draft, setDraft] = useState<RuleDraft>()
  const { answer: all, problem } = useAnswer({ automations: { team: team.prefix } }, { parts: ['teams', 'trash'] })
  const history = useAnswer({ window: { automation_runs: { team: team.prefix } } }, { parts: ['teams', 'trash'], anyIssue: true })
  const day = useRef(today)
  useEffect(() => {
    if (day.current === today) return
    day.current = today
    askAgain(store, { window: { automation_runs: { team: team.prefix } } })
  }, [store, team.prefix, today])
  const unsaved = useUnsaved()
  const trial = useAnswer(draft?.then.length ? { window: { try_automation: saved(team, known, draft.id ?? 0, draft, all?.find((one) => one.id === draft.id)) } } : undefined, { parts: ['teams', 'fields'], anyIssue: true })
  const timed = all?.find((one) => one.id === editing?.id)
  const upcoming = useAnswer(timed ? { window: { try_automation: timed } } : undefined, { parts: ['teams', 'trash'], anyIssue: true })
  const runs = history.answer ?? []
  const historyState = history.problem ? 'Run history unavailable' : !history.answer ? 'Loading runs…' : undefined
  const stopped = all?.some((one) => one.why && !one.on)
  const trash = useAnswer(stopped ? { window: 'trash' } : undefined, { parts: ['trash'] })
  const rules: RuleView[] = (all ?? []).map(({ id, name, only_if, then, on, when, minute, hour, why, stopped_at, next_at }) => ({
    id, name, on, nextAt: next_at, options: { when, minute, hour, why, stopped_at },
    only_if: only_if.map(({ by, is, any }) => ({
      by: typeof by === 'string' ? by : `own ${String(by.own)}` as OwnBy, is,
      any: any.map(displayValue).filter((v) => typeof v === 'string' || typeof v === 'number' || v === null),
    })),
    then: then.map((action) => actionOf(action, team)), times: runs.filter((run) => run.automation === id && !run.failed).length,
    switched_off: why && stopped_at !== null ? { at: stopped_at, why: { said: why } } : null,
  }))
  const rule = rules.find((one) => one.id === selected)
  if (all && selected !== undefined && !rule) select(undefined)
  const step = { team, tabs, page: 'automations', name: 'Automations', width: 860 }
  useEffect(() => {
    if (resume && all && !loading) setResume('')
  }, [resume, all, loading, setResume])
  if (!all || loading) return <TeamStep {...step}>{problem ?? fieldProblem ? <Problem>{problem ?? fieldProblem}</Problem> : <p role="status">Loading automations…</p>}</TeamStep>
  const save = (from: Automation | null, to: Automation, before = from ? all[all.findIndex((one) => one.id === from.id) + 1]?.id ?? null : null) => {
    const { answer } = store.send({ owner: { save_automation: { from, to, before } } }, (result) => {
      if (result) undoing.changed(from ? 'Automation updated.' : 'Automation saved.', result.events, [])
    })
    undoing.sent(answer)
    return answer.then(({ id }) => id)
  }
  const onTrash = (id: number) => {
    const { answer } = store.send({ owner: { trash: [{ kind: 'automation', id: String(id) }] } }, (events) => {
      undoing.changed('Moved the automation to Trash.', events ?? [], [])
      schedule((current) => current?.id === id ? undefined : current)
    })
    undoing.sent(answer)
    return answer
  }
  const change = (id: number, on?: boolean, before?: number | null) => {
    const from = all.find((one) => one.id === id)
    if (!from) return Promise.reject(new Error('This automation is no longer available.'))
    return save(from, { ...from, on: on ?? from.on }, before)
  }
  const error = <Refused what="Couldn’t load run history.">{history.problem}</Refused>
  const from = all.find((one) => one.id === selected)
  if (rule && from) {
    return <TeamStep {...step}>
      <Runs key={rule.id} automation={from} onTrash={onTrash} words={<Sentence rule={rule} known={known} />} recent={runs.filter((run) => run.automation === rule.id)} date={today}
        historyState={historyState} before={all[all.indexOf(from) + 1]?.id ?? null}
        back={() => { select(undefined) }} edit={() => {
          if (typeof from.when === 'object' && 'clock' in from.when) schedule(from)
          else edit(rule)
          select(undefined)
        }} />
      {error}
    </TeamStep>
  }
  const tried = trial.answer
  const forms = templates.answer ?? []
  if (editing !== undefined) {
    const current = timed ?? null
    const key = String(editing?.id ?? 'new')
    const kept = schedules.drafts[key]
    let pending: ScheduleDraft | undefined
    // Until somebody changes something, the form is about what is saved now.
    let original = current ?? editing
    if (kept) {
      try {
        pending = JSON.parse(kept.text) as ScheduleDraft
        original = JSON.parse(kept.from) as Automation | null
      } catch {
        return <TeamStep {...step}><Button onPress={() => { schedule(undefined) }}>Back to automations</Button>
          <Problem>Can’t open this schedule draft. Your edits are still saved.</Problem></TeamStep>
      }
    }
    const close = () => {
      filing.forget()
      skipping.forget()
      switching.forget()
      schedule(undefined)
    }
    const next = current?.next_at
    const savedClock = typeof current?.when === 'object' && 'clock' in current.when ? current.when.clock : undefined
    const clock = savedClock ?? (typeof editing?.when === 'object' && 'clock' in editing.when ? editing.when.clock : null)
    const scheduleOff = off ?? (editing && !current ? 'This schedule is in Trash or was removed.' : current && !savedClock ? 'This automation no longer has a schedule.' : undefined)
    const conflict = current && savedClock && JSON.stringify(current) !== JSON.stringify({ ...original, next_at: current.next_at })
      ? [`“${current.name}”`, current.on ? 'On' : 'Off', scheduleWords({ ...savedClock, repeat: { ...savedClock, each: 1 } }, savedClock.wait)].join(' · ')
      : ''
    const form = forms.find((one) => one.id === clock?.template)
    const owner = upcoming.answer?.next_owner ?? (clock?.turns.length ? undefined : form?.shape.owner)
    const waitingForOwner = clock?.turns.length && (upcoming.problem || !owner)
    const filingOff = scheduleOff ?? (conflict ? 'Review the new schedule first.' : waitingForOwner
      ? upcoming.problem ? 'Couldn’t check the next assignee. Try again.' : 'Checking the next assignee…'
      : undefined)
    const saving = unsaved.some(({ op, needsYou }) => {
      if (needsYou || typeof op !== 'object' || !('owner' in op) || typeof op.owner !== 'object' || !('save_automation' in op.owner)) return false
      const { to } = op.owner.save_automation
      return to.team === team.prefix && to.id === (original?.id ?? 0) && typeof to.when === 'object' && 'clock' in to.when
    })
    const [, second, third] = upcoming.answer?.next ?? []
    return <TeamStep {...step}>
      {editing && !current && <p role="alert">This schedule is in Trash or was removed. If it’s in Trash, restore it to save your edits.</p>}
      <AutomationHead automation={current} back={close} onTrash={onTrash} onRuns={(id) => { close(); select(id) }}>
        {current && <Switch label={current.name} isSelected={current.on} off={off ?? (switching.isSaving ? 'Saving…' : undefined)}
          onChange={(on) => {
            switching.send({ owner: { save_automation: { from: current, to: { ...current, on }, before: all[all.indexOf(current) + 1]?.id ?? null } } },
              (result) => { if (result) undoing.changed('Automation updated.', result.events, []) })
          }}>{''}</Switch>}
      </AutomationHead>
      {current && <div className="automation-summary automation-next">
        <Icon name="calendar" size={20} color="acc" />
        <div>{current.on && next != null ? <strong>Next issue <When at={next} form="date" /> at <When at={next} form="time" /></strong> : <strong>Schedule off</strong>}
          <p>{current.on && second !== undefined && third !== undefined && <>Then <When at={second} form="plain" /> and <When at={third} form="plain" />. </>}
            {owner && <>Assigned to <Words>{whoName(owner)}</Words>. </>}{clock?.wait ? 'Waits until the previous issue closes.' : 'Uses your Mac’s local time.'}</p>
        </div>
        {current.on && next != null && <Button off={off} isPending={skipping.isSaving} onPress={() => {
          skipping.send({ owner: { skip_automation: { rule: current.id, at: next } } }, skipped)
        }}>Skip next issue</Button>}
        {form && clock && <Button off={filingOff} isPending={filing.isSaving} onPress={() => {
          const { after } = withTemplate(emptyDraft('', { team: team.prefix, project: null }), form, known)
          const issue = toNewIssue(after, known.labels, known.projects)
          if (owner) issue.owners = [owner]
          if (clock.due_after_days !== null) issue.due_on = later(today, { days: clock.due_after_days })
          filing.send({ owner: { file_issue: { issue, template: form.id, anyway: true } } }, (made) => {
            if (made) undoing.changed(`Created ${made.id}.`, made.events, [made.id])
          })
        }}>Create issue now</Button>}
      </div>}
      <Refused what="Couldn’t check upcoming dates.">{upcoming.problem}</Refused>
      <Refused what="Couldn’t update the schedule.">{switching.refused ?? skipping.refused}</Refused>
      <Refused what="Couldn’t create the issue.">{filing.refused}</Refused>
      <ComeBack isOpen what={{ templates: forms }} crew={crewOf(known.crew, team.prefix)} today={today} off={scheduleOff}
        first={clock ? { template: clock.template, repeat: { every: clock.every, each: 1, at: clock.at },
          first_on: clock.first_on ?? today, due_after_days: clock.due_after_days, turns: clock.turns } : undefined}
        onClose={close}
        schedule={{ wait: clock?.wait ?? true, conflict, editing: pending, saving,
          onChange: (value) => { schedules.write(key, JSON.stringify(value), JSON.stringify(original), 'choice') },
        preview: (id) => {
          const chosen = forms.find((one) => one.id === id)
          if (!chosen) return null
          const { title, description, done_means, labels, kind, priority, project } = chosen.shape
          const selectedProject = known.projects.find((one) => one.id === project)
          return <>
            <div className="automation-actions"><h3>Issue preview</h3>
              <Button size="snug" icon="write" href={addressOf('/team/:team/settings/:page?', { team: team.prefix, page: 'templates' })}>Edit templates…</Button>
            </div>
            <div className="rules-box automation-template">
              <strong><Words>{title}</Words></strong>
              <p><Words>{description}</Words></p>
              <div className="automation-meta">
                {kind && <span><Icon name="shape" size={15} /><Words>{kind}</Words></span>}
                {priority > 0 && <span><PriorityMark level={priority} silent />{priorityName(priority)}</span>}
                {selectedProject && <span><ProjectMark color={selectedProject.color} /><Words>{selectedProject.name}</Words></span>}
                {labels.map((word) => {
                  const label = known.labels.find((one) => (one.team === null || one.team === team.prefix) && labelInFull(one) === word)
                  return <span key={word}><LabelDot color={label?.color ?? null} /><Words>{word}</Words></span>
                })}
              </div>
              {done_means.length > 0 && <><h4>Done means</h4><ul>{done_means.map((line, i) => <li key={i}><Words>{line}</Words></li>)}</ul></>}
            </div>
          </>
        } }}
        onSave={({ template, repeat: { every, at }, first_on, due_after_days, turns }, wait) => {
          const chosen = forms.find((one) => one.id === template)
          if (!chosen || !(every === 'day' || (typeof every === 'object' && ('week' in every || 'month_day' in every)))) return Promise.reject(new Error('Choose a template and schedule.'))
          const from = conflict ? current : original
          const to: Automation = { ...defaults, id: 0, team: team.prefix, next_at: null, on: true, only_if: [], then: [],
            ...from, name: chosen.name, when: { clock: { template: chosen.id, every, at, first_on, due_after_days, turns, wait } } }
          return save(from, to).then((id) => {
            if (kind !== 'clock') filter('all')
            if (kept) schedules.putAway(key, kept.text, JSON.stringify({ ...to, id }))
          })
        }} />
      {kept && <Button look="text" onPress={() => { discard(key); close() }}>Discard schedule draft</Button>}
    </TeamStep>
  }
  const lost = Object.fromEntries(Object.entries(schedules.drafts).filter(([key]) => key !== 'new' && !all.some(({ id }) => String(id) === key))
    .map(([key, draft]) => [key, { ...draft, ...scheduleDraftWords(draft, forms) }]))
  const extra = <>
    <YouWereWriting heading="Unsent schedule draft" drafts={Object.fromEntries(Object.entries(lost).map(([key, { from, words }]) => [key, { from, text: words }]))}
      write={schedules.write} throwAway={schedules.throwAway} drop={discard}
      gone={(key) => (key in lost ? `${lost[key]?.name === undefined ? 'This schedule' : `Schedule “${lost[key].name}”`} is in Trash or was removed.` : null)} />
    {error}
    <Refused what="Couldn’t refresh custom fields.">{fieldProblem}</Refused>
  </>
  const scheduleButton = <Button icon={triggers.clock.icon} off={off ?? templates.problem ?? (forms.length || schedules.drafts.new ? undefined : 'Add an issue template first.')}
    onPress={() => { edit(undefined); remember(0); schedule(null) }}>{schedules.drafts.new ? 'Resume editing schedule' : triggers.clock.name}</Button>
  return <Rules {...{ team, tabs, known, rows, types, areas, off, rules, useDrafts }} write={store.write}
    live={{ runs, historyState, kind, filter, schedule: scheduleButton, onTrash, editFirst: editFirst ?? rules.find(({ id }) => String(id) === resume), resumeNew: resume === 'new', returnFrom: editFirst ? undefined : returnFrom, endTrial: () => { setDraft(undefined) },
      scheduleDrafts: schedules.drafts,
      onRuns: (id) => { edit(undefined); remember(id); select(id) }, extra, onSchedule: (id) => { edit(undefined); remember(id); schedule(all.find((one) => one.id === id)) },
      trash: trash.answer?.items,
      restore: ({ kind, id }) => {
        const { answer } = store.send({ owner: { put_back: [{ kind, id }] } }, (back) => {
          if (back) undoing.changed('Restored from Trash.', back.events, [])
        })
        undoing.sent(answer)
        return answer
      },
    }}
    onSave={(now) => {
      const original = all.find((one) => one.id === now.id)
      const shown = rules.find((one) => one.id === now.id)
      // Use the wire values only for the version the person saw and accepted.
      if (now.id !== null && (!original || !shown || !now.from || !sameAutomation(now.from, shown))) {
        return Promise.reject(new Error('This automation changed. Review it and try again.'))
      }
      return save(original ?? null, saved(team, known, now.id ?? 0, now, original), now.before ?? undefined).then((id) => {
        if (kind !== triggerOf(now.options?.when)) filter('all')
        return id
      })
    }}
    onTurn={change} onMove={(id, before) => change(id, undefined, before)} onTry={setDraft}
    tried={trial.problem ? { of: 0, changed: [], problem: trial.problem } :
      tried ? { of: tried.looked_at, unknown: tried.not_known, changed: tried.changed.map(([id, title]) => ({ id, title })) } : null} />
}

function AutomationHead({ automation, back, children, onTrash, onRuns }: {
  onRuns?: (id: number) => void
  automation: Automation | null
  back: () => void
  children: ReactNode
  onTrash: (id: number) => Promise<unknown>
}) {
  const off = useNotNow()
  const { send, stateOf } = useSendingTold()
  const { isSending, problem } = stateOf('trash')
  return <>
    <div className="team-step-way automation-head">
      <Button autoFocus look="text" label="Back to automations" onPress={back}>Automations</Button>
      <Icon name="chevron" size={14} color="mut" />
      <h2><Words>{automation?.name ?? 'Schedule issue'}</Words></h2>
      {children}
      {automation && <Menu label="More" width={190} button={<IconButton icon="more" label="More" />}>
        {onRuns && <MenuItem icon="list" onAction={() => { onRuns(automation.id) }}>View runs</MenuItem>}
        <MenuItem icon="trash" off={off ?? (isSending ? 'Saving…' : undefined)} onAction={() => {
          send('trash', { no: 'Couldn’t move the automation to Trash.' }, () => onTrash(automation.id))
        }}>Move to Trash</MenuItem>
      </Menu>}
    </div>
    <Refused what="Couldn’t move the automation to Trash.">{problem}</Refused>
  </>
}

function RunIssue({ id }: { id: string }) {
  const row = useRow(id)
  return <span className="automation-issue">
    {row && <StatusMark kind={row.status_kind} size={16} />}
    <TextLink href={addressOf('/issue/:issue', { issue: id })}><Words>{id}</Words></TextLink>
  </span>
}

function RunButton({ returnTo, ...props }: Extract<ComponentProps<typeof Button>, { href?: undefined }> & { returnTo: ReturnTo }) {
  return <Button {...props} ref={useGoesAway<HTMLButtonElement>(returnTo)} />
}

function Runs({ automation, onTrash, words, recent, date, historyState, before, back, edit }: {
  automation: Automation
  words: ReactNode
  onTrash: (id: number) => Promise<unknown>
  recent: AutomationRun[]
  date: string
  historyState: string | undefined
  before: number | null
  back: () => void
  edit: () => void
}) {
  const off = useNotNow()
  const { crew, retired, owner_name } = useBasics()
  const undoing = useUndoing()
  const toggling = useSend(undoing.sent)
  const summary = useRef<HTMLDivElement>(null)
  const toSummary = () => summary.current?.querySelector('button') ?? summary.current
  const toRun = (event: number) => activeScreen().querySelector<HTMLElement>(`[data-run="${String(event)}"]`) ?? summary.current
  const [limit, show] = useState(20)
  const [batch, confirm] = useState<{ date: string; events: number[] }>()
  if (batch && batch.date !== date) confirm(undefined)
  const [since, ask] = useState<ReturnType<typeof changedSince>>()
  const [taking, take] = useState<number[]>([])
  const sending = useSend((answer) => {
    undoing.sent(answer)
    answer.then(() => { ask(undefined) }, (why: unknown) => { ask(changedSince(why)) })
  })
  const undo = (events: number[], anyway: string | null = null) => {
    if (sending.send({ owner: { undo_automation: { rule: automation.id, events, anyway } } }, () => {
      toast({ text: `Undid changes from “${automation.name}”.` })
    })) take(events)
  }
  // Yesterday's answer can still be on screen after midnight or while the Mac wakes up.
  const todaysRuns = recent.filter((run) => dayAt(run.at) === date)
  const today = todaysRuns.filter((run) => run.can_undo).map((run) => run.event)
  const latest = recent.slice(0, limit)
  const count = recent.filter((run) => !run.failed).length
  return <>
    <AutomationHead {...{ automation, back, onTrash }}>
      <Button size="snug" off={off} onPress={edit}>Edit automation…</Button>
      <Switch label={automation.name} off={off ?? (toggling.isSaving ? 'Saving…' : undefined)}
        isSelected={automation.on} onChange={(on) => {
          toggling.send({ owner: { save_automation: { from: automation, to: { ...automation, on }, before } } }, (result) => {
            if (result) undoing.changed('Automation updated.', result.events, [])
          })
        }}>{''}</Switch>
    </AutomationHead>
    <div ref={summary} tabIndex={-1} className="automation-summary">
      <Icon name={triggers[triggerOf(automation.when)].icon} size={20} color="acc" />
      <div>{words}
        <p>{historyState ?? (count > 0 ? <>{count} successful {count === 1 ? 'run' : 'runs'} in 30 days · {todaysRuns.filter((run) => !run.failed).length} today{recent[0] && !recent[0].failed && <> · Last ran <Ago at={recent[0].at} /></>}</> : recent.length ? 'No successful runs in 30 days' : 'No runs in 30 days')}</p>
      </div>
      {!historyState && today.length > 0 && <RunButton icon="undo" returnTo={() => summary.current} off={off} isPending={sending.isSaving} onPress={() => { confirm({ date, events: today }) }}>Undo today’s changes…</RunButton>}
    </div>
    <Refused what="Couldn’t update the automation.">{toggling.refused}</Refused>
    {!since && <Refused what="Couldn’t undo the changes.">{sending.refused}</Refused>}
    {[true, false].map((day) => {
      const group = latest.filter((run) => (dayAt(run.at) === date) === day)
      return group.length > 0 && <section className="automation-history" key={String(day)}><h3>{day ? 'Today' : 'Earlier'}</h3>
        <div className="rules-box">
          {group.map((run) => <div className="automation-run" key={run.event} tabIndex={-1} data-run={run.event}>
            {run.issue && (run.title === null ? <span className="automation-issue"><Icon name="trash" size={16} />{run.issue}</span> : <RunIssue id={run.issue} />)}
            <div>{run.title !== null ? <strong><Words>{run.title}</Words></strong> : run.issue && 'Emptied from Trash'}
              {run.changes.map((line, i) => <p key={i}><Words>{line}</Words></p>)}
            </div>
            <When at={run.at} form={day ? 'time' : 'line'} />
            <span className="automation-undo">{run.undone ? 'Undone' : run.can_undo
              ? <RunButton icon="undo" size="small" returnTo={() => toRun(run.event)} off={off} isPending={sending.isSaving} onPress={() => { undo([run.event]) }}>Undo</RunButton>
              : run.failed ? 'Couldn’t run' : 'Can’t undo'}</span>
          </div>)}
        </div>
      </section>
    })}
    {recent.length > limit && <RunButton returnTo={() => recent[limit] ? toRun(recent[limit].event) : summary.current} onPress={() => { show(limit + 20) }}>Show more runs</RunButton>}
    {latest.length > 0 && <p className="rules-foot">Undo reverses only the automation’s changes. It keeps the change that triggered the run.</p>}
    {batch && <Dialog isOpen title="Undo today’s changes?" returnTo={toSummary} onClose={() => { confirm(undefined) }} actions={<>
      <Button onPress={() => { confirm(undefined) }}>Cancel</Button>
      <Button look="primary" off={off} onPress={() => {
        confirm(undefined)
        if (batch.date === dayAt(Date.now())) undo(batch.events)
        else toast({ text: 'It’s a new day. Check the runs and try again.', wrong: true })
      }}>Undo changes</Button>
    </>}>
      <p>This will undo {batch.events.length} {batch.events.length === 1 ? 'run' : 'runs'} of “<Words>{automation.name}</Words>”. The changes that triggered those runs will stay.</p>
    </Dialog>}
    {since && <UndoChanged isOpen returnTo={() => taking.length === 1 && taking[0] !== undefined ? toRun(taking[0]) : toSummary()} since={since.changed} shown={since.shown} ownerName={owner_name ?? 'You'} off={off}
      faceOf={(name) => [...crew, ...retired].find((one) => one.name === name)?.portrait ?? null}
      isGoing={sending.isSaving} onKeep={() => { sending.forget(); ask(undefined) }} onPutBack={(shown) => { undo(taking, shown) }} />}
  </>
}
