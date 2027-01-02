import { useState, type ComponentProps } from 'react'
import { dayInWords } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { DayRange } from '../../parts/day-pick.tsx'
import { later } from '../../parts/days.ts'
import { Words } from '../../parts/long-words.tsx'
import { number } from '../../parts/number.ts'
import { Picker, type PickerChoice } from '../../parts/picker.tsx'
import { Opens } from '../../parts/numbers.tsx'
import { Issues } from '../issues/issues.tsx'
import { SMALL } from '../planning/pieces.tsx'
import { useNarrow } from '../usage/narrow.ts'
import { useGoesOn } from '../panes/goes-on.ts'
import type { Cycle } from '../planning/made-of.ts'
import type { OnShow } from '../planning/pieces.tsx'
import { howUsual, range } from '../planning/words.ts'
import { CycleFrame, cycleTabs, nameOf, OneCycle, Usual, whenItEnds, type CycleChooser, type CycleHrefs } from './cycle.tsx'

/** The first and the last day of a cycle. */
export type CycleDays = Pick<Cycle, 'starts_on' | 'ends_on'>
/** The button that opened the calendar: that of the first day, or that of the last one. */
export type DayButton = 'from' | 'to'

// Keep at least one day in the preceding cycle. Only “Start now” can close it today.
export function firstAllowed(previous: CycleDays | undefined, today: string) {
  return previous ? later(previous.starts_on > today ? previous.starts_on : today, { days: 1 }) : today
}

export interface CycleNextProps extends CycleHrefs {
  chooser?: CycleChooser
  plannedCycles?: readonly PickerChoice<number>[]
  onSelect?: (id: number) => void
  /** The planned cycle being shown. */
  cycle: Cycle
  previous?: CycleDays | undefined
  planned?: number
  /** The one that runs, and how many of its issues are still open. */
  running: { cycle: Cycle; open: number } | null
  /** The least and the most that were done in one of the last three. `null`: not known yet. */
  usual: readonly [number, number] | null
  /** The list, as it stands everywhere else, with the issues that are planned. */
  issues: Omit<ComponentProps<typeof Issues>, 'beside' | 'above' | 'off' | 'today'>
  /** Like "2026-12-26": the day that it is for the whole workspace, and not that of the Mac. */
  today: string
  onShow: OnShow
  /** Both days in one change. It gives back what ends with the server's answer. Whoever connects it says
      first what moves along: the one after it gets shorter, or all later ones move. The focus goes back to
      `pressed` after that. */
  onDays: (to: CycleDays, from: CycleDays, pressed: DayButton) => Promise<unknown>
  /** Asks first. */
  onBegin: () => void
  off?: string | undefined
}

/** The two weeks that come next: what is planned, how much that is, and their days. */
export function CycleNext(props: CycleNextProps) {
  const next = !props.plannedCycles?.length || props.plannedCycles[0]?.id === props.cycle.id
  return (
    <CycleFrame add={props.issues.onNew} chooser={props.chooser} page="next" tabs={cycleTabs(props, props.running?.cycle ?? null, props.cycle, !next)}>
      <Inside key={props.cycle.id} {...props} next={next} running={next ? props.running : null} />
    </CycleFrame>
  )
}

const same = (a: CycleDays, b: CycleDays) => a.starts_on === b.starts_on && a.ends_on === b.ends_on

