import { useState } from 'react'
import { dayAt } from '../../parts/days.ts'
import { ComeBack } from '../repeats/come-back.tsx'
import { useTemplates } from '../templates/live.tsx'
import { useClock, When } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { Switch } from '../../parts/tick.tsx'
import { TextLink } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Refused } from '../../parts/refused.tsx'
import { useAnswer, useBasics, useDrafts, useNotNow, useSend, useStore } from '../../store/hooks.tsx'
import type { Automation } from '../../wire/Automation.ts'
import type { Effect as Action } from '../../wire/Effect.ts'
import type { TeamView } from '../../wire/TeamView.ts'
import { useChoices } from '../issue/screen.tsx'
import { Problem } from '../panes/sending.tsx'
import { addressOf } from '../shell/screen.ts'
import { useUndoing } from '../shell/undoing.tsx'
import { TeamStep } from '../team/step.tsx'
import { defaults, type Effect, type RuleDraft, type RuleView, type RuleWords } from './made-of.ts'
import { Rules, type RulesProps } from './rules.tsx'
import { sentence } from './words.ts'

function actionOf(action: Action, team: TeamView): Effect {
  if (action === 'trash') return { trash: true }
  if (!('set' in action)) return action
  const { field, to } = action.set
  if (field === 'status') return { leave_triage: { to: team.statuses.find((one) => one.id === to)?.name ?? 'Unavailable status' } }
  if (field === 'owners' || field === 'type' || field === 'project' || field === 'priority' || field === 'labels') return { set: { field, to } }
  return { field: action }
}

function saved(team: TeamView, id: number, draft: RuleDraft | RuleWords): Automation {
  return {
    ...(draft.options ?? defaults), next_at: null, team: team.prefix, id, name: draft.name, on: 'on' in draft ? draft.on : true,
    only_if: draft.only_if.map((test) => ({ ...test, any: [...test.any] })),
    then: draft.then.map((action) => {
      if ('field' in action) return action.field
      if ('trash' in action) return 'trash'
      if ('leave_triage' in action) return { set: { field: 'status', to: team.statuses.find((one) => one.name === action.leave_triage.to)?.id ?? null } }
      return action
    }),
  }
}

