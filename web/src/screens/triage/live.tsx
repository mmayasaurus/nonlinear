import { useEffect, useRef, useState } from 'react'
import { useClock } from '../../parts/ago.tsx'
import { dayAt } from '../../parts/days.ts'
import { useAllDrafts, useAnswer, useBasics, useDrafts, useNotNow, usePref, useStore } from '../../store/hooks.tsx'
import type { TeamView } from '../../wire/TeamView.ts'
import type { TriageAnswer } from '../../wire/TriageAnswer.ts'
import type { Answered } from '../../store/store.ts'
import type { InSettings } from '../../wire/InSettings.ts'
import type { TriageRule } from '../../wire/TriageRule.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { useSnoozed } from '../yours/live-snooze.ts'
import { askAgain } from '../crew/live-asks.ts'
import { Screen } from '../panes/panes.tsx'
import { Problem } from '../panes/sending.tsx'
import { Section } from '../settings/section.tsx'
import { Shown } from './shown.tsx'
import { useChoices, useFound } from '../issue/screen.tsx'
import { crewOf } from '../new/draft.ts'
import { useKept, useScreenKeys, useTeamShown } from '../shell/around.ts'
import { useNotedEdit, useSaidEdit } from '../shell/noted.ts'
import { teamSettingsHref } from '../settings/table.ts'
import { addressOf } from '../shell/screen.ts'
import { useUndoing } from '../shell/undoing.tsx'
import { RequiredFields, TriageLine } from '../team/planning.tsx'
import type { TeamTriage } from '../planning/made-of.ts'
import type { InTriage, SentAnswer, Suggestion } from './made-of.ts'
import { Triage } from './triage.tsx'

function useTriage() {
  return useAnswer({ triage: { team: null } }, { anyIssue: true, parts: ['teams', 'crew', 'labels', 'projects'] })
}

// Only a deadline crossing changes the clock snapshot, even with many issues.
function useLastEnded(times: (number | null | undefined)[]) {
  return useClock((now) => times.reduce<number>((last, time) =>
    time != null && time <= now && time > last ? time : last, 0))
}

export function useTriageCount() {
  const snoozed = useSnoozed()
  const ended = useLastEnded(Array.from(snoozed.values(), ({ until }) => until))
  const today = useClock(dayAt)
  const store = useStore()
  const last = useRef({ today, ended })
  useEffect(() => {
    if (last.current.today !== today || ended > last.current.ended) askAgain(store, { window: 'numbers' })
    last.current = { today, ended }
  }, [store, today, ended])
  return useAnswer({ window: 'numbers' }, { anyIssue: true, parts: ['inbox', 'teams', 'trash'] }).answer?.triage
}

function useSaveRule() {
  const store = useStore()
  const undoing = useUndoing()
  return (team: string, from: TriageRule, to: TriageRule) => {
    const { answer } = store.send({ owner: { triage_rule: { team, from, to } } }, (events) => {
      if (events) undoing.noted(events, [], 'Triage settings changed.')
    })
    undoing.sent(answer)
    return answer
  }
}

