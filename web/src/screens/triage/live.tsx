import { useState } from 'react'
import { useClock } from '../../parts/ago.tsx'
import { dayAt } from '../../parts/days.ts'
import { useAllDrafts, useAnswer, useBasics, useDrafts, useNotNow, useRows, useStore } from '../../store/hooks.tsx'
import type { TeamView } from '../../wire/TeamView.ts'
import type { TriageAnswer } from '../../wire/TriageAnswer.ts'
import { useFound } from '../issue/screen.tsx'
import { crewOf } from '../new/draft.ts'
import { useKept, useScreenKeys } from '../shell/around.ts'
import { useNotedEdit, useSaidEdit } from '../shell/noted.ts'
import { addressOf } from '../shell/screen.ts'
import { useUndoing } from '../shell/undoing.tsx'
import { TriageLine } from '../team/planning.tsx'
import type { SentAnswer } from './made-of.ts'
import { Triage } from './triage.tsx'

function useTriage() {
  return useAnswer({ triage: { team: null } }, { anyIssue: true, parts: ['teams', 'crew', 'labels', 'projects'] })
}

export function useTriageCount() {
  const today = useClock(dayAt)
  return useTriage().answer?.waiting.filter(({ away }) => !away || (away.until && away.until <= today)).length
}

export function LiveTriage() {
  const store = useStore()
  const known = useBasics()
  const rows = useRows()
  const off = useNotNow()
  const undoing = useUndoing()
  const today = useClock(dayAt)
  const [open, onOpen] = useKept<string | null>('open', null)
  const [typed, onSearch] = useState('')
  const found = useFound(typed)
  const onEdit = useSaidEdit()
  const [sent, setSent] = useState<Record<string, SentAnswer>>({})
  const { answer, problem, at } = useTriage()
  const [last, setLast] = useState(at)
  if (at !== last && answer) {
    setLast(at)
    setSent(Object.fromEntries(Object.entries(sent).filter(([id, sent]) => {
      const now = answer.waiting.find((row) => row.issue.id === id)
      return now && (sent.refused || !now.away)
    })))
  }
  if (!answer) return <p role="status">{problem ?? 'Loading Triage…'}</p>
  const waiting = answer.waiting.map(({ issue, found_at, away }) => ({
    ...issue, labels: store.row(issue.id)?.labels ?? [], found_at, suggestions: [],
    away: away?.until && away.until <= today ? null : away,
  }))
  const teams = known.teams.flatMap((team) => {
    const rule = answer.rules[team.prefix]
    const on = team.statuses.some((status) => status.kind === 'triage' && !status.hidden)
    if (!rule || (!on && !waiting.some((item) => item.team === team.prefix))) return []
    return [{
      team, settings: { on, agents_wait: rule.agents_wait, needs: [], sorted_by: known.crew.find((one) => one.id === rule.sorted_by)?.name ?? null },
      isAsking: false, types: [...new Set(rows.flatMap((row) => row.team === team.prefix && row.type ? [row.type] : []))],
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
    const { answer } = store.send({ judge: { ids: [...ids], verdict } }, (events) => {
      if (events) undoing.changed('Triage updated.', events, [...ids])
    })
    undoing.sent(answer)
    return answer.catch((why: unknown) => {
      for (const id of ids) onSent(id, { answer: verdict, refused: why instanceof Error ? why.message : String(why) })
      throw why
    })
  }
  return <Triage {...{ teams, waiting, sent, onSent, known, today, open, onOpen, useDrafts, useAllDrafts, found, onSearch, off, onEdit }}
    useKeys={useScreenKeys} row={(id) => store.row(id)} hrefOf={(issue) => addressOf('/issue/:issue', { issue })} write={store.write}
    onJudge={judge} onPutAway={(id, until, from) => judge([id], { put_away: { until, from } })}
    onAskBack={(id, question, from) => judge([id], { ask_back: { question, from } })} />
}

export function TriageSettings({ team }: { team: TeamView }) {
  const crew = crewOf(useBasics().crew, team.prefix)
  const store = useStore()
  const undoing = useUndoing()
  const edit = useNotedEdit()
  const off = useNotNow()
  const { answer, problem } = useTriage()
  const rule = answer?.rules[team.prefix]
  const statuses = team.statuses.filter((one) => one.kind === 'triage')
  const status = statuses.find((one) => !one.hidden) ?? statuses[0]
  if (!rule || !status) return problem ?? null
  const value = { on: !status.hidden, agents_wait: rule.agents_wait, sorted_by: crew.find((one) => one.id === rule.sorted_by)?.name ?? null }
  return <TriageLine {...{ value, crew, off }} onChange={(to, from) => {
    if (to.on !== from.on) {
      const changed = to.on ? [status] : statuses.filter((one) => !one.hidden)
      return edit(changed.map(({ id }) => ({ what: { status: id }, changes: [{ field: 'hidden', from: !from.on, to: !to.on }] })))
    }
    const next = { agents_wait: to.agents_wait, sorted_by: crew.find((one) => one.name === to.sorted_by)?.id ?? null }
    const { answer } = store.send({ owner: { triage_rule: { team: team.prefix, from: rule, to: next } } }, (events) => {
      if (events) undoing.noted(events, [], 'Triage settings changed.')
    })
    undoing.sent(answer)
    return answer
  }} />
}
