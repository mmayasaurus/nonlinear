import { useEffect, useRef, useState } from 'react'
import { dayInWords, useClock } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { dayAt, later } from '../../parts/days.ts'
import { Dialog } from '../../parts/dialog.tsx'
import { Empty } from '../../parts/empty.tsx'
import { IssuesBehind, type Behind } from '../usage/behind.tsx'
import { useAnswer, useNotNow, useRows, useSend, useStore } from '../../store/hooks.tsx'
import type { Cycle } from '../../wire/Cycle.ts'
import type { CycleProgress } from '../../wire/CycleProgress.ts'
import type { TeamView } from '../../wire/TeamView.ts'
import { toCycle } from '../issues/edits.ts'
import { PickIssue } from '../map/tie-menus.tsx'
import { useNewIssues } from '../new/live.tsx'
import { Place } from '../issues/screen.tsx'
import { Screen } from '../panes/panes.tsx'
import { Problem } from '../panes/sending.tsx'
import type { Flow } from '../planning/made-of.ts'
import type { OnShow, OnShowIssues } from '../planning/pieces.tsx'
import { useSaidEdit } from '../shell/noted.ts'
import { useChoice, useGo } from '../shell/router.tsx'
import { addressOf, type ScreenProps } from '../shell/screen.ts'
import { useUndoing } from '../shell/undoing.tsx'
import { CycleNow } from './cycle.tsx'
import { range } from '../planning/words.ts'
import { CycleDateButtons, CycleNext, type CycleDays } from './next.tsx'
import { CycleOver } from './over.tsx'

const show = (cycle: Cycle) => ({ ...cycle, name: null, note: '' })
const sum = (issues: number) => ({ issues, points: 0, without: issues })
function flow(cycle: Cycle): Flow {
  return { points: cycle.days.map(({ day, all, begun, done }) => ({ day, all: sum(all), begun: sum(begun), done: sum(done) })), begun_known_from: cycle.starts_on, emptied: 0 }
}
const issueHref = (issue: string) => addressOf('/issue/:issue', { issue })

export function Cycles({ team }: ScreenProps) {
  if (!team) return null
  return team.cycles ? <Calendar key={team.prefix} team={team} /> : <Screen title="Cycles">
    <Button href={addressOf('/team/:team/settings/:page?', { team: team.prefix })}>Open team settings</Button>
  </Screen>
}