export function LiveTriage() {
  const teamShown = useTeamShown()
  const store = useStore()
  const known = useBasics()
  const saveRule = useSaveRule()
  const [asked, setAsked] = usePref<number[]>('triage.asked', [])
  const off = useNotNow()
  const undoing = useUndoing()
  const today = useClock(dayAt)
  const [open, onOpen] = useKept<string | null>('open', null)
  const onEdit = useSaidEdit()
  const [sent, setSent] = useState<Record<string, SentAnswer>>({})
  const { answer, problem, at } = useTriage()
  const ended = useLastEnded(answer?.waiting.map(({ away }) => away?.until_ms) ?? [])
  // An unrelated refresh can arrive before the verdict, even for a snoozed issue.
  const remaining = Object.entries(sent).filter(([id, one]) => one.refused
    ? answer?.waiting.some((row) => row.issue.id === id)
    : one.savedAt === undefined || at === undefined || at < one.savedAt)
  if (remaining.length !== Object.keys(sent).length) setSent(Object.fromEntries(remaining))
  if (!answer) return <Screen title="Triage">{problem ? <Problem>{problem}</Problem> : <p role="status">Loading Triage…</p>}</Screen>
  const waiting = answer.waiting.map(({ issue, found_at, away, sorter }) => ({
    ...issue, sorter, labels: store.row(issue.id)?.labels ?? [], found_at, suggestions: [],
    away: (away?.until && away.until <= today) || (away?.until_ms !== undefined && away.until_ms <= ended) ? null : away,
  }))
  const teams = known.teams.flatMap((team) => {
    const rule = answer.rules[team.prefix]
    const on = team.statuses.some((status) => status.kind === 'triage' && !status.hidden)
    if (!rule || (!on && !waiting.some((item) => item.team === team.prefix))) return []
    return [{
      team, settings: { on, agents_wait: rule.agents_wait, needs: rule.needs, sorted_by: known.crew.find((one) => one.id === rule.sorted_by)?.name ?? null },
      isAsking: on && !rule.agents_wait && !asked.includes(team.id), types: [],
      rulesHref: addressOf('/team/:team/settings/:page?', { team: team.prefix, page: 'automations' }),
    }]
  })
  const onSent = (id: string, value: SentAnswer | null) => {
    setSent((was) => {
      if (value) return { ...was, [id]: value }
      return Object.fromEntries(Object.entries(was).filter(([key]) => key !== id))
    })
  }
  const judge = (ids: readonly string[], verdict: TriageAnswer) => {
    for (const id of ids) onSent(id, { answer: verdict })
    const decided = (events: number[] | undefined) => {
      const savedAt = events?.length ? Math.max(...events) : undefined
      for (const id of ids) onSent(id, savedAt === undefined ? null : { answer: verdict, savedAt })
      if (events?.length) undoing.changed('Triage updated.', events, [...ids])
    }
    const { answer } = store.send({ judge: { ids: [...ids], verdict } }, decided)
    undoing.sent(answer)
    return answer.catch((why: unknown) => {
      for (const id of ids) onSent(id, { answer: verdict, refused: why instanceof Error ? why.message : String(why) })
      throw why
    })
  }
  return <Triage {...{ teams, waiting, sent, onSent, known, today, open, onOpen, useDrafts, useAllDrafts, off, onEdit }}
    useKeys={useScreenKeys} row={(id) => store.row(id)} hrefOf={(issue) => addressOf('/issue/:issue', { issue })} write={store.write}
    settingsHref={teamShown && teamSettingsHref(teamShown, 'planning', { setting: 'team-triage' })}
    show={LiveShown}
    onWait={(prefix, waits) => {
      const rule = answer.rules[prefix]
      const team = known.teams.find((one) => one.prefix === prefix)
      if (!rule || !team) return Promise.reject(new Error('Choose a team in Triage.'))
      return saveRule(prefix, rule, { ...rule, agents_wait: waits }).then(() => { setAsked([...asked, team.id]) })
    }}
    onRelate={(from, to) => {
      const { answer } = store.send({ relate: { from, to, kind: 'related' } }, (events) => {
        if (events) undoing.changed('Issues linked.', events, [from, to])
      })
      undoing.sent(answer)
      return answer
    }}
    onJudge={judge} onPutAway={(id, until, from) => judge([id], { put_away: { ...until, from } })}
    onAskBack={(id, question, from) => judge([id], { ask_back: { question, from } })} />
}

// Only the open issue needs a comparison. Its search goes away with it.
function LiveShown(props: React.ComponentProps<typeof Shown>) {
  const { issue, team, known } = props
  const { types } = useChoices({ team: team.prefix })
  const [typed, onSearch] = useState('')
  const { answer: alike } = useAnswer({ window: { alike: { team: team.prefix, title: issue.title, parent: issue.id } } }, { anyIssue: true, parts: ['teams', 'labels', 'crew', 'projects'] })
  const found = useFound(typed, alike ?? null)
  const [left, setLeft] = usePref<string[]>(`triage.left.${issue.id}`, [])
  const crew = crewOf(known.crew, team.prefix)
  const suggestions = counted(issue, alike ?? [], crew).filter(({ id }) => !left.includes(id))
  return <Shown {...props} types={types} known={{ ...known, crew }} issue={{ ...issue, suggestions }}
    row={(id) => props.row(id) ?? alike?.find((one) => one.id === id)}
    found={found} onSearch={onSearch}
    onSettle={({ id, suggestion, from, take, changed }) => {
      const one = suggestions.find((item) => item.id === suggestion)
      if (!one) return Promise.reject(new Error('Review the current suggestions and try again.'))
      if (!take) {
        setLeft([...left, suggestion])
        return Promise.resolve()
      }
      const { field } = one
      const value = changed ?? one.to
      const to = field === 'labels' || field === 'owners' ? { add: [value], remove: [] } : value
      return props.onEdit([{ what: { issue: id }, changes: [{ field, from, to }] }]).then(() => {
        if (changed !== undefined) setLeft([...left, suggestion])
      })
    }} />
}

