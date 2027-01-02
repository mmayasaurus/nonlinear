import { useEffect, useMemo, useRef, useState } from 'react'
import { dayInWords, useClock } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { dayAt, daysTo, later } from '../../parts/days.ts'
import { Dialog } from '../../parts/dialog.tsx'
import { Empty } from '../../parts/empty.tsx'
import { activeScreen } from '../../parts/panes/active.ts'
import type { PickerChoice } from '../../parts/picker.tsx'
import { IssuesBehind, type Behind } from '../usage/behind.tsx'
import { useAnswer, useNotNow, useRows, useSend, useStore } from '../../store/hooks.tsx'
import type { Cycle } from '../../wire/Cycle.ts'
import type { CycleProgress } from '../../wire/CycleProgress.ts'
import type { TeamView } from '../../wire/TeamView.ts'
import { cycleChoices } from '../issues/choices.tsx'
import { toCycle } from '../issues/edits.ts'
import { PickIssue } from '../map/tie-menus.tsx'
import { useNewBelongsTo, useNewHere } from '../new/live.tsx'
import { Place } from '../issues/screen.tsx'
import { Quiet, Screen } from '../panes/panes.tsx'
import { Problem } from '../panes/sending.tsx'
import { useSaidHere } from '../panes/said-here.ts'
import type { Flow } from '../planning/made-of.ts'
import type { OnShow, OnShowIssues } from '../planning/pieces.tsx'
import { useSaidEdit } from '../shell/noted.ts'
import { entryNow, useGo, useWords } from '../shell/router.tsx'
import { teamSettingsHref } from '../settings/table.ts'
import { addressOf, type ScreenProps } from '../shell/screen.ts'
import { useUndoing } from '../shell/undoing.tsx'
import { CycleNow } from './cycle.tsx'
import { range } from '../planning/words.ts'
import { CycleDateButtons, CycleNext, firstAllowed, type CycleDays, type DayButton } from './next.tsx'
import { CycleOver } from './over.tsx'

const show = (cycle: Cycle) => ({ ...cycle, name: null, note: '' })
const sum = (issues: number) => ({ issues, points: 0, without: issues })
function flow(cycle: Cycle): Flow {
  return { points: cycle.days.map(({ day, all, begun, done }) => ({ day, all: sum(all), begun: sum(begun), done: sum(done) })), begun_known_from: cycle.starts_on, emptied: cycle.emptied, frozen: cycle.state === 'over' }
}
const issueHref = (issue: string) => addressOf('/issue/:issue', { issue })

export function Cycles({ team }: ScreenProps) {
  useNewBelongsTo(team && !team.cycles ? { team: team.prefix } : undefined)
  if (!team) return null
  return team.cycles ? <Calendar key={team.prefix} team={team} /> : <Screen title="Cycles">
    <Quiet>
      <Empty title="Cycles are off for this team" icon="cycle" actions={<Button href={teamSettingsHref(team.prefix, 'planning', { setting: 'team-cycles' })}>Open team settings</Button>}>
        Turn on cycles in team settings to start planning.
      </Empty>
    </Quiet>
  </Screen>
}

/** A plan can have thousands. Those that came with their dates show them, and the others wait by their name. */
function plannedChoices(team: TeamView, all: readonly Cycle[], today: string) {
  const choices = new Map<number, PickerChoice<number>>(cycleChoices(team).map((one) => [one.id, one]))
  for (const { id, number, state, starts_on, ends_on } of all) {
    if (state === 'next') choices.set(id, { id, name: `Cycle ${String(number)}`, text: choices.get(id)?.text, note: range(starts_on, ends_on, today) })
    else choices.delete(id)
  }
  return [...choices.values()]
}