function Calendar({ team }: { team: TeamView }) {
  const prefix = team.prefix
  const { answer, problem } = useAnswer({ cycles: { team: prefix } }, { anyIssue: true, parts: ['teams', 'trash'] })
  const rows = useRows({ team: prefix })
  const all = answer ?? []
  const current = all.find((one) => one.state === 'running')
  const upcoming = all.find((one) => one.state === 'next')
  const past = all.filter((one) => one.state === 'over').reverse()
  const path = addressOf('/team/:team/cycles', { team: prefix })
  const cycleHref = (id: number) => `${path}?cycle=${String(id)}`
  const [choice] = useChoice('cycle', String(current?.id ?? upcoming?.id), all.map(({ id }) => String(id)))
  const cycle = all.find((one) => String(one.id) === choice)
  const go = useGo()
  const off = useNotNow()
  const today = useClock(dayAt)
  const store = useStore()
  const day = useRef(today)
  useEffect(() => {
    if (day.current === today) return
    day.current = today
    void store.askAgain({ cycles: { team: prefix } }).catch(() => { /* The watch shows the error. */ })
  }, [store, prefix, today])
  const undoing = useUndoing()
  const edit = useSaidEdit()
  const filing = useNewIssues()
  const chooseButton = useRef<HTMLButtonElement>(null)
  const [choosing, choose] = useState(false)
  const [picked, pick] = useState<Behind | null>(null)
  const [dates, setDates] = useState<{ from: CycleDays; to: CycleDays; id: number }>()
  const { send, refused, forget, isSaving: saving } = useSend(undoing.sent)
  if (!cycle) return <Screen title="Cycles">{problem ? <Problem>{problem}</Problem> : <p role="status">Loading cycles…</p>}</Screen>
  const running = current ? show(current) : null
  const next = upcoming ? show(upcoming) : null
  const after = all.find((one) => one.number === cycle.number + 1)
  const recent = past.filter((one) => one.days.at(-1)?.all).slice(0, 3).map((one) => one.done.length)
  const usual = recent.length === 3 ? [Math.min(...recent), Math.max(...recent)] as const : null
  const onShowIssues: OnShowIssues = (ids, heading) => { pick({ issues: ids, title: heading, isOpen: true }) }
  const onShow: OnShow = (scope, which, day) => {
    if (!('cycle' in scope)) return
    const one = all.find(({ id }) => scope.cycle === id)
    if (!one) return
    const heading = `Cycle ${String(one.number)}`
    if (one.state === 'next') {
      onShowIssues([...one.left, ...one.done], heading)
      return
    }
    const onDay = new Map<string, CycleProgress>()
    for (const point of one.days) {
      if (day && point.day > day) break
      for (const [id, progress] of point.changes) {
        if (progress === null) onDay.delete(id)
        else onDay.set(id, progress)
      }
    }
    const ids = Array.from(onDay).filter(([, status]) =>
      which === 'all' || which === status || (which === 'open' && status !== 'done')).map(([id]) => id)
    onShowIssues(ids, day ? `${heading} · ${dayInWords(day, today, 'plain')}` : heading)
  }
  const common = {
    nowHref: path, nextHref: upcoming ? cycleHref(upcoming.id) : undefined,
    finishedHref: past[0] ? cycleHref(past[0].id) : undefined, today, onShow, onShowIssues, off,
  }
  const title = `Cycle ${String(cycle.number)}`
  const newIssue = () => {
    filing.begin('', { team: prefix, cycle: cycle.id, project: null, priority: 0, parent: null })
    go.to('/new')
  }
  const movedOn = new Map<string, number>()
  for (const previous of past) {
    if (previous.number >= cycle.number) continue
    for (const id of previous.moved) movedOn.set(id, (movedOn.get(id) ?? 0) + 1)
  }
  const ids = new Set([...cycle.left, ...cycle.done, ...cycle.canceled])
  const waiting = rows.filter((row) => row.cycle === cycle.id && cycle.left.includes(row.id)
    && ['todo', 'progress', 'review', 'needs_check'].includes(row.status_kind))
  const confirmDates = () => {
    if (!dates || saving) return
    const { id, from, to } = dates
    send({ owner: { cycle_dates: { cycle: id, from: [from.starts_on, from.ends_on], ...to } } }, (events) => {
      if (events && !early) undoing.changed('Cycle dates changed.', events, [])
      setDates(undefined)
      go.to(path)
    })
  }
  const early = dates?.to.starts_on === today
  const newEnd = dates && later(dates.to.starts_on, { days: -1 })
  const newStart = dates && later(dates.to.ends_on, { days: 1 })
  const overlaps = after && newStart && newStart > after.ends_on
  return <>
    {problem && <Problem>{problem}</Problem>}
    <Place key={cycle.id} team={team} place={`cycle-${String(cycle.id)}`} label={title} kept="Kept for this cycle" include={ids} renderIssues={(issues) => {
      if (cycle.state === 'running') return <CycleNow {...common} cycle={show(cycle)} issues={{ ...issues, movedOn, onNew: newIssue }} flow={flow(cycle)}
        came={{ ...cycle, in_the_break: [] }} usual={usual} carry={team.cycles?.carry}
        next={next && { cycle: next, planned: next.left.length + next.done.length }}
        chooseButton={chooseButton} onChoose={() => { choose(true) }} />
      if (cycle.state === 'next') return <CycleNext {...common} cycle={show(cycle)} issues={{
        ...issues, movedOn, onNew: newIssue, empty: <Empty title="No issues planned yet" icon="cycle"
          actions={<Button look="primary" icon="plus" off={off} onPress={newIssue}>New issue</Button>}>
          Choose this cycle on an issue to add it here.
        </Empty>,
      }} usual={usual} carry={team.cycles?.carry}
        running={running && { cycle: running, open: running.left.length }}
        onDays={(to, from) => { forget(); setDates({ id: cycle.id, from, to }); return Promise.resolve() }}
        onBegin={() => { forget(); setDates({ id: cycle.id, from: cycle, to: { starts_on: today, ends_on: cycle.ends_on } }) }} />
      return <CycleOver {...common} cycle={show(cycle)} running={running} next={next} flow={flow(cycle)}
        issues={{ ...issues, movedOn, onNew: undefined, empty: <Empty icon="cycle" title="No issues left in this cycle" /> }}
        past={past.map((one) => ({ cycle: show(one), all: one.days.at(-1)?.all ?? 0, done: one.done.length }))}
        cycleHref={cycleHref} issueHref={issueHref} canceled={cycle.canceled}
        reopened={rows.flatMap((row) => cycle.done.includes(row.id) && row.finished_at === null ? [{ issue: row.id, on: dayAt(row.status_since) }] : [])}
        moved={{ to: show(after ?? cycle), issues: cycle.moved, rows: rows.filter((row) => row.cycle === after?.id && cycle.moved.includes(row.id)) }}
        onTakeOut={(id) => edit([{ what: { issue: id }, changes: [{ field: 'cycle', from: after?.id ?? null, to: null }] }])}
        decide={current && waiting.length > 0 && <Button off={off} onPress={() => {
          void edit(toCycle(waiting, current.id)).catch(() => { /* NotSaved */ })
        }}>Move open issues to cycle {current.number}</Button>} />
    }} />
    {choosing && <PickIssue title={`Add an issue to cycle ${String(cycle.number)}`} all={rows} off={off}
      anchor={chooseButton} returnTo={() => chooseButton.current} onClose={() => { choose(false) }}
      refused={(id) => rows.find((row) => row.id === id)?.cycle ? 'Already in a cycle. Move it from the issue.' : undefined}
      onPick={(id) => {
        choose(false)
        void edit([{ what: { issue: id }, changes: [{ field: 'cycle', from: null, to: cycle.id }] }]).catch(() => { /* NotSaved */ })
      }} />}
    <IssuesBehind behind={picked} issueHref={issueHref} onClose={() => { pick(null) }} />
    {dates && <Dialog isOpen title={early ? `Start cycle ${String(cycle.number)} now?` : `Change dates for cycle ${String(cycle.number)}?`} onClose={() => { if (!saving) setDates(undefined) }}
      sub={`Currently ${range(dates.from.starts_on, dates.from.ends_on, today)}`}
      actions={<><Button onPress={() => { setDates(undefined) }} isDisabled={saving}>Cancel</Button>
        <Button look="primary" off={off} isPending={saving} isDisabled={!!overlaps || (dates.to.starts_on === dates.from.starts_on && dates.to.ends_on === dates.from.ends_on)} onPress={confirmDates}>{early ? 'Start now' : 'Change dates'}</Button></>}>
      {!early && <CycleDateButtons value={dates.to} today={today} off={off}
        least={running ? later(running.ends_on, { days: 1 }) : dates.from.starts_on}
        onPick={(to) => { forget(); setDates({ ...dates, to }) }} />}
      {early && running && <p>This ends the current cycle. {team.cycles?.carry ? 'Unfinished issues will move to this cycle.' : 'Unfinished issues will stay in the previous cycle.'}</p>}
      <h3 className="cycle-says">What changes</h3>
      <ul className="cycle-preview">
        {running && newEnd && <li>Cycle {running.number}<span>{range(running.starts_on, newEnd, today)}</span></li>}
        <li aria-current="true">Cycle {cycle.number}<span>{range(dates.to.starts_on, dates.to.ends_on, today)}</span></li>
        {after && newStart && !overlaps && <li>Cycle {after.number}<span>{range(newStart, after.ends_on, today)}</span></li>}
      </ul>
      {overlaps && <Problem>{`Choose an earlier end date so cycle ${String(after.number)} has at least one day.`}</Problem>}
      {!overlaps && after && dates.from.ends_on !== dates.to.ends_on && <p>Cycle {after.number} will start the next day and keep its end date.</p>}
      {refused && <Problem>{refused}</Problem>}
    </Dialog>}
  </>
}
