import { useState } from 'react'
import { priorityName } from '../../icons/marks.tsx'
import { crewOf, emptyDraft, toNewIssue, withTemplate } from '../new/draft.ts'
import { whoName } from '../issues/words.tsx'
import { dayAt, later } from '../../parts/days.ts'
import { ComeBack } from '../repeats/come-back.tsx'
import { useTemplates } from '../templates/live.tsx'
import { useClock, When } from '../../parts/ago.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { UndoChanged } from '../history/undo-changed.tsx'
import type { AutomationRun } from '../../wire/AutomationRun.ts'
import { Button } from '../../parts/button.tsx'
import { Switch } from '../../parts/tick.tsx'
import { TextLink } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Refused } from '../../parts/refused.tsx'
import { useAnswer, useBasics, useDrafts, useNotNow, useRows, useSend, useStore } from '../../store/hooks.tsx'
import type { Automation } from '../../wire/Automation.ts'
import type { Effect as Action } from '../../wire/Effect.ts'
import type { TeamView } from '../../wire/TeamView.ts'
import { useFields } from '../yours/live-fields.tsx'
import { isOwn, type OwnBy, type Known } from '../issues/view.ts'
import { useChoices } from '../issue/screen.tsx'
import { Problem } from '../panes/sending.tsx'
import { addressOf } from '../shell/screen.ts'
import { changedSince, useUndoing } from '../shell/undoing.tsx'
import { TeamStep } from '../team/step.tsx'
import { defaults, type Effect, type RuleDraft, type RuleView, type RuleWords } from './made-of.ts'
import { Rules, type RulesProps } from './rules.tsx'
import { sentence } from './words.ts'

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