export function LiveAutomations({ team, tabs }: { team: TeamView; tabs: RulesProps['tabs'] }) {
  const store = useStore()
  const known = useBasics()
  const off = useNotNow()
  const undoing = useUndoing()
  const { send, refused, isSaving } = useSend(undoing.sent)
  const { types, areas } = useChoices({ team: team.prefix })
  const today = useClock(dayAt)
  const templates = useTemplates(team.prefix)
  const [editing, schedule] = useState<Automation | null>()
  const [editFirst, edit] = useState<RuleView>()
  const [selected, select] = useState<number>()
  const [draft, setDraft] = useState<RuleDraft>()
  const { answer: all, problem } = useAnswer({ automations: { team: team.prefix } }, { parts: ['teams', 'trash'] })
  const history = useAnswer({ window: { automation_runs: { team: team.prefix } } }, { parts: ['teams', 'trash'], anyIssue: true })
  const trial = useAnswer(draft?.then.length ? { window: { try_automation: saved(team, draft.id ?? 0, draft) } } : undefined, { parts: ['teams'], anyIssue: true })
  const runs = history.answer ?? []
  const rules: RuleView[] = (all ?? []).map(({ id, name, only_if, then, on, when, minute, hour, why, stopped_at, next_at }) => ({
    id, name, on, nextAt: next_at, options: { when, minute, hour, why, stopped_at },
    only_if: only_if.map((test) => ({ ...test, any: test.any.filter((v) => typeof v === 'string' || typeof v === 'number' || v === null) })),
    then: then.map((action) => actionOf(action, team)), times: runs.filter((run) => run.automation === id && !run.failed).length,
    switched_off: why && stopped_at !== null ? { at: stopped_at, why: { said: why } } : null,
  }))
  const rule = rules.find((one) => one.id === selected)
  const step = { team, tabs, page: 'automations', name: 'Automations', width: 860 }
  if (!all) return <TeamStep {...step}>{problem ? <Problem>{problem}</Problem> : <p role="status">Loading automations…</p>}</TeamStep>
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
  const error = <Refused what="Couldn’t update automations.">{refused ?? history.problem}</Refused>
  if (rule) {
    const recent = runs.filter((run) => run.automation === rule.id)
    const todaysRuns = recent.filter((run) => run.today && run.can_undo).map((run) => run.event)
    const undo = (events: number[]) => {
      send({ owner: { undo_automation: { rule: rule.id, events } } }, () => undefined)
    }
    const from = all.find((one) => one.id === rule.id)
    return <TeamStep {...step}>
      <Button look="text" onPress={() => { select(undefined) }}>Back to automations</Button>
      <div className="automation-actions"><h2><Words>{rule.name}</Words></h2>
        <Button off={off} onPress={() => {
          if (from && typeof from.when === 'object' && 'clock' in from.when) schedule(from)
          else edit(rule)
          select(undefined)
        }}>Edit automation…</Button>
        {from && <Switch label={rule.name} off={off} isSelected={rule.on} onChange={(on) => {
          const before = all[all.indexOf(from) + 1]?.id ?? null
          send({ owner: { save_automation: { from, to: { ...from, on }, before } } }, (result) => {
            if (result) undoing.changed('Automation updated.', result.events, [])
          })
        }}>{''}</Switch>}
        {todaysRuns.length > 0 && <Button off={off} isPending={isSaving} onPress={() => { undo(todaysRuns) }}>Undo today’s changes</Button>}
      </div>
      <p><Words>{sentence(rule, known)}</Words></p>{error}
      {[true, false].map((day) => {
        const group = recent.filter((run) => run.today === day)
        return group.length > 0 && <section key={String(day)}><h3>{day ? 'Today' : 'Earlier'}</h3>
          {group.map((run) => <div className="automation-run" key={run.event}>
            <div>{run.issue && <TextLink href={addressOf('/issue/:issue', { issue: run.issue })}><Words>{run.issue}</Words></TextLink>} <Words>{run.title ?? ''}</Words>
              <p><Words>{run.failed ? 'Couldn’t run. Check the automation settings.' : run.changes.join(' · ')}</Words></p>
            </div>
            <When at={run.at} form="line" />
            {run.undone ? 'Undone' : run.can_undo && <Button off={off} isPending={isSaving} onPress={() => { undo([run.event]) }}>Undo</Button>}
          </div>)}
        </section>
      })}
    </TeamStep>
  }
  const tried = trial.answer
  const clock = typeof editing?.when === 'object' && 'clock' in editing.when ? editing.when.clock : null
  const forms = templates.answer ?? []
  const extra = <>
    {error}
    <Button off={off ?? templates.problem ?? (forms.length ? undefined : 'Add an issue template first.')} onPress={() => { schedule(null) }}>Schedule issue…</Button>
    {editing !== undefined && <ComeBack isOpen what={{ templates: forms }} crew={known.crew} today={today} off={off}
      first={clock ? { template: clock.template, repeat: { every: clock.every, each: 1, at: clock.at }, first_on: today, due_after_days: null, turns: [] } : undefined}
      onClose={() => { schedule(undefined) }}
      onSave={({ template, repeat: { every, at } }) => {
        const form = forms.find((one) => one.id === template)
        if (!form || !(every === 'day' || (typeof every === 'object' && ('week' in every || 'month_day' in every)))) return Promise.reject(new Error('Choose a template and schedule.'))
        return save(editing, { ...defaults, id: editing?.id ?? 0, team: team.prefix, name: form.name, next_at: editing?.next_at ?? null,
          on: true, only_if: [], then: [], when: { clock: { template: form.id, every, at } } })
      }} />}
  </>
  return <Rules {...{ team, tabs, known, types, areas, off, rules, useDrafts }} write={store.write}
    live={{ runs, editFirst, onRuns: (id) => { edit(undefined); select(id) }, extra, onSchedule: (id) => { schedule(all.find((one) => one.id === id)) },
      onSkip: (rule, at) => { send({ owner: { skip_automation: { rule, at } } }, () => undefined) }, onTrash: (id) => {
      send({ owner: { trash: [{ kind: 'automation', id: String(id) }] } }, (events) => {
        undoing.changed('Moved the automation to Trash.', events ?? [], [])
      })
    } }}
    onSave={(now) => save(now.from && saved(team, now.id ?? 0, now.from), saved(team, now.id ?? 0, now), now.before ?? undefined)}
    onTurn={change} onMove={(id, before) => change(id, undefined, before)} onTry={setDraft}
    tried={tried ? { of: tried.looked_at, unknown: tried.not_known, changed: tried.changed.map(([id, title]) => ({ id, title })) } :
      trial.problem ? { of: 0, changed: [], problem: trial.problem } : null} />
}