function Calendar({ team }: { team: TeamView }) {
  const prefix = team.prefix
  const [choice] = useWords('cycle')
  const selected = Number(choice)
  const requested = Number.isSafeInteger(selected) ? selected : 0
  // An issue of an earlier cycle can be reopened in another team by now.
  const op = useMemo(() => ({ cycles: { team: prefix, show: requested } }), [prefix, requested])
  const { answer, problem } = useAnswer(op, { team: prefix, anyIssue: requested > 0, parts: ['teams', 'trash'] })
  const path = addressOf('/team/:team/cycles', { team: prefix })
  const cycleHref = (id: number) => `${path}?cycle=${String(id)}`
  const { all, current, upcoming, past, cycle, ids, left, done, moved, movedOn, reopened } = useMemo(() => {
    const all = answer ?? []
    const current = all.find((one) => one.state === 'running')
    const upcoming = all.find((one) => one.state === 'next')
    const past = all.filter((one) => one.state === 'over').reverse()
    const cycle = (choice === 'finished' ? past[0] : all.find((one) => one.id === requested)) ?? current ?? upcoming ?? past[0]
    return {
      all, current, upcoming, past, cycle,
      ids: new Set(cycle && [...cycle.left, ...cycle.done, ...cycle.canceled]),
      left: new Set(cycle?.left), done: new Set(cycle?.done), moved: new Set(cycle?.moved),
      movedOn: new Map(cycle?.moves), reopened: new Map(cycle?.reopened?.map(([id, at]) => [id, dayAt(at)])),
    }
  }, [answer, choice, requested])
  const rows = useRows(cycle?.state === 'over' ? {} : { team: prefix })
  const go = useGo()
  const off = useNotNow()
  const today = useClock(dayAt)
  const store = useStore()
  const day = useRef(today)
  useEffect(() => {
    if (day.current === today) return
    day.current = today
    void store.askAgain(op).catch(() => { /* The watch shows the error. */ })
  }, [store, op, today])
  const here = useRef(false)
  useEffect(() => {
    here.current = true
    return () => { here.current = false }
  }, [])
  const undoing = useUndoing()
  const edit = useSaidEdit()
  const sayHere = useSaidHere()
  const newIssue = useNewHere()
  // Nothing new comes into one that is over, or while "Finished" has nothing to show.
  useNewBelongsTo({ team: prefix, cycle: cycle && cycle.state !== 'over' && !(choice === 'finished' && !past.length) ? cycle.id : undefined })
  const chooseButton = useRef<HTMLButtonElement>(null)
  const [choosing, choose] = useState<Pick<Cycle, 'id' | 'state'>>()
  const [picked, pick] = useState<Behind | null>(null)
  const [dates, setDates] = useState<{ from: CycleDays; to: CycleDays; id: number; early?: boolean; day: string; pressed?: DayButton }>()
  const { send, refused, forget, isSaving: saving } = useSend(undoing.sent)
  // A cycle can turn over while the picker or the date confirmation is open.
  if (choosing && (cycle?.id !== choosing.id || cycle.state !== choosing.state)) choose(undefined)
  if (dates && (cycle?.id !== dates.id || cycle.state === 'over' || dates.day !== today)) setDates(undefined)
  if (!cycle) return <Screen title="Cycles">{problem ? <Problem>{problem}</Problem> : <p role="status">Loading cycles…</p>}</Screen>
  const running = current ? show(current) : null
  const next = upcoming ? show(upcoming) : null
  const before = all.find((one) => one.number === cycle.number - 1 && one.state !== 'over')
  const after = all.find((one) => one.number === cycle.number + 1)
  const target = all.find((one) => one.id === cycle.moved_to)
  const recent = past.filter((one) => one.total).slice(0, 3).map((one) => one.completed)
  const usual = recent.length === 3 ? [Math.min(...recent), Math.max(...recent)] as const : null
  const onShowIssues: OnShowIssues = (ids, heading) => { pick({ issues: ids, title: heading, isOpen: true }) }
  const onShow: OnShow = (scope, which, day) => {
    if (!('cycle' in scope)) return
    const one = all.find(({ id }) => scope.cycle === id)
    if (!one) return
    const heading = `Cycle ${String(one.number)}`
    if (!one.days.length) {
      onShowIssues(which === 'open' ? one.left : [...one.left, ...one.done], heading)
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
  const chooser = { chooseButton, off, onChoose: () => { choose({ id: cycle.id, state: cycle.state }) } }
  const common = {
    nowHref: path, nextHref: upcoming ? cycleHref(upcoming.id) : undefined,
    finishedHref: past[0] ? cycleHref(past[0].id) : `${path}?cycle=finished`, today, onShow, onShowIssues, off,
  }
  if (choice === 'finished' && !past.length) return <>
    {problem && <Problem>{problem}</Problem>}
    <CycleOver {...common} cycle={null} running={running} next={next} />
  </>
  const title = `Cycle ${String(cycle.number)}`
  const waiting = rows.filter((row) => row.cycle === cycle.id && left.has(row.id)
    && ['todo', 'progress', 'review', 'needs_check'].includes(row.status_kind))
  const confirmDates = () => {
    if (!dates || saving) return
    const { id, from, to } = dates
    const entry = entryNow()
    const beside = [before, after].flatMap((one): [number, string, string][] => one ? [[one.id, one.starts_on, one.ends_on]] : [])
    send({ owner: { cycle_dates: { cycle: id, from: [from.starts_on, from.ends_on], beside, ...to } } }, (events) => {
      if (events && !early) undoing.changed('Cycle dates changed.', events, [])
      if (!here.current || entryNow() !== entry) return
      setDates(undefined)
      if (early) go.to(path)
    })
  }
  const early = dates?.early === true
  const newEnd = dates && later(dates.to.starts_on, { days: -1 })
  const newStart = dates && later(dates.to.ends_on, { days: 1 })
  const shift = after && newStart && newStart > after.ends_on ? daysTo(newStart, after.starts_on) : 0
  return <>
    {problem && <Problem>{problem}</Problem>}
    <Place key={cycle.id} cycle={cycle.id} team={cycle.state === 'over' ? undefined : team} place={`cycle-${String(cycle.id)}`} label={title} kept="Kept for this cycle" include={ids} renderIssues={(issues) => {
      if (cycle.state === 'running') return <CycleNow {...common} cycle={show(cycle)} issues={{ ...issues, movedOn, onNew: newIssue }} flow={flow(cycle)}
        onEndChange={() => { forget(); setDates({ id: cycle.id, from: cycle, to: { starts_on: cycle.starts_on, ends_on: cycle.ends_on }, day: today }) }}
        came={{ ...cycle, in_the_break: [] }} usual={usual} carry={team.cycles?.carry}
        next={next && { cycle: next, planned: next.total }}
        {...chooser} />
      if (cycle.state === 'next') return <CycleNext {...common} nextHref={cycleHref(cycle.id)}
        previous={before} plannedCycles={plannedChoices(team, all, today)}
        onSelect={(id) => { go.to(cycleHref(id)) }}
        chooser={chooser} cycle={show(cycle)} planned={cycle.total} issues={{
        ...issues, movedOn, onNew: newIssue, empty: <Empty title="No issues planned yet" icon="cycle"
          actions={<Button look="primary" icon="plus" off={off} onPress={newIssue}>New issue</Button>}>
          Choose this cycle on an issue to add it here.
        </Empty>,
      }} usual={usual} carry={team.cycles?.carry}
        running={running && { cycle: running, open: running.left.length }}
        onDays={(to, from, pressed) => { forget(); setDates({ id: cycle.id, from, to, day: today, pressed }); return Promise.resolve() }}
        onBegin={() => { forget(); setDates({ id: cycle.id, day: today, early: true, from: cycle, to: { starts_on: today, ends_on: cycle.ends_on } }) }} />
      return <CycleOver {...common} cycle={show(cycle)} running={running} next={next} flow={flow(cycle)}
        issues={{ ...issues, movedOn, onNew: undefined, newInStatus: undefined, empty: <Empty icon="cycle" title="No issues left in this cycle" /> }}
        past={past.map((one) => ({ cycle: show(one), all: one.total, done: one.completed }))}
        cycleHref={cycleHref} issueHref={issueHref} canceled={cycle.canceled}
        reopened={rows.flatMap((row) => done.has(row.id) && row.finished_at === null ? [{ issue: row.id, on: reopened.get(row.id) }] : [])}
        carried={cycle.carried} canceledCount={cycle.canceled_count}
        moved={{ to: show(target ?? cycle), issues: cycle.moved, rows: target && target.state !== 'over' ? rows.filter((row) => row.cycle === target.id && moved.has(row.id)) : [] }}
        onTakeOut={(id) => {
          const answer = sayHere({ edit: [{ what: { issue: id }, changes: [{ field: 'cycle', from: target?.id ?? null, to: null }] }] }, (events) => {
            if (events) undoing.changed(`Removed ${id} from the cycle.`, events, [id])
          })
          undoing.sent(answer)
          return answer
        }}
        decide={current && waiting.length > 0 && <Button off={off} onPress={() => {
          void edit(toCycle(waiting, current.id)).catch(() => { /* NotSaved */ })
        }}>Move open issues to cycle {current.number}</Button>} />
    }} />
    {choosing !== undefined && <PickIssue title={`Add an issue to cycle ${String(cycle.number)}`} all={rows} off={off}
      anchor={chooseButton} returnTo={() => chooseButton.current} onClose={() => { choose(undefined) }}
      refused={(id) => rows.find((row) => row.id === id)?.cycle ? 'Already in a cycle. Open the issue to move it.' : undefined}
      onPick={(id) => {
        choose(undefined)
        void edit([{ what: { issue: id }, changes: [{ field: 'cycle', from: null, to: choosing.id }] }]).catch(() => { /* NotSaved */ })
      }} />}
    <IssuesBehind behind={picked} issueHref={issueHref} onClose={() => { pick(null) }} />
    {dates && <Dialog isOpen title={early ? `Start cycle ${String(cycle.number)} now?` : `Change dates for cycle ${String(cycle.number)}?`} onClose={() => { if (!saving) setDates(undefined) }}
      // The calendar that had the focus has closed for the question.
      {...(dates.pressed && { returnTo: () => activeScreen().querySelector<HTMLElement>(`[data-day=${dates.pressed ?? ''}]`) })}
      sub={`Currently ${range(dates.from.starts_on, dates.from.ends_on, today)}`}
      actions={<><Button onPress={() => { setDates(undefined) }} isDisabled={saving}>Cancel</Button>
        <Button look="primary" off={off} isPending={saving} isDisabled={(dates.to.starts_on === dates.from.starts_on && dates.to.ends_on === dates.from.ends_on)} onPress={confirmDates}>{early ? 'Start now' : 'Change dates'}</Button></>}>
      {!early && <CycleDateButtons value={dates.to} today={today} off={off}
        fixedStart={!before} least={firstAllowed(before, today)}
        onPick={(to) => { forget(); setDates({ ...dates, to }) }} />}
      {early && running && <p>This ends the current cycle and can’t be undone. {team.cycles?.carry ? 'Open issues will move here, except those in Backlog or Triage.' : 'Open issues will stay in the previous cycle.'}</p>}
      <h3 className="cycle-says">What changes</h3>
      <ul className="cycle-preview">
        {before && newEnd && <li>Cycle {before.number}<span>{range(before.starts_on, newEnd, today)}</span></li>}
        <li aria-current="true">Cycle {cycle.number}<span>{range(dates.to.starts_on, dates.to.ends_on, today)}</span></li>
        {after && newStart && <li>Cycle {after.number}<span>{range(newStart, later(after.ends_on, { days: shift }), today)}</span></li>}
      </ul>
      {!early && before?.state === 'running' && newEnd && before.ends_on !== newEnd && <p>The current cycle will end on {dayInWords(newEnd, today, 'plain')} instead of {dayInWords(before.ends_on, today, 'plain')}.</p>}
      {shift > 0 && <p>All following cycles will start {shift} {shift === 1 ? 'day' : 'days'} later and keep their full length.</p>}
      {!shift && after && dates.from.ends_on !== dates.to.ends_on && <p>Cycle {after.number} will start the next day and keep its end date.</p>}
      {refused && <Problem>{refused}</Problem>}
    </Dialog>}
  </>
}