function counted(issue: InTriage, alike: readonly IssueRow[], crew: readonly { name: string; id: number }[]): Suggestion[] {
  const similar = alike.filter((row) => !row.outside && row.status_kind !== 'canceled' && row.status_kind !== 'duplicate').slice(0, 5)
  if (similar.length < 5) return []
  const ids = similar.map(({ id }) => id)
  const suggestions: Suggestion[] = []
  for (const field of ['labels', 'priority', 'project', 'owners'] as const) {
    const counts = new Map<string | number, number>()
    for (const row of similar) {
      const value = row[field]
      for (const one of Array.isArray(value) ? value : [value]) {
        if (one) counts.set(one, (counts.get(one) ?? 0) + 1)
      }
    }
    for (const [to, have] of counts) {
      const now = issue[field]
      if (have < 3 || (typeof now === 'object' && now !== null ? now.some((one) => one === to) : now === to)) continue
      const key = field === 'owners' && to !== 'owner' ? crew.find(({ name }) => name === to)?.id : to
      if (key === undefined) continue
      suggestions.push({ id: `${field}-${String(key)}`, field, to, by: null, why: { similar: { have, of: similar.length, ids } } })
    }
  }
  return suggestions
}

export function TriageSettings({ team, counts }: { team: TeamView; counts: Answered<InSettings> }) {
  const { crew: all, retired } = useBasics()
  const crew = crewOf(all, team.prefix)
  const saveRule = useSaveRule()
  // The reviewers and the required fields are parts of one rule. A choice here goes on from the
  // one before it, also while that is still on its way.
  const last = useRef<TriageRule>(undefined)
  const edit = useNotedEdit()
  const off = useNotNow()
  const rule = counts.answer?.triage
  const statuses = team.statuses.filter((one) => one.kind === 'triage')
  const status = statuses.find((one) => !one.hidden) ?? statuses[0]
  if (!status) return null
  if (!rule) {
    return <Section name="Triage" bare>
      {counts.problem ? <Problem>{counts.problem}</Problem> : <p role="status" aria-busy="true">Loading Triage…</p>}
    </Section>
  }
  const numbers = [...(rule.sorted_by === null ? [] : [rule.sorted_by]), ...(rule.also ?? [])]
  const sorting = numbers.map((id) => ({ id, name: [...all, ...retired].find((one) => one.id === id)?.name ?? `Retired agent ${String(id)}` }))
  const unavailable = sorting.filter(({ id }) => !crew.some((one) => one.id === id)).map(({ name }) => name)
  const value: TeamTriage = { on: !status.hidden, agents_wait: rule.agents_wait, sorters: sorting.map(({ name }) => name) }
  const save = (change: (from: TriageRule) => TriageRule) => {
    const from = last.current ?? rule
    const to = change(from)
    last.current = to
    const answer = saveRule(team.prefix, from, to)
    const isOver = () => { if (last.current === to) last.current = undefined }
    answer.then(isOver, isOver)
    return answer
  }
  const asRule = (choice: TeamTriage, { needs }: TriageRule): TriageRule => {
    const [first, ...also] = choice.sorters.flatMap((name) => [...sorting, ...crew].find((one) => one.name === name)?.id ?? [])
    return { needs, agents_wait: choice.agents_wait, sorted_by: first ?? null, ...(also.length > 0 && { also }) }
  }
  return <TriageLine {...{ value, crew, off, unavailable }} onChange={(to, from) => {
    if (to.on !== from.on) {
      const changed = to.on ? [status] : statuses.filter((one) => !one.hidden)
      return edit(changed.map(({ id }) => ({ what: { status: id }, changes: [{ field: 'hidden', from: !from.on, to: !to.on }] })))
    }
    return save((before) => asRule(to, before))
  }}>
    <RequiredFields value={rule} off={off} onChange={({ needs }) => save((before) => ({ ...before, needs }))} />
  </TriageLine>
}