function Inside({ previous, next, plannedCycles, onSelect, carry, cycle, planned: count, running, usual, issues, today, onShow, onDays, onBegin, off }: CycleNextProps & { next: boolean }) {
  const heading = plannedCycles && plannedCycles.length > 1 && onSelect
    ? <Picker label="Planned cycle" none="" look="plain" caret choices={plannedCycles} value={cycle.id} onChange={onSelect} />
    : <Words>{nameOf(cycle)}</Words>
  const planned = count ?? issues.rows.filter((row) => row.status_kind !== 'canceled' && row.status_kind !== 'duplicate').length
  const { before, strong } = howUsual(planned, usual)
  const days = useGoesOn<CycleDays>({ starts_on: cycle.starts_on, ends_on: cycle.ends_on }, same)
  const { starts_on, ends_on } = days.now
  const [short, watch] = useNarrow(SMALL)
  const neighbor = previous ?? running?.cycle
  const pick = <CycleDateButtons value={days.now} fixedStart={!neighbor} short={short} today={today} off={off} asks
    least={firstAllowed(neighbor, today)}
    onPick={(now, pressed) => {
      if (same(now, days.now)) return
      const over = days.sent(now)
      onDays(now, days.now, pressed).then(over, over)
    }} />
  const why = running && running.cycle.starts_on >= today ? 'The current cycle must last at least one day.' : undefined
  const begin = <Button isDisabled={!running} off={off ?? why} onPress={onBegin}>Start now…</Button>
  return (
    <OneCycle>
      <div ref={watch} className="cycle-room" data-above={short || undefined}>
        <Issues
          {...issues}
          today={today}
          {...(off !== undefined && { off })}
          beside={
            <div className="cycle-side" role="group" aria-label="About this cycle">
              {short ? <>
                <section aria-label="Planned work">
                  <div className="cycle-short-head">
                    <h2>{heading}</h2>
                    <p className="plan-quiet">{range(starts_on, ends_on, today)}</p>
                  </div>
                  <p><strong>{strong}.</strong> {before} {running && running.open > 0 && <span className="plan-quiet">{number(running.open)} open in cycle {running.cycle.number}.</span>}</p>
                </section>
                <section aria-label="Cycle dates" className="cycle-days">{pick}{next && begin}</section>
              </> : <>
                <section aria-label="Planned work">
                  <p className="plan-quiet">{range(starts_on, ends_on, today)}</p>
                  <h2>{heading}</h2>
                  <p className="cycle-says cycle-large"><strong>{strong}.</strong> {before}</p>
                  {usual !== null && <Usual planned={planned} usual={usual} />}
                  {running && (
                    <p className="cycle-says">
                      {running.open === 0 ? `No open issues in cycle ${String(running.cycle.number)}.` : (
                        <>
                          <Opens label={`${number(running.open)} ${running.open === 1 ? 'issue' : 'issues'} in cycle ${String(running.cycle.number)} still open: show the issues`} off={off} onPress={() => { onShow({ cycle: running.cycle.id }, 'open', null) }}>{number(running.open)} {running.open === 1 ? 'issue' : 'issues'}</Opens> in cycle {running.cycle.number} {running.open === 1 ? 'is' : 'are'} still open. {carry === false ? 'You choose what moves here.' : <>When that cycle ends {whenItEnds(running.cycle, today)}, unfinished issues carry over, except those in Backlog or Triage.</>}
                        </>
                      )}
                    </p>
                  )}
                </section>
                <section aria-label="Cycle dates" className="cycle-part">
                  <h3>Cycle dates</h3>
                  {pick}
                </section>
                {next && <section aria-label="Start now" className="cycle-part">
                  {begin}
                  {running && <p className="cycle-note plan-quiet">Cycle {running.cycle.number} will end today. {carry === false ? 'Open issues will stay in that cycle.' : 'Open issues will move here, except those in Backlog or Triage.'}</p>}
                </section>}
              </>}
            </div>
          }
        />
      </div>
    </OneCycle>
  )
}

export function CycleDateButtons({ value: { starts_on, ends_on }, least, today, off, short, fixedStart, asks, onPick }: {
  value: CycleDays
  least: string
  today: string
  off?: string | undefined
  short?: boolean
  fixedStart?: boolean
  /** A question follows each change. The calendar would stay open behind it, for the other day. */
  asks?: boolean
  onPick: (value: CycleDays, pressed: DayButton) => void
}) {
  const [open, setOpen] = useState<DayButton | null>(null)
  const day = (begin: DayButton, label: string, on: string) => (
    <DayRange
      label="Cycle dates"
      begin={begin}
      isOpen={open === begin}
      onOpenChange={(isOpen) => { setOpen((now) => isOpen ? begin : now === begin ? null : now) }}
      fixedStart={!!fixedStart}
      from={starts_on}
      to={ends_on}
      today={today}
      // Two cycles never overlap, and what is behind us can't be changed any more.
      least={least}
      isWhole
      side="left top"
      onChange={({ from, to }) => {
        if (from === null || to === null || off !== undefined) return
        if (asks && !same({ starts_on: from, ends_on: to }, { starts_on, ends_on })) setOpen(null)
        onPick({ starts_on: from, ends_on: to }, begin)
      }}
      button={<Button icon="calendar" off={off} data-day={begin}>{short ? 'Change dates…' : <><span className="unseen">{label}: </span>{dayInWords(on, today, 'plain')}</>}</Button>}
    />
  )
  return <div className="cycle-days">
    {fixedStart ? <span>{dayInWords(starts_on, today, 'plain')}</span> : day('from', 'First day', starts_on)}
    {(!short || fixedStart) && <><span className="cycle-to">to</span>{day('to', 'Last day', ends_on)}</>}
  </div>
}