function saved(team: TeamView, known: Known, id: number, draft: RuleDraft | RuleWords): Automation {
  return {
    ...(draft.options ?? defaults), next_at: null, team: team.prefix, id, name: draft.name, on: 'on' in draft ? draft.on : true,
    only_if: draft.only_if.map(({ by, is, any }) => {
      if (!isOwn(by)) return { by, is, any: [...any] }
      const own = Number(by.slice(4))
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
  const [editing, schedule] = useState<Automation | null>()
  const [editFirst, edit] = useState<RuleView>()
  const [selected, select] = useState<number>()
  const [returnFrom, remember] = useState<number>()
  const [draft, setDraft] = useState<RuleDraft>()
  const { answer: all, problem } = useAnswer({ automations: { team: team.prefix } }, { parts: ['teams', 'trash'] })
  const history = useAnswer({ window: { automation_runs: { team: team.prefix } } }, { parts: ['teams', 'trash'], anyIssue: true })
  const trial = useAnswer(draft?.then.length ? { window: { try_automation: saved(team, known, draft.id ?? 0, draft) } } : undefined, { parts: ['teams', 'fields'], anyIssue: true })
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
      any: any.map((v) => typeof v === 'boolean' ? String(v) : v).filter((v) => typeof v === 'string' || typeof v === 'number' || v === null),
    })),
    then: then.map((action) => actionOf(action, team)), times: runs.filter((run) => run.automation === id && !run.failed).length,
    switched_off: why && stopped_at !== null ? { at: stopped_at, why: { said: why } } : null,
  }))
  const rule = rules.find((one) => one.id === selected)
  if (all && selected !== undefined && !rule) select(undefined)
  const step = { team, tabs, page: 'automations', name: 'Automations', width: 860 }
  if (!all || loading) return <TeamStep {...step}>{problem ?? fieldProblem ? <Problem>{problem ?? fieldProblem}</Problem> : <p role="status">Loading automations…</p>}</TeamStep>
  const save = (from: Automation | null, to: Automation, before = from ? all[all.findIndex((one) => one.id === from.id) + 1]?.id ?? null : null) => {
    const { answer } = store.send({ owner: { save_automation: { from, to, before } } }, (result) => {
      if (result) undoing.changed(from ? 'Automation updated.' : 'Automation saved.', result.events, [])
    })
    undoing.sent(answer)
    return answer.then(({ id }) => id)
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
      <Runs key={rule.id} automation={from} words={sentence(rule, known)} recent={runs.filter((run) => run.automation === rule.id)}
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
  const clock = typeof editing?.when === 'object' && 'clock' in editing.when ? editing.when.clock : null
  const forms = templates.answer ?? []
  if (editing !== undefined) {
    const current = all.find((one) => one.id === editing?.id) ?? null
    const close = () => {
      filing.forget()
      skipping.forget()
      switching.forget()
      schedule(undefined)
    }
    const next = current?.next_at
    const scheduleOff = off ?? (editing && !current ? 'This automation is in Trash.' : undefined)
    const conflict = !!current && JSON.stringify(current.when) !== JSON.stringify(editing?.when)
    const form = forms.find((one) => one.id === clock?.template)
    const owner = upcoming.answer?.next_owner ?? (clock?.turns.length ? undefined : form?.shape.owner)
    const [, second, third] = upcoming.answer?.next ?? []
    return <TeamStep {...step}>
      {editing && !current && <p role="alert">This schedule is in Trash. Restore it to save your changes.</p>}
      <div className="automation-actions">
        <Button autoFocus look="text" onPress={close}>Back to automations</Button>
        <h2><Words>{current?.name ?? 'Schedule issue'}</Words></h2>
        {current && <Switch label={current.name} isSelected={current.on} off={off ?? (switching.isSaving ? 'Saving…' : undefined)}
          onChange={(on) => {
            switching.send({ owner: { save_automation: { from: current, to: { ...current, on }, before: all[all.indexOf(current) + 1]?.id ?? null } } },
              (result) => { if (result) undoing.changed('Automation updated.', result.events, []) })
          }}>{''}</Switch>}
      </div>
      {current && <div className="automation-summary automation-next">
        <div>{current.on && next != null ? <strong>Next issue <When at={next} form="line" /></strong> : <strong>Schedule off</strong>}
          <p>{current.on && second !== undefined && third !== undefined && <>Then <When at={second} form="plain" /> and <When at={third} form="plain" />. </>}
            {owner && <>Assigned to <Words>{whoName(owner)}</Words>. </>}{clock?.wait ? 'Waits for the last issue to close.' : 'Uses your Mac’s local time.'}</p>
        </div>
        {current.on && next != null && <Button off={off} isPending={skipping.isSaving} onPress={() => {
          skipping.send({ owner: { skip_automation: { rule: current.id, at: next } } })
        }}>Skip the next one</Button>}
        {form && clock && <Button off={off ?? (conflict ? 'Review the new schedule first.' : undefined)} isPending={filing.isSaving} onPress={() => {
          const { after } = withTemplate(emptyDraft('', { team: team.prefix, project: null }), form, known)
          const issue = toNewIssue(after, known.labels)
          if (owner) issue.owners = [owner]
          if (clock.due_after_days !== null) issue.due_on = later(today, { days: clock.due_after_days })
          filing.send({ owner: { file_issue: { issue, template: form.id, anyway: true } } }, (made) => {
            if (made) undoing.changed(`Filed ${made.id}.`, made.events, [made.id])
          })
        }}>File one now</Button>}
      </div>}
      <Refused what="Couldn’t check upcoming dates.">{upcoming.problem}</Refused>
      <Refused what="Couldn’t update the schedule.">{switching.refused ?? skipping.refused}</Refused>
      <Refused what="Couldn’t file the issue.">{filing.refused}</Refused>
      <ComeBack isOpen what={{ templates: forms }} crew={crewOf(known.crew, team.prefix)} today={today} off={scheduleOff}
        first={clock ? { template: clock.template, repeat: { every: clock.every, each: 1, at: clock.at },
          first_on: clock.first_on ?? today, due_after_days: clock.due_after_days, turns: clock.turns } : undefined}
        onClose={close}
        schedule={{ wait: clock?.wait ?? true, conflict, preview: (id) => {
          const chosen = forms.find((one) => one.id === id)
          if (!chosen) return null
          const { title, description, done_means, labels, kind, priority, project } = chosen.shape
          return <>
            <div className="automation-actions"><h3>What the new issue looks like</h3>
              <TextLink href={addressOf('/team/:team/settings/:page?', { team: team.prefix, page: 'templates' })}>Edit templates…</TextLink>
            </div>
            <div className="rules-box automation-template">
              <strong><Words>{title}</Words></strong>
              <p><Words>{description}</Words></p>
              <div className="automation-meta">
                {[kind, priority ? priorityName(priority) : null, known.projects.find((one) => one.id === project)?.name, ...labels].map((word, i) =>
                  word && <span key={i}><Words>{word}</Words></span>)}
              </div>
              {done_means.length > 0 && <><h4>Done means</h4><ul>{done_means.map((line, i) => <li key={i}><Words>{line}</Words></li>)}</ul></>}
            </div>
          </>
        } }}
        onSave={({ template, repeat: { every, at }, first_on, due_after_days, turns }, wait) => {
          const chosen = forms.find((one) => one.id === template)
          if (!chosen || !(every === 'day' || (typeof every === 'object' && ('week' in every || 'month_day' in every)))) return Promise.reject(new Error('Choose a template and schedule.'))
          return save(current, { ...defaults, id: current?.id ?? 0, team: team.prefix, name: chosen.name, next_at: current?.next_at ?? null,
            on: current?.on ?? true, only_if: [], then: [], when: { clock: { template: chosen.id, every, at, first_on, due_after_days, turns, wait } } })
        }} />
    </TeamStep>
  }
  const extra = <>
    {error}
    <Refused what="Couldn’t refresh custom fields.">{fieldProblem}</Refused>
    <Button off={off ?? templates.problem ?? (forms.length ? undefined : 'Add an issue template first.')} onPress={() => { edit(undefined); schedule(null) }}>Schedule issue…</Button>
  </>
  return <Rules {...{ team, tabs, known, rows, types, areas, off, rules, useDrafts }} write={store.write}
    live={{ runs, historyState, editFirst, returnFrom: editFirst ? undefined : returnFrom, endTrial: () => { setDraft(undefined) },
      onRuns: (id) => { edit(undefined); remember(id); select(id) }, extra, onSchedule: (id) => { edit(undefined); remember(id); schedule(all.find((one) => one.id === id)) },
      onSkip: (rule, at) => store.send({ owner: { skip_automation: { rule, at } } }).answer,
      trash: trash.answer?.items,
      restore: ({ kind, id }) => {
        const { answer } = store.send({ owner: { put_back: [{ kind, id }] } }, (back) => {
          if (back) undoing.changed('Restored from Trash.', back.events, [])
        })
        undoing.sent(answer)
        return answer
      },
      onTrash: (id) => {
        const { answer } = store.send({ owner: { trash: [{ kind: 'automation', id: String(id) }] } }, (events) => {
          undoing.changed('Moved the automation to Trash.', events ?? [], [])
        })
        undoing.sent(answer)
        return answer
      },
    }}
    onSave={(now) => save(now.from && saved(team, known, now.id ?? 0, now.from), saved(team, known, now.id ?? 0, now), now.before ?? undefined)}
    onTurn={change} onMove={(id, before) => change(id, undefined, before)} onTry={setDraft}
    tried={trial.problem ? { of: 0, changed: [], problem: trial.problem } :
      tried ? { of: tried.looked_at, unknown: tried.not_known, changed: tried.changed.map(([id, title]) => ({ id, title })) } : null} />
}


function Runs({ automation, words, recent, historyState, before, back, edit }: {
  automation: Automation
  words: string
  recent: AutomationRun[]
  historyState: string | undefined
  before: number | null
  back: () => void
  edit: () => void
}) {
  const off = useNotNow()
  const { crew, retired, owner_name } = useBasics()
  const undoing = useUndoing()
  const toggling = useSend(undoing.sent)
  const [limit, show] = useState(20)
  const [batch, confirm] = useState<number[]>()
  const [since, ask] = useState<ReturnType<typeof changedSince>>()
  const [taking, take] = useState<number[]>([])
  const sending = useSend((answer) => {
    undoing.sent(answer)
    answer.then(() => { ask(undefined) }, (why: unknown) => { ask(changedSince(why)) })
  })
  const undo = (events: number[], anyway: string | null = null) => {
    if (sending.send({ owner: { undo_automation: { rule: automation.id, events, anyway } } })) take(events)
  }
  const today = recent.filter((run) => run.today && run.can_undo).map((run) => run.event)
  const latest = recent.slice(0, limit)
  const count = recent.filter((run) => !run.failed).length
  return <>
    <div className="automation-actions">
      <Button look="text" autoFocus onPress={back}>Back to automations</Button>
      <h2><Words>{automation.name}</Words></h2>
      <Button off={off} onPress={edit}>Edit automation…</Button>
      <Switch label={automation.name} off={off ?? (toggling.isSaving ? 'Saving…' : undefined)}
        isSelected={automation.on} onChange={(on) => {
          toggling.send({ owner: { save_automation: { from: automation, to: { ...automation, on }, before } } }, (result) => {
            if (result) undoing.changed('Automation updated.', result.events, [])
          })
        }}>{''}</Switch>
    </div>
    <div className="automation-summary">
      <div><Words>{words}</Words>
        <p>{historyState ?? (count > 0 ? <>{count} {count === 1 ? 'run' : 'runs'} in 30 days · {recent.filter((run) => run.today && !run.failed).length} today</> : recent.length ? 'No successful runs in 30 days' : 'No runs in 30 days')}</p>
      </div>
      {!historyState && today.length > 0 && <Button off={off} isPending={sending.isSaving} onPress={() => { confirm(today) }}>Undo today’s changes…</Button>}
    </div>
    <Refused what="Couldn’t update the automation.">{toggling.refused}</Refused>
    {!since && <Refused what="Couldn’t undo the changes.">{sending.refused}</Refused>}
    {[true, false].map((day) => {
      const group = latest.filter((run) => run.today === day)
      return group.length > 0 && <section className="automation-history" key={String(day)}><h3>{day ? 'Today' : 'Earlier'}</h3>
        <div className="rules-box">
          {group.map((run) => <div className="automation-run" key={run.event}>
            <div>{run.issue && <TextLink href={addressOf('/issue/:issue', { issue: run.issue })}><Words>{run.issue}</Words></TextLink>} <strong><Words>{run.title ?? ''}</Words></strong>
              {run.changes.map((line, i) => <p key={i}><Words>{line}</Words></p>)}
            </div>
            <When at={run.at} form="line" />
            {run.undone ? 'Undone' : run.can_undo && <Button off={off} isPending={sending.isSaving} onPress={() => { undo([run.event]) }}>Undo</Button>}
          </div>)}
        </div>
      </section>
    })}
    {recent.length > limit && <Button onPress={() => { show(limit + 20) }}>Show more runs</Button>}
    {batch && <Dialog isOpen title="Undo today’s changes?" onClose={() => { confirm(undefined) }} actions={<>
      <Button onPress={() => { confirm(undefined) }}>Cancel</Button>
      <Button look="primary" off={off} onPress={() => { confirm(undefined); undo(batch) }}>Undo changes</Button>
    </>}>
      <p>This will undo {batch.length} {batch.length === 1 ? 'run' : 'runs'} of “<Words>{automation.name}</Words>”. Changes that started the automation will stay.</p>
    </Dialog>}
    {since && <UndoChanged isOpen since={since.changed} shown={since.shown} ownerName={owner_name ?? 'You'} off={off}
      faceOf={(name) => [...crew, ...retired].find((one) => one.name === name)?.portrait ?? null}
      isGoing={sending.isSaving} onKeep={() => { sending.forget(); ask(undefined) }} onPutBack={(shown) => { undo(taking, shown) }} />}
  </>
}
